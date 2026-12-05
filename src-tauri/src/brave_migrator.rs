use std::collections::{HashMap, HashSet};
use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};

use chrono::Utc;
use rusqlite::{Connection, OpenFlags};
use serde_json::Value;
use tauri::{AppHandle, Emitter, LogicalPosition, LogicalSize, Manager, WebviewBuilder, WebviewUrl};
use url::Url;
use uuid::Uuid;

use crate::models::{
    BraveDiscoveryResult, BraveExtensionInfo, BraveImportProgress, BraveMigrationOptions,
    BraveMigrationReport, BraveProfileInfo, CookieImportResult, PasswordCsvImportResult,
    TabRecord,
};
use crate::state::AppState;
use crate::webview_manager;

const PROFILE_PALETTE: &[&str] = &[
    "#FF9500", "#007AFF", "#34C759", "#AF52DE", "#FF3B30", "#5856D6",
];

fn encode_base64(bytes: &[u8]) -> String {
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(bytes.len().div_ceil(3) * 4);
    for chunk in bytes.chunks(3) {
        let b0 = chunk[0] as usize;
        let b1 = if chunk.len() > 1 { chunk[1] as usize } else { 0 };
        let b2 = if chunk.len() > 2 { chunk[2] as usize } else { 0 };

        out.push(TABLE[b0 >> 2] as char);
        out.push(TABLE[((b0 & 0x03) << 4) | (b1 >> 4)] as char);
        if chunk.len() > 1 {
            out.push(TABLE[((b1 & 0x0F) << 2) | (b2 >> 6)] as char);
        } else {
            out.push('=');
        }
        if chunk.len() > 2 {
            out.push(TABLE[b2 & 0x3F] as char);
        } else {
            out.push('=');
        }
    }
    out
}

fn webkit_us_to_unix(webkit_us: i64) -> i64 {
    if webkit_us <= 0 {
        return Utc::now().timestamp();
    }
    let unix = (webkit_us / 1_000_000) - 11_644_473_600;
    if unix > 0 {
        unix
    } else {
        Utc::now().timestamp()
    }
}

pub fn is_brave_running() -> bool {
    #[cfg(target_os = "windows")]
    unsafe {
        use windows::Win32::Foundation::CloseHandle;
        use windows::Win32::System::Diagnostics::ToolHelp::{
            CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W,
            TH32CS_SNAPPROCESS,
        };

        let Ok(snapshot) = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) else {
            return false;
        };

        let mut entry = PROCESSENTRY32W {
            dwSize: std::mem::size_of::<PROCESSENTRY32W>() as u32,
            ..Default::default()
        };

        let mut found = false;
        if Process32FirstW(snapshot, &mut entry).is_ok() {
            loop {
                let len = entry
                    .szExeFile
                    .iter()
                    .position(|&c| c == 0)
                    .unwrap_or(entry.szExeFile.len());
                let name = String::from_utf16_lossy(&entry.szExeFile[..len]);
                if name.eq_ignore_ascii_case("brave.exe") {
                    found = true;
                    break;
                }
                if Process32NextW(snapshot, &mut entry).is_err() {
                    break;
                }
            }
        }
        let _ = CloseHandle(snapshot);
        return found;
    }
    #[cfg(not(target_os = "windows"))]
    false
}

fn count_bookmarks_in_value(val: &Value) -> usize {
    match val {
        Value::Object(map) => {
            if map.get("type").and_then(Value::as_str) == Some("url") {
                return 1;
            }
            map.get("children")
                .and_then(Value::as_array)
                .map(|arr| arr.iter().map(count_bookmarks_in_value).sum())
                .unwrap_or(0)
        }
        _ => 0,
    }
}

fn count_profile_bookmarks(profile_dir: &Path) -> usize {
    let bm_path = profile_dir.join("Bookmarks");
    let Ok(raw) = fs::read_to_string(bm_path) else {
        return 0;
    };
    let Ok(json) = serde_json::from_str::<Value>(&raw) else {
        return 0;
    };
    let Some(roots) = json.get("roots").and_then(Value::as_object) else {
        return 0;
    };
    roots.values().map(count_bookmarks_in_value).sum()
}

pub fn discover_brave_profiles(custom_user_data_dir: Option<String>) -> BraveDiscoveryResult {
    let mut candidates: Vec<(String, PathBuf)> = Vec::new();
    if let Some(local_app) = std::env::var_os("LOCALAPPDATA").map(PathBuf::from) {
        candidates.push((
            "Brave Stable".to_string(),
            local_app.join("BraveSoftware").join("Brave-Browser").join("User Data"),
        ));
        candidates.push((
            "Brave Beta".to_string(),
            local_app
                .join("BraveSoftware")
                .join("Brave-Browser-Beta")
                .join("User Data"),
        ));
        candidates.push((
            "Brave Nightly".to_string(),
            local_app
                .join("BraveSoftware")
                .join("Brave-Browser-Nightly")
                .join("User Data"),
        ));
    }

    if let Some(custom) = custom_user_data_dir {
        let trimmed = custom.trim();
        if !trimmed.is_empty() {
            candidates.push(("Custom Brave".to_string(), PathBuf::from(trimmed)));
        }
    }

    let mut profiles = Vec::new();
    let mut seen_dirs = HashSet::new();

    for (channel, user_data_dir) in candidates {
        if !user_data_dir.is_dir() {
            continue;
        }
        let canon = user_data_dir.to_string_lossy().to_string();
        if !seen_dirs.insert(canon.clone()) {
            continue;
        }

        let mut profile_entries: Vec<(String, String)> = Vec::new();
        let local_state_path = user_data_dir.join("Local State");
        if let Ok(raw) = fs::read_to_string(&local_state_path) {
            if let Ok(json) = serde_json::from_str::<Value>(&raw) {
                if let Some(cache) = json
                    .get("profile")
                    .and_then(|p| p.get("info_cache"))
                    .and_then(Value::as_object)
                {
                    for (dir_name, meta) in cache {
                        let display = meta
                            .get("name")
                            .and_then(Value::as_str)
                            .unwrap_or(dir_name)
                            .to_string();
                        profile_entries.push((dir_name.clone(), display));
                    }
                }
            }
        }

        if profile_entries.is_empty() && user_data_dir.join("Default").is_dir() {
            profile_entries.push(("Default".to_string(), "Default".to_string()));
        }

        profile_entries.sort_by(|a, b| a.0.cmp(&b.0));

        for (dir_name, display_name) in profile_entries {
            let p_dir = user_data_dir.join(&dir_name);
            if !p_dir.is_dir() {
                continue;
            }
            let bookmark_count = count_profile_bookmarks(&p_dir);
            let history_size_kb = fs::metadata(p_dir.join("History"))
                .map(|m| m.len() / 1024)
                .unwrap_or(0);
            let has_sessions = p_dir.join("Sessions").is_dir();

            profiles.push(BraveProfileInfo {
                channel: channel.clone(),
                user_data_dir: canon.clone(),
                profile_dir_name: dir_name,
                display_name,
                bookmark_count,
                history_size_kb,
                has_sessions,
            });
        }
    }

    BraveDiscoveryResult {
        brave_running: is_brave_running(),
        profiles,
    }
}

