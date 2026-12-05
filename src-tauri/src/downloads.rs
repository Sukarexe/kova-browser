use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;

use chrono::Utc;
use tauri::{AppHandle, Emitter, Manager};
use tokio::io::AsyncWriteExt;
use url::Url;
use uuid::Uuid;

use crate::models::DownloadItem;
use crate::state::AppState;

pub fn default_downloads_dir() -> PathBuf {
    let dir = std::env::var_os("USERPROFILE")
        .map(PathBuf::from)
        .map(|p| p.join("Downloads"))
        .unwrap_or_else(|| std::env::current_dir().unwrap_or_else(|_| PathBuf::from(".")));
    let _ = fs::create_dir_all(&dir);
    dir
}

pub fn unique_download_path(dir: &Path, filename: &str) -> PathBuf {
    let sanitized: String = filename
        .chars()
        .map(|c| match c {
            '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*' => '_',
            _ => c,
        })
        .collect();
    let clean_name = if sanitized.trim().is_empty() {
        "download".to_string()
    } else {
        sanitized
    };

    let candidate = dir.join(&clean_name);
    if !candidate.exists() {
        return candidate;
    }

    let stem = Path::new(&clean_name)
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("download");
    let ext = Path::new(&clean_name)
        .extension()
        .and_then(|s| s.to_str())
        .unwrap_or("");

    for idx in 1..1000 {
        let next_name = if ext.is_empty() {
            format!("{stem} ({idx})")
        } else {
            format!("{stem} ({idx}).{ext}")
        };
        let next_path = dir.join(next_name);
        if !next_path.exists() {
            return next_path;
        }
    }

    dir.join(format!("{}_{clean_name}", Uuid::new_v4()))
}

fn filename_from_url(url: &Url) -> String {
    url.path_segments()
        .and_then(|segments| segments.last())
        .filter(|s| !s.is_empty())
        .unwrap_or("download")
        .to_string()
}

pub fn handle_webview_download_requested(app: &AppHandle, url: &Url, destination: &mut PathBuf) {
    let raw_name = destination
        .file_name()
        .and_then(|s| s.to_str())
        .filter(|s| !s.is_empty())
        .map(str::to_string)
        .unwrap_or_else(|| filename_from_url(url));

    let downloads_dir = default_downloads_dir();
    let final_path = unique_download_path(&downloads_dir, &raw_name);
    let final_filename = final_path
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or(&raw_name)
        .to_string();

    *destination = final_path.clone();

    let item = DownloadItem {
        id: Uuid::new_v4().to_string(),
        url: url.to_string(),
        filename: final_filename,
        filepath: final_path.to_string_lossy().to_string(),
        total_bytes: 0,
        received_bytes: 0,
        status: "downloading".to_string(),
        started_at: Utc::now().timestamp(),
    };

    if let Some(state) = app.try_state::<AppState>() {
        if let Ok(db) = state.db.lock() {
            let _ = db.upsert_download(&item);
        }
        if let Ok(mut active) = state.active_downloads.lock() {
            active.insert(url.to_string(), item.clone());
        }
    }

    let _ = app.emit_to("main", "download-updated", &item);
}

pub fn handle_webview_download_finished(
    app: &AppHandle,
    url: &Url,
    path: Option<PathBuf>,
    success: bool,
) {
    let Some(state) = app.try_state::<AppState>() else {
        return;
    };

    let existing = state
        .active_downloads
        .lock()
        .ok()
        .and_then(|mut map| map.remove(&url.to_string()));

    let mut item = existing.unwrap_or_else(|| {
        let resolved_path = path.clone().unwrap_or_default();
        let filename = resolved_path
            .file_name()
            .and_then(|s| s.to_str())
            .map(str::to_string)
            .unwrap_or_else(|| filename_from_url(url));
        DownloadItem {
            id: Uuid::new_v4().to_string(),
            url: url.to_string(),
            filename,
            filepath: resolved_path.to_string_lossy().to_string(),
            total_bytes: 0,
            received_bytes: 0,
            status: "downloading".to_string(),
            started_at: Utc::now().timestamp(),
        }
    });

    if let Some(ref p) = path {
        item.filepath = p.to_string_lossy().to_string();
        if let Ok(meta) = fs::metadata(p) {
            let len = meta.len() as i64;
            item.total_bytes = len;
            item.received_bytes = len;
        }
    }
    item.status = if success {
        "completed".to_string()
    } else {
        "failed".to_string()
    };

    if let Ok(db) = state.db.lock() {
        let _ = db.upsert_download(&item);
    }

    let _ = app.emit_to("main", "download-updated", &item);
}

