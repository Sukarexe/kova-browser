use std::fs;
use std::path::{Path, PathBuf};

use rusqlite::Connection;
use serde_json::Value;
use tauri::{AppHandle, LogicalPosition, LogicalSize, Manager, WebviewBuilder, WebviewUrl};
use url::Url;
use uuid::Uuid;

use crate::models::{
    BraveDiscoveryResult, BraveMigrationOptions, BraveMigrationReport, BraveProfileInfo,
    CookieImportResult, PasswordCsvImportResult,
};
use crate::secure_vault;
use crate::state::AppState;
use crate::webview_manager;

pub fn is_brave_running() -> bool {
    #[cfg(target_os = "windows")]
    unsafe {
        use windows::Win32::Foundation::CloseHandle;
        use windows::Win32::System::Diagnostics::ToolHelp::{
            CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W,
            TH32CS_SNAPPROCESS,
        };
        let Ok(snap) = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) else {
            return false;
        };
        let mut entry = PROCESSENTRY32W {
            dwSize: std::mem::size_of::<PROCESSENTRY32W>() as u32,
            ..Default::default()
        };
        let mut found = false;
        if Process32FirstW(snap, &mut entry).is_ok() {
            loop {
                let len = entry
                    .szExeFile
                    .iter()
                    .position(|&c| c == 0)
                    .unwrap_or(entry.szExeFile.len());
                let name = String::from_utf16_lossy(&entry.szExeFile[..len]).to_ascii_lowercase();
                if name == "brave.exe" {
                    found = true;
                    break;
                }
                if Process32NextW(snap, &mut entry).is_err() {
                    break;
                }
            }
        }
        let _ = CloseHandle(snap);
        found
    }
    #[cfg(not(target_os = "windows"))]
    false
}

fn candidate_user_data_dirs() -> Vec<(&'static str, PathBuf)> {
    let mut dirs = Vec::new();
    if let Some(local) = std::env::var_os("LOCALAPPDATA").map(PathBuf::from) {
        let base = local.join("BraveSoftware");
        dirs.push(("Brave Stable", base.join("Brave-Browser").join("User Data")));
        dirs.push(("Brave Beta", base.join("Brave-Browser-Beta").join("User Data")));
        dirs.push((
            "Brave Nightly",
            base.join("Brave-Browser-Nightly").join("User Data"),
        ));
    }
    dirs
}

fn count_bookmarks_json(node: &Value) -> usize {
    match node.get("type").and_then(|v| v.as_str()) {
        Some("url") => 1,
        _ => node
            .get("children")
            .and_then(|v| v.as_array())
            .map(|arr| arr.iter().map(count_bookmarks_json).sum())
            .unwrap_or(0),
    }
}