fn emit_progress(app: &AppHandle, step: &str, percent: u8, message: &str) {
    let _ = app.emit_to(
        "main",
        "brave-import-progress",
        BraveImportProgress {
            step: step.to_string(),
            percent,
            message: message.to_string(),
        },
    );
}

fn stage_file(src: &Path, dst: &Path) -> bool {
    if !src.is_file() {
        return false;
    }
    if let Some(parent) = dst.parent() {
        let _ = fs::create_dir_all(parent);
    }
    fs::copy(src, dst).is_ok()
}

fn stage_sqlite(src_dir: &Path, stage_dir: &Path, name: &str) -> Option<PathBuf> {
    let main_src = src_dir.join(name);
    let main_dst = stage_dir.join(name);
    if !stage_file(&main_src, &main_dst) {
        return None;
    }
    for suffix in ["-wal", "-shm"] {
        let wal_src = src_dir.join(format!("{name}{suffix}"));
        let wal_dst = stage_dir.join(format!("{name}{suffix}"));
        let _ = stage_file(&wal_src, &wal_dst);
    }
    Some(main_dst)
}

fn copy_dir_recursive(src: &Path, dst: &Path) -> std::io::Result<()> {
    if !src.is_dir() {
        return Ok(());
    }
    fs::create_dir_all(dst)?;
    for entry in fs::read_dir(src)? {
        let entry = entry?;
        let ty = entry.file_type()?;
        let src_path = entry.path();
        let dst_path = dst.join(entry.file_name());
        if ty.is_dir() {
            copy_dir_recursive(&src_path, &dst_path)?;
        } else if ty.is_file() {
            fs::copy(&src_path, &dst_path)?;
        }
    }
    Ok(())
}

// -----------------------------------------------------------------------------
// SNSS Binary Session & Tab Group Parser
// -----------------------------------------------------------------------------

struct SnssParsedData {
    tabs: Vec<(String, String, bool, Option<String>)>, // (url, title, is_pinned, group_key)
    groups: HashMap<String, String>,                   // group_key -> title
}

struct PickleReader<'a> {
    buf: &'a [u8],
    pos: usize,
}

impl<'a> PickleReader<'a> {
    fn new(raw: &'a [u8]) -> Option<Self> {
        if raw.len() < 4 {
            return None;
        }
        let payload_len = u32::from_le_bytes(raw[0..4].try_into().ok()?) as usize;
        let end = 4usize.saturating_add(payload_len).min(raw.len());
        Some(Self {
            buf: &raw[4..end],
            pos: 0,
        })
    }

    fn align4(&mut self) {
        let rem = self.pos % 4;
        if rem != 0 {
            self.pos = (self.pos + (4 - rem)).min(self.buf.len());
        }
    }

    fn read_u32(&mut self) -> Option<u32> {
        if self.pos + 4 > self.buf.len() {
            return None;
        }
        let v = u32::from_le_bytes(self.buf[self.pos..self.pos + 4].try_into().ok()?);
        self.pos += 4;
        Some(v)
    }

    fn read_i32(&mut self) -> Option<i32> {
        self.read_u32().map(|v| v as i32)
    }

    fn read_u64(&mut self) -> Option<u64> {
        if self.pos + 8 > self.buf.len() {
            return None;
        }
        let v = u64::from_le_bytes(self.buf[self.pos..self.pos + 8].try_into().ok()?);
        self.pos += 8;
        Some(v)
    }

    fn read_utf8_string(&mut self) -> Option<String> {
        let len = self.read_u32()? as usize;
        if len > 65_536 || self.pos + len > self.buf.len() {
            return None;
        }
        let s = String::from_utf8_lossy(&self.buf[self.pos..self.pos + len]).to_string();
        self.pos += len;
        self.align4();
        Some(s)
    }

    fn read_utf16_string(&mut self) -> Option<String> {
        let char_len = self.read_u32()? as usize;
        let byte_len = char_len.checked_mul(2)?;
        if byte_len > 131_072 || self.pos + byte_len > self.buf.len() {
            return None;
        }
        let mut units = Vec::with_capacity(char_len);
        for chunk in self.buf[self.pos..self.pos + byte_len].chunks_exact(2) {
            units.push(u16::from_le_bytes([chunk[0], chunk[1]]));
        }
        self.pos += byte_len;
        self.align4();
        Some(String::from_utf16_lossy(&units))
    }
}

