use rusqlite::{params, Connection, OptionalExtension};
use serde::Serialize;
use std::path::PathBuf;
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

pub struct AppDatabase {
    conn: Mutex<Connection>,
    db_path: PathBuf,
}

#[derive(Serialize, Clone)]
pub struct CacheRecord {
    pub payload: String,
    pub synced_at: String,
}

#[derive(Serialize, Clone)]
pub struct CacheEntry {
    pub cache_key: String,
    pub payload: String,
    pub synced_at: String,
}

#[derive(Serialize, Clone)]
pub struct DbStats {
    pub db_path: String,
    pub size_bytes: u64,
    pub settings_count: i64,
    pub cache_count: i64,
}

fn current_epoch_iso() -> String {
    let ms = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0);
    ms.to_string()
}

impl AppDatabase {
    pub fn open(db_path: PathBuf) -> Result<Self, String> {
        if let Some(parent) = db_path.parent() {
            std::fs::create_dir_all(parent)
                .map_err(|e| format!("Không thể tạo thư mục DB: {e}"))?;
        }

        let conn = Connection::open(&db_path)
            .map_err(|e| format!("Không thể mở SQLite DB: {e}"))?;

        conn.execute_batch(
            "
            PRAGMA journal_mode = WAL;
            PRAGMA synchronous = NORMAL;

            CREATE TABLE IF NOT EXISTS settings (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS cache_entries (
                namespace TEXT NOT NULL,
                cache_key TEXT NOT NULL,
                payload TEXT NOT NULL,
                synced_at TEXT NOT NULL,
                PRIMARY KEY (namespace, cache_key)
            );
            ",
        )
        .map_err(|e| format!("Lỗi khởi tạo schema SQLite: {e}"))?;

        Ok(Self {
            conn: Mutex::new(conn),
            db_path,
        })
    }

    pub fn get_setting(&self, key: &str) -> Result<Option<String>, String> {
        let conn = self.conn.lock().map_err(|_| "DB lock error".to_string())?;
        conn.query_row(
            "SELECT value FROM settings WHERE key = ?1",
            params![key],
            |row| row.get::<_, String>(0),
        )
        .optional()
        .map_err(|e| format!("Lỗi đọc setting: {e}"))
    }

    pub fn set_setting(&self, key: &str, value: &str) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|_| "DB lock error".to_string())?;
        let now = current_epoch_iso();
        conn.execute(
            "INSERT INTO settings (key, value, updated_at) VALUES (?1, ?2, ?3)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
            params![key, value, now],
        )
        .map_err(|e| format!("Lỗi lưu setting: {e}"))?;
        Ok(())
    }

    pub fn remove_setting(&self, key: &str) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|_| "DB lock error".to_string())?;
        conn.execute("DELETE FROM settings WHERE key = ?1", params![key])
            .map_err(|e| format!("Lỗi xóa setting: {e}"))?;
        Ok(())
    }

    pub fn get_cache(&self, namespace: &str, cache_key: &str) -> Result<Option<CacheRecord>, String> {
        let conn = self.conn.lock().map_err(|_| "DB lock error".to_string())?;
        conn.query_row(
            "SELECT payload, synced_at FROM cache_entries WHERE namespace = ?1 AND cache_key = ?2",
            params![namespace, cache_key],
            |row| {
                Ok(CacheRecord {
                    payload: row.get(0)?,
                    synced_at: row.get(1)?,
                })
            },
        )
        .optional()
        .map_err(|e| format!("Lỗi đọc cache: {e}"))
    }

    pub fn get_namespace_cache(&self, namespace: &str) -> Result<Vec<CacheEntry>, String> {
        let conn = self.conn.lock().map_err(|_| "DB lock error".to_string())?;
        let mut stmt = conn
            .prepare("SELECT cache_key, payload, synced_at FROM cache_entries WHERE namespace = ?1")
            .map_err(|e| format!("Lỗi chuẩn bị truy vấn cache: {e}"))?;

        let rows = stmt
            .query_map(params![namespace], |row| {
                Ok(CacheEntry {
                    cache_key: row.get(0)?,
                    payload: row.get(1)?,
                    synced_at: row.get(2)?,
                })
            })
            .map_err(|e| format!("Lỗi đọc danh sách cache: {e}"))?;

        let mut list = Vec::new();
        for item in rows {
            if let Ok(entry) = item {
                list.push(entry);
            }
        }
        Ok(list)
    }

    pub fn set_cache(&self, namespace: &str, cache_key: &str, payload: &str) -> Result<String, String> {
        let conn = self.conn.lock().map_err(|_| "DB lock error".to_string())?;
        let now = current_epoch_iso();
        conn.execute(
            "INSERT INTO cache_entries (namespace, cache_key, payload, synced_at) VALUES (?1, ?2, ?3, ?4)
             ON CONFLICT(namespace, cache_key) DO UPDATE SET payload = excluded.payload, synced_at = excluded.synced_at",
            params![namespace, cache_key, payload, now],
        )
        .map_err(|e| format!("Lỗi lưu cache vào DB: {e}"))?;
        Ok(now)
    }

    pub fn clear_cache(&self, namespace: Option<&str>) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|_| "DB lock error".to_string())?;
        match namespace {
            Some(ns) => conn
                .execute("DELETE FROM cache_entries WHERE namespace = ?1", params![ns])
                .map_err(|e| format!("Lỗi xóa cache {ns}: {e}"))?,
            None => conn
                .execute("DELETE FROM cache_entries", [])
                .map_err(|e| format!("Lỗi xóa toàn bộ cache: {e}"))?,
        };
        Ok(())
    }

    pub fn clear_all(&self) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|_| "DB lock error".to_string())?;
        conn.execute_batch("DELETE FROM settings; DELETE FROM cache_entries;")
            .map_err(|e| format!("Lỗi dọn sạch DB: {e}"))?;
        Ok(())
    }

    pub fn stats(&self) -> Result<DbStats, String> {
        let conn = self.conn.lock().map_err(|_| "DB lock error".to_string())?;
        let settings_count: i64 = conn
            .query_row("SELECT COUNT(*) FROM settings", [], |r| r.get(0))
            .unwrap_or(0);
        let cache_count: i64 = conn
            .query_row("SELECT COUNT(*) FROM cache_entries", [], |r| r.get(0))
            .unwrap_or(0);
        let size_bytes = std::fs::metadata(&self.db_path).map(|m| m.len()).unwrap_or(0);

        Ok(DbStats {
            db_path: self.db_path.to_string_lossy().to_string(),
            size_bytes,
            settings_count,
            cache_count,
        })
    }
}
