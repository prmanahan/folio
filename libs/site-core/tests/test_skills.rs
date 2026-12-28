mod common;

#[tokio::test]
async fn test_list_skills_returns_public_fields() {
    let server = common::test_app();
    let response = server.get("/api/skills").await;
    response.assert_status_ok();

    let body: Vec<serde_json::Value> = response.json();
    assert_eq!(body.len(), 2);

    // Verify AI-tier and Private-tier fields are NOT present
    assert!(body[0].get("self_rating").is_none()); // AI
    assert!(body[0].get("honest_notes").is_none()); // Private
}

/// Insert rows whose category names sort against their insertion order, with
/// every private column filled.
fn insert_out_of_order_rows(state: &site_core::state::DbState) {
    let conn = state.db.lock().unwrap();
    conn.execute("DELETE FROM skills", []).unwrap();
    for (i, category) in ["Zeta area", "Alpha area", "Zeta area", "Mid area"]
        .iter()
        .enumerate()
    {
        conn.execute(
            "INSERT INTO skills (skill_name, category, years_experience, last_used,
                                 self_rating, evidence, honest_notes)
             VALUES (?1, ?2, ?3, '2026', 4, 'e', 'n')",
            rusqlite::params![format!("skill-{i}"), category, i as i64],
        )
        .unwrap();
    }
}

fn ids(rows: &[serde_json::Value]) -> Vec<i64> {
    rows.iter().map(|r| r["id"].as_i64().unwrap()).collect()
}

/// #5142 B1: each public row has exactly id, skill_name and category.
#[tokio::test]
async fn public_skills_carry_exactly_three_keys() {
    let (server, state) = common::test_app_with_state();
    insert_out_of_order_rows(&state);
    let body: Vec<serde_json::Value> = server.get("/api/skills").await.json();
    assert_eq!(body.len(), 4);
    for row in &body {
        let mut keys: Vec<_> = row.as_object().unwrap().keys().cloned().collect();
        keys.sort();
        assert_eq!(keys, ["category", "id", "skill_name"]);
    }
}

/// #5142 B1: public and admin lists are ordered by id, not by category.
#[tokio::test]
async fn skill_lists_are_ordered_by_id() {
    let (server, state) = common::test_app_with_state();
    insert_out_of_order_rows(&state);
    let token = common::admin_login(&server).await;

    let public: Vec<serde_json::Value> = server.get("/api/skills").await.json();
    let admin: Vec<serde_json::Value> = server
        .get("/api/admin/skills")
        .authorization_bearer(&token)
        .await
        .json();
    for rows in [&public, &admin] {
        let mut sorted = ids(rows);
        sorted.sort_unstable();
        assert_eq!(rows.len(), 4);
        assert_eq!(ids(rows), sorted);
    }
}

/// #5142 B1: the admin API takes a payload with no years, last-used or rating,
/// and stores the column defaults.
#[tokio::test]
async fn admin_skill_input_without_years_last_used_and_rating_uses_column_defaults() {
    let (server, _state) = common::test_app_with_state();
    let token = common::admin_login(&server).await;
    let payload = serde_json::json!({
        "skill_name": "Java", "category": "Languages",
        "evidence": "kept evidence", "honest_notes": "kept notes",
    });

    let created = server
        .post("/api/admin/skills")
        .authorization_bearer(&token)
        .json(&payload)
        .await;
    created.assert_status(axum::http::StatusCode::CREATED);
    let created: serde_json::Value = created.json();

    // The update starts from a row with no default value in it, so that only a
    // reset can produce the defaults asserted below.
    let mut filled = payload.clone();
    filled["years_experience"] = 7.into();
    filled["last_used"] = "2024".into();
    filled["self_rating"] = 5.into();
    let stored = server
        .post("/api/admin/skills")
        .authorization_bearer(&token)
        .json(&filled)
        .await;
    stored.assert_status(axum::http::StatusCode::CREATED);
    let stored: serde_json::Value = stored.json();
    assert_eq!(stored["years_experience"], 7);
    assert_eq!(stored["last_used"], "2024");
    assert_eq!(stored["self_rating"], 5);

    let updated = server
        .put(&format!("/api/admin/skills/{}", stored["id"]))
        .authorization_bearer(&token)
        .json(&payload)
        .await;
    updated.assert_status_ok();

    for row in [created, updated.json()] {
        assert_eq!(row["years_experience"], 0);
        assert_eq!(row["last_used"], "");
        assert_eq!(row["self_rating"], 3);
        assert_eq!(row["evidence"], "kept evidence");
        assert_eq!(row["honest_notes"], "kept notes");
    }
}

/// Area names as sent, each with the name to be stored (#5144 L3).
const PADDED_AREAS: [(&str, &str); 4] = [
    ("Data ", "Data"),
    (" Data", "Data"),
    ("\t Data tools \n", "Data tools"),
    ("   ", ""),
];

fn skill_payload(category: &str) -> serde_json::Value {
    serde_json::json!({
        "skill_name": "SQL", "category": category,
        "evidence": "e", "honest_notes": "n",
    })
}

/// #5144 L3: create stores the area name trimmed.
#[tokio::test]
async fn creating_a_skill_stores_the_trimmed_area_name() {
    let (server, _state) = common::test_app_with_state();
    let token = common::admin_login(&server).await;
    for (sent, want) in PADDED_AREAS {
        let created: serde_json::Value = server
            .post("/api/admin/skills")
            .authorization_bearer(&token)
            .json(&skill_payload(sent))
            .await
            .json();
        let read: serde_json::Value = server
            .get(&format!("/api/admin/skills/{}", created["id"]))
            .authorization_bearer(&token)
            .await
            .json();
        assert_eq!(created["category"], want, "sent {sent:?}");
        assert_eq!(read["category"], want, "sent {sent:?}");
    }
}

/// #5144 L3: update stores the area name trimmed.
#[tokio::test]
async fn updating_a_skill_stores_the_trimmed_area_name() {
    let (server, _state) = common::test_app_with_state();
    let token = common::admin_login(&server).await;
    let created: serde_json::Value = server
        .post("/api/admin/skills")
        .authorization_bearer(&token)
        .json(&skill_payload("Languages"))
        .await
        .json();
    let path = format!("/api/admin/skills/{}", created["id"]);
    for (sent, want) in PADDED_AREAS {
        let updated: serde_json::Value = server
            .put(&path)
            .authorization_bearer(&token)
            .json(&skill_payload(sent))
            .await
            .json();
        let read: serde_json::Value = server.get(&path).authorization_bearer(&token).await.json();
        assert_eq!(updated["category"], want, "sent {sent:?}");
        assert_eq!(read["category"], want, "sent {sent:?}");
    }
}