fn parse_snss_file(path: &Path) -> SnssParsedData {
    let mut data = Vec::new();
    let Ok(mut file) = fs::File::open(path) else {
        return SnssParsedData {
            tabs: Vec::new(),
            groups: HashMap::new(),
        };
    };
    if file.read_to_end(&mut data).is_err() || data.len() < 8 || &data[0..4] != b"SNSS" {
        return SnssParsedData {
            tabs: Vec::new(),
            groups: HashMap::new(),
        };
    }

    let mut tab_navs: HashMap<i32, (String, String)> = HashMap::new();
    let mut tab_order: Vec<i32> = Vec::new();
    let mut pinned_tabs: HashSet<i32> = HashSet::new();
    let mut tab_groups: HashMap<i32, String> = HashMap::new();
    let mut group_names: HashMap<String, String> = HashMap::new();

    let mut offset = 8usize;
    while offset + 3 <= data.len() {
        let record_len = u16::from_le_bytes([data[offset], data[offset + 1]]) as usize;
        offset += 2;
        if record_len == 0 || offset + record_len > data.len() {
            break;
        }
        let cmd_id = data[offset];
        let payload = &data[offset + 1..offset + record_len];
        offset += record_len;

        match cmd_id {
            // CommandUpdateTabNavigation (1 in Tabs_*, 6 in Session_*)
            1 | 6 => {
                if let Some(mut r) = PickleReader::new(payload) {
                    if let (Some(tab_id), Some(_index), Some(url), Some(title)) = (
                        r.read_i32(),
                        r.read_i32(),
                        r.read_utf8_string(),
                        r.read_utf16_string(),
                    ) {
                        if url.starts_with("http://") || url.starts_with("https://") {
                            if !tab_navs.contains_key(&tab_id) {
                                tab_order.push(tab_id);
                            }
                            tab_navs.insert(tab_id, (url, title));
                        }
                    }
                }
            }
            // CommandSetPinnedState (2 or 12)
            2 | 12 => {
                if payload.len() >= 8 {
                    let tab_id = i32::from_le_bytes([payload[0], payload[1], payload[2], payload[3]]);
                    let pinned = payload[4] != 0;
                    if pinned {
                        pinned_tabs.insert(tab_id);
                    } else {
                        pinned_tabs.remove(&tab_id);
                    }
                }
            }
            // CommandSetTabGroup (25)
            25 => {
                if let Some(mut r) = PickleReader::new(payload) {
                    if let (Some(tab_id), Some(has_group)) = (r.read_i32(), r.read_i32()) {
                        if has_group != 0 {
                            if let (Some(hi), Some(lo)) = (r.read_u64(), r.read_u64()) {
                                let key = format!("{hi:016x}{lo:016x}");
                                tab_groups.insert(tab_id, key);
                            }
                        } else {
                            tab_groups.remove(&tab_id);
                        }
                    }
                }
            }
            // CommandSetTabGroupMetadata2 (27)
            27 => {
                if let Some(mut r) = PickleReader::new(payload) {
                    if let (Some(hi), Some(lo), Some(title)) =
                        (r.read_u64(), r.read_u64(), r.read_utf16_string())
                    {
                        let key = format!("{hi:016x}{lo:016x}");
                        if !title.trim().is_empty() {
                            group_names.insert(key, title);
                        }
                    }
                }
            }
            _ => {}
        }
    }

    let mut tabs = Vec::new();
    let mut seen_urls = HashSet::new();
    for tid in tab_order {
        if let Some((url, title)) = tab_navs.remove(&tid) {
            if seen_urls.insert(url.clone()) {
                let pinned = pinned_tabs.contains(&tid);
                let gkey = tab_groups.get(&tid).cloned();
                tabs.push((url, title, pinned, gkey));
            }
        }
    }

    SnssParsedData {
        tabs,
        groups: group_names,
    }
}

fn find_latest_session_files(profile_dir: &Path) -> Vec<PathBuf> {
    let sessions_dir = profile_dir.join("Sessions");
    let Ok(entries) = fs::read_dir(sessions_dir) else {
        return Vec::new();
    };
    let mut files: Vec<(u64, PathBuf)> = Vec::new();
    for entry in entries.flatten() {
        let p = entry.path();
        if !p.is_file() {
            continue;
        }
        let name = p
            .file_name()
            .and_then(|s| s.to_str())
            .unwrap_or("")
            .to_string();
        if name.starts_with("Tabs_") || name.starts_with("Session_") {
            let mtime = fs::metadata(&p)
                .and_then(|m| m.modified())
                .ok()
                .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
                .map(|d| d.as_secs())
                .unwrap_or(0);
            files.push((mtime, p));
        }
    }
    files.sort_by(|a, b| b.0.cmp(&a.0));
    files.into_iter().take(2).map(|(_, p)| p).collect()
}

