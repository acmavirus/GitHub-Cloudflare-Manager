mod db;

use db::{AppDatabase, CacheEntry, CacheRecord, DbStats};
use serde::Serialize;
use std::io::{Read, Write};
use std::net::TcpListener;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, Instant};
use tauri::Manager;

#[derive(Serialize, Clone)]
pub struct OAuthCallbackResult {
    pub code: Option<String>,
    pub state: Option<String>,
    pub error: Option<String>,
    pub error_description: Option<String>,
}

static ACTIVE_OAUTH_CANCEL: OnceLock<Mutex<Option<Arc<AtomicBool>>>> = OnceLock::new();

fn active_cancel_slot() -> &'static Mutex<Option<Arc<AtomicBool>>> {
    ACTIVE_OAUTH_CANCEL.get_or_init(|| Mutex::new(None))
}

fn percent_decode(input: &str) -> String {
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        match bytes[i] {
            b'+' => {
                out.push(b' ');
                i += 1;
            }
            b'%' if i + 2 < bytes.len() => {
                if let (Some(h), Some(l)) = (
                    (bytes[i + 1] as char).to_digit(16),
                    (bytes[i + 2] as char).to_digit(16),
                ) {
                    out.push(((h << 4) | l) as u8);
                    i += 3;
                } else {
                    out.push(bytes[i]);
                    i += 1;
                }
            }
            b => {
                out.push(b);
                i += 1;
            }
        }
    }
    String::from_utf8_lossy(&out).to_string()
}

fn parse_query_params(query: &str) -> OAuthCallbackResult {
    let mut result = OAuthCallbackResult {
        code: None,
        state: None,
        error: None,
        error_description: None,
    };

    for pair in query.split('&') {
        if pair.is_empty() {
            continue;
        }
        let mut parts = pair.splitn(2, '=');
        let key = percent_decode(parts.next().unwrap_or(""));
        let val = percent_decode(parts.next().unwrap_or(""));
        match key.as_str() {
            "code" => result.code = Some(val),
            "state" => result.state = Some(val),
            "error" => result.error = Some(val),
            "error_description" => result.error_description = Some(val),
            _ => {}
        }
    }

    result
}

fn write_http_response(stream: &mut std::net::TcpStream, status_line: &str, body: &str) {
    let response = format!(
        "HTTP/1.1 {status_line}\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
        body.len()
    );
    let _ = stream.write_all(response.as_bytes());
    let _ = stream.flush();
}

#[tauri::command]
fn cancel_google_oauth_listener() {
    if let Ok(mut guard) = active_cancel_slot().lock() {
        if let Some(flag) = guard.take() {
            flag.store(true, Ordering::SeqCst);
        }
    }
}

#[tauri::command]
async fn start_google_oauth_listener(port: u16) -> Result<OAuthCallbackResult, String> {
    // Cancel any previous listener and give it a brief moment to release the port
    if let Ok(mut guard) = active_cancel_slot().lock() {
        if let Some(prev) = guard.take() {
            prev.store(true, Ordering::SeqCst);
        }
    }
    std::thread::sleep(Duration::from_millis(120));

    let v4_listener = TcpListener::bind(("127.0.0.1", port))
        .map_err(|e| format!("Không thể mở cổng {port} cho OAuth callback: {e}"))?;
    v4_listener
        .set_nonblocking(true)
        .map_err(|e| format!("Không thể cấu hình listener cổng {port}: {e}"))?;

    let v6_listener = TcpListener::bind(("::1", port)).ok();
    if let Some(ref l) = v6_listener {
        let _ = l.set_nonblocking(true);
    }

    let cancel_flag = Arc::new(AtomicBool::new(false));
    if let Ok(mut guard) = active_cancel_slot().lock() {
        *guard = Some(cancel_flag.clone());
    }

    let res = tauri::async_runtime::spawn_blocking(move || {
        let deadline = Instant::now() + Duration::from_secs(180);
        let listeners: Vec<TcpListener> = match v6_listener {
            Some(l6) => vec![v4_listener, l6],
            None => vec![v4_listener],
        };

        while Instant::now() < deadline {
            if cancel_flag.load(Ordering::SeqCst) {
                return Err("Phiên đăng nhập Google OAuth đã bị hủy.".to_string());
            }

            for listener in &listeners {
                if let Ok((mut stream, _)) = listener.accept() {
                    let _ = stream.set_read_timeout(Some(Duration::from_secs(5)));
                    let mut buf = [0u8; 4096];
                    let n = stream.read(&mut buf).unwrap_or(0);
                    if n == 0 {
                        continue;
                    }

                    let req = String::from_utf8_lossy(&buf[..n]);
                    let first_line = req.lines().next().unwrap_or("");
                    let path_with_query = first_line.split_whitespace().nth(1).unwrap_or("/");
                    let (path, query) = match path_with_query.split_once('?') {
                        Some((p, q)) => (p, q),
                        None => (path_with_query, ""),
                    };

                    if path != "/auth/google/callback" {
                        write_http_response(
                            &mut stream,
                            "404 Not Found",
                            "<html><body>Not Found</body></html>",
                        );
                        continue;
                    }

                    let parsed = parse_query_params(query);
                    let html = if parsed.error.is_some() {
                        "<!doctype html><html><head><meta charset='utf-8'><title>OAuth Error</title></head><body style='font-family:sans-serif;background:#0d0d12;color:#f1f5f9;display:flex;align-items:center;justify-content:center;height:100vh;margin:0'><div style='text-align:center'><h2>Đăng nhập Google thất bại</h2><p>Vui lòng quay lại ứng dụng GITCORE để xem chi tiết.</p></div></body></html>"
                    } else {
                        "<!doctype html><html><head><meta charset='utf-8'><title>OAuth Success</title></head><body style='font-family:sans-serif;background:#0d0d12;color:#f1f5f9;display:flex;align-items:center;justify-content:center;height:100vh;margin:0'><div style='text-align:center'><h2>Kết nối Google thành công</h2><p>Bạn có thể đóng tab này và quay lại ứng dụng GITCORE.</p></div></body></html>"
                    };

                    write_http_response(&mut stream, "200 OK", html);
                    return Ok(parsed);
                }
            }

            std::thread::sleep(Duration::from_millis(80));
        }

        Err("Quá thời gian chờ đăng nhập Google OAuth (180 giây).".to_string())
    })
    .await
    .map_err(|e| format!("Lỗi tác vụ OAuth listener: {e}"))?;

    if let Ok(mut guard) = active_cancel_slot().lock() {
        *guard = None;
    }

    res
}

