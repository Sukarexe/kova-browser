use std::fs;
use std::path::{Path, PathBuf};

use chrono::Utc;
use rusqlite::{Connection, OpenFlags};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use uuid::Uuid;

use crate::db::Database;

/// Safe, read-only multi-browser importer for Chrome, Edge, Brave, and Firefox.
/// Reads ONLY Bookmarks and History — never touches credentials, keys, or session files.

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DetectedBrowserProfile {
    pub id: String,
    pub browser: String,
    pub profile_name: String,
    pub path: String,
    pub has_bookmarks: bool,
    pub has_history: bool,
    pub bookmark_count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BrowserImportResult {
    pub browser: String,
    pub bookmarks_imported: usize,
    pub history_imported: usize,
    pub top_sites_imported: usize,
    pub message: String,
}

fn count_chromium_bookmarks(node: &Value) -> usize {
    match node.get("type").and_then(|v| v.as_str()) {
        Some("url") => {
            let url = node.get("url").and_then(|v| v.as_str()).unwrap_or("");
            if url.starts_with("http://") || url.starts_with("https://") {
                1
            } else {
                0
            }
        }
        _ => node
            .get("children")
            .and_then(|v| v.as_array())
            .map(|arr| arr.iter().map(count_chromium_bookmarks).sum())
            .unwrap_or(0),
    }
}

fn collect_chromium_bookmarks(node: &Value, out: &mut Vec<(String, String)>, limit: usize) {
    if out.len() >= limit {
        return;
    }
    match node.get("type").and_then(|v| v.as_str()) {
        Some("url") => {
            let url = node
                .get("url")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .trim();
            if !(url.starts_with("http://") || url.starts_with("https://")) {
                return;
            }
            let title = node
                .get("name")
                .and_then(|v| v.as_str())
                .unwrap_or(url)
                .trim();
            let final_title = if title.is_empty() { url } else { title };
            out.push((final_title.to_string(), url.to_string()));
        }
        _ => {
            if let Some(arr) = node.get("children").and_then(|v| v.as_array()) {
                for child in arr {
                    collect_chromium_bookmarks(child, out, limit);
                    if out.len() >= limit {
                        break;
                    }
                }
            }
        }
    }
}

fn friendly_profile_label(dir_name: &str) -> String {
    if dir_name == "Default" {
        "Default Profile".to_string()
    } else {
        dir_name.to_string()
    }
}

fn discover_chromium_family(
    browser: &str,
    user_data_dir: PathBuf,
    out: &mut Vec<DetectedBrowserProfile>,
) {
    if !user_data_dir.is_dir() {
        return;
    }
    let mut profile_dirs = Vec::new();
    let default_dir = user_data_dir.join("Default");
    if default_dir.is_dir() {
        profile_dirs.push(default_dir);
    }
    if let Ok(entries) = fs::read_dir(&user_data_dir) {
        let mut extras: Vec<PathBuf> = entries
            .flatten()
            .map(|e| e.path())
            .filter(|p| {
                p.is_dir()
                    && p.file_name()
                        .and_then(|n| n.to_str())
                        .map(|n| n.starts_with("Profile "))
                        .unwrap_or(false)
            })
            .collect();
        extras.sort();
        profile_dirs.extend(extras);
    }

    for prof in profile_dirs {
        let dir_name = prof
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("Default");
        let bm_path = prof.join("Bookmarks");
        let hist_path = prof.join("History");
        let has_bookmarks = bm_path.is_file();
        let has_history = hist_path.is_file();
        if !has_bookmarks && !has_history {
            continue;
        }
        let bookmark_count = if has_bookmarks {
            fs::read_to_string(&bm_path)
                .ok()
                .and_then(|s| serde_json::from_str::<Value>(&s).ok())
                .map(|json| {
                    let mut total = 0usize;
                    for key in ["bookmark_bar", "other", "synced"] {
                        if let Some(root) = json.pointer(&format!("/roots/{key}")) {
                            total += count_chromium_bookmarks(root);
                        }
                    }
                    total
                })
                .unwrap_or(0)
        } else {
            0
        };

        out.push(DetectedBrowserProfile {
            id: format!("{}-{dir_name}", browser.to_ascii_lowercase().replace(' ', "-")),
            browser: browser.to_string(),
            profile_name: friendly_profile_label(dir_name),
            path: prof.to_string_lossy().to_string(),
            has_bookmarks,
            has_history,
            bookmark_count,
        });
    }
}

fn copy_to_temp_sqlite(src: &Path) -> Result<PathBuf, String> {
    let tmp = std::env::temp_dir().join(format!("kova_import_{}.sqlite", Uuid::new_v4()));
    fs::copy(src, &tmp).map_err(|e| format!("Failed reading browser database snapshot: {e}"))?;
    Ok(tmp)
}

fn count_firefox_bookmarks(places_path: &Path) -> usize {
    let Ok(tmp) = copy_to_temp_sqlite(places_path) else {
        return 0;
    };
    let count = Connection::open_with_flags(&tmp, OpenFlags::SQLITE_OPEN_READ_ONLY)
        .ok()
        .and_then(|conn| {
            conn.query_row(
                "SELECT COUNT(*) FROM moz_bookmarks b JOIN moz_places p ON b.fk = p.id WHERE b.type = 1 AND (p.url LIKE 'http://%' OR p.url LIKE 'https://%')",
                [],
                |r| r.get::<_, i64>(0),
            )
            .ok()
        })
        .unwrap_or(0) as usize;
    let _ = fs::remove_file(&tmp);
    count
}

fn discover_firefox_profiles(out: &mut Vec<DetectedBrowserProfile>) {
    let Some(appdata) = std::env::var_os("APPDATA").map(PathBuf::from) else {
        return;
    };
    let profiles_dir = appdata.join("Mozilla").join("Firefox").join("Profiles");
    if !profiles_dir.is_dir() {
        return;
    }
    let Ok(entries) = fs::read_dir(&profiles_dir) else {
        return;
    };
    let mut dirs: Vec<PathBuf> = entries
        .flatten()
        .map(|e| e.path())
        .filter(|p| p.is_dir() && p.join("places.sqlite").is_file())
        .collect();
    dirs.sort();

    for prof in dirs {
        let dir_name = prof
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("default");
        let places = prof.join("places.sqlite");
        let bookmark_count = count_firefox_bookmarks(&places);
        out.push(DetectedBrowserProfile {
            id: format!("firefox-{dir_name}"),
            browser: "Firefox".to_string(),
            profile_name: dir_name.to_string(),
            path: prof.to_string_lossy().to_string(),
            has_bookmarks: bookmark_count > 0 || places.is_file(),
            has_history: places.is_file(),
            bookmark_count,
        });
    }
}

pub fn discover_installed_browsers() -> Vec<DetectedBrowserProfile> {
    let mut out = Vec::new();
    if let Some(local) = std::env::var_os("LOCALAPPDATA").map(PathBuf::from) {
        discover_chromium_family(
            "Chrome",
            local.join("Google").join("Chrome").join("User Data"),
            &mut out,
        );
        discover_chromium_family(
            "Edge",
            local.join("Microsoft").join("Edge").join("User Data"),
            &mut out,
        );
        discover_chromium_family(
            "Brave",
            local
                .join("BraveSoftware")
                .join("Brave-Browser")
                .join("User Data"),
            &mut out,
        );
    }
    discover_firefox_profiles(&mut out);
    out
}

fn chromium_webkit_time_to_unix(wk: i64) -> i64 {
    // WebKit timestamps are microseconds since 1601-01-01 UTC
    const EPOCH_DIFF_SECS: i64 = 11_644_473_600;
    if wk <= 0 {
        return Utc::now().timestamp();
    }
    let secs = (wk / 1_000_000) - EPOCH_DIFF_SECS;
    if secs > 0 {
        secs
    } else {
        Utc::now().timestamp()
    }
}

fn firefox_micros_to_unix(us: i64) -> i64 {
    if us <= 0 {
        return Utc::now().timestamp();
    }
    us / 1_000_000
}

pub fn import_browser_data(
    db: &Database,
    profile_path: &str,
    browser: &str,
    import_bookmarks: bool,
    import_history: bool,
) -> Result<BrowserImportResult, String> {
    let prof_dir = PathBuf::from(profile_path.trim());
    if !prof_dir.is_dir() {
        return Err("Selected browser profile folder was not found.".to_string());
    }

    let mut bookmarks_imported = 0usize;
    let mut history_imported = 0usize;
    let is_firefox = browser.eq_ignore_ascii_case("firefox");

    if is_firefox {
        let places = prof_dir.join("places.sqlite");
        if places.is_file() && (import_bookmarks || import_history) {
            let tmp = copy_to_temp_sqlite(&places)?;
            let res = (|| -> Result<(), String> {
                let conn = Connection::open_with_flags(&tmp, OpenFlags::SQLITE_OPEN_READ_ONLY)
                    .map_err(|e| format!("Failed reading Firefox database: {e}"))?;

                if import_bookmarks {
                    if let Ok(mut stmt) = conn.prepare(
                        "SELECT COALESCE(b.title, p.title, p.url), p.url FROM moz_bookmarks b JOIN moz_places p ON b.fk = p.id WHERE b.type = 1 AND (p.url LIKE 'http://%' OR p.url LIKE 'https://%') LIMIT 2000",
                    ) {
                        let rows = stmt
                            .query_map([], |r| {
                                Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?))
                            })
                            .map_err(|e| e.to_string())?;
                        for row in rows.flatten() {
                            if db.insert_imported_bookmark(&row.0, &row.1).unwrap_or(false) {
                                bookmarks_imported += 1;
                            }
                        }
                    }
                }

                if import_history {
                    if let Ok(mut stmt) = conn.prepare(
                        "SELECT url, COALESCE(title, url), visit_count, COALESCE(last_visit_date, 0) FROM moz_places WHERE hidden = 0 AND visit_count > 0 AND (url LIKE 'http://%' OR url LIKE 'https://%') ORDER BY visit_count DESC, last_visit_date DESC LIMIT 500",
                    ) {
                        let rows = stmt
                            .query_map([], |r| {
                                Ok((
                                    r.get::<_, String>(0)?,
                                    r.get::<_, String>(1)?,
                                    r.get::<_, i64>(2)?,
                                    r.get::<_, i64>(3)?,
                                ))
                            })
                            .map_err(|e| e.to_string())?;
                        for (url, title, visits, last_us) in rows.flatten() {
                            let ts = firefox_micros_to_unix(last_us);
                            if db
                                .insert_imported_history(&url, &title, visits.max(1), ts)
                                .unwrap_or(false)
                            {
                                history_imported += 1;
                            }
                        }
                    }
                }
                Ok(())
            })();
            let _ = fs::remove_file(&tmp);
            res?;
        }
    } else {
        if import_bookmarks {
            let bm_path = prof_dir.join("Bookmarks");
            if bm_path.is_file() {
                let raw = fs::read_to_string(&bm_path)
                    .map_err(|e| format!("Failed reading bookmarks file: {e}"))?;
                let json: Value = serde_json::from_str(&raw)
                    .map_err(|e| format!("Invalid bookmarks format: {e}"))?;
                let mut collected = Vec::new();
                for key in ["bookmark_bar", "other", "synced"] {
                    if let Some(root) = json.pointer(&format!("/roots/{key}")) {
                        collect_chromium_bookmarks(root, &mut collected, 2000);
                    }
                }
                for (title, url) in collected {
                    if db.insert_imported_bookmark(&title, &url).unwrap_or(false) {
                        bookmarks_imported += 1;
                    }
                }
            }
        }

        if import_history {
            let hist_path = prof_dir.join("History");
            if hist_path.is_file() {
                let tmp = copy_to_temp_sqlite(&hist_path)?;
                let res = (|| -> Result<(), String> {
                    let conn = Connection::open_with_flags(&tmp, OpenFlags::SQLITE_OPEN_READ_ONLY)
                        .map_err(|e| format!("Failed reading browser history: {e}"))?;
                    if let Ok(mut stmt) = conn.prepare(
                        "SELECT url, COALESCE(title, url), visit_count, last_visit_time FROM urls WHERE hidden = 0 AND (url LIKE 'http://%' OR url LIKE 'https://%') ORDER BY visit_count DESC, last_visit_time DESC LIMIT 500",
                    ) {
                        let rows = stmt
                            .query_map([], |r| {
                                Ok((
                                    r.get::<_, String>(0)?,
                                    r.get::<_, String>(1)?,
                                    r.get::<_, i64>(2)?,
                                    r.get::<_, i64>(3)?,
                                ))
                            })
                            .map_err(|e| e.to_string())?;
                        for (url, title, visits, wk_time) in rows.flatten() {
                            let ts = chromium_webkit_time_to_unix(wk_time);
                            if db
                                .insert_imported_history(&url, &title, visits.max(1), ts)
                                .unwrap_or(false)
                            {
                                history_imported += 1;
                            }
                        }
                    }
                    Ok(())
                })();
                let _ = fs::remove_file(&tmp);
                res?;
            }
        }
    }

    let top_sites_imported = history_imported.min(12);
    let message = format!(
        "Imported {bookmarks_imported} bookmarks & {top_sites_imported} top sites from {browser}"
    );
    Ok(BrowserImportResult {
        browser: browser.to_string(),
        bookmarks_imported,
        history_imported,
        top_sites_imported,
        message,
    })
}