fn classify_extension(id: &str, name: &str, version: &str) -> BraveExtensionInfo {
    let lower = name.to_ascii_lowercase();
    if lower.contains("ublock")
        || lower.contains("adguard")
        || lower.contains("adblock")
        || lower.contains("privacy badger")
        || lower.contains("ghostery")
    {
        return BraveExtensionInfo {
            id: id.to_string(),
            name: name.to_string(),
            version: version.to_string(),
            category: "native_adblock".to_string(),
            suggested_userscript_name: None,
            suggested_match: None,
            suggested_code: None,
        };
    }

    if lower.contains("dark reader") {
        return BraveExtensionInfo {
            id: id.to_string(),
            name: name.to_string(),
            version: version.to_string(),
            category: "userscript_ready".to_string(),
            suggested_userscript_name: Some("Kova Universal Dark Mode".to_string()),
            suggested_match: Some("*://*/*".to_string()),
            suggested_code: Some(
                "GM_addStyle(`html { filter: invert(0.92) hue-rotate(180deg); background: #111 !important; }\nimg, video, picture, canvas { filter: invert(1) hue-rotate(180deg) !important; }`);".to_string(),
            ),
        };
    }

    if lower.contains("sponsorblock") || lower.contains("youtube") {
        return BraveExtensionInfo {
            id: id.to_string(),
            name: name.to_string(),
            version: version.to_string(),
            category: "userscript_ready".to_string(),
            suggested_userscript_name: Some("YouTube Clean Cinema Mode".to_string()),
            suggested_match: Some("*://*.youtube.com/*".to_string()),
            suggested_code: Some(
                "GM_addStyle(`ytd-banner-promo-renderer, #masthead-ad, ytd-ad-slot-renderer { display: none !important; }`);".to_string(),
            ),
        };
    }

    BraveExtensionInfo {
        id: id.to_string(),
        name: name.to_string(),
        version: version.to_string(),
        category: "extension".to_string(),
        suggested_userscript_name: Some(format!("{name} (Custom Script)")),
        suggested_match: Some("*://*/*".to_string()),
        suggested_code: Some(format!("// Equivalent tweak for {name}\n")),
    }
}

fn import_bookmark_node(
    db: &crate::database::Database,
    parent_id: Option<&str>,
    node: &Value,
    imported_count: &mut usize,
) -> Result<(), String> {
    let Some(obj) = node.as_object() else {
        return Ok(());
    };
    let node_type = obj.get("type").and_then(Value::as_str).unwrap_or("");
    let title = obj
        .get("name")
        .and_then(Value::as_str)
        .unwrap_or("Untitled")
        .to_string();

    if node_type == "url" {
        if let Some(url) = obj.get("url").and_then(Value::as_str) {
            if (url.starts_with("http://") || url.starts_with("https://"))
                && !db.bookmark_exists(parent_id, url)?
            {
                db.add_bookmark(parent_id, &title, Some(url), None, false)?;
                *imported_count += 1;
            }
        }
    } else if node_type == "folder" || obj.contains_key("children") {
        let folder = db.ensure_bookmark_folder(parent_id, &title)?;
        if let Some(children) = obj.get("children").and_then(Value::as_array) {
            for child in children {
                import_bookmark_node(db, Some(&folder.id), child, imported_count)?;
            }
        }
    }
    Ok(())
}