#[tauri::command]
fn db_get_setting(db: tauri::State<'_, AppDatabase>, key: String) -> Result<Option<String>, String> {
    db.get_setting(&key)
}

#[tauri::command]
fn db_set_setting(db: tauri::State<'_, AppDatabase>, key: String, value: String) -> Result<(), String> {
    db.set_setting(&key, &value)
}

#[tauri::command]
fn db_remove_setting(db: tauri::State<'_, AppDatabase>, key: String) -> Result<(), String> {
    db.remove_setting(&key)
}

#[tauri::command]
fn db_get_cache(
    db: tauri::State<'_, AppDatabase>,
    namespace: String,
    cache_key: String,
) -> Result<Option<CacheRecord>, String> {
    db.get_cache(&namespace, &cache_key)
}

#[tauri::command]
fn db_get_namespace_cache(
    db: tauri::State<'_, AppDatabase>,
    namespace: String,
) -> Result<Vec<CacheEntry>, String> {
    db.get_namespace_cache(&namespace)
}

#[tauri::command]
fn db_set_cache(
    db: tauri::State<'_, AppDatabase>,
    namespace: String,
    cache_key: String,
    payload: String,
) -> Result<String, String> {
    db.set_cache(&namespace, &cache_key, &payload)
}

#[tauri::command]
fn db_clear_cache(db: tauri::State<'_, AppDatabase>, namespace: Option<String>) -> Result<(), String> {
    db.clear_cache(namespace.as_deref())
}

#[tauri::command]
fn db_clear_all(db: tauri::State<'_, AppDatabase>) -> Result<(), String> {
    db.clear_all()
}

#[tauri::command]
fn db_get_stats(db: tauri::State<'_, AppDatabase>) -> Result<DbStats, String> {
    db.stats()
}

#[tauri::command]
fn save_export_file(
    app: tauri::AppHandle,
    filename: String,
    content: String,
) -> Result<String, String> {
    let sanitized: String = filename
        .chars()
        .map(|c| match c {
            '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|' => '_',
            _ => c,
        })
        .collect();
    let safe_name = if sanitized.trim().is_empty() {
        "export.txt".to_string()
    } else {
        sanitized.trim().to_string()
    };

    let target_dir = app
        .path()
        .download_dir()
        .or_else(|_| app.path().document_dir())
        .or_else(|_| app.path().app_data_dir())
        .map_err(|e| format!("Không tìm thấy thư mục lưu file: {e}"))?;

    std::fs::create_dir_all(&target_dir)
        .map_err(|e| format!("Không thể tạo thư mục đích: {e}"))?;

    let mut target_path = target_dir.join(&safe_name);
    if target_path.exists() {
        let stem = std::path::Path::new(&safe_name)
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or("export");
        let ext = std::path::Path::new(&safe_name)
            .extension()
            .and_then(|s| s.to_str())
            .unwrap_or("");
        for idx in 1..1000 {
            let candidate_name = if ext.is_empty() {
                format!("{stem}_{idx}")
            } else {
                format!("{stem}_{idx}.{ext}")
            };
            let candidate = target_dir.join(candidate_name);
            if !candidate.exists() {
                target_path = candidate;
                break;
            }
        }
    }

    std::fs::write(&target_path, content.as_bytes())
        .map_err(|e| format!("Không thể ghi file: {e}"))?;

    Ok(target_path.to_string_lossy().to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_store::Builder::new().build())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_http::init())
        .invoke_handler(tauri::generate_handler![
            start_google_oauth_listener,
            cancel_google_oauth_listener,
            db_get_setting,
            db_set_setting,
            db_remove_setting,
            db_get_cache,
            db_get_namespace_cache,
            db_set_cache,
            db_clear_cache,
            db_clear_all,
            db_get_stats,
            save_export_file
        ])
        .setup(|app| {
            let data_dir = app.path().app_data_dir()?;
            let database = AppDatabase::open(data_dir.join("gitcore.db"))
                .map_err(|e| std::io::Error::new(std::io::ErrorKind::Other, e))?;
            app.manage(database);

            if cfg!(debug_assertions) {
                app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Info)
                        .build(),
                )?;
            }
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while building tauri application");
}
