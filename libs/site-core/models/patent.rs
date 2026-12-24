use rusqlite::{Connection, Row};
use serde::Serialize;

/// A granted patent, as served by `GET /api/patents`: every column of the
/// `patents` table, all strings but `id`.
#[derive(Debug, Serialize)]
pub struct Patent {
    pub id: i64,
    pub number: String,
    pub title: String,
    pub granted: String,
    pub assignee: String,
}

impl Patent {
    fn from_row(row: &Row) -> Result<Self, rusqlite::Error> {
        Ok(Self {
            id: row.get("id")?,
            number: row.get("number")?,
            title: row.get("title")?,
            granted: row.get("granted")?,
            assignee: row.get("assignee")?,
        })
    }
}

/// All patents, ordered by id.
pub fn list(conn: &Connection) -> Result<Vec<Patent>, rusqlite::Error> {
    let mut stmt =
        conn.prepare("SELECT id, number, title, granted, assignee FROM patents ORDER BY id ASC")?;
    let rows = stmt.query_map([], Patent::from_row)?;
    rows.collect()
}
