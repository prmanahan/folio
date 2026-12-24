use crate::error::AppError;
use crate::models::patent::{self, Patent};
use crate::state::DbState;
use axum::{Json, Router, extract::State, routing::get};

async fn list_patents(State(state): State<DbState>) -> Result<Json<Vec<Patent>>, AppError> {
    let conn = state
        .db
        .lock()
        .map_err(|_| AppError::Internal("DB lock poisoned".into()))?;
    let patents = patent::list(&conn)?;
    Ok(Json(patents))
}

pub fn routes() -> Router<DbState> {
    Router::new().route("/api/patents", get(list_patents))
}

#[cfg(test)]
mod tests {
    use crate::state::{AppState, DbState};
    use std::sync::{Arc, Mutex};

    // #5142 B3/B4: the route serves exactly the two seeded patents, verbatim,
    // ordered by id.
    #[tokio::test]
    async fn get_patents_serves_both_patents_verbatim() {
        let conn = crate::db::connect(":memory:").expect("in-memory db");
        let state: DbState = Arc::new(AppState {
            db: Arc::new(Mutex::new(conn)),
            admin_password_hash: crate::test_password::password_hash(),
            rig_client: None,
            trusted_ip_header: None,
            page_hit_salt: "test-salt".to_string(),
            lists: crate::test_projects::lists(),
        });
        let app = crate::routes::public_router().with_state(state);
        let response = axum_test::TestServer::new(app).get("/api/patents").await;

        response.assert_status_ok();
        assert_eq!(
            response.json::<serde_json::Value>(),
            serde_json::json!([
                {
                    "id": 1,
                    "number": "US 7,685,595 B1",
                    "title": "Browser-controlled installation of software on remote computer system",
                    "granted": "2010",
                    "assignee": "IBM",
                },
                {
                    "id": 2,
                    "number": "US 8,904,379 B2",
                    "title": "Centrally Controlled Proximity Based Software Installation",
                    "granted": "2014",
                    "assignee": "IBM",
                },
            ])
        );
    }
}
