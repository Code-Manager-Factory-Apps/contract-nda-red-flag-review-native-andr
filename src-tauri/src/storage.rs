use rusqlite::{params, Connection, OptionalExtension, Transaction};
use serde::{Deserialize, Serialize};
use std::{fs, path::PathBuf};
use tauri::{AppHandle, Manager};

const DB_VERSION: i64 = 2;

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StoredRecord {
    pub id: String,
    pub updated_at: String,
    pub data: serde_json::Value,
}

fn db_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join("private-reviews.sqlite3"))
}

fn connection(app: &AppHandle) -> Result<Connection, String> {
    let conn = Connection::open(db_path(app)?).map_err(|e| e.to_string())?;
    conn.pragma_update(None, "foreign_keys", "ON").map_err(|e| e.to_string())?;
    conn.pragma_update(None, "journal_mode", "WAL").map_err(|e| e.to_string())?;
    migrate(&conn)?;
    Ok(conn)
}

fn migrate(conn: &Connection) -> Result<(), String> {
    let version: i64 = conn.pragma_query_value(None, "user_version", |r| r.get(0)).map_err(|e| e.to_string())?;
    if version > DB_VERSION { return Err("Private storage was created by a newer app version".into()); }
    if version == 0 {
        conn.execute_batch("BEGIN IMMEDIATE;
          CREATE TABLE IF NOT EXISTS reviews (app_id TEXT NOT NULL, id TEXT NOT NULL, updated_at TEXT NOT NULL, data_json TEXT NOT NULL, PRIMARY KEY(app_id,id));
          PRAGMA user_version=2;
          COMMIT;").map_err(|e| e.to_string())?;
    } else if version == 1 {
        conn.execute_batch("BEGIN IMMEDIATE;
          ALTER TABLE reviews ADD COLUMN app_id TEXT NOT NULL DEFAULT 'agreement-review';
          CREATE TABLE reviews_v2 (app_id TEXT NOT NULL, id TEXT NOT NULL, updated_at TEXT NOT NULL, data_json TEXT NOT NULL, PRIMARY KEY(app_id,id));
          INSERT INTO reviews_v2(app_id,id,updated_at,data_json) SELECT app_id,id,updated_at,data_json FROM reviews;
          DROP TABLE reviews;
          ALTER TABLE reviews_v2 RENAME TO reviews;
          PRAGMA user_version=2;
          COMMIT;").map_err(|e| e.to_string())?;
    }
    Ok(())
}

fn decode(row: &rusqlite::Row<'_>) -> rusqlite::Result<StoredRecord> {
    let raw: String = row.get(2)?;
    let data = serde_json::from_str(&raw).map_err(|e| rusqlite::Error::FromSqlConversionFailure(2, rusqlite::types::Type::Text, Box::new(e)))?;
    Ok(StoredRecord { id: row.get(0)?, updated_at: row.get(1)?, data })
}

#[tauri::command]
pub fn storage_list(app: AppHandle, app_id: String) -> Result<Vec<StoredRecord>, String> {
    let conn = connection(&app)?;
    let mut stmt = conn.prepare("SELECT id,updated_at,data_json FROM reviews WHERE app_id=?1 ORDER BY updated_at DESC").map_err(|e| e.to_string())?;
    let rows = stmt.query_map([app_id], decode).map_err(|e| e.to_string())?.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string());
    rows
}

#[tauri::command]
pub fn storage_get(app: AppHandle, app_id: String, id: String) -> Result<Option<StoredRecord>, String> {
    let conn = connection(&app)?;
    conn.query_row("SELECT id,updated_at,data_json FROM reviews WHERE app_id=?1 AND id=?2", params![app_id,id], decode).optional().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn storage_upsert(app: AppHandle, app_id: String, record: StoredRecord) -> Result<(), String> {
    if record.id.trim().is_empty() || record.updated_at.is_empty() { return Err("Invalid private record".into()); }
    let conn = connection(&app)?;
    let json = serde_json::to_string(&record.data).map_err(|e| e.to_string())?;
    conn.execute("INSERT INTO reviews(app_id,id,updated_at,data_json) VALUES(?1,?2,?3,?4) ON CONFLICT(app_id,id) DO UPDATE SET updated_at=excluded.updated_at,data_json=excluded.data_json", params![app_id,record.id,record.updated_at,json]).map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn storage_remove(app: AppHandle, app_id: String, id: String) -> Result<bool, String> {
    let conn = connection(&app)?;
    conn.execute("DELETE FROM reviews WHERE app_id=?1 AND id=?2", params![app_id,id]).map(|n| n > 0).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn storage_replace(app: AppHandle, app_id: String, records: Vec<StoredRecord>) -> Result<(), String> {
    let mut conn = connection(&app)?;
    let tx: Transaction<'_> = conn.transaction().map_err(|e| e.to_string())?;
    tx.execute("DELETE FROM reviews WHERE app_id=?1", [&app_id]).map_err(|e| e.to_string())?;
    for r in records { if r.id.trim().is_empty() || r.updated_at.is_empty() { return Err("Invalid private record".into()); }
        let json = serde_json::to_string(&r.data).map_err(|e| e.to_string())?;
        tx.execute("INSERT INTO reviews(app_id,id,updated_at,data_json) VALUES(?1,?2,?3,?4)", params![app_id,r.id,r.updated_at,json]).map_err(|e| e.to_string())?;
    }
    tx.commit().map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn upgrades_v1_review_rows_without_losing_data() {
        let conn = Connection::open_in_memory().unwrap();
        conn.execute_batch("CREATE TABLE reviews(id TEXT PRIMARY KEY, updated_at TEXT NOT NULL, data_json TEXT NOT NULL);
          INSERT INTO reviews VALUES('keep','2025-01-01T00:00:00.000Z','{\"title\":\"retained\"}');
          PRAGMA user_version=1;").unwrap();
        migrate(&conn).unwrap();
        let (app_id, json): (String, String) = conn.query_row("SELECT app_id,data_json FROM reviews WHERE id='keep'", [], |r| Ok((r.get(0)?,r.get(1)?))).unwrap();
        assert_eq!(app_id, "agreement-review");
        assert_eq!(json, "{\"title\":\"retained\"}");
        let version: i64 = conn.pragma_query_value(None, "user_version", |r| r.get(0)).unwrap();
        assert_eq!(version, DB_VERSION);
    }
}