pub fn discover_brave_profiles(custom_path: Option<String>) -> BraveDiscoveryResult {
    let mut sources: Vec<(String, PathBuf)> = candidate_user_data_dirs()
        .into_iter()
        .map(|(ch, p)| (ch.to_string(), p))
        .collect();
    if let Some(cp) = custom_path.filter(|s| !s.trim().is_empty()) {
        sources.insert(0, ("Custom Folder".to_string(), PathBuf::from(cp.trim())));
    }

    let mut profiles = Vec::new();
    for (channel, user_data_dir) in sources {
        if !user_data_dir.is_dir() {
            continue;
        }
        let mut dir_names = vec!["Default".to_string()];
        if let Ok(entries) = fs::read_dir(&user_data_dir) {
            for e in entries.flatten() {
                let name = e.file_name().to_string_lossy().to_string();
                if name.starts_with("Profile ") && e.path().is_dir() {
                    dir_names.push(name);
                }
            }
        }
        dir_names.sort();
        dir_names.dedup();

        let local_state = fs::read_to_string(user_data_dir.join("Local State"))
            .ok()
            .and_then(|s| serde_json::from_str::<Value>(&s).ok());

        for dir_name in dir_names {
            let prof_dir = user_data_dir.join(&dir_name);
            if !prof_dir.is_dir() {
                continue;
            }
            let display_name = local_state
                .as_ref()
                .and_then(|ls| ls.pointer(&format!("/profile/info_cache/{dir_name}/name")))
                .and_then(|v| v.as_str())
                .unwrap_or(&dir_name)
                .to_string();

            let bookmark_count = fs::read_to_string(prof_dir.join("Bookmarks"))
                .ok()
                .and_then(|s| serde_json::from_str::<Value>(&s).ok())
                .and_then(|val| val.get("roots").cloned())
                .map(|roots| {
                    ["bookmark_bar", "other", "synced"]
                        .iter()
                        .filter_map(|k| roots.get(*k))
                        .map(count_bookmarks_json)
                        .sum()
                })
                .unwrap_or(0);

            let history_size_kb = fs::metadata(prof_dir.join("History"))
                .map(|m| m.len() / 1024)
                .unwrap_or(0);

            profiles.push(BraveProfileInfo {
                channel: channel.clone(),
                user_data_dir: user_data_dir.to_string_lossy().to_string(),
                profile_dir_name: dir_name,
                display_name,
                bookmark_count,
                history_size_kb,
            });
        }
    }

    BraveDiscoveryResult {
        brave_running: is_brave_running(),
        profiles,
    }
}

fn import_bookmark_node(
    db: &crate::db::Database,
    node: &Value,
    parent_id: Option<&str>,
) -> usize {
    let mut imported = 0;
    let node_type = node.get("type").and_then(|v| v.as_str()).unwrap_or("");
    let name = node
        .get("name")
        .and_then(|v| v.as_str())
        .unwrap_or("Bookmark");

    if node_type == "url" {
        if let Some(url) = node.get("url").and_then(|v| v.as_str()) {
            if url.starts_with("http://") || url.starts_with("https://") {
                if db
                    .add_bookmark(parent_id, None, name, Some(url), None, false)
                    .is_ok()
                {
                    imported += 1;
                }
            }
        }
    } else if let Some(children) = node.get("children").and_then(|v| v.as_array()) {
        let folder_id = if name == "Bookmarks bar" || name == "Favorites" {
            Some("favorites".to_string())
        } else {
            db.add_bookmark(parent_id, None, name, None, None, true)
                .ok()
                .map(|b| b.id)
        };
        let child_parent = folder_id.as_deref().or(parent_id);
        for child in children {
            imported += import_bookmark_node(db, child, child_parent);
        }
    }
    imported
}

fn webkit_us_to_unix_sec(webkit_us: i64) -> i64 {
    if webkit_us <= 0 {
        return 0;
    }
    (webkit_us / 1_000_000) - 11_644_473_600
}