pub fn run_migration(
    app: &AppHandle,
    state: &AppState,
    opts: BraveMigrationOptions,
) -> Result<BraveMigrationReport, String> {
    let mut report = BraveMigrationReport {
        profiles_migrated: 0,
        bookmarks_imported: 0,
        history_imported: 0,
        favicons_imported: 0,
        tabs_imported: 0,
        tab_groups_imported: 0,
        search_engines_imported: 0,
        autofill_imported: 0,
        zooms_imported: 0,
        site_data_copied: false,
        extensions: Vec::new(),
        warnings: Vec::new(),
    };

    if opts.profile_dir_names.is_empty() {
        return Err("Select at least one Brave profile to migrate.".to_string());
    }

    let user_data_dir = PathBuf::from(&opts.user_data_dir);
    if !user_data_dir.is_dir() {
        return Err(format!("Brave User Data directory not found: {}", opts.user_data_dir));
    }

    let brave_running = is_brave_running();
    let local_state_names: HashMap<String, String> = fs::read_to_string(user_data_dir.join("Local State"))
        .ok()
        .and_then(|raw| serde_json::from_str::<Value>(&raw).ok())
        .and_then(|json| {
            json.get("profile")?
                .get("info_cache")?
                .as_object()
                .map(|obj| {
                    obj.iter()
                        .map(|(k, v)| {
                            let name = v
                                .get("name")
                                .and_then(Value::as_str)
                                .unwrap_or(k)
                                .to_string();
                            (k.clone(), name)
                        })
                        .collect()
                })
        })
        .unwrap_or_default();

    let stage_root = std::env::temp_dir().join(format!("sequoia-brave-{}", Uuid::new_v4()));
    let _ = fs::create_dir_all(&stage_root);

    let total_profiles = opts.profile_dir_names.len();
    for (p_idx, profile_dir_name) in opts.profile_dir_names.iter().enumerate() {
        let src_profile_dir = user_data_dir.join(profile_dir_name);
        if !src_profile_dir.is_dir() {
            report
                .warnings
                .push(format!("Skipped missing profile folder: {profile_dir_name}"));
            continue;
        }

        let display_name = local_state_names
            .get(profile_dir_name)
            .cloned()
            .unwrap_or_else(|| profile_dir_name.clone());

        let target_profile_id = if p_idx == 0 && total_profiles == 1 {
            state
                .active_profile_id
                .lock()
                .map_err(|e| e.to_string())?
                .clone()
        } else {
            let db = state.db.lock().map_err(|e| e.to_string())?;
            let color = PROFILE_PALETTE[p_idx % PROFILE_PALETTE.len()];
            let label = if display_name.eq_ignore_ascii_case("Default")
                || display_name.eq_ignore_ascii_case("Profile 1")
            {
                format!("Brave {display_name}")
            } else {
                display_name.clone()
            };
            db.get_or_create_profile(&label, color, "person")?.id
        };

        let p_stage = stage_root.join(profile_dir_name);
        let _ = fs::create_dir_all(&p_stage);

        emit_progress(
            app,
            "staging",
            10,
            &format!("Creating safe read-only snapshot for {display_name}..."),
        );

        // Layer 1: Bookmarks
        if opts.import_bookmarks {
            emit_progress(app, "bookmarks", 20, "Importing Brave bookmarks hierarchy...");
            let bm_dst = p_stage.join("Bookmarks");
            if stage_file(&src_profile_dir.join("Bookmarks"), &bm_dst) {
                if let Ok(raw) = fs::read_to_string(&bm_dst) {
                    if let Ok(json) = serde_json::from_str::<Value>(&raw) {
                        if let Some(roots) = json.get("roots").and_then(Value::as_object) {
                            let db = state.db.lock().map_err(|e| e.to_string())?;
                            if let Some(bar) = roots.get("bookmark_bar") {
                                if let Some(children) = bar.get("children").and_then(Value::as_array)
                                {
                                    for child in children {
                                        import_bookmark_node(
                                            &db,
                                            Some("favorites"),
                                            child,
                                            &mut report.bookmarks_imported,
                                        )?;
                                    }
                                }
                            }
                            for key in ["other", "synced"] {
                                if let Some(node) = roots.get(key) {
                                    import_bookmark_node(
                                        &db,
                                        None,
                                        node,
                                        &mut report.bookmarks_imported,
                                    )?;
                                }
                            }
                        }
                    }
                }
            }
        }

        // Layer 2: History & Keyword Search Terms
        if opts.import_history {
            emit_progress(app, "history", 35, "Importing browsing history & omnibox ranking...");
            if let Some(hist_path) = stage_sqlite(&src_profile_dir, &p_stage, "History") {
                if let Ok(conn) =
                    Connection::open_with_flags(&hist_path, OpenFlags::SQLITE_OPEN_READ_ONLY)
                {
                    if let Ok(mut stmt) = conn.prepare(
                        "SELECT url, title, visit_count, last_visit_time
                         FROM urls WHERE hidden = 0 ORDER BY last_visit_time DESC LIMIT 15000",
                    ) {
                        let db = state.db.lock().map_err(|e| e.to_string())?;
                        if let Ok(rows) = stmt.query_map([], |row| {
                            Ok((
                                row.get::<_, String>(0)?,
                                row.get::<_, String>(1).unwrap_or_default(),
                                row.get::<_, i64>(2).unwrap_or(1),
                                row.get::<_, i64>(3).unwrap_or(0),
                            ))
                        }) {
                            for row in rows.flatten() {
                                let ts = webkit_us_to_unix(row.3);
                                if db
                                    .upsert_history_entry(
                                        &target_profile_id,
                                        &row.0,
                                        &row.1,
                                        None,
                                        row.2,
                                        ts,
                                    )
                                    .is_ok()
                                {
                                    report.history_imported += 1;
                                }
                            }
                        }
                    }
                }
            }
        }

        // Layer 3: Favicons Cache
        if opts.import_favicons {
            emit_progress(app, "favicons", 50, "Extracting cached website favicons...");
            if let Some(fav_path) = stage_sqlite(&src_profile_dir, &p_stage, "Favicons") {
                if let Ok(conn) =
                    Connection::open_with_flags(&fav_path, OpenFlags::SQLITE_OPEN_READ_ONLY)
                {
                    if let Ok(mut stmt) = conn.prepare(
                        "SELECT m.page_url, b.image_data
                         FROM icon_mapping m
                         JOIN favicon_bitmaps b ON b.icon_id = m.icon_id
                         WHERE length(b.image_data) > 0
                         GROUP BY m.page_url
                         LIMIT 5000",
                    ) {
                        let db = state.db.lock().map_err(|e| e.to_string())?;
                        if let Ok(rows) = stmt.query_map([], |row| {
                            Ok((row.get::<_, String>(0)?, row.get::<_, Vec<u8>>(1)?))
                        }) {
                            for row in rows.flatten() {
                                let data_url =
                                    format!("data:image/png;base64,{}", encode_base64(&row.1));
                                if db.upsert_favicon(&row.0, &data_url).is_ok() {
                                    report.favicons_imported += 1;
                                }
                            }
                        }
                        let _ = db.backfill_favicons();
                    }
                }
            }
        }

        // Layer 4: Open Tabs & Tab Groups (SNSS Binary Parser -> Sleeping Sequoia Tabs)
        if opts.import_sessions {
            emit_progress(
                app,
                "sessions",
                62,
                "Decoding Brave SNSS open tabs & tab groups (sleeping mode)...",
            );
            let session_files = find_latest_session_files(&src_profile_dir);
            let mut imported_urls = HashSet::new();
            let mut group_id_map: HashMap<String, String> = HashMap::new();
            let active_profile_now = state
                .active_profile_id
                .lock()
                .map_err(|e| e.to_string())?
                .clone();

            for s_file in session_files {
                let staged_s = p_stage.join(
                    s_file
                        .file_name()
                        .unwrap_or_else(|| std::ffi::OsStr::new("Session")),
                );
                if !stage_file(&s_file, &staged_s) {
                    continue;
                }
                let parsed = parse_snss_file(&staged_s);
                let db = state.db.lock().map_err(|e| e.to_string())?;

                for (g_key, g_title) in parsed.groups {
                    if !group_id_map.contains_key(&g_key) {
                        if let Ok(group) = db.create_tab_group(&target_profile_id, &g_title, "#FF9500")
                        {
                            group_id_map.insert(g_key, group.id);
                            report.tab_groups_imported += 1;
                        }
                    }
                }

                let mut pos = db.get_tabs(&target_profile_id)?.len() as i64;
                for (url, title, is_pinned, g_key) in parsed.tabs {
                    if !imported_urls.insert(url.clone()) {
                        continue;
                    }
                    let mapped_group = g_key.and_then(|k| group_id_map.get(&k).cloned());
                    let tab = TabRecord {
                        id: Uuid::new_v4().to_string(),
                        group_id: mapped_group,
                        profile_id: target_profile_id.clone(),
                        url: url.clone(),
                        title: if title.is_empty() { url.clone() } else { title },
                        favicon: None,
                        is_pinned,
                        is_private: false,
                        is_muted: false,
                        is_loading: false,
                        can_go_back: false,
                        can_go_forward: false,
                        is_secure: url.starts_with("https://"),
                        theme_color: None,
                        zoom_level: 1.0,
                        position: pos,
                        last_accessed: Utc::now().timestamp(),
                        is_sleeping: true,
                        scroll_y: 0.0,
                        is_playing_audio: false,
                        blocked_count: 0,
                    };
                    pos += 1;
                    if db.upsert_tab(&tab).is_ok() {
                        report.tabs_imported += 1;
                        if target_profile_id == active_profile_now {
                            if let Ok(mut tabs) = state.tabs.lock() {
                                tabs.insert(tab.id.clone(), tab);
                            }
                        }
                    }
                }
            }
        }

        // Layer 5: Custom Search Engines & Autofill (Web Data)
        if opts.import_web_data {
            emit_progress(app, "web_data", 74, "Importing search engines & autofill data...");
            if let Some(wd_path) = stage_sqlite(&src_profile_dir, &p_stage, "Web Data") {
                if let Ok(conn) =
                    Connection::open_with_flags(&wd_path, OpenFlags::SQLITE_OPEN_READ_ONLY)
                {
                    let db = state.db.lock().map_err(|e| e.to_string())?;
                    if let Ok(mut stmt) = conn.prepare(
                        "SELECT keyword, short_name, url FROM keywords WHERE length(keyword) > 0 AND length(url) > 0",
                    ) {
                        if let Ok(rows) = stmt.query_map([], |row| {
                            Ok((
                                row.get::<_, String>(0)?,
                                row.get::<_, String>(1)?,
                                row.get::<_, String>(2)?,
                            ))
                        }) {
                            for row in rows.flatten() {
                                if db.upsert_search_engine(&row.0, &row.1, &row.2).is_ok() {
                                    report.search_engines_imported += 1;
                                }
                            }
                        }
                    }

                    if let Ok(mut stmt) = conn.prepare(
                        "SELECT name, value, count FROM autofill ORDER BY count DESC LIMIT 2000",
                    ) {
                        if let Ok(rows) = stmt.query_map([], |row| {
                            Ok((
                                row.get::<_, String>(0)?,
                                row.get::<_, String>(1)?,
                                row.get::<_, i64>(2).unwrap_or(1),
                            ))
                        }) {
                            for row in rows.flatten() {
                                if db.upsert_autofill(&row.0, &row.1, row.2).is_ok() {
                                    report.autofill_imported += 1;
                                }
                            }
                        }
                    }
                }
            }
        }

        // Layer 6 & 8: Preferences (Per-Host Zooms) + Extensions Scanner
        let prefs_dst = p_stage.join("Preferences");
        if (opts.import_preferences || opts.scan_extensions)
            && stage_file(&src_profile_dir.join("Preferences"), &prefs_dst)
        {
            if let Ok(raw) = fs::read_to_string(&prefs_dst) {
                if let Ok(prefs) = serde_json::from_str::<Value>(&raw) {
                    if opts.import_preferences {
                        emit_progress(app, "preferences", 82, "Importing per-site zoom levels...");
                        if let Some(zooms) = prefs
                            .get("partition")
                            .and_then(|p| p.get("per_host_zoom_levels"))
                            .and_then(Value::as_object)
                        {
                            let db = state.db.lock().map_err(|e| e.to_string())?;
                            for (_partition, hosts_val) in zooms {
                                if let Some(hosts_map) = hosts_val.as_object() {
                                    for (host, val) in hosts_map {
                                        let raw_zoom = val
                                            .get("zoom_level")
                                            .and_then(Value::as_f64)
                                            .or_else(|| val.as_f64());
                                        if let Some(z) = raw_zoom {
                                            let factor = 1.2_f64.powf(z).clamp(0.25, 3.0);
                                            if db.upsert_site_zoom(host, factor).is_ok() {
                                                report.zooms_imported += 1;
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }

                    if opts.scan_extensions {
                        emit_progress(
                            app,
                            "extensions",
                            88,
                            "Scanning Brave extensions for native replacements & userscripts...",
                        );
                        if let Some(ext_map) = prefs
                            .get("extensions")
                            .and_then(|e| e.get("settings"))
                            .and_then(Value::as_object)
                        {
                            for (ext_id, ext_val) in ext_map {
                                let location =
                                    ext_val.get("location").and_then(Value::as_i64).unwrap_or(0);
                                // Skip built-in Chromium component extensions (location 5 or 10)
                                if location == 5 || location == 10 {
                                    continue;
                                }
                                let manifest = ext_val.get("manifest");
                                let name = manifest
                                    .and_then(|m| m.get("name"))
                                    .and_then(Value::as_str)
                                    .unwrap_or(ext_id);
                                if name.starts_with("__MSG_") {
                                    continue;
                                }
                                let version = manifest
                                    .and_then(|m| m.get("version"))
                                    .and_then(Value::as_str)
                                    .unwrap_or("1.0");
                                if !report.extensions.iter().any(|e| e.id == *ext_id) {
                                    report
                                        .extensions
                                        .push(classify_extension(ext_id, name, version));
                                }
                            }
                        }
                    }
                }
            }
        }

        // Layer 7: Deep Site Data Copy (Local Storage & IndexedDB with rollback backup)
        if opts.copy_site_data {
            if brave_running {
                report.warnings.push(
                    "Brave is currently running — skipped Local Storage & IndexedDB copy to avoid locked LevelDB files. Close Brave and re-run if you want site storage copied."
                        .to_string(),
                );
            } else {
                emit_progress(
                    app,
                    "site_data",
                    94,
                    "Deep-copying Local Storage & IndexedDB into Kova profile...",
                );
                if let Ok(profile_dir) =
                    webview_manager::profile_data_dir(&state.app_data_dir, &target_profile_id)
                {
                    let eb_default = profile_dir.join("EBWebView").join("Default");
                    let _ = fs::create_dir_all(&eb_default);

                    for (src_rel, dst_name) in [
                        ("Local Storage", "Local Storage"),
                        ("IndexedDB", "IndexedDB"),
                    ] {
                        let src_folder = src_profile_dir.join(src_rel);
                        let dst_folder = eb_default.join(dst_name);
                        let bak_folder = eb_default.join(format!("{dst_name}.sequoia.bak"));
                        if !src_folder.is_dir() {
                            continue;
                        }
                        if dst_folder.exists() {
                            let _ = fs::remove_dir_all(&bak_folder);
                            let _ = fs::rename(&dst_folder, &bak_folder);
                        }
                        match copy_dir_recursive(&src_folder, &dst_folder) {
                            Ok(()) => {
                                let _ = fs::remove_dir_all(&bak_folder);
                                report.site_data_copied = true;
                            }
                            Err(e) => {
                                let _ = fs::remove_dir_all(&dst_folder);
                                if bak_folder.exists() {
                                    let _ = fs::rename(&bak_folder, &dst_folder);
                                }
                                report.warnings.push(format!(
                                    "Could not copy {src_rel} for {display_name}: {e}"
                                ));
                            }
                        }
                    }
                }
            }
        }

        report.profiles_migrated += 1;
    }

    let _ = fs::remove_dir_all(&stage_root);
    emit_progress(app, "complete", 100, "Brave migration complete!");
    Ok(report)
}

// -----------------------------------------------------------------------------
// Layer 9A: Brave Passwords CSV Importer
// -----------------------------------------------------------------------------

fn parse_csv_records(content: &str) -> Vec<Vec<String>> {
    let mut rows = Vec::new();
    let mut row = Vec::new();
    let mut field = String::new();
    let mut in_quotes = false;
    let mut chars = content.chars().peekable();

    while let Some(c) = chars.next() {
        if in_quotes {
            if c == '"' {
                if chars.peek() == Some(&'"') {
                    field.push('"');
                    chars.next();
                } else {
                    in_quotes = false;
                }
            } else {
                field.push(c);
            }
        } else {
            match c {
                '"' => in_quotes = true,
                ',' => {
                    row.push(std::mem::take(&mut field));
                }
                '\r' => {
                    if chars.peek() == Some(&'\n') {
                        chars.next();
                    }
                    row.push(std::mem::take(&mut field));
                    rows.push(std::mem::take(&mut row));
                }
                '\n' => {
                    row.push(std::mem::take(&mut field));
                    rows.push(std::mem::take(&mut row));
                }
                _ => field.push(c),
            }
        }
    }
    if !field.is_empty() || !row.is_empty() {
        row.push(field);
        rows.push(row);
    }
    rows
}

pub fn import_brave_passwords_csv(
    state: &AppState,
    csv_path: &str,
    delete_after: bool,
) -> Result<PasswordCsvImportResult, String> {
    let path = PathBuf::from(csv_path);
    let content =
        fs::read_to_string(&path).map_err(|e| format!("Failed to read CSV file: {e}"))?;
    let rows = parse_csv_records(&content);
    if rows.is_empty() {
        return Ok(PasswordCsvImportResult {
            imported_count: 0,
            deleted_source_file: false,
        });
    }

    let header: Vec<String> = rows[0].iter().map(|h| h.trim().to_ascii_lowercase()).collect();
    let idx_name = header.iter().position(|h| h == "name").unwrap_or(0);
    let idx_url = header.iter().position(|h| h == "url").unwrap_or(1);
    let idx_user = header.iter().position(|h| h == "username").unwrap_or(2);
    let idx_pass = header.iter().position(|h| h == "password").unwrap_or(3);
    let idx_note = header.iter().position(|h| h == "note");

    let mut imported_count = 0usize;
    {
        let db = state.db.lock().map_err(|e| e.to_string())?;
        for row in rows.iter().skip(1) {
            let url = row.get(idx_url).map(String::as_str).unwrap_or("").trim();
            let username = row.get(idx_user).map(String::as_str).unwrap_or("").trim();
            let password = row.get(idx_pass).map(String::as_str).unwrap_or("");
            if url.is_empty() || password.is_empty() {
                continue;
            }
            let name = row
                .get(idx_name)
                .map(String::as_str)
                .unwrap_or(url)
                .trim();
            let note = idx_note
                .and_then(|i| row.get(i))
                .map(|s| s.trim())
                .filter(|s| !s.is_empty());

            db.upsert_credential(name, url, username, password, note)?;
            imported_count += 1;
        }
    }

    let mut deleted_source_file = false;
    if delete_after {
        if let Ok(meta) = fs::metadata(&path) {
            let zeros = vec![0u8; meta.len().min(4_194_304) as usize];
            let _ = fs::write(&path, zeros);
        }
        if fs::remove_file(&path).is_ok() {
            deleted_source_file = true;
        }
    }

    Ok(PasswordCsvImportResult {
        imported_count,
        deleted_source_file,
    })
}

// -----------------------------------------------------------------------------
// Layer 9B: WebView2 ICoreWebView2CookieManager Importer (JSON / Netscape .txt)
// -----------------------------------------------------------------------------

#[derive(Clone)]
struct ParsedCookie {
    name: String,
    value: String,
    domain: String,
    path: String,
    expires: Option<f64>,
    secure: bool,
    http_only: bool,
}

fn parse_cookies_content(content: &str) -> Result<Vec<ParsedCookie>, String> {
    let trimmed = content.trim();
    if trimmed.starts_with('[') || trimmed.starts_with('{') {
        let val: Value =
            serde_json::from_str(trimmed).map_err(|e| format!("Invalid JSON cookie file: {e}"))?;
        let arr = val
            .as_array()
            .ok_or_else(|| "Cookie JSON must be an array of cookie objects.".to_string())?;
        let mut out = Vec::new();
        for item in arr {
            let Some(name) = item.get("name").and_then(Value::as_str) else {
                continue;
            };
            let Some(value) = item.get("value").and_then(Value::as_str) else {
                continue;
            };
            let Some(domain) = item.get("domain").and_then(Value::as_str) else {
                continue;
            };
            let path = item
                .get("path")
                .and_then(Value::as_str)
                .unwrap_or("/")
                .to_string();
            let expires = item.get("expirationDate").and_then(Value::as_f64);
            let secure = item.get("secure").and_then(Value::as_bool).unwrap_or(false);
            let http_only = item
                .get("httpOnly")
                .and_then(Value::as_bool)
                .unwrap_or(false);
            out.push(ParsedCookie {
                name: name.to_string(),
                value: value.to_string(),
                domain: domain.to_string(),
                path,
                expires,
                secure,
                http_only,
            });
        }
        return Ok(out);
    }

    // Netscape cookies.txt format
    let mut out = Vec::new();
    for line in trimmed.lines() {
        let l = line.trim();
        if l.is_empty() || l.starts_with('#') {
            continue;
        }
        let cols: Vec<&str> = l.split('\t').collect();
        if cols.len() < 7 {
            continue;
        }
        out.push(ParsedCookie {
            domain: cols[0].to_string(),
            path: cols[2].to_string(),
            secure: cols[3].eq_ignore_ascii_case("true"),
            expires: cols[4].parse::<f64>().ok().filter(|&e| e > 0.0),
            name: cols[5].to_string(),
            value: cols[6].to_string(),
            http_only: false,
        });
    }
    Ok(out)
}

pub async fn import_cookies_file(
    app: &AppHandle,
    state: &AppState,
    file_path: &str,
) -> Result<CookieImportResult, String> {
    let content =
        fs::read_to_string(file_path).map_err(|e| format!("Failed to read cookies file: {e}"))?;
    let cookies = parse_cookies_content(&content)?;
    if cookies.is_empty() {
        return Ok(CookieImportResult {
            imported_count: 0,
            skipped_count: 0,
        });
    }

    #[cfg(target_os = "windows")]
    {
        use std::sync::{Arc, Mutex};
        use webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2_2;
        use windows_core::{HSTRING, Interface};

        let existing_child = app
            .webviews()
            .into_iter()
            .find(|(label, _)| label != "main")
            .map(|(_, wv)| wv);

        let mut temp_label: Option<String> = None;
        let target_wv = match existing_child {
            Some(wv) => wv,
            None => {
                let profile_id = state
                    .active_profile_id
                    .lock()
                    .map_err(|e| e.to_string())?
                    .clone();
                let profile_dir =
                    webview_manager::profile_data_dir(&state.app_data_dir, &profile_id)?;
                let window = app
                    .get_window("main")
                    .ok_or_else(|| "Main window not found".to_string())?;
                let label = format!("cookie-importer-{}", Uuid::new_v4());
                let blank_url = Url::parse("about:blank").map_err(|e| e.to_string())?;
                let builder = WebviewBuilder::new(
                    &label,
                    WebviewUrl::External(blank_url),
                )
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

        let result_counts = Arc::new(Mutex::new((0usize, 0usize)));
        let counts_cb = result_counts.clone();
        let (tx, rx) = tokio::sync::oneshot::channel::<Result<(), String>>();
        let tx_cell = Arc::new(Mutex::new(Some(tx)));

        target_wv
            .with_webview(move |platform_wv| {
                let res: Result<(), String> = (|| unsafe {
                    let core = platform_wv
                        .controller()
                        .CoreWebView2()
                        .map_err(|e| e.to_string())?;
                    let core2: ICoreWebView2_2 = core.cast().map_err(|e| e.to_string())?;
                    let mgr = core2.CookieManager().map_err(|e| e.to_string())?;

                    let mut imported = 0usize;
                    let mut skipped = 0usize;
                    for c in cookies {
                        let name = HSTRING::from(&c.name);
                        let value = HSTRING::from(&c.value);
                        let domain = HSTRING::from(&c.domain);
                        let path = HSTRING::from(&c.path);
                        match mgr.CreateCookie(&name, &value, &domain, &path) {
                            Ok(cookie) => {
                                if let Some(exp) = c.expires {
                                    let _ = cookie.SetExpires(exp);
                                }
                                let _ = cookie.SetIsSecure(c.secure);
                                let _ = cookie.SetIsHttpOnly(c.http_only);
                                if mgr.AddOrUpdateCookie(&cookie).is_ok() {
                                    imported += 1;
                                } else {
                                    skipped += 1;
                                }
                            }
                            Err(_) => skipped += 1,
                        }
                    }
                    if let Ok(mut g) = counts_cb.lock() {
                        *g = (imported, skipped);
                    }
                    Ok(())
                })();

                if let Ok(mut guard) = tx_cell.lock() {
                    if let Some(sender) = guard.take() {
                        let _ = sender.send(res);
                    }
                }
            })
            .map_err(|e| e.to_string())?;

        let outcome = rx.await.map_err(|e| e.to_string())?;
        if let Some(lbl) = temp_label {
            if let Some(wv) = app.get_webview(&lbl) {
                let _ = wv.close();
            }
        }
        outcome?;

        let (imported_count, skipped_count) = *result_counts.lock().map_err(|e| e.to_string())?;
        return Ok(CookieImportResult {
            imported_count,
            skipped_count,
        });
    }

    #[cfg(not(target_os = "windows"))]
    {
        let _ = (app, state);
        Err("WebView2 CookieManager import is only supported on Windows".to_string())
    }
}
