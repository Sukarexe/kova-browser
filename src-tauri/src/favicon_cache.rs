use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use base64::engine::general_purpose::STANDARD as BASE64;
use base64::Engine;
use chrono::Utc;
use url::Url;

use crate::db::Database;

const MAX_FAVICON_BYTES: usize = 256 * 1024;
const FAVICON_TTL_SECS: i64 = 14 * 86_400;

pub fn resolve_favicon_cache_dir(app_data_dir: &Path) -> PathBuf {
    let dir = std::env::var_os("LOCALAPPDATA")
        .map(|base| PathBuf::from(base).join("Kova").join("favicons"))
        .unwrap_or_else(|| app_data_dir.join("favicons"));
    let _ = fs::create_dir_all(&dir);
    dir
}

fn fnv1a_hex(input: &str) -> String {
    let mut hash: u64 = 0xcbf29ce484222325;
    for &b in input.as_bytes() {
        hash ^= b as u64;
        hash = hash.wrapping_mul(0x100000001b3);
    }
    format!("{hash:016x}")
}

fn origin_and_candidates(raw: &str) -> Option<(String, Vec<String>)> {
    let parsed = Url::parse(raw.trim()).ok()?;
    if !matches!(parsed.scheme(), "http" | "https") {
        return None;
    }
    let host = parsed.host_str()?;
    let origin = match parsed.port() {
        Some(p) => format!("{}://{host}:{p}", parsed.scheme()),
        None => format!("{}://{host}", parsed.scheme()),
    };
    let clean_host = host.trim_start_matches("www.");
    let candidates = vec![
        format!("https://www.google.com/s2/favicons?domain={clean_host}&sz=128"),
        format!("{origin}/apple-touch-icon.png"),
        format!("{origin}/favicon.ico"),
    ];
    Some((origin, candidates))
}

fn detect_safe_image_mime(bytes: &[u8], header_ct: Option<&str>) -> Option<&'static str> {
    if bytes.is_empty() {
        return None;
    }
    // Check magic bytes first for safety + reject tiny blurry icons
    if bytes.len() >= 24 && bytes[..8] == [0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A] {
        let w = u32::from_be_bytes([bytes[16], bytes[17], bytes[18], bytes[19]]);
        let h = u32::from_be_bytes([bytes[20], bytes[21], bytes[22], bytes[23]]);
        if w < 32 || h < 32 {
            return None;
        }
        return Some("image/png");
    }
    if bytes.len() >= 4 && bytes[..4] == [0x00, 0x00, 0x01, 0x00] {
        // Reject tiny 16x16 ICO blobs so UI uses crisp letter fallback instead of stretched blur
        if bytes.len() < 600 {
            return None;
        }
        return Some("image/x-icon");
    }
    if bytes.len() >= 3 && bytes[..3] == [0xFF, 0xD8, 0xFF] {
        return Some("image/jpeg");
    }
    if bytes.len() >= 12 && &bytes[..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
        return Some("image/webp");
    }
    let ct = header_ct.unwrap_or("").to_ascii_lowercase();
    if ct.contains("image/svg+xml") {
        let head = std::str::from_utf8(&bytes[..bytes.len().min(256)])
            .unwrap_or("")
            .to_ascii_lowercase();
        if head.contains("<svg") {
            return Some("image/svg+xml");
        }
    }
    if ct.contains("image/webp") {
        return Some("image/webp");
    }
    if ct.contains("image/jpeg") {
        return Some("image/jpeg");
    }
    None
}

pub async fn get_or_fetch_favicon_data_uri(
    app_data_dir: &Path,
    db: &Arc<Mutex<Database>>,
    raw_url: &str,
) -> Result<Option<String>, String> {
    let Some((origin, candidates)) = origin_and_candidates(raw_url) else {
        return Ok(None);
    };
    let now = Utc::now().timestamp();

    let cached_hit = db
        .lock()
        .ok()
        .and_then(|d| d.get_favicon_cache_entry(&origin).ok().flatten());
    if let Some((path_str, mime, fetched_at)) = cached_hit {
        if now - fetched_at < FAVICON_TTL_SECS {
            let path = PathBuf::from(&path_str);
            if let Ok(bytes) = fs::read(&path) {
                if !bytes.is_empty() && bytes.len() <= MAX_FAVICON_BYTES {
                    return Ok(Some(format!("data:{mime};base64,{}", BASE64.encode(&bytes))));
                }
            }
        }
    }

    let client = reqwest::Client::builder()
        .user_agent(concat!("Kova/", env!("CARGO_PKG_VERSION")))
        .timeout(Duration::from_secs(6))
        .build()
        .map_err(|e| e.to_string())?;

    for candidate in candidates {
        let resp = match client.get(&candidate).send().await {
            Ok(r) if r.status().is_success() => r,
            _ => continue,
        };
        if resp.content_length().unwrap_or(0) > MAX_FAVICON_BYTES as u64 {
            continue;
        }
        let header_ct = resp
            .headers()
            .get(reqwest::header::CONTENT_TYPE)
            .and_then(|v| v.to_str().ok())
            .map(str::to_string);
        let Ok(bytes) = resp.bytes().await else {
            continue;
        };
        if bytes.is_empty() || bytes.len() > MAX_FAVICON_BYTES {
            continue;
        }
        let Some(mime) = detect_safe_image_mime(&bytes, header_ct.as_deref()) else {
            continue;
        };

        let cache_dir = resolve_favicon_cache_dir(app_data_dir);
        let file_path = cache_dir.join(format!("{}.bin", fnv1a_hex(&origin)));
        if let Err(err) = fs::write(&file_path, &bytes) {
            eprintln!("[Kova][favicon] Failed writing cache file: {err}");
            return Ok(None);
        }

        if let Ok(d) = db.lock() {
            let _ = d.upsert_favicon_cache_entry(
                &origin,
                &file_path.to_string_lossy(),
                mime,
                now,
            );
        }
        return Ok(Some(format!("data:{mime};base64,{}", BASE64.encode(&bytes))));
    }

    Ok(None)
}

pub fn clear_all_cached_favicons(
    app_data_dir: &Path,
    db: &Arc<Mutex<Database>>,
) -> Result<(), String> {
    let dir = resolve_favicon_cache_dir(app_data_dir);
    if dir.is_dir() {
        if let Ok(entries) = fs::read_dir(&dir) {
            for entry in entries.flatten() {
                let _ = fs::remove_file(entry.path());
            }
        }
    }
    let d = db.lock().map_err(|e| e.to_string())?;
    d.clear_favicon_cache()
}