pub fn run_migration(
    state: &AppState,
    options: BraveMigrationOptions,
) -> Result<BraveMigrationReport, String> {
    let user_data_dir = PathBuf::from(options.user_data_dir.trim());
    if !user_data_dir.is_dir() {
        return Err("Brave User Data directory does not exist.".to_string());
    }

    let staging = state
        .app_data_dir
        .join("migrator_staging")
        .join(Uuid::new_v4().to_string());
    fs::create_dir_all(&staging).map_err(|e| format!("Failed creating staging dir: {e}"))?;

    let mut report = BraveMigrationReport {
        profiles_migrated: 0,
        bookmarks_imported: 0,
        history_imported: 0,
        warnings: Vec::new(),
    };

    for prof_dir_name in &options.profile_dir_names {
        let src_prof = user_data_dir.join(prof_dir_name);
        if !src_prof.is_dir() {
            report
                .warnings
                .push(format!("Skipped missing profile '{prof_dir_name}'."));
            continue;
        }
        report.profiles_migrated += 1;

        if options.import_bookmarks {
            let bm_src = src_prof.join("Bookmarks");
            if bm_src.is_file() {
                if let Ok(raw) = fs::read_to_string(&bm_src) {
                    if let Ok(json) = serde_json::from_str::<Value>(&raw) {
                        if let Ok(db) = state.db.lock() {
                            for root_key in ["bookmark_bar", "other", "synced"] {
                                if let Some(root_node) = json.pointer(&format!("/roots/{root_key}")) {
                                    report.bookmarks_imported +=
                                        import_bookmark_node(&db, root_node, Some("favorites"));
                                }
                            }
                        }
                    }
                }
            }
        }

        if options.import_history {
            let hist_src = src_prof.join("History");
            if hist_src.is_file() {
                let hist_tmp = staging.join(format!("hist_{}.db", Uuid::new_v4()));
                if fs::copy(&hist_src, &hist_tmp).is_ok() {
                    if let Ok(conn) = Connection::open(&hist_tmp) {
                        if let Ok(mut stmt) = conn.prepare(
                            "SELECT url, title, last_visit_time FROM urls WHERE hidden = 0 ORDER BY last_visit_time DESC LIMIT 2000",
                        ) {
                            if let Ok(rows) = stmt.query_map([], |r| {
                                Ok((
                                    r.get::<_, String>(0)?,
                                    r.get::<_, String>(1)?,
                                    r.get::<_, i64>(2)?,
                                ))
                            }) {
                                if let Ok(db) = state.db.lock() {
                                    for (url, title, webkit_t) in rows.filter_map(Result::ok) {
                                        if url.starts_with("http://") || url.starts_with("https://")
                                        {
                                            let _unix_t = webkit_us_to_unix_sec(webkit_t);
                                            if db.record_visit(&url, &title, None).is_ok() {
                                                report.history_imported += 1;
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                } else {
                    report.warnings.push(
                        "History DB was locked by Brave; close Brave for complete history copy."
                            .to_string(),
                    );
                }
            }
        }
    }

    let _ = fs::remove_dir_all(&staging);
    Ok(report)
}

pub fn import_brave_passwords_csv(
    state: &AppState,
    csv_path: &str,
    delete_after: bool,
) -> Result<PasswordCsvImportResult, String> {
    let path = Path::new(csv_path.trim());
    let contents = fs::read_to_string(path)
        .map_err(|e| format!("Failed reading CSV file '{}': {e}", path.display()))?;

    let mut imported_count = 0usize;
    let db = state.db.lock().map_err(|e| e.to_string())?;
    for (idx, line) in contents.lines().enumerate() {
        let trimmed = line.trim();
        if trimmed.is_empty() || (idx == 0 && trimmed.to_ascii_lowercase().starts_with("name,url"))
        {
            continue;
        }
        let cols: Vec<&str> = trimmed.splitn(5, ',').collect();
        if cols.len() >= 4 {
            let name = cols[0].trim().trim_matches('"');
            let url = cols[1].trim().trim_matches('"');
            let username = cols[2].trim().trim_matches('"');
            let password = cols[3].trim().trim_matches('"');
            let note = cols.get(4).map(|s| s.trim().trim_matches('"'));
            if !url.is_empty() && !password.is_empty() {
                let enc = secure_vault::encrypt_secret(password)?;
                if db
                    .upsert_credential(name, url, username, &enc, note.filter(|s| !s.is_empty()))
                    .is_ok()
                {
                    imported_count += 1;
                }
            }
        }
    }
    drop(db);

    let mut deleted = false;
    if delete_after {
        deleted = fs::remove_file(path).is_ok();
    }

    Ok(PasswordCsvImportResult {
        imported_count,
        deleted_source_file: deleted,
    })
}

pub async fn import_cookies_file(
    app: &AppHandle,
    state: &AppState,
    file_path: &str,
) -> Result<CookieImportResult, String> {
    let raw = fs::read_to_string(file_path.trim())
        .map_err(|e| format!("Failed reading cookies file: {e}"))?;
    let parsed: Vec<Value> =
        serde_json::from_str(&raw).map_err(|e| format!("Expected JSON cookie array: {e}"))?;

    #[cfg(target_os = "windows")]
    {
        use std::sync::{Arc, Mutex};
        use webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2_2;
        use windows_core::{Interface, HSTRING};

        let existing = app
            .webviews()
            .into_iter()
            .find(|(lbl, _)| lbl != "main")
            .map(|(_, wv)| wv);

        let mut temp_label: Option<String> = None;
        let target_wv = match existing {
            Some(wv) => wv,
            None => {
                let profile_dir = webview_manager::profile_data_dir(&state.app_data_dir)?;
                let window = app
                    .get_window("main")
                    .ok_or_else(|| "Main window not found".to_string())?;
                let label = format!("cookie-importer-{}", Uuid::new_v4());
                let blank = Url::parse("about:blank").map_err(|e| e.to_string())?;
                let builder = WebviewBuilder::new(&label, WebviewUrl::External(blank))
                    .data_directory(profile_dir);
                let child = window
                    .add_child(
                        builder,
                        LogicalPosition::new(-100.0, -100.0),
                        LogicalSize::new(1.0, 1.0),
                    )
                    .map_err(|e| e.to_string())?;
                let _ = child.hide();
                temp_label = Some(label);
                child
            }
        };

        let counts = Arc::new(Mutex::new((0usize, 0usize)));
        let counts_cb = counts.clone();
        let (tx, rx) = tokio::sync::oneshot::channel::<Result<(), String>>();
        let tx_slot = Arc::new(Mutex::new(Some(tx)));

        target_wv
            .with_webview(move |pwv| unsafe {
                let res: Result<(), String> = (|| {
                    let core = pwv
                        .controller()
                        .CoreWebView2()
                        .map_err(|e| e.to_string())?;
                    let core2 = core.cast::<ICoreWebView2_2>().map_err(|e| e.to_string())?;
                    let manager = core2.CookieManager().map_err(|e| e.to_string())?;
                    let mut ok = 0usize;
                    let mut skip = 0usize;
                    for item in &parsed {
                        let name = item.get("name").and_then(|v| v.as_str()).unwrap_or("");
                        let value = item.get("value").and_then(|v| v.as_str()).unwrap_or("");
                        let domain = item.get("domain").and_then(|v| v.as_str()).unwrap_or("");
                        let path = item.get("path").and_then(|v| v.as_str()).unwrap_or("/");
                        if name.is_empty() || domain.is_empty() {
                            skip += 1;
                            continue;
                        }
                        if let Ok(cookie) = manager.CreateCookie(
                            &HSTRING::from(name),
                            &HSTRING::from(value),
                            &HSTRING::from(domain),
                            &HSTRING::from(path),
                        ) {
                            if item.get("secure").and_then(|v| v.as_bool()).unwrap_or(false) {
                                let _ = cookie.SetIsSecure(true);
                            }
                            if item
                                .get("httpOnly")
                                .and_then(|v| v.as_bool())
                                .unwrap_or(false)
                            {
                                let _ = cookie.SetIsHttpOnly(true);
                            }
                            if manager.AddOrUpdateCookie(&cookie).is_ok() {
                                ok += 1;
                            } else {
                                skip += 1;
                            }
                        } else {
                            skip += 1;
                        }
                    }
                    if let Ok(mut g) = counts_cb.lock() {
                        *g = (ok, skip);
                    }
                    Ok(())
                })();
                if let Ok(mut g) = tx_slot.lock() {
                    if let Some(s) = g.take() {
                        let _ = s.send(res);
                    }
                }
            })
            .map_err(|e| e.to_string())?;

        let _ = rx.await;
        if let Some(lbl) = temp_label {
            if let Some(wv) = app.get_webview(&lbl) {
                let _ = wv.close();
            }
        }
        let (imported_count, skipped_count) = counts.lock().map(|g| *g).unwrap_or((0, 0));
        return Ok(CookieImportResult {
            imported_count,
            skipped_count,
        });
    }

    #[cfg(not(target_os = "windows"))]
    {
        let _ = (app, state, parsed);
        Err("Cookie manager import is only available on Windows WebView2.".to_string())
    }
}