pub async fn start_http_download(app: AppHandle, url: String) -> Result<DownloadItem, String> {
    let parsed = Url::parse(&url).map_err(|e| format!("Invalid download URL: {e}"))?;
    let downloads_dir = default_downloads_dir();
    let filename = filename_from_url(&parsed);
    let dest_path = unique_download_path(&downloads_dir, &filename);
    let final_filename = dest_path
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or(&filename)
        .to_string();

    let client = reqwest::Client::builder()
        .user_agent("Kova/1.0.1")
        .build()
        .map_err(|e| format!("Failed to create HTTP client: {e}"))?;

    let mut resp = client
        .get(parsed.clone())
        .send()
        .await
        .map_err(|e| format!("Download request failed: {e}"))?;

    if !resp.status().is_success() {
        return Err(format!("Download failed with HTTP {}", resp.status()));
    }

    let total_bytes = resp.content_length().unwrap_or(0) as i64;
    let mut item = DownloadItem {
        id: Uuid::new_v4().to_string(),
        url: url.clone(),
        filename: final_filename,
        filepath: dest_path.to_string_lossy().to_string(),
        total_bytes,
        received_bytes: 0,
        status: "downloading".to_string(),
        started_at: Utc::now().timestamp(),
    };

    if let Some(state) = app.try_state::<AppState>() {
        if let Ok(db) = state.db.lock() {
            let _ = db.upsert_download(&item);
        }
    }
    let _ = app.emit_to("main", "download-updated", &item);

    let mut file = tokio::fs::File::create(&dest_path)
        .await
        .map_err(|e| format!("Failed to create file {}: {e}", dest_path.display()))?;

    let mut last_emitted = 0i64;
    while let Some(chunk) = resp
        .chunk()
        .await
        .map_err(|e| format!("Download stream error: {e}"))?
    {
        file.write_all(&chunk)
            .await
            .map_err(|e| format!("Failed to write chunk: {e}"))?;
        item.received_bytes += chunk.len() as i64;
        if item.received_bytes - last_emitted >= 65_536 {
            last_emitted = item.received_bytes;
            let _ = app.emit_to("main", "download-updated", &item);
        }
    }

    file.flush()
        .await
        .map_err(|e| format!("Failed to flush downloaded file: {e}"))?;

    if item.total_bytes == 0 {
        item.total_bytes = item.received_bytes;
    }
    item.status = "completed".to_string();

    if let Some(state) = app.try_state::<AppState>() {
        if let Ok(db) = state.db.lock() {
            let _ = db.upsert_download(&item);
        }
    }
    let _ = app.emit_to("main", "download-updated", &item);

    Ok(item)
}

pub fn open_download_file(filepath: &str) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        Command::new("cmd")
            .args(["/C", "start", "", filepath])
            .spawn()
            .map_err(|e| format!("Failed to open file: {e}"))?;
        return Ok(());
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = filepath;
        Err("Opening downloaded files is only implemented on Windows".to_string())
    }
}

pub fn show_in_explorer(filepath: &str) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        Command::new("explorer")
            .arg(format!("/select,{filepath}"))
            .spawn()
            .map_err(|e| format!("Failed to open Explorer: {e}"))?;
        return Ok(());
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = filepath;
        Err("Show in Explorer is only implemented on Windows".to_string())
    }
}
