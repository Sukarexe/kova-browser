use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, RwLock};
use std::time::{Duration, Instant};

use base64::engine::general_purpose::STANDARD as BASE64;
use base64::Engine;
use chrono::Utc;
use serde::Deserialize;
#[cfg(not(target_os = "windows"))]
use tauri::webview::{DownloadEvent, NewWindowResponse};
use tauri::{
    webview::{PageLoadEvent, WebviewBuilder},
    AppHandle, Emitter, LogicalPosition, LogicalSize, Manager, WebviewUrl,
};
use url::Url;
use uuid::Uuid;

use crate::db::DbWriteOp;
use crate::extensions;
use crate::kova_shield::{resolve_shield_cache_dir, BlockAction, KovaShield};
#[cfg(target_os = "windows")]
use crate::state::LiveDownloadOp;
use crate::models::{
    DownloadItem, FindInPageResult, PageContextMenuPayload, ScreenshotResult, SearchSkinPrefs,
    ShieldStatsTick, SplitViewState, TabHistoryEntry, TabRecord, TabSleepPayload,
    TabUpdatedPayload, ViewportBounds,
};

#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct TabsStateSyncPayload {
    tabs: Vec<TabRecord>,
    active_tab_id: Option<String>,
}
use crate::state::{AppState, WebViewHotMeta};
use crate::window_win32;

const METADATA_EXTRACT_JS: &str = r#"(() => {
  try {
    const title = (document.title || location.hostname || '').trim();
    let favicon = null;
    const iconEl = document.querySelector('link[rel~="icon"], link[rel="shortcut icon"], link[rel="apple-touch-icon"]');
    if (iconEl && iconEl.href) {
      favicon = iconEl.href;
    } else if (location.origin && location.origin !== 'null') {
      favicon = location.origin + '/favicon.ico';
    }
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    const themeColor = themeMeta && themeMeta.content ? themeMeta.content.trim() : null;
    return JSON.stringify({ title, favicon, themeColor });
  } catch (_) {
    return JSON.stringify({ title: '', favicon: null, themeColor: null });
  }
})();"#;

/// Zero-CPU pure CSS cosmetic engine + lightweight floating selection pill (zero MutationObservers).
const KOVA_COSMETIC_AND_PILL_JS: &str = r#"(() => {
  if (window.__kovaDocumentHooksInstalled) return;
  window.__kovaDocumentHooksInstalled = true;
  if (window.__kovaShieldEnabled === undefined) {
    window.__kovaShieldEnabled = true;
  }

  const BASE_COSMETIC_CSS = `
    [id^="google_ads_iframe"], ins.adsbygoogle, .adsbygoogle, [data-ad-slot],
    iframe[src*="doubleclick.net"], iframe[src*="googlesyndication.com"],
    #onetrust-banner-sdk, #CybotCookiebotDialog, .cc-window {
      display: none !important;
      visibility: hidden !important;
      height: 0 !important;
      min-height: 0 !important;
      margin: 0 !important;
      padding: 0 !important;
      overflow: hidden !important;
    }
  `;

  const YT_COSMETIC_CSS = `
    ytd-ad-slot-renderer, ytd-in-feed-ad-layout-renderer, ytd-promoted-sparkles-web-renderer,
    ytd-promoted-video-renderer, ytd-display-ad-renderer, ytd-banner-promo-renderer,
    ytd-action-companion-ad-renderer, ytd-companion-slot-renderer, ytd-statement-banner-renderer,
    ytd-brand-video-singleton-renderer, #masthead-ad, #player-ads, ytd-merch-shelf-renderer,
    .ytp-ad-overlay-container, .ytp-ad-player-overlay, .ytp-ad-module, .ytp-ad-message-container,
    .ytd-mealbar-promo-renderer,
    ytd-rich-item-renderer:has(ytd-ad-slot-renderer),
    ytd-rich-item-renderer:has(ad-badge-view-model),
    ytd-rich-item-renderer:has(ytd-in-feed-ad-layout-renderer),
    ytd-rich-section-renderer:has(ytd-statement-banner-renderer),
    ytd-rich-section-renderer:has(ytd-brand-video-singleton-renderer),
    ytd-rich-section-renderer:has(ytd-ad-slot-renderer) {
      display: none !important;
      visibility: hidden !important;
      height: 0 !important;
      min-height: 0 !important;
      margin: 0 !important;
      padding: 0 !important;
      overflow: hidden !important;
    }
  `;

  const isYtHost = /(^|\.)youtube\.com$/i.test(location.hostname || '');

  const injectStyle = () => {
    if (window.__kovaShieldEnabled === false) {
      document.getElementById('kova-shield-css')?.remove();
      return;
    }
    const parent = document.head || document.documentElement;
    if (!parent) return;
    let st = document.getElementById('kova-shield-css');
    if (!st) {
      st = document.createElement('style');
      st.id = 'kova-shield-css';
      st.textContent = isYtHost ? (BASE_COSMETIC_CSS + YT_COSMETIC_CSS) : BASE_COSMETIC_CSS;
      parent.appendChild(st);
    }
  };
  injectStyle();
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', injectStyle, { once: true });
  }
})();"#;

const KOVA_YT_FAST_JS: &str = include_str!("scripts/youtube_fast.js");
const KOVA_SEARCH_SKIN_JS: &str = include_str!("scripts/kova_search_skin.js");

/// Tracks the last focused or right-clicked editable element & selection range
/// so context-menu Paste / Cut / Select All work reliably across React, YouTube, Discord & TikTok.
const KOVA_EDIT_TRACKER_JS: &str = r#"(() => {
  if (window.__kovaEditTrackerInstalled) return;
  window.__kovaEditTrackerInstalled = true;
  const isEditableEl = (el) => {
    if (!el || el.nodeType !== 1) return null;
    const found = el.closest('input, textarea, [contenteditable="true"], [contenteditable=""], [role="textbox"]');
    if (!found) return null;
    const tag = found.tagName;
    if (tag === 'INPUT') {
      const t = (found.type || 'text').toLowerCase();
      if (['button','submit','reset','checkbox','radio','file','image','color','range','hidden'].includes(t)) return null;
    }
    return found;
  };
  const capture = (ev) => {
    const ed = isEditableEl(ev.target);
    if (!ed) return;
    window.__kovaLastEditable = ed;
    if (ed.tagName === 'INPUT' || ed.tagName === 'TEXTAREA') {
      try {
        window.__kovaLastSel = {
          start: typeof ed.selectionStart === 'number' ? ed.selectionStart : ed.value.length,
          end: typeof ed.selectionEnd === 'number' ? ed.selectionEnd : ed.value.length,
        };
        window.__kovaLastRange = null;
      } catch (_) {}
    } else {
      try {
        const sel = window.getSelection();
        if (sel && sel.rangeCount > 0) {
          const r = sel.getRangeAt(0);
          if (ed.contains(r.commonAncestorContainer)) {
            window.__kovaLastRange = r.cloneRange();
          }
        }
      } catch (_) {}
    }
  };
  document.addEventListener('contextmenu', capture, true);
  document.addEventListener('focusin', capture, true);
  document.addEventListener('mouseup', capture, true);
  document.addEventListener('keyup', capture, true);
})();"#;

pub fn normalize_windows_download_path(raw: &str) -> String {
    let trimmed = raw.trim();
    if let Some(rest) = trimmed.strip_prefix(r"\\?\UNC\") {
        format!(r"\\{rest}")
    } else if let Some(rest) = trimmed.strip_prefix(r"\\?\") {
        rest.to_string()
    } else {
        trimmed.to_string()
    }
}

pub fn is_oauth_or_popup_url(raw: &str) -> bool {
    let lower = raw.trim().to_ascii_lowercase();
    if lower.is_empty()
        || lower == "about:blank"
        || lower.starts_with("about:blank")
        || lower.starts_with("blob:")
    {
        return true;
    }
    const OAUTH_MARKERS: &[&str] = &[
        "accounts.google.com/gsi/",
        "accounts.google.com/o/oauth2/",
        "accounts.google.com/v3/signin/",
        "accounts.google.com/signin/",
        "login.microsoftonline.com",
        "appleid.apple.com/auth/",
        "discord.com/oauth2/",
        "github.com/login/oauth/",
        "oauth",
        "auth/popup",
    ];
    OAUTH_MARKERS.iter().any(|m| lower.contains(m))
}

fn build_gemini_autofill_js(prompt: &str) -> String {
    let prompt_json = serde_json::to_string(prompt).unwrap_or_else(|_| "\"\"".to_string());
    format!(
        r#"(() => {{
  const prompt = {prompt_json};
  if (!prompt || window.__kovaGeminiPromptSent === prompt) return;
  window.__kovaGeminiPromptSent = prompt;
  let attempts = 0;
  const maxAttempts = 40;
  const tryFill = () => {{
    attempts++;
    const composer = document.querySelector('rich-textarea .ql-editor, div[contenteditable="true"][role="textbox"], .ql-editor');
    if (composer) {{
      try {{
        composer.focus();
        const sel = window.getSelection();
        if (sel) {{
          const r = document.createRange();
          r.selectNodeContents(composer);
          r.collapse(false);
          sel.removeAllRanges();
          sel.addRange(r);
        }}
        let inserted = false;
        try {{ inserted = document.execCommand('insertText', false, prompt); }} catch (_) {{}}
        if (!inserted || !(composer.innerText || '').trim()) {{
          composer.textContent = prompt;
          composer.dispatchEvent(new InputEvent('input', {{ bubbles: true, inputType: 'insertText', data: prompt }}));
        }}
        const sendBtn = document.querySelector('button[aria-label*="Send"], button.send-button, button[mattooltip*="Send"]');
        if (sendBtn) {{
          sendBtn.style.outline = '2px solid #38bdf8';
          sendBtn.style.outlineOffset = '2px';
          setTimeout(() => {{
            try {{ sendBtn.style.outline = ''; sendBtn.style.outlineOffset = ''; }} catch (_) {{}}
          }}, 4500);
        }}
        return;
      }} catch (_) {{}}
    }}
    if (attempts < maxAttempts) setTimeout(tryFill, 250);
  }};
  tryFill();
}})();"#
    )
}

fn build_boot_prefs_js(state: &AppState) -> String {
    let yt = state
        .yt_prefs
        .lock()
        .map(|g| g.clone())
        .unwrap_or_default();
    let skin_enabled = state.search_skin_enabled.load(Ordering::Acquire);
    let finish = state
        .kova_finish
        .lock()
        .map(|g| g.clone())
        .unwrap_or_else(|_| "sky".to_string());
    let skin = SearchSkinPrefs::from_finish(skin_enabled, &finish);
    let yt_json = serde_json::to_string(&yt).unwrap_or_else(|_| "{}".to_string());
    let skin_json = serde_json::to_string(&skin).unwrap_or_else(|_| "{}".to_string());
    format!("window.__KOVA_YT_PREFS={yt_json};window.__KOVA_SEARCH_PREFS={skin_json};")
}

fn is_google_search_source_url(raw: &str) -> bool {
    let Ok(parsed) = Url::parse(raw.trim()) else {
        return false;
    };
    if !matches!(parsed.scheme(), "http" | "https") {
        return false;
    }
    let Some(host) = parsed.host_str() else {
        return false;
    };
    let h = host.to_ascii_lowercase();
    let h = h.strip_prefix("www.").unwrap_or(&h);
    let Some(rest) = h.strip_prefix("google.") else {
        return false;
    };
    let valid_tld = rest == "com"
        || (rest.len() == 5 && rest.starts_with("co.") && rest[3..].bytes().all(|b| b.is_ascii_lowercase()))
        || (rest.len() == 6 && rest.starts_with("com.") && rest[4..].bytes().all(|b| b.is_ascii_lowercase()))
        || ((2..=3).contains(&rest.len()) && rest.bytes().all(|b| b.is_ascii_lowercase()));
    if !valid_tld {
        return false;
    }
    let p = parsed.path();
    (p == "/search" || p.starts_with("/search/")) && !p.starts_with("/sorry")
}

pub fn broadcast_yt_prefs(app: &AppHandle, state: &AppState) {
    let yt = state
        .yt_prefs
        .lock()
        .map(|g| g.clone())
        .unwrap_or_default();
    let Ok(json) = serde_json::to_string(&yt) else {
        return;
    };
    let js = format!("(() => {{ if (window.__kovaApplyYtPrefs) window.__kovaApplyYtPrefs({json}); else window.__KOVA_YT_PREFS = {json}; }})();");
    let warm: Vec<String> = state
        .prewarmed_labels
        .lock()
        .ok()
        .map(|q| q.iter().cloned().collect())
        .unwrap_or_default();
    for (label, webview) in app.webviews() {
        if label == "main" || warm.iter().any(|w| w == &label) {
            continue;
        }
        let _ = webview.eval(&js);
    }
}

pub fn broadcast_search_prefs(app: &AppHandle, state: &AppState) {
    let skin_enabled = state.search_skin_enabled.load(Ordering::Acquire);
    let finish = state
        .kova_finish
        .lock()
        .map(|g| g.clone())
        .unwrap_or_else(|_| "sky".to_string());
    let skin = SearchSkinPrefs::from_finish(skin_enabled, &finish);
    let Ok(json) = serde_json::to_string(&skin) else {
        return;
    };
    let js = format!("(() => {{ if (window.__kovaApplySearchPrefs) window.__kovaApplySearchPrefs({json}); else window.__KOVA_SEARCH_PREFS = {json}; }})();");
    let warm: Vec<String> = state
        .prewarmed_labels
        .lock()
        .ok()
        .map(|q| q.iter().cloned().collect())
        .unwrap_or_default();
    for (label, webview) in app.webviews() {
        if label == "main" || warm.iter().any(|w| w == &label) {
            continue;
        }
        let _ = webview.eval(&js);
    }
}

const PRIVACY_BLUR_ON_JS: &str = r#"(() => {
  try {
    let st = document.getElementById('kova-privacy-blur');
    if (!st) {
      st = document.createElement('style');
      st.id = 'kova-privacy-blur';
      st.textContent = `
        input[type="email"], [data-email], a[href^="mailto:"],
        a[aria-label*="Google Account"], button[aria-label*="Google Account"],
        img[aria-label*="Google Account"], [class*="avatar" i][aria-label*="@"],
        [class*="nameTag" i], [class*="accountDetails" i], [class*="subtext" i][title*="@"] {
          filter: blur(6px) !important;
        }
      `;
      (document.head || document.documentElement).appendChild(st);
    }
  } catch (_) {}
})();"#;

const PRIVACY_BLUR_OFF_JS: &str = r#"(() => {
  try { document.getElementById('kova-privacy-blur')?.remove(); } catch (_) {}
})();"#;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ExtractedMetadata {
    title: String,
    favicon: Option<String>,
    theme_color: Option<String>,
}

fn parse_eval_json<T: serde::de::DeserializeOwned>(raw: &str) -> Option<T> {
    if let Ok(inner) = serde_json::from_str::<String>(raw) {
        if let Ok(parsed) = serde_json::from_str::<T>(&inner) {
            return Some(parsed);
        }
    }
    serde_json::from_str::<T>(raw).ok()
}

pub fn profile_data_dir(app_data_dir: &Path) -> Result<PathBuf, String> {
    let dir = std::env::var_os("LOCALAPPDATA")
        .map(|base| PathBuf::from(base).join("Kova").join("WebView2"))
        .unwrap_or_else(|| app_data_dir.join("profiles").join("default"));
    fs::create_dir_all(&dir).map_err(|e| format!("Failed creating WebView2 data directory: {e}"))?;
    Ok(dir)
}

pub fn resolve_downloads_dir(app: &AppHandle) -> PathBuf {
    let dir = app
        .path()
        .download_dir()
        .ok()
        .or_else(|| {
            std::env::var_os("USERPROFILE").map(|home| PathBuf::from(home).join("Downloads"))
        })
        .unwrap_or_else(|| {
            app.path()
                .app_data_dir()
                .unwrap_or_else(|_| PathBuf::from("."))
                .join("Downloads")
        });
    let _ = fs::create_dir_all(&dir);
    dir
}

pub fn sanitize_download_filename(raw: &str) -> String {
    let candidate = Path::new(raw.trim())
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or(raw.trim());
    let cleaned: String = candidate
        .chars()
        .filter(|&c| {
            !c.is_control()
                && !matches!(c, '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*')
        })
        .collect();
    let trimmed = cleaned.trim().trim_end_matches(['.', ' ']).to_string();
    if trimmed.is_empty() {
        "download.bin".to_string()
    } else {
        trimmed
    }
}

pub fn unique_download_path(dir: &Path, filename: &str) -> PathBuf {
    let initial = dir.join(filename);
    if !initial.exists() {
        return initial;
    }
    let path = Path::new(filename);
    let stem = path
        .file_stem()
        .and_then(|s| s.to_str())
        .filter(|s| !s.is_empty())
        .unwrap_or("download");
    let ext = path.extension().and_then(|e| e.to_str());
    for idx in 1..10000 {
        let candidate_name = match ext {
            Some(e) if !e.is_empty() => format!("{stem} ({idx}).{e}"),
            _ => format!("{stem} ({idx})"),
        };
        let candidate = dir.join(candidate_name);
        if !candidate.exists() {
            return candidate;
        }
    }
    dir.join(format!("{}-{}", Uuid::new_v4(), filename))
}

pub fn cancel_download(app: &AppHandle, state: &AppState, download_id: &str) -> Result<(), String> {
    let mut snapshot_opt: Option<DownloadItem> = None;
    if let Ok(mut active) = state.active_downloads.lock() {
        if let Some(mut item) = active.remove(download_id) {
            item.status = "cancelled".to_string();
            snapshot_opt = Some(item);
        }
    }
    if snapshot_opt.is_none() {
        if let Ok(db) = state.db.lock() {
            if let Ok(Some(mut item)) = db.get_download_by_id(download_id) {
                item.status = "cancelled".to_string();
                snapshot_opt = Some(item);
            }
        }
    }
    if let Some(snapshot) = snapshot_opt {
        if !snapshot.filepath.is_empty() {
            let partial = format!("{}.crdownload", snapshot.filepath);
            let _ = fs::remove_file(&partial);
        }
        if let Ok(db) = state.db.lock() {
            let _ = db.upsert_download(&snapshot);
        }
        let _ = app.emit_to("main", "download-updated", snapshot);
    }
    #[cfg(target_os = "windows")]
    {
        let app_bg = app.clone();
        let id = download_id.to_string();
        let _ = app.run_on_main_thread(move || {
            if let Some(st) = app_bg.try_state::<AppState>() {
                let op_opt = st
                    .live_download_ops
                    .lock()
                    .ok()
                    .and_then(|mut map| map.remove(&id));
                if let Some(op) = op_opt {
                    unsafe {
                        let _ = op.0.Cancel();
                    }
                }
            }
        });
    }
    Ok(())
}

pub fn emit_tab_updated(app: &AppHandle, tab: &TabRecord) {
    let payload = TabUpdatedPayload {
        tab_id: tab.id.clone(),
        url: tab.url.clone(),
        title: tab.title.clone(),
        favicon: tab.favicon.clone(),
        is_loading: tab.is_loading,
        can_go_back: tab.can_go_back,
        can_go_forward: tab.can_go_forward,
        is_secure: tab.is_secure,
        theme_color: tab.theme_color.clone(),
        is_sleeping: tab.is_sleeping,
        is_playing_audio: tab.is_playing_audio,
        blocked_count: tab.blocked_count,
        zoom_level: tab.zoom_level,
    };
    let _ = app.emit_to("main", "tab-updated", payload);
}

pub fn invalidate_webview_geometry_cache(state: &AppState, wv_label: &str) {
    if let Ok(mut bc) = state.webview_bounds_cache.lock() {
        bc.remove(wv_label);
    }
    if let Ok(mut vc) = state.webview_visibility_cache.lock() {
        vc.remove(wv_label);
    }
}

pub fn open_url_in_new_tab_with_id(app: &AppHandle, target_url: &str) -> Option<String> {
    let clean_url = target_url.trim().to_string();
    if clean_url.is_empty() || is_internal_or_error_url(&clean_url) {
        return None;
    }
    let state = app.try_state::<AppState>()?;

    let ws = state
        .active_workspace_id
        .lock()
        .ok()
        .map(|g| g.clone())
        .unwrap_or_else(|| "main".to_string());

    let tab_id = Uuid::new_v4().to_string();
    let now = Utc::now().timestamp();
    let bounds = state.viewport.lock().map(|g| *g).unwrap_or_default();
    let position = state
        .tabs
        .lock()
        .ok()
        .map(|tabs| {
            tabs.values()
                .filter(|t| t.workspace_id == ws)
                .map(|t| t.position)
                .max()
                .unwrap_or(-1)
                + 1
        })
        .unwrap_or(0);

    let title = Url::parse(&clean_url)
        .ok()
        .and_then(|u| u.host_str().map(|h| h.trim_start_matches("www.").to_string()))
        .filter(|h| !h.is_empty())
        .unwrap_or_else(|| clean_url.clone());

    let tab = TabRecord {
        id: tab_id.clone(),
        workspace_id: ws.clone(),
        group_id: None,
        url: clean_url.clone(),
        title,
        favicon: None,
        is_pinned: false,
        is_private: false,
        is_muted: false,
        is_loading: true,
        can_go_back: false,
        can_go_forward: false,
        is_secure: clean_url.starts_with("https://"),
        theme_color: None,
        zoom_level: 1.0,
        position,
        last_accessed: now,
        is_sleeping: false,
        is_playing_audio: false,
        blocked_count: 0,
    };

    if let Ok(mut tabs) = state.tabs.lock() {
        tabs.insert(tab_id.clone(), tab.clone());
    }
    if let Ok(mut la) = state.tab_last_active.lock() {
        la.insert(tab_id.clone(), Instant::now());
    }
    if let Ok(mut active) = state.active_tab_id.lock() {
        *active = Some(tab_id.clone());
    }
    state.set_overlay_active(false);
    state.enqueue_db_write(DbWriteOp::UpsertTab(tab));

    if let Err(err) =
        spawn_or_claim_tab_webview(app, &state, &tab_id, &clean_url, &bounds, false)
    {
        eprintln!("[kova-newwindow] Failed opening tab for '{clean_url}': {err}");
    }
    if let Some(lbl) = state
        .tab_webview_labels
        .lock()
        .ok()
        .and_then(|m| m.get(&tab_id).cloned())
    {
        invalidate_webview_geometry_cache(&state, &lbl);
    }
    apply_safe_viewport_bounds(app, &state, &bounds, true);

    let ws_tabs_opt = if let Ok(tabs_map) = state.tabs.lock() {
        let mut ws_tabs: Vec<TabRecord> = tabs_map
            .values()
            .filter(|t| t.workspace_id == ws)
            .cloned()
            .collect();
        ws_tabs.sort_by(|a, b| {
            b.is_pinned
                .cmp(&a.is_pinned)
                .then_with(|| a.position.cmp(&b.position))
        });
        Some(ws_tabs)
    } else {
        None
    };
    if let Some(ws_tabs) = ws_tabs_opt {
        let _ = app.emit_to(
            "main",
            "tabs-state-sync",
            TabsStateSyncPayload {
                tabs: ws_tabs,
                active_tab_id: Some(tab_id.clone()),
            },
        );
    }
    Some(tab_id)
}

pub fn open_url_in_new_tab_immediate(app: &AppHandle, target_url: &str) {
    let _ = open_url_in_new_tab_with_id(app, target_url);
}

fn resolve_tab_id_for_wv(state: &AppState, wv_label: &str) -> Option<String> {
    state
        .webview_label_to_tab
        .lock()
        .ok()
        .and_then(|map| map.get(wv_label).cloned())
}

pub fn get_tab_webview(
    app: &AppHandle,
    state: &AppState,
    tab_id: &str,
) -> Option<tauri::Webview> {
    let label = state
        .tab_webview_labels
        .lock()
        .ok()
        .and_then(|map| map.get(tab_id).cloned())?;
    app.get_webview(&label)
}

fn update_tab_history(state: &AppState, tab_id: &str, url: &str, title: &str) -> (bool, bool) {
    let Ok(mut history_map) = state.tab_history.lock() else {
        return (false, false);
    };
    let (entries, cursor) = history_map
        .entry(tab_id.to_string())
        .or_insert_with(|| (Vec::new(), 0));

    if entries.is_empty() {
        entries.push(TabHistoryEntry {
            url: url.to_string(),
            title: title.to_string(),
        });
        *cursor = 0;
    } else if entries[*cursor].url == url {
        if !title.is_empty() {
            entries[*cursor].title = title.to_string();
        }
    } else if *cursor > 0 && entries[*cursor - 1].url == url {
        *cursor -= 1;
    } else if *cursor + 1 < entries.len() && entries[*cursor + 1].url == url {
        *cursor += 1;
    } else {
        entries.truncate(*cursor + 1);
        entries.push(TabHistoryEntry {
            url: url.to_string(),
            title: title.to_string(),
        });
        *cursor = entries.len() - 1;
    }

    (*cursor > 0, *cursor + 1 < entries.len())
}

fn is_internal_or_error_url(url: &str) -> bool {
    let lower = url.trim().to_ascii_lowercase();
    lower.is_empty()
        || lower.starts_with("chrome-error://")
        || lower.starts_with("about:")
        || lower.starts_with("data:")
        || lower.starts_with("edge://")
        || lower.starts_with("kova://")
        || lower.starts_with("sequoia://")
        || lower.contains("chromewebdata")
}

fn get_or_create_hot_meta(state: &AppState, wv_label: &str) -> WebViewHotMeta {
    if let Ok(map) = state.webview_hot_meta.read() {
        if let Some(m) = map.get(wv_label) {
            return m.clone();
        }
    }
    if let Ok(mut map) = state.webview_hot_meta.write() {
        return map
            .entry(wv_label.to_string())
            .or_insert_with(|| {
                Arc::new(RwLock::new((
                    String::new(),
                    String::new(),
                    Arc::new(AtomicU64::new(0)),
                )))
            })
            .clone();
    }
    Arc::new(RwLock::new((
        String::new(),
        String::new(),
        Arc::new(AtomicU64::new(0)),
    )))
}

fn update_hot_meta_for_tab(state: &AppState, wv_label: &str, tab_id: &str, page_url: &str) {
    let counter = state.tab_counter(tab_id);
    let slot = get_or_create_hot_meta(state, wv_label);
    if let Ok(mut g) = slot.write() {
        g.0.clear();
        g.0.push_str(tab_id);
        g.1.clear();
        g.1.push_str(page_url);
        g.2 = counter;
    };
}

fn record_last_requested_url(state: &AppState, tab_id: &str, url: &str) {
    if !(url.starts_with("http://") || url.starts_with("https://")) || is_internal_or_error_url(url)
    {
        return;
    }
    if let Ok(mut map) = state.last_requested_url.lock() {
        map.insert(tab_id.to_string(), url.to_string());
    }
    if let Some(lbl) = state
        .tab_webview_labels
        .lock()
        .ok()
        .and_then(|m| m.get(tab_id).cloned())
    {
        update_hot_meta_for_tab(state, &lbl, tab_id, url);
    }
}

fn get_last_requested_url(state: &AppState, tab_id: &str) -> Option<String> {
    if let Ok(map) = state.last_requested_url.lock() {
        if let Some(url) = map.get(tab_id) {
            if !is_internal_or_error_url(url)
                && (url.starts_with("http://") || url.starts_with("https://"))
            {
                return Some(url.clone());
            }
        }
    }
    state.tabs.lock().ok().and_then(|tabs| {
        tabs.get(tab_id).and_then(|t| {
            if !is_internal_or_error_url(&t.url)
                && (t.url.starts_with("http://") || t.url.starts_with("https://"))
            {
                Some(t.url.clone())
            } else {
                None
            }
        })
    })
}

fn escape_html(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    for ch in input.chars() {
        match ch {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            '\'' => out.push_str("&#39;"),
            _ => out.push(ch),
        }
    }
    out
}

#[cfg(target_os = "windows")]
fn is_genuine_network_error(
    status: webview2_com::Microsoft::Web::WebView2::Win32::COREWEBVIEW2_WEB_ERROR_STATUS,
) -> bool {
    use webview2_com::Microsoft::Web::WebView2::Win32::*;
    if status == COREWEBVIEW2_WEB_ERROR_STATUS_UNKNOWN
        || status == COREWEBVIEW2_WEB_ERROR_STATUS_OPERATION_CANCELED
    {
        return false;
    }
    matches!(
        status,
        COREWEBVIEW2_WEB_ERROR_STATUS_HOST_NAME_NOT_RESOLVED
            | COREWEBVIEW2_WEB_ERROR_STATUS_CANNOT_CONNECT
            | COREWEBVIEW2_WEB_ERROR_STATUS_CONNECTION_ABORTED
            | COREWEBVIEW2_WEB_ERROR_STATUS_CONNECTION_RESET
            | COREWEBVIEW2_WEB_ERROR_STATUS_DISCONNECTED
            | COREWEBVIEW2_WEB_ERROR_STATUS_TIMEOUT
            | COREWEBVIEW2_WEB_ERROR_STATUS_SERVER_UNREACHABLE
            | COREWEBVIEW2_WEB_ERROR_STATUS_CERTIFICATE_COMMON_NAME_IS_INCORRECT
            | COREWEBVIEW2_WEB_ERROR_STATUS_CERTIFICATE_EXPIRED
            | COREWEBVIEW2_WEB_ERROR_STATUS_CLIENT_CERTIFICATE_CONTAINS_ERRORS
            | COREWEBVIEW2_WEB_ERROR_STATUS_CERTIFICATE_REVOKED
            | COREWEBVIEW2_WEB_ERROR_STATUS_CERTIFICATE_IS_INVALID
    )
}

#[cfg(target_os = "windows")]
fn match_browser_shortcut(vk: u32, ctrl: bool, shift: bool, alt: bool) -> Option<&'static str> {
    if vk == 0x7A && !ctrl && !alt {
        return Some("toggle-fullscreen"); // F11
    }
    if vk == 0x74 && !ctrl && !alt {
        return Some("reload-tab"); // F5
    }
    if vk == 0x7B || (ctrl && shift && vk == 0x49) {
        return Some("open-devtools"); // F12 / Ctrl+Shift+I
    }
    if alt && !ctrl && vk == 0x44 {
        return Some("focus-omnibox"); // Alt+D
    }
    if alt && !ctrl && vk == 0x25 {
        return Some("go-back"); // Alt+Left
    }
    if alt && !ctrl && vk == 0x27 {
        return Some("go-forward"); // Alt+Right
    }
    if !ctrl {
        return None;
    }

    if vk == 0x09 {
        return Some(if shift { "prev-tab" } else { "next-tab" });
    }
    if !shift && !alt && (0x31..=0x39).contains(&vk) {
        return Some(match vk {
            0x31 => "tab-1",
            0x32 => "tab-2",
            0x33 => "tab-3",
            0x34 => "tab-4",
            0x35 => "tab-5",
            0x36 => "tab-6",
            0x37 => "tab-7",
            0x38 => "tab-8",
            _ => "tab-9",
        });
    }

    match (shift, vk) {
        (true, 0x54) => Some("reopen-closed-tab"), // Ctrl+Shift+T
        (true, 0x4E) => Some("new-private-tab"),   // Ctrl+Shift+N
        (true, 0x4C) => Some("toggle-sidebar"),    // Ctrl+Shift+L
        (true, 0x52) => Some("toggle-reader"),     // Ctrl+Shift+R
        (true, 0x53) => Some("toggle-split-view"), // Ctrl+Shift+S
        (true, 0x42) => Some("toggle-bookmarks-bar"), // Ctrl+Shift+B
        (false, 0x4B) => Some("open-command-palette"), // Ctrl+K
        (false, 0x54) => Some("new-tab"),          // Ctrl+T
        (false, 0x57) => Some("close-tab"),        // Ctrl+W
        (false, 0x4C) => Some("focus-omnibox"),    // Ctrl+L
        (false, 0x52) => Some("reload-tab"),       // Ctrl+R
        (false, 0x46) => Some("toggle-find"),      // Ctrl+F
        (false, 0x44) => Some("bookmark-page"),    // Ctrl+D
        (false, 0x4A) => Some("toggle-downloads"), // Ctrl+J
        (false, 0x53) => Some("save-page"),        // Ctrl+S
        (false, 0x50) => Some("print-page"),       // Ctrl+P
        (false, 0x55) => Some("view-source"),      // Ctrl+U
        (false, 0xBC) => Some("open-settings"),    // Ctrl+,
        (_, 0xBB) | (_, 0x6B) => Some("zoom-in"),
        (_, 0xBD) | (_, 0x6D) => Some("zoom-out"),
        (false, 0x30) | (false, 0x60) => Some("zoom-reset"),
        _ => None,
    }
}

#[cfg(target_os = "windows")]
unsafe fn add_extension_to_core(
    app: &AppHandle,
    core: &webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2,
    ext_id: String,
    ext_path: String,
) {
    use webview2_com::Microsoft::Web::WebView2::Win32::{ICoreWebView2Profile7, ICoreWebView2_13};
    use webview2_com::{take_pwstr, ProfileAddBrowserExtensionCompletedHandler};
    use windows_core::{Interface, HSTRING, PWSTR};

    let Ok(core13) = core.cast::<ICoreWebView2_13>() else {
        return;
    };
    let Ok(profile) = core13.Profile() else {
        return;
    };
    let Ok(profile7) = profile.cast::<ICoreWebView2Profile7>() else {
        return;
    };

    let app_cb = app.clone();
    let _ = profile7.AddBrowserExtension(
        &HSTRING::from(ext_path),
        &ProfileAddBrowserExtensionCompletedHandler::create(Box::new(move |hr, ext_opt| {
            if hr.is_ok() {
                if let Some(ext) = ext_opt {
                    let mut id_pwstr = PWSTR::null();
                    if ext.Id(&mut id_pwstr).is_ok() {
                        let wv_ext_id = take_pwstr(id_pwstr);
                        if !wv_ext_id.is_empty() {
                            if let Some(state) = app_cb.try_state::<AppState>() {
                                if let Ok(db) = state.db.lock() {
                                    let _ = db.set_extension_webview_id(&ext_id, &wv_ext_id);
                                }
                            }
                        }
                    }
                }
            }
            Ok(())
        })),
    );
}

#[cfg(target_os = "windows")]
fn attach_native_webview2_hooks(
    app: &AppHandle,
    child: &tauri::Webview,
    wv_label: &str,
    initial_url: Option<String>,
    is_prewarmed: bool,
) {
    use webview2_com::Microsoft::Web::WebView2::Win32::{
        ICoreWebView2Controller2, ICoreWebView2_11, ICoreWebView2_2, ICoreWebView2_4,
        ICoreWebView2_8, COREWEBVIEW2_COLOR, COREWEBVIEW2_CONTEXT_MENU_TARGET_KIND,
        COREWEBVIEW2_CONTEXT_MENU_TARGET_KIND_AUDIO, COREWEBVIEW2_CONTEXT_MENU_TARGET_KIND_IMAGE,
        COREWEBVIEW2_CONTEXT_MENU_TARGET_KIND_SELECTED_TEXT,
        COREWEBVIEW2_CONTEXT_MENU_TARGET_KIND_VIDEO, COREWEBVIEW2_DOWNLOAD_STATE_COMPLETED,
        COREWEBVIEW2_DOWNLOAD_STATE_INTERRUPTED, COREWEBVIEW2_DOWNLOAD_STATE_IN_PROGRESS,
        COREWEBVIEW2_KEY_EVENT_KIND, COREWEBVIEW2_KEY_EVENT_KIND_KEY_DOWN,
        COREWEBVIEW2_KEY_EVENT_KIND_SYSTEM_KEY_DOWN, COREWEBVIEW2_PROCESS_FAILED_KIND,
        COREWEBVIEW2_PROCESS_FAILED_KIND_BROWSER_PROCESS_EXITED,
        COREWEBVIEW2_PROCESS_FAILED_KIND_FRAME_RENDER_PROCESS_EXITED,
        COREWEBVIEW2_PROCESS_FAILED_KIND_GPU_PROCESS_EXITED,
        COREWEBVIEW2_PROCESS_FAILED_KIND_RENDER_PROCESS_EXITED, COREWEBVIEW2_WEB_ERROR_STATUS,
        COREWEBVIEW2_WEB_RESOURCE_CONTEXT, COREWEBVIEW2_WEB_RESOURCE_CONTEXT_FETCH,
        COREWEBVIEW2_WEB_RESOURCE_CONTEXT_IMAGE, COREWEBVIEW2_WEB_RESOURCE_CONTEXT_MEDIA,
        COREWEBVIEW2_WEB_RESOURCE_CONTEXT_OTHER, COREWEBVIEW2_WEB_RESOURCE_CONTEXT_PING,
        COREWEBVIEW2_WEB_RESOURCE_CONTEXT_SCRIPT,
        COREWEBVIEW2_WEB_RESOURCE_CONTEXT_XML_HTTP_REQUEST,
    };
    use webview2_com::{
        take_pwstr, AcceleratorKeyPressedEventHandler, BytesReceivedChangedEventHandler,
        ContainsFullScreenElementChangedEventHandler, ContextMenuRequestedEventHandler,
        DOMContentLoadedEventHandler, DocumentTitleChangedEventHandler,
        DownloadStartingEventHandler, HistoryChangedEventHandler,
        IsDocumentPlayingAudioChangedEventHandler, NavigationCompletedEventHandler,
        NavigationStartingEventHandler, NewWindowRequestedEventHandler, ProcessFailedEventHandler,
        SourceChangedEventHandler, StateChangedEventHandler, WebMessageReceivedEventHandler,
        WebResourceRequestedEventHandler,
    };
    use windows::Win32::Foundation::POINT;
    use windows::Win32::UI::Input::KeyboardAndMouse::{
        GetKeyState, VK_CONTROL, VK_MENU, VK_SHIFT,
    };
    use windows::Win32::UI::Shell::SHCreateMemStream;
    use windows_core::{w, Interface, BOOL, HSTRING, PWSTR};

    let app_for_com = app.clone();
    let wv_label_for_com = wv_label.to_string();

    let _ = child.with_webview(move |platform_webview| {
        let controller = platform_webview.controller();
        let env = platform_webview.environment();
        let mut stored_tokens: Vec<i64> = Vec::new();

        // Seamless dark Obsidian #101114 default background (prevents white flash before CSS paints)
        if let Ok(ctrl2) = controller.cast::<ICoreWebView2Controller2>() {
            unsafe {
                let _ = ctrl2.SetDefaultBackgroundColor(COREWEBVIEW2_COLOR {
                    A: 255,
                    R: 16,
                    G: 17,
                    B: 20,
                });
            }
        }

        if let Ok(core) = unsafe { controller.CoreWebView2() } {
            let boot_prefs_js = app_for_com
                .try_state::<AppState>()
                .map(|s| build_boot_prefs_js(&s))
                .unwrap_or_default();
            if let Some(state) = app_for_com.try_state::<AppState>() {
                if let Ok(exts) = state.cached_extensions.read() {
                    for ext in exts.iter() {
                        if ext.enabled {
                            unsafe {
                                add_extension_to_core(
                                    &app_for_com,
                                    &core,
                                    ext.id.clone(),
                                    ext.path.clone(),
                                );
                            }
                        }
                    }
                }
            }

            unsafe {
                if !boot_prefs_js.is_empty() {
                    let _ = core.AddScriptToExecuteOnDocumentCreated(
                        &HSTRING::from(boot_prefs_js),
                        None,
                    );
                }
                let _ = core.AddScriptToExecuteOnDocumentCreated(
                    &HSTRING::from(KOVA_COSMETIC_AND_PILL_JS),
                    None,
                );
                let _ = core.AddScriptToExecuteOnDocumentCreated(
                    &HSTRING::from(KOVA_YT_FAST_JS),
                    None,
                );
                let _ = core.AddScriptToExecuteOnDocumentCreated(
                    &HSTRING::from(KOVA_SEARCH_SKIN_JS),
                    None,
                );
                let _ = core.AddScriptToExecuteOnDocumentCreated(
                    &HSTRING::from(KOVA_EDIT_TRACKER_JS),
                    None,
                );
            }

            // 1. Origin-validated Kova Search skin toggle receiver
            let app_msg = app_for_com.clone();
            let mut msg_token: i64 = 0;
            unsafe {
                let _ = core.add_WebMessageReceived(
                    &WebMessageReceivedEventHandler::create(Box::new(move |_sender, args| {
                        let Some(args) = args else {
                            return Ok(());
                        };
                        let mut raw_pwstr = PWSTR::null();
                        if args.TryGetWebMessageAsString(&mut raw_pwstr).is_err() {
                            return Ok(());
                        }
                        let raw = take_pwstr(raw_pwstr);
                        if let Ok(val) = serde_json::from_str::<serde_json::Value>(&raw) {
                            let msg_type = val.get("type").and_then(|v| v.as_str()).unwrap_or("");
                            if msg_type == "kova_set_search_skin" {
                                let mut src_pwstr = PWSTR::null();
                                if args.Source(&mut src_pwstr).is_ok() {
                                    let src = take_pwstr(src_pwstr);
                                    if is_google_search_source_url(&src) {
                                        if let Some(enabled) =
                                            val.get("enabled").and_then(|v| v.as_bool())
                                        {
                                            if let Some(st) = app_msg.try_state::<AppState>() {
                                                st.search_skin_enabled
                                                    .store(enabled, Ordering::Release);
                                                st.enqueue_db_write(DbWriteOp::SetSetting {
                                                    key: "kovaSearchSkinEnabled".to_string(),
                                                    value: if enabled {
                                                        "true".to_string()
                                                    } else {
                                                        "false".to_string()
                                                    },
                                                });
                                                let _ = app_msg.emit_to(
                                                    "main",
                                                    "settings-updated",
                                                    serde_json::json!({
                                                        "kovaSearchSkinEnabled": enabled
                                                    }),
                                                );
                                                broadcast_search_prefs(&app_msg, &st);
                                            }
                                        }
                                    }
                                }
                            }
                        }
                        Ok(())
                    })),
                    &mut msg_token,
                );
            }
            stored_tokens.push(msg_token);

            // 2. Selective Kova Shield Native Sub-Resource Filter (NEVER ALL; 0 COM overhead on HTML/CSS/Fonts)
            unsafe {
                for ctx in [
                    COREWEBVIEW2_WEB_RESOURCE_CONTEXT_SCRIPT,
                    COREWEBVIEW2_WEB_RESOURCE_CONTEXT_XML_HTTP_REQUEST,
                    COREWEBVIEW2_WEB_RESOURCE_CONTEXT_FETCH,
                    COREWEBVIEW2_WEB_RESOURCE_CONTEXT_IMAGE,
                    COREWEBVIEW2_WEB_RESOURCE_CONTEXT_MEDIA,
                    COREWEBVIEW2_WEB_RESOURCE_CONTEXT_PING,
                    COREWEBVIEW2_WEB_RESOURCE_CONTEXT_OTHER,
                ] {
                    let _ = core.AddWebResourceRequestedFilter(w!("*"), ctx);
                }
            }

            let state_ref = app_for_com.try_state::<AppState>();
            let shield_lock_opt = state_ref.as_ref().map(|s| s.shield.clone());
            let global_blocked_opt = state_ref.as_ref().map(|s| s.global_blocked.clone());
            let domain_tx_opt = state_ref.as_ref().map(|s| s.blocked_domain_tx.clone());
            let hot_meta_opt = state_ref
                .as_ref()
                .map(|s| get_or_create_hot_meta(s, &wv_label_for_com));
            let env_res = env.clone();
            let mut req_token: i64 = 0;

            if let (Some(shield_lock), Some(global_blocked), Some(domain_tx), Some(hot_meta)) = (
                shield_lock_opt,
                global_blocked_opt,
                domain_tx_opt,
                hot_meta_opt,
            ) {
                unsafe {
                    let _ = core.add_WebResourceRequested(
                        &WebResourceRequestedEventHandler::create(Box::new(move |_sender, args| {
                            let Some(args) = args else {
                                return Ok(());
                            };
                            let req = args.Request()?;
                            let mut uri_pwstr = PWSTR::null();
                            req.Uri(&mut uri_pwstr)?;
                            let uri = take_pwstr(uri_pwstr);

                            if !uri.starts_with("http") {
                                return Ok(());
                            }

                            let Ok(meta_guard) = hot_meta.read() else {
                                return Ok(());
                            };
                            let (ref tid, ref page_url, ref tab_counter) = *meta_guard;
                            let Ok(shield) = shield_lock.read() else {
                                return Ok(());
                            };

                            if let Some((matched_domain, action)) =
                                shield.classify_request(&uri, page_url)
                            {
                                let mut res_ctx = COREWEBVIEW2_WEB_RESOURCE_CONTEXT::default();
                                let _ = args.ResourceContext(&mut res_ctx);

                                const SURROGATE_JS: &[u8] =
                                    b"window.adsbygoogle = window.adsbygoogle || { loaded: true, push: function(){} };";
                                const SURROGATE_JSON: &[u8] = b"{}";
                                const TRANSPARENT_GIF: &[u8] = &[
                                    0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0x01, 0x00, 0x01, 0x00,
                                    0x80, 0x00, 0x00, 0x00, 0x00, 0x00, 0xFF, 0xFF, 0xFF, 0x21,
                                    0xF9, 0x04, 0x01, 0x00, 0x00, 0x00, 0x00, 0x2C, 0x00, 0x00,
                                    0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00, 0x02, 0x02, 0x44,
                                    0x01, 0x00, 0x3B,
                                ];

                                let (body, headers): (&[u8], &str) = if res_ctx
                                    == COREWEBVIEW2_WEB_RESOURCE_CONTEXT_IMAGE
                                    || action == BlockAction::SurrogateGif
                                {
                                    (
                                        TRANSPARENT_GIF,
                                        "Content-Type: image/gif\r\nAccess-Control-Allow-Origin: *\r\nCache-Control: public, max-age=86400",
                                    )
                                } else if res_ctx == COREWEBVIEW2_WEB_RESOURCE_CONTEXT_SCRIPT
                                    || action == BlockAction::SurrogateJs
                                {
                                    (
                                        SURROGATE_JS,
                                        "Content-Type: application/javascript; charset=utf-8\r\nAccess-Control-Allow-Origin: *\r\nCache-Control: public, max-age=3600",
                                    )
                                } else if res_ctx
                                    == COREWEBVIEW2_WEB_RESOURCE_CONTEXT_XML_HTTP_REQUEST
                                    || res_ctx == COREWEBVIEW2_WEB_RESOURCE_CONTEXT_FETCH
                                    || action == BlockAction::SurrogateJson
                                {
                                    (
                                        SURROGATE_JSON,
                                        "Content-Type: application/json; charset=utf-8\r\nAccess-Control-Allow-Origin: *",
                                    )
                                } else {
                                    (
                                        b"",
                                        "Content-Type: text/plain; charset=utf-8\r\nAccess-Control-Allow-Origin: *",
                                    )
                                };

                                let stream = SHCreateMemStream(Some(body));
                                if let Ok(resp) = env_res.CreateWebResourceResponse(
                                    stream.as_ref(),
                                    200,
                                    w!("OK"),
                                    &HSTRING::from(headers),
                                ) {
                                    let _ = args.SetResponse(&resp);
                                }
                                global_blocked.fetch_add(1, Ordering::Relaxed);
                                tab_counter.fetch_add(1, Ordering::Relaxed);
                                if !tid.is_empty() {
                                    let _ = domain_tx
                                        .send((tid.clone(), matched_domain.to_ascii_lowercase()));
                                }
                            }

                            Ok(())
                        })),
                        &mut req_token,
                    );
                }
            }
            stored_tokens.push(req_token);

            // 3. HTML5 Fullscreen (exact physical GetClientRect bounds + bottom-right exit button safe)
            let app_fs = app_for_com.clone();
            let core_fs = core.clone();
            let mut fs_token: i64 = 0;
            unsafe {
                let _ = core.add_ContainsFullScreenElementChanged(
                    &ContainsFullScreenElementChangedEventHandler::create(Box::new(
                        move |_sender, _args| {
                            let mut is_fs = BOOL(0);
                            if core_fs.ContainsFullScreenElement(&mut is_fs).is_err() {
                                return Ok(());
                            }
                            let fs = is_fs.as_bool();
                            if let Some(state) = app_fs.try_state::<AppState>() {
                                if fs {
                                    if let Some(win) = app_fs.get_window("main") {
                                        let was_max = win.is_maximized().unwrap_or(false);
                                        if let Ok(mut g) = state.pre_fullscreen_maximized.lock() {
                                            *g = was_max;
                                        }
                                        let _ = win.set_fullscreen(true);
                                    }
                                    if let Ok(mut g) = state.html_fullscreen.lock() {
                                        *g = true;
                                    }
                                    state.set_overlay_active(false);
                                    let _ = app_fs.emit_to("main", "html-fullscreen-changed", true);
                                    let active_lbl = state.active_tab_id.lock().ok().and_then(|g| {
                                        g.as_deref().and_then(|tid| {
                                            state.tab_webview_labels.lock().ok().and_then(|m| m.get(tid).cloned())
                                        })
                                    });
                                    if let Some(lbl) = active_lbl {
                                        invalidate_webview_geometry_cache(&state, &lbl);
                                    }
                                    apply_fullscreen_physical_bounds(&app_fs, &state);
                                    let app_recheck = app_fs.clone();
                                    tauri::async_runtime::spawn(async move {
                                        tokio::time::sleep(Duration::from_millis(120)).await;
                                        let _ = app_recheck.clone().run_on_main_thread(move || {
                                            if let Some(st) = app_recheck.try_state::<AppState>() {
                                                if st.html_fullscreen.lock().map(|g| *g).unwrap_or(false) {
                                                    apply_fullscreen_physical_bounds(&app_recheck, &st);
                                                }
                                            }
                                        });
                                    });
                                } else {
                                    if let Ok(mut g) = state.html_fullscreen.lock() {
                                        *g = false;
                                    }
                                    let restore_max = state
                                        .pre_fullscreen_maximized
                                        .lock()
                                        .map(|g| *g)
                                        .unwrap_or(false);
                                    if let Some(win) = app_fs.get_window("main") {
                                        let _ = win.set_fullscreen(false);
                                        if restore_max {
                                            let _ = win.maximize();
                                        }
                                    }
                                    let _ = app_fs.emit_to("main", "html-fullscreen-changed", false);
                                    let active_lbl = state.active_tab_id.lock().ok().and_then(|g| {
                                        g.as_deref().and_then(|tid| {
                                            state.tab_webview_labels.lock().ok().and_then(|m| m.get(tid).cloned())
                                        })
                                    });
                                    if let Some(lbl) = active_lbl {
                                        invalidate_webview_geometry_cache(&state, &lbl);
                                    }
                                    let bounds = state.viewport.lock().map(|g| *g).unwrap_or_default();
                                    let visible =
                                        state.viewport_visible.lock().map(|g| *g).unwrap_or(true);
                                    apply_safe_viewport_bounds(&app_fs, &state, &bounds, visible);
                                    let app_recheck = app_fs.clone();
                                    tauri::async_runtime::spawn(async move {
                                        tokio::time::sleep(Duration::from_millis(120)).await;
                                        let _ = app_recheck.clone().run_on_main_thread(move || {
                                            if let Some(st) = app_recheck.try_state::<AppState>() {
                                                if !st.html_fullscreen.lock().map(|g| *g).unwrap_or(false) {
                                                    let b = st.viewport.lock().map(|g| *g).unwrap_or_default();
                                                    let v = st.viewport_visible.lock().map(|g| *g).unwrap_or(true);
                                                    apply_safe_viewport_bounds(&app_recheck, &st, &b, v);
                                                }
                                            }
                                        });
                                    });
                                }
                            }
                            Ok(())
                        },
                    )),
                    &mut fs_token,
                );
            }
            stored_tokens.push(fs_token);

            // 3b. ZoomFactorChanged (keeps Omnibox zoom pill synced with Ctrl+MouseWheel)
            let app_zm = app_for_com.clone();
            let lbl_zm = wv_label_for_com.clone();
            let ctrl_zm = controller.clone();
            let mut zm_token: i64 = 0;
            unsafe {
                let _ = controller.add_ZoomFactorChanged(
                    &webview2_com::ZoomFactorChangedEventHandler::create(Box::new(
                        move |_sender, _args| {
                            let mut zf = 1.0f64;
                            if ctrl_zm.ZoomFactor(&mut zf).is_ok() {
                                let clamped = zf.clamp(0.5, 2.5);
                                if let Some(state) = app_zm.try_state::<AppState>() {
                                    if let Some(tid) = resolve_tab_id_for_wv(&state, &lbl_zm) {
                                        if let Ok(mut tabs) = state.tabs.lock() {
                                            if let Some(tab) = tabs.get_mut(&tid) {
                                                if (tab.zoom_level - clamped).abs() > 0.005 {
                                                    tab.zoom_level = clamped;
                                                    emit_tab_updated(&app_zm, tab);
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                            Ok(())
                        },
                    )),
                    &mut zm_token,
                );
            }
            stored_tokens.push(zm_token);

            // 4. SPA SourceChanged
            let app_src = app_for_com.clone();
            let lbl_src = wv_label_for_com.clone();
            let core_src = core.clone();
            let mut src_token: i64 = 0;
            unsafe {
                let _ = core.add_SourceChanged(
                    &SourceChangedEventHandler::create(Box::new(move |_sender, _args| {
                        let mut pwstr = PWSTR::null();
                        if core_src.Source(&mut pwstr).is_err() {
                            return Ok(());
                        }
                        let new_url = take_pwstr(pwstr);
                        if is_internal_or_error_url(&new_url)
                            || !(new_url.starts_with("http://") || new_url.starts_with("https://"))
                        {
                            return Ok(());
                        }
                        if let Some(state) = app_src.try_state::<AppState>() {
                            if let Some(tid) = resolve_tab_id_for_wv(&state, &lbl_src) {
                                record_last_requested_url(&state, &tid, &new_url);
                                let (can_go_back, can_go_forward) =
                                    update_tab_history(&state, &tid, &new_url, "");
                                if let Ok(mut tabs) = state.tabs.lock() {
                                    if let Some(tab) = tabs.get_mut(&tid) {
                                        if tab.url != new_url {
                                            tab.url = new_url.clone();
                                            tab.is_secure = new_url.starts_with("https://");
                                            tab.can_go_back = can_go_back;
                                            tab.can_go_forward = can_go_forward;
                                            emit_tab_updated(&app_src, tab);
                                        }
                                    }
                                }
                            }
                        }
                        Ok(())
                    })),
                    &mut src_token,
                );
            }
            stored_tokens.push(src_token);

            // 5. HistoryChanged
            let app_hist = app_for_com.clone();
            let lbl_hist = wv_label_for_com.clone();
            let core_hist = core.clone();
            let mut hist_token: i64 = 0;
            unsafe {
                let _ = core.add_HistoryChanged(
                    &HistoryChangedEventHandler::create(Box::new(move |_sender, _args| {
                        let mut back = BOOL(0);
                        let mut fwd = BOOL(0);
                        let _ = core_hist.CanGoBack(&mut back);
                        let _ = core_hist.CanGoForward(&mut fwd);
                        if let Some(state) = app_hist.try_state::<AppState>() {
                            if let Some(tid) = resolve_tab_id_for_wv(&state, &lbl_hist) {
                                if let Ok(mut tabs) = state.tabs.lock() {
                                    if let Some(tab) = tabs.get_mut(&tid) {
                                        tab.can_go_back = back.as_bool();
                                        tab.can_go_forward = fwd.as_bool();
                                        emit_tab_updated(&app_hist, tab);
                                    }
                                }
                            }
                        }
                        Ok(())
                    })),
                    &mut hist_token,
                );
            }
            stored_tokens.push(hist_token);

            // 6. DocumentTitleChanged
            let app_title = app_for_com.clone();
            let lbl_title = wv_label_for_com.clone();
            let core_title = core.clone();
            let mut title_token: i64 = 0;
            unsafe {
                let _ = core.add_DocumentTitleChanged(
                    &DocumentTitleChangedEventHandler::create(Box::new(move |_sender, _args| {
                        let mut pwstr = PWSTR::null();
                        if core_title.DocumentTitle(&mut pwstr).is_err() {
                            return Ok(());
                        }
                        let new_title = take_pwstr(pwstr).trim().to_string();
                        if new_title.is_empty() || new_title.eq_ignore_ascii_case("about:blank") {
                            return Ok(());
                        }
                        if let Some(state) = app_title.try_state::<AppState>() {
                            if let Some(tid) = resolve_tab_id_for_wv(&state, &lbl_title) {
                                if let Ok(mut tabs) = state.tabs.lock() {
                                    if let Some(tab) = tabs.get_mut(&tid) {
                                        if tab.title != new_title {
                                            tab.title = new_title;
                                            emit_tab_updated(&app_title, tab);
                                        }
                                    }
                                }
                            }
                        }
                        Ok(())
                    })),
                    &mut title_token,
                );
            }
            stored_tokens.push(title_token);

            // 7. Audio playback detection for Global Media Pill & Hibernation safety
            if let Ok(core8) = core.cast::<ICoreWebView2_8>() {
                let app_audio = app_for_com.clone();
                let lbl_audio = wv_label_for_com.clone();
                let core8_cb = core8.clone();
                let mut audio_token: i64 = 0;
                unsafe {
                    let _ = core8.add_IsDocumentPlayingAudioChanged(
                        &IsDocumentPlayingAudioChangedEventHandler::create(Box::new(
                            move |_sender, _args| {
                                let mut playing = BOOL(0);
                                if core8_cb.IsDocumentPlayingAudio(&mut playing).is_ok() {
                                    let is_playing = playing.as_bool();
                                    if let Some(state) = app_audio.try_state::<AppState>() {
                                        if let Some(tid) = resolve_tab_id_for_wv(&state, &lbl_audio)
                                        {
                                            if let Ok(mut tabs) = state.tabs.lock() {
                                                if let Some(tab) = tabs.get_mut(&tid) {
                                                    tab.is_playing_audio = is_playing;
                                                    emit_tab_updated(&app_audio, tab);
                                                }
                                            }
                                        }
                                    }
                                }
                                Ok(())
                            },
                        )),
                        &mut audio_token,
                    );
                }
                stored_tokens.push(audio_token);
            }

            // 7b. [Kova][Perf] NavigationStarting & DOMContentLoaded timestamps
            let app_ns = app_for_com.clone();
            let lbl_ns = wv_label_for_com.clone();
            let mut ns_token: i64 = 0;
            unsafe {
                let _ = core.add_NavigationStarting(
                    &NavigationStartingEventHandler::create(Box::new(move |_sender, _args| {
                        if let Some(state) = app_ns.try_state::<AppState>() {
                            if let Some(tid) = resolve_tab_id_for_wv(&state, &lbl_ns) {
                                if let Ok(map) = state.nav_perf.lock() {
                                    if let Some((t0, host, mode)) = map.get(&tid) {
                                        eprintln!(
                                            "[Kova][Perf] t3_nav_starting host={host} mode={mode} elapsed_ms={:.1}",
                                            t0.elapsed().as_secs_f64() * 1000.0
                                        );
                                    }
                                }
                            }
                        }
                        Ok(())
                    })),
                    &mut ns_token,
                );
            }
            stored_tokens.push(ns_token);

            if let Ok(core2) = core.cast::<ICoreWebView2_2>() {
                let app_dcl = app_for_com.clone();
                let lbl_dcl = wv_label_for_com.clone();
                let mut dcl_token: i64 = 0;
                unsafe {
                    let _ = core2.add_DOMContentLoaded(
                        &DOMContentLoadedEventHandler::create(Box::new(move |_sender, _args| {
                            if let Some(state) = app_dcl.try_state::<AppState>() {
                                if let Some(tid) = resolve_tab_id_for_wv(&state, &lbl_dcl) {
                                    if let Ok(map) = state.nav_perf.lock() {
                                        if let Some((t0, host, mode)) = map.get(&tid) {
                                            eprintln!(
                                                "[Kova][Perf] t4_dom_content_loaded host={host} mode={mode} elapsed_ms={:.1}",
                                                t0.elapsed().as_secs_f64() * 1000.0
                                            );
                                        }
                                    }
                                }
                            }
                            Ok(())
                        })),
                        &mut dcl_token,
                    );
                }
                stored_tokens.push(dcl_token);
            }

            // 8. Styled Obsidian Offline/Network Error Card (never triggers on 0 / 14 / internal URLs)
            let app_err = app_for_com.clone();
            let lbl_err = wv_label_for_com.clone();
            let core_err = core.clone();
            let mut err_token: i64 = 0;
            unsafe {
                let _ = core.add_NavigationCompleted(
                    &NavigationCompletedEventHandler::create(Box::new(move |_sender, args| {
                        let Some(args) = args else {
                            return Ok(());
                        };
                        let mut success = BOOL(1);
                        args.IsSuccess(&mut success)?;
                        if success.as_bool() {
                            if let Some(state) = app_err.try_state::<AppState>() {
                                if let Some(tid) = resolve_tab_id_for_wv(&state, &lbl_err) {
                                    if let Ok(mut map) = state.nav_perf.lock() {
                                        if let Some((t0, host, mode)) = map.remove(&tid) {
                                            eprintln!(
                                                "[Kova][Perf] t5_nav_completed host={host} mode={mode} elapsed_ms={:.1}",
                                                t0.elapsed().as_secs_f64() * 1000.0
                                            );
                                        }
                                    }
                                }
                            }
                            return Ok(());
                        }
                        let mut status = COREWEBVIEW2_WEB_ERROR_STATUS::default();
                        args.WebErrorStatus(&mut status)?;
                        if !is_genuine_network_error(status) {
                            return Ok(());
                        }
                        let mut src_pwstr = PWSTR::null();
                        if core_err.Source(&mut src_pwstr).is_ok() {
                            let current_src = take_pwstr(src_pwstr);
                            if is_internal_or_error_url(&current_src) {
                                return Ok(());
                            }
                        }
                        let Some(state) = app_err.try_state::<AppState>() else {
                            return Ok(());
                        };
                        let Some(tid) = resolve_tab_id_for_wv(&state, &lbl_err) else {
                            return Ok(());
                        };
                        let Some(retry_url) = get_last_requested_url(&state, &tid) else {
                            return Ok(());
                        };
                        if is_internal_or_error_url(&retry_url) {
                            return Ok(());
                        }

                        let host = Url::parse(&retry_url)
                            .ok()
                            .and_then(|u| u.host_str().map(str::to_string))
                            .filter(|h| !h.is_empty() && !h.eq_ignore_ascii_case("chromewebdata"))
                            .unwrap_or_else(|| retry_url.clone());
                        let escaped_host = escape_html(&host);
                        let retry_json = serde_json::to_string(&retry_url)
                            .unwrap_or_else(|_| "\"about:blank\"".to_string());
                        let err_code = status.0;
                        let script = format!(
                            r#"(() => {{
  const retryUrl = {retry_json};
  document.documentElement.innerHTML = `<head><meta charset="utf-8"><title>Kova Can\u2019t Open Page</title><style>
    body {{ margin:0; min-height:100vh; display:flex; align-items:center; justify-content:center; font-family:"Plus Jakarta Sans",-apple-system,"Segoe UI",sans-serif; background:#0b0c0f; color:#f3f4f6; }}
    .card {{ max-width:440px; padding:32px; border-radius:16px; background:#16181f; border:1px solid rgba(255,255,255,0.08); box-shadow:0 24px 60px rgba(0,0,0,0.5); text-align:center; }}
    h1 {{ font-size:19px; font-weight:600; margin:0 0 8px; letter-spacing:-0.02em; }}
    p {{ font-size:13.5px; color:#8b919d; line-height:1.5; margin:0 0 22px; }}
    p strong {{ color:#f3f4f6; }}
    button {{ background:#38bdf8; color:#08131a; border:none; border-radius:8px; padding:9px 22px; font-size:13px; font-weight:600; cursor:pointer; }}
    button:hover {{ background:#5cc8ff; }}
  </style></head><body><div class="card"><h1>Kova Can\u2019t Connect</h1><p>Couldn\u2019t reach <strong>{escaped_host}</strong> (network error {err_code}).</p><button id="kova-retry-btn" type="button">Try Again</button></div></body>`;
  document.getElementById('kova-retry-btn')?.addEventListener('click', () => {{ window.location.href = retryUrl; }});
}})();"#
                        );
                        let _ = core_err.ExecuteScript(&HSTRING::from(script), None);
                        Ok(())
                    })),
                    &mut err_token,
                );
            }
            stored_tokens.push(err_token);

            // 8b. Native WebView2 DownloadStarting Pipeline (C++ high-speed download + live progress)
            if let Ok(core4) = core.cast::<ICoreWebView2_4>() {
                let app_dl_hook = app_for_com.clone();
                let mut dl_token: i64 = 0;
                let reg_res = unsafe {
                    core4.add_DownloadStarting(
                        &DownloadStartingEventHandler::create(Box::new(move |_sender, args| {
                            let Some(args) = args else {
                                return Ok(());
                            };
                            let Ok(operation) = args.DownloadOperation() else {
                                return Ok(());
                            };

                            let mut uri_pwstr = PWSTR::null();
                            let dl_url = if operation.Uri(&mut uri_pwstr).is_ok() {
                                take_pwstr(uri_pwstr)
                            } else {
                                String::new()
                            };

                            let mut rfp_pwstr = PWSTR::null();
                            let suggested = if args.ResultFilePath(&mut rfp_pwstr).is_ok() {
                                take_pwstr(rfp_pwstr)
                            } else {
                                String::new()
                            };

                            let fallback_name = Url::parse(&dl_url)
                                .ok()
                                .and_then(|u| {
                                    u.path_segments()
                                        .and_then(|mut s| s.next_back())
                                        .map(str::to_string)
                                })
                                .unwrap_or_else(|| "download.bin".to_string());
                            let raw_name = if suggested.trim().is_empty() {
                                fallback_name
                            } else {
                                suggested
                            };
                            let clean_name = sanitize_download_filename(&raw_name);
                            let dl_dir = resolve_downloads_dir(&app_dl_hook);
                            let dest_path = unique_download_path(&dl_dir, &clean_name);
                            let dest_str = normalize_windows_download_path(
                                &dest_path.to_string_lossy(),
                            );
                            let final_filename = dest_path
                                .file_name()
                                .and_then(|s| s.to_str())
                                .unwrap_or(&clean_name)
                                .to_string();

                            let res_path = args.SetResultFilePath(&HSTRING::from(dest_str.as_str()));
                            // Hide Edge popup UI while letting WebView2 perform the actual download
                            let res_handled = args.SetHandled(true);
                            eprintln!(
                                "[kova-dl] DownloadStarting url={dl_url} -> {dest_str} (set_path={:?}, set_handled={:?})",
                                res_path, res_handled
                            );

                            let mut total_bytes = 0i64;
                            let _ = operation.TotalBytesToReceive(&mut total_bytes);
                            let mut received_bytes = 0i64;
                            let _ = operation.BytesReceived(&mut received_bytes);

                            let dl_id = Uuid::new_v4().to_string();
                            let initial_item = DownloadItem {
                                id: dl_id.clone(),
                                url: dl_url.clone(),
                                filename: final_filename,
                                filepath: dest_str.clone(),
                                total_bytes: total_bytes.max(0),
                                received_bytes: received_bytes.max(0),
                                status: "in_progress".to_string(),
                                started_at: Utc::now().timestamp(),
                            };

                            if let Some(state) = app_dl_hook.try_state::<AppState>() {
                                if let Ok(mut active) = state.active_downloads.lock() {
                                    active.insert(dl_id.clone(), initial_item.clone());
                                }
                                if let Ok(mut ops) = state.live_download_ops.lock() {
                                    ops.insert(dl_id.clone(), LiveDownloadOp(operation.clone()));
                                }
                                state.enqueue_db_write(DbWriteOp::UpsertDownload(
                                    initial_item.clone(),
                                ));
                            }
                            let _ = app_dl_hook.emit_to("main", "download-updated", initial_item);

                            // Progress updates (~250ms throttled)
                            let app_prog = app_dl_hook.clone();
                            let dl_id_prog = dl_id.clone();
                            let op_prog = operation.clone();
                            let last_emit = Arc::new(std::sync::Mutex::new(
                                Instant::now() - Duration::from_millis(300),
                            ));
                            let mut prog_token: i64 = 0;
                            let _ = operation.add_BytesReceivedChanged(
                                &BytesReceivedChangedEventHandler::create(Box::new(
                                    move |_op, _| {
                                        let should_emit = last_emit
                                            .lock()
                                            .map(|mut t| {
                                                if t.elapsed() >= Duration::from_millis(250) {
                                                    *t = Instant::now();
                                                    true
                                                } else {
                                                    false
                                                }
                                            })
                                            .unwrap_or(false);
                                        if !should_emit {
                                            return Ok(());
                                        }
                                        let mut rx = 0i64;
                                        let mut tot = 0i64;
                                        let _ = op_prog.BytesReceived(&mut rx);
                                        let _ = op_prog.TotalBytesToReceive(&mut tot);
                                        if let Some(state) = app_prog.try_state::<AppState>() {
                                            let updated = state
                                                .active_downloads
                                                .lock()
                                                .ok()
                                                .and_then(|mut map| {
                                                    map.get_mut(&dl_id_prog).map(|item| {
                                                        item.received_bytes = rx.max(0);
                                                        if tot > 0 {
                                                            item.total_bytes = tot;
                                                        }
                                                        item.clone()
                                                    })
                                                });
                                            if let Some(item) = updated {
                                                let _ = app_prog.emit_to(
                                                    "main",
                                                    "download-updated",
                                                    item,
                                                );
                                            }
                                        }
                                        Ok(())
                                    },
                                )),
                                &mut prog_token,
                            );

                            // Completion / Interruption updates
                            let app_state_cb = app_dl_hook.clone();
                            let dl_id_state = dl_id;
                            let op_state = operation.clone();
                            let dest_state = PathBuf::from(&dest_str);
                            let mut state_token: i64 = 0;
                            let _ = operation.add_StateChanged(
                                &StateChangedEventHandler::create(Box::new(move |_op, _| {
                                    let mut st = COREWEBVIEW2_DOWNLOAD_STATE_IN_PROGRESS;
                                    if op_state.State(&mut st).is_err() {
                                        return Ok(());
                                    }
                                    let status_str = if st == COREWEBVIEW2_DOWNLOAD_STATE_COMPLETED
                                    {
                                        "completed"
                                    } else if st == COREWEBVIEW2_DOWNLOAD_STATE_INTERRUPTED {
                                        "interrupted"
                                    } else {
                                        return Ok(());
                                    };

                                    let mut rx = 0i64;
                                    let mut tot = 0i64;
                                    let _ = op_state.BytesReceived(&mut rx);
                                    let _ = op_state.TotalBytesToReceive(&mut tot);
                                    let mut auth_pw = PWSTR::null();
                                    let authoritative_path = if op_state.ResultFilePath(&mut auth_pw).is_ok() {
                                        let s = normalize_windows_download_path(&take_pwstr(auth_pw));
                                        if s.is_empty() {
                                            normalize_windows_download_path(&dest_state.to_string_lossy())
                                        } else {
                                            s
                                        }
                                    } else {
                                        normalize_windows_download_path(&dest_state.to_string_lossy())
                                    };
                                    let auth_pb = PathBuf::from(&authoritative_path);
                                    let disk_size = fs::metadata(&auth_pb)
                                        .map(|m| m.len() as i64)
                                        .unwrap_or(0);
                                    eprintln!(
                                        "[kova-dl] StateChanged id={dl_id_state} status={status_str} path={authoritative_path} rx={rx} tot={tot} disk={disk_size}"
                                    );

                                    if let Some(state) = app_state_cb.try_state::<AppState>() {
                                        if let Ok(mut ops) = state.live_download_ops.lock() {
                                            ops.remove(&dl_id_state);
                                        }
                                        let final_item = state
                                            .active_downloads
                                            .lock()
                                            .ok()
                                            .and_then(|mut map| map.remove(&dl_id_state))
                                            .map(|mut item| {
                                                if item.status == "cancelled" {
                                                    return item;
                                                }
                                                let resolved_total = tot.max(rx).max(disk_size);
                                                item.status = status_str.to_string();
                                                if status_str == "completed" {
                                                    item.filepath = authoritative_path.clone();
                                                    if let Some(fname) = auth_pb.file_name().and_then(|s| s.to_str()) {
                                                        item.filename = fname.to_string();
                                                    }
                                                }
                                                item.received_bytes = if status_str == "completed" {
                                                    resolved_total
                                                } else {
                                                    rx.max(0)
                                                };
                                                item.total_bytes = resolved_total;
                                                item
                                            });
                                        if let Some(item) = final_item {
                                            if let Ok(db) = state.db.lock() {
                                                let _ = db.upsert_download(&item);
                                            }
                                            let _ = app_state_cb.emit_to(
                                                "main",
                                                "download-updated",
                                                item,
                                            );
                                        }
                                    }
                                    Ok(())
                                })),
                                &mut state_token,
                            );

                            Ok(())
                        })),
                        &mut dl_token,
                    )
                };
                if let Err(err) = reg_res {
                    eprintln!("[kova-dl] Failed registering DownloadStarting: {err:?}");
                }
                stored_tokens.push(dl_token);
            }

            // 8c. Native WebView2 NewWindowRequested (Shield pop-under filter + OAuth/GSI popups + target="_blank")
            let app_nw = app_for_com.clone();
            let lbl_nw = wv_label_for_com.clone();
            let mut nw_token: i64 = 0;
            unsafe {
                let _ = core.add_NewWindowRequested(
                    &NewWindowRequestedEventHandler::create(Box::new(move |_sender, args| {
                        let Some(args) = args else {
                            return Ok(());
                        };
                        let mut uri_pwstr = PWSTR::null();
                        let uri = if args.Uri(&mut uri_pwstr).is_ok() {
                            take_pwstr(uri_pwstr)
                        } else {
                            String::new()
                        };
                        let trimmed = uri.trim().to_string();
                        let is_oauth = is_oauth_or_popup_url(&trimmed);
                        let is_dl = KovaShield::is_direct_download_url(&trimmed);

                        // Check Kova Shield pop-under/ad blocking FIRST for non-OAuth, non-download URLs
                        if !is_oauth && !is_dl {
                            if let Some(st) = app_nw.try_state::<AppState>() {
                                let page_url = resolve_tab_id_for_wv(&st, &lbl_nw)
                                    .and_then(|tid| get_last_requested_url(&st, &tid))
                                    .unwrap_or_default();
                                if let Ok(shield) = st.shield.read() {
                                    if shield.classify_request(&trimmed, &page_url).is_some() {
                                        let _ = args.SetHandled(true);
                                        return Ok(());
                                    }
                                }
                            }
                        }

                        let mut has_size = BOOL(0);
                        if let Ok(features) = args.WindowFeatures() {
                            let _ = features.HasSize(&mut has_size);
                        }

                        if is_oauth || is_dl || has_size.as_bool() {
                            // Keep window.opener / postMessage alive for Google GSI, OAuth, sized popups & blob downloads
                            let _ = args.SetHandled(false);
                        } else {
                            let _ = args.SetHandled(true);
                            let app_dispatch = app_nw.clone();
                            let _ = app_nw.clone().run_on_main_thread(move || {
                                open_url_in_new_tab_immediate(&app_dispatch, &trimmed);
                            });
                        }
                        Ok(())
                    })),
                    &mut nw_token,
                );
            }
            stored_tokens.push(nw_token);

            // 8c-ii. Brave-Style Custom Right-Click Context Menu (ICoreWebView2_11)
            if let Ok(core11) = core.cast::<ICoreWebView2_11>() {
                let app_cm = app_for_com.clone();
                let lbl_cm = wv_label_for_com.clone();
                let mut cm_token: i64 = 0;
                unsafe {
                    let _ = core11.add_ContextMenuRequested(
                        &ContextMenuRequestedEventHandler::create(Box::new(
                            move |_sender, args| {
                                let Some(args) = args else {
                                    return Ok(());
                                };
                                let _ = args.SetHandled(true);
                                let mut pt = POINT::default();
                                let _ = args.Location(&mut pt);
                                let Ok(target) = args.ContextMenuTarget() else {
                                    return Ok(());
                                };
                                let mut kind_raw = COREWEBVIEW2_CONTEXT_MENU_TARGET_KIND::default();
                                let _ = target.Kind(&mut kind_raw);
                                let kind = if kind_raw == COREWEBVIEW2_CONTEXT_MENU_TARGET_KIND_IMAGE
                                {
                                    "image"
                                } else if kind_raw == COREWEBVIEW2_CONTEXT_MENU_TARGET_KIND_VIDEO {
                                    "video"
                                } else if kind_raw == COREWEBVIEW2_CONTEXT_MENU_TARGET_KIND_AUDIO {
                                    "audio"
                                } else if kind_raw
                                    == COREWEBVIEW2_CONTEXT_MENU_TARGET_KIND_SELECTED_TEXT
                                {
                                    "selection"
                                } else {
                                    "page"
                                }
                                .to_string();

                                let mut is_edit = BOOL(0);
                                let _ = target.IsEditable(&mut is_edit);

                                let mut link_pw = PWSTR::null();
                                let link_uri = if target.LinkUri(&mut link_pw).is_ok() {
                                    let s = take_pwstr(link_pw);
                                    if s.trim().is_empty() { None } else { Some(s) }
                                } else {
                                    None
                                };

                                let mut src_pw = PWSTR::null();
                                let source_uri = if target.SourceUri(&mut src_pw).is_ok() {
                                    let s = take_pwstr(src_pw);
                                    if s.trim().is_empty() { None } else { Some(s) }
                                } else {
                                    None
                                };

                                let mut sel_pw = PWSTR::null();
                                let selection_text = if target.SelectionText(&mut sel_pw).is_ok() {
                                    let s = take_pwstr(sel_pw).trim().to_string();
                                    if s.is_empty() { None } else { Some(s) }
                                } else {
                                    None
                                };

                                let mut page_pw = PWSTR::null();
                                let page_uri = if target.PageUri(&mut page_pw).is_ok() {
                                    take_pwstr(page_pw)
                                } else {
                                    String::new()
                                };

                                if let Some(state) = app_cm.try_state::<AppState>() {
                                    let scale = app_cm
                                        .get_window("main")
                                        .and_then(|w| w.scale_factor().ok())
                                        .unwrap_or(1.0)
                                        .max(0.5);
                                    let bounds =
                                        state.viewport.lock().map(|g| *g).unwrap_or_default();
                                    let tid = resolve_tab_id_for_wv(&state, &lbl_cm)
                                        .unwrap_or_default();
                                    let payload = PageContextMenuPayload {
                                        tab_id: tid,
                                        x: bounds.x + (pt.x as f64 / scale),
                                        y: bounds.y + (pt.y as f64 / scale),
                                        kind,
                                        is_editable: is_edit.as_bool(),
                                        link_uri,
                                        source_uri,
                                        selection_text,
                                        page_uri,
                                    };
                                    let _ = app_cm.emit_to("main", "page-context-menu", payload);
                                }
                                Ok(())
                            },
                        )),
                        &mut cm_token,
                    );
                }
                stored_tokens.push(cm_token);
            }

            // 8d. Native ProcessFailed Auto-Recovery (eliminates black screen on GPU/renderer crash)
            let app_pf = app_for_com.clone();
            let lbl_pf = wv_label_for_com.clone();
            let mut pf_token: i64 = 0;
            unsafe {
                let _ = core.add_ProcessFailed(
                    &ProcessFailedEventHandler::create(Box::new(move |_sender, args| {
                        let Some(args) = args else {
                            return Ok(());
                        };
                        let mut kind = COREWEBVIEW2_PROCESS_FAILED_KIND::default();
                        if args.ProcessFailedKind(&mut kind).is_err() {
                            return Ok(());
                        }
                        let is_fatal = kind == COREWEBVIEW2_PROCESS_FAILED_KIND_BROWSER_PROCESS_EXITED
                            || kind == COREWEBVIEW2_PROCESS_FAILED_KIND_RENDER_PROCESS_EXITED
                            || kind == COREWEBVIEW2_PROCESS_FAILED_KIND_FRAME_RENDER_PROCESS_EXITED
                            || kind == COREWEBVIEW2_PROCESS_FAILED_KIND_GPU_PROCESS_EXITED;
                        if !is_fatal {
                            return Ok(());
                        }
                        eprintln!("[kova-recovery] ProcessFailed kind={kind:?} wv={lbl_pf}");
                        let app_rec = app_pf.clone();
                        let lbl_rec = lbl_pf.clone();
                        let browser_exited =
                            kind == COREWEBVIEW2_PROCESS_FAILED_KIND_BROWSER_PROCESS_EXITED;
                        let _ = app_pf.clone().run_on_main_thread(move || {
                            let Some(state) = app_rec.try_state::<AppState>() else {
                                return;
                            };
                            let Some(tid) = resolve_tab_id_for_wv(&state, &lbl_rec) else {
                                return;
                            };
                            if !browser_exited {
                                if let Some(wv) = app_rec.get_webview(&lbl_rec) {
                                    if wv.reload().is_ok() {
                                        invalidate_webview_geometry_cache(&state, &lbl_rec);
                                        let bounds =
                                            state.viewport.lock().map(|g| *g).unwrap_or_default();
                                        let is_active = state
                                            .active_tab_id
                                            .lock()
                                            .ok()
                                            .and_then(|g| g.clone())
                                            .as_deref()
                                            == Some(tid.as_str());
                                        if is_active {
                                            apply_safe_viewport_bounds(
                                                &app_rec,
                                                &state,
                                                &bounds,
                                                true,
                                            );
                                        }
                                        return;
                                    }
                                }
                            }
                            let tab_info = state
                                .tabs
                                .lock()
                                .ok()
                                .and_then(|m| m.get(&tid).map(|t| (t.url.clone(), t.is_private)));
                            let _ = close_tab_webview(&app_rec, &state, &tid);
                            if let Some((url, is_priv)) = tab_info {
                                if !is_internal_or_error_url(&url) {
                                    let bounds =
                                        state.viewport.lock().map(|g| *g).unwrap_or_default();
                                    let _ = spawn_or_claim_tab_webview(
                                        &app_rec,
                                        &state,
                                        &tid,
                                        &url,
                                        &bounds,
                                        is_priv,
                                    );
                                    let is_active = state
                                        .active_tab_id
                                        .lock()
                                        .ok()
                                        .and_then(|g| g.clone())
                                        .as_deref()
                                        == Some(tid.as_str());
                                    if is_active {
                                        apply_safe_viewport_bounds(&app_rec, &state, &bounds, true);
                                    }
                                }
                            }
                        });
                        Ok(())
                    })),
                    &mut pf_token,
                );
            }
            stored_tokens.push(pf_token);
        }

        // 9. AcceleratorKeyPressed (shortcuts work even while webpage focused)
        let app_key = app_for_com.clone();
        let mut key_token: i64 = 0;
        unsafe {
            let _ = controller.add_AcceleratorKeyPressed(
                &AcceleratorKeyPressedEventHandler::create(Box::new(move |_ctrl, args| {
                    let Some(args) = args else {
                        return Ok(());
                    };
                    let mut kind = COREWEBVIEW2_KEY_EVENT_KIND::default();
                    args.KeyEventKind(&mut kind)?;
                    if kind != COREWEBVIEW2_KEY_EVENT_KIND_KEY_DOWN
                        && kind != COREWEBVIEW2_KEY_EVENT_KIND_SYSTEM_KEY_DOWN
                    {
                        return Ok(());
                    }
                    let mut vk: u32 = 0;
                    args.VirtualKey(&mut vk)?;
                    let ctrl = GetKeyState(VK_CONTROL.0 as i32) < 0;
                    let shift = GetKeyState(VK_SHIFT.0 as i32) < 0;
                    let alt = GetKeyState(VK_MENU.0 as i32) < 0;
                    if let Some(action) = match_browser_shortcut(vk, ctrl, shift, alt) {
                        let _ = args.SetHandled(true);
                        let _ = app_key.emit_to("main", "native-shortcut", action);
                    }
                    Ok(())
                })),
                &mut key_token,
            );
        }
        stored_tokens.push(key_token);

        if let Some(state) = app_for_com.try_state::<AppState>() {
            if let Ok(mut map) = state.webview_tokens.lock() {
                map.insert(wv_label_for_com.clone(), stored_tokens);
            }
            if is_prewarmed {
                unsafe {
                    let _ = controller.SetIsVisible(false);
                }
                if let Ok(mut vc) = state.webview_visibility_cache.lock() {
                    vc.insert(wv_label_for_com.clone(), false);
                }
                let prev = state.prewarming_in_flight.load(Ordering::Acquire);
                if prev > 0 {
                    state.prewarming_in_flight.fetch_sub(1, Ordering::Release);
                }
                if let Ok(mut pool) = state.prewarmed_labels.lock() {
                    pool.push_back(wv_label_for_com.clone());
                }
            }
        }

        // Navigate AFTER every hook/filter is armed
        if let Some(ref target) = initial_url {
            if let Ok(core) = unsafe { controller.CoreWebView2() } {
                unsafe {
                    let _ = core.Navigate(&HSTRING::from(target.as_str()));
                }
            }
            if !is_prewarmed {
                if let Some(state) = app_for_com.try_state::<AppState>() {
                    let is_active = resolve_tab_id_for_wv(&state, &wv_label_for_com)
                        .and_then(|tid| {
                            state
                                .active_tab_id
                                .lock()
                                .ok()
                                .and_then(|g| g.clone())
                                .map(|a| a == tid)
                        })
                        .unwrap_or(false);
                    if is_active && !state.is_overlay_active() {
                        unsafe {
                            let _ = controller.SetIsVisible(true);
                            let _ = controller.NotifyParentWindowPositionChanged();
                        }
                    }
                }
            }
        }
    });
}

fn spawn_raw_webview(
    app: &AppHandle,
    wv_label: &str,
    bounds: &ViewportBounds,
    is_private: bool,
    profile_dir: PathBuf,
    initial_url: Option<String>,
    is_prewarmed: bool,
) -> Result<(), String> {
    let window = app
        .get_window("main")
        .ok_or_else(|| "Main window not found".to_string())?;
    let blank_url = Url::parse("about:blank").map_err(|e| format!("Invalid blank URL: {e}"))?;

    let app_nav = app.clone();
    let lbl_nav = wv_label.to_string();
    let app_load = app.clone();
    let lbl_load = wv_label.to_string();
    #[cfg(not(target_os = "windows"))]
    let app_dl = app.clone();
    #[cfg(not(target_os = "windows"))]
    let app_new_win = app.clone();

    let mut builder = WebviewBuilder::new(wv_label, WebviewUrl::External(blank_url))
        .incognito(is_private)
        .browser_extensions_enabled(true)
        .on_navigation(move |nav_url| {
            let nav_str = nav_url.as_str();
            if is_internal_or_error_url(nav_str) {
                return true;
            }
            if let Some(state) = app_nav.try_state::<AppState>() {
                if let Some(tid) = resolve_tab_id_for_wv(&state, &lbl_nav) {
                    record_last_requested_url(&state, &tid, nav_str);
                    if let Ok(mut tabs) = state.tabs.lock() {
                        if let Some(tab) = tabs.get_mut(&tid) {
                            tab.url = nav_str.to_string();
                            tab.is_loading = true;
                            tab.is_sleeping = false;
                            tab.is_secure = nav_str.starts_with("https://");
                            tab.last_accessed = Utc::now().timestamp();
                            emit_tab_updated(&app_nav, tab);
                        }
                    }
                }
            }
            true
        })
        .on_page_load(move |webview, payload| {
            let page_url = payload.url().as_str().to_string();
            if is_internal_or_error_url(&page_url) {
                return;
            }
            let Some(state) = app_load.try_state::<AppState>() else {
                return;
            };
            let Some(tid) = resolve_tab_id_for_wv(&state, &lbl_load) else {
                return;
            };

            match payload.event() {
                PageLoadEvent::Started => {
                    record_last_requested_url(&state, &tid, &page_url);
                    if let Ok(mut tabs) = state.tabs.lock() {
                        if let Some(tab) = tabs.get_mut(&tid) {
                            tab.url = page_url;
                            tab.is_loading = true;
                            tab.is_sleeping = false;
                            tab.is_secure = tab.url.starts_with("https://");
                            emit_tab_updated(&app_load, tab);
                        }
                    }
                }
                PageLoadEvent::Finished => {
                    let (can_go_back, can_go_forward) =
                        update_tab_history(&state, &tid, &page_url, "");

                    let (is_muted, zoom_level) = if let Ok(mut tabs) = state.tabs.lock() {
                        if let Some(tab) = tabs.get_mut(&tid) {
                            tab.url = page_url.clone();
                            tab.is_loading = false;
                            tab.is_sleeping = false;
                            tab.is_secure = page_url.starts_with("https://");
                            tab.can_go_back = can_go_back;
                            tab.can_go_forward = can_go_forward;
                            tab.last_accessed = Utc::now().timestamp();
                            emit_tab_updated(&app_load, tab);
                            (tab.is_muted, tab.zoom_level)
                        } else {
                            (false, 1.0)
                        }
                    } else {
                        (false, 1.0)
                    };

                    if let Ok(mut last_active) = state.tab_last_active.lock() {
                        last_active.insert(tid.clone(), Instant::now());
                    }

                    let is_active_now = state
                        .active_tab_id
                        .lock()
                        .ok()
                        .and_then(|g| g.clone())
                        .as_deref()
                        == Some(tid.as_str());
                    if is_active_now && !state.is_overlay_active() {
                        let app_show = app_load.clone();
                        let lbl_show = lbl_load.clone();
                        let _ = app_load.clone().run_on_main_thread(move || {
                            if let Some(st) = app_show.try_state::<AppState>() {
                                if !st.is_overlay_active() {
                                    invalidate_webview_geometry_cache(&st, &lbl_show);
                                    let bounds = st.viewport.lock().map(|g| *g).unwrap_or_default();
                                    let visible = st.viewport_visible.lock().map(|g| *g).unwrap_or(true);
                                    if visible {
                                        apply_safe_viewport_bounds(&app_show, &st, &bounds, true);
                                    }
                                }
                            }
                        });
                    }
                    if (zoom_level - 1.0).abs() > 0.01 {
                        let _ = webview.set_zoom(zoom_level);
                    }
                    if is_muted {
                        let _ = webview.eval(build_mute_script(true));
                    }

                    // Sync Kova Shield cosmetic CSS state for this domain
                    let shield_enabled = state
                        .shield
                        .read()
                        .map(|s| s.is_url_protection_enabled(&page_url))
                        .unwrap_or(true);
                    let _ = webview.eval(format!(
                        "(() => {{ window.__kovaShieldEnabled = {}; }})();",
                        if shield_enabled { "true" } else { "false" }
                    ));

                    if state.privacy_blur.lock().map(|g| *g).unwrap_or(false) {
                        let _ = webview.eval(PRIVACY_BLUR_ON_JS);
                    }

                    // One-time Ask Gemini auto-fill if a pending prompt is stored for this tab
                    if page_url.starts_with("https://gemini.google.com") {
                        let pending_prompt = state
                            .pending_ai_prompts
                            .lock()
                            .ok()
                            .and_then(|mut map| map.remove(&tid));
                        if let Some(prompt) = pending_prompt {
                            let _ = webview.eval(build_gemini_autofill_js(&prompt));
                        }
                    }

                    // Inject cached enabled Userscripts & fallback Chrome extension content scripts (0 SQLite locks)
                    if let Ok(scripts) = state.cached_userscripts.read() {
                        for sc in scripts.iter() {
                            if sc.enabled
                                && extensions::userscript_matches(&sc.match_pattern, &page_url)
                            {
                                let _ = webview.eval(format!(
                                    "(() => {{ try {{ {} }} catch (e) {{ console.error('[kova-userscript]', e); }} }})();",
                                    sc.code
                                ));
                            }
                        }
                    }
                    if let Ok(exts) = state.cached_extensions.read() {
                        for ext in exts.iter() {
                            if ext.enabled
                                && ext.webview_ext_id.is_none()
                                && ext.has_content_scripts
                            {
                                for js in
                                    extensions::build_content_scripts_for_url(ext, &page_url)
                                {
                                    let _ = webview.eval(js);
                                }
                            }
                        }
                    }

                    // Extract metadata & queue async batched DB writes (0ms disk blocking)
                    let app_meta = app_load.clone();
                    let tid_meta = tid.clone();
                    let url_meta = page_url.clone();
                    let _ = webview.eval_with_callback(METADATA_EXTRACT_JS, move |raw| {
                        let Some(meta) = parse_eval_json::<ExtractedMetadata>(&raw) else {
                            return;
                        };
                        let Some(state) = app_meta.try_state::<AppState>() else {
                            return;
                        };
                        let title = if meta.title.is_empty() {
                            Url::parse(&url_meta)
                                .ok()
                                .and_then(|u| u.host_str().map(str::to_string))
                                .unwrap_or_else(|| url_meta.clone())
                        } else {
                            meta.title
                        };
                        let blocked_now = state.tab_counter(&tid_meta).load(Ordering::Relaxed);
                        let updated_tab = state.tabs.lock().ok().and_then(|mut tabs| {
                            tabs.get_mut(&tid_meta).map(|tab| {
                                tab.title = title.clone();
                                if let Some(fav) = meta.favicon.clone() {
                                    tab.favicon = Some(fav);
                                }
                                tab.theme_color = meta.theme_color.clone();
                                tab.blocked_count = blocked_now;
                                tab.last_accessed = Utc::now().timestamp();
                                tab.clone()
                            })
                        });
                        if let Some(tab) = updated_tab {
                            state.enqueue_db_write(DbWriteOp::UpsertTab(tab.clone()));
                            if !tab.is_private {
                                state.enqueue_db_write(DbWriteOp::RecordVisit {
                                    url: tab.url.clone(),
                                    title: tab.title.clone(),
                                    favicon: tab.favicon.clone(),
                                });
                            }
                            emit_tab_updated(&app_meta, &tab);
                            emit_shield_stats_debounced(&app_meta, &state);
                        }
                    });
                }
            }
        });

    #[cfg(not(target_os = "windows"))]
    {
        builder = builder.on_new_window(move |url, _features| {
            if url.scheme().eq_ignore_ascii_case("blob")
                || crate::kova_shield::KovaShield::is_direct_download_url(url.as_str())
            {
                return NewWindowResponse::Allow;
            }
            let _ = app_new_win.emit_to("main", "open-url-in-new-tab", url.to_string());
            NewWindowResponse::Deny
        });
    }

    #[cfg(not(target_os = "windows"))]
    {
        builder = builder.on_download(move |_webview, event| {
            match event {
                DownloadEvent::Requested { url, destination } => {
                    let filename = destination
                        .file_name()
                        .and_then(|s| s.to_str())
                        .unwrap_or("download.bin")
                        .to_string();
                    let item = DownloadItem {
                        id: Uuid::new_v4().to_string(),
                        url: url.to_string(),
                        filename,
                        filepath: destination.to_string_lossy().to_string(),
                        total_bytes: 0,
                        received_bytes: 0,
                        status: "in_progress".to_string(),
                        started_at: Utc::now().timestamp(),
                    };
                    if let Some(state) = app_dl.try_state::<AppState>() {
                        if let Ok(mut active) = state.active_downloads.lock() {
                            active.insert(item.url.clone(), item.clone());
                        }
                        state.enqueue_db_write(DbWriteOp::UpsertDownload(item.clone()));
                    }
                    let _ = app_dl.emit_to("main", "download-updated", item);
                }
                DownloadEvent::Finished { url, path, success } => {
                    if let Some(state) = app_dl.try_state::<AppState>() {
                        let existing = state
                            .active_downloads
                            .lock()
                            .ok()
                            .and_then(|mut map| map.remove(url.as_str()));
                        let final_path = path.unwrap_or_else(|| {
                            existing
                                .as_ref()
                                .map(|d| PathBuf::from(&d.filepath))
                                .unwrap_or_default()
                        });
                        let size = fs::metadata(&final_path).map(|m| m.len() as i64).unwrap_or(0);
                        let item = DownloadItem {
                            id: existing
                                .as_ref()
                                .map(|d| d.id.clone())
                                .unwrap_or_else(|| Uuid::new_v4().to_string()),
                            url: url.to_string(),
                            filename: final_path
                                .file_name()
                                .and_then(|s| s.to_str())
                                .unwrap_or("download")
                                .to_string(),
                            filepath: final_path.to_string_lossy().to_string(),
                            total_bytes: size,
                            received_bytes: size,
                            status: if success {
                                "completed".to_string()
                            } else {
                                "interrupted".to_string()
                            },
                            started_at: existing
                                .map(|d| d.started_at)
                                .unwrap_or_else(|| Utc::now().timestamp()),
                        };
                        state.enqueue_db_write(DbWriteOp::UpsertDownload(item.clone()));
                        let _ = app_dl.emit_to("main", "download-updated", item);
                    }
                }
                _ => {}
            }
            true
        });
    }

    if !is_private {
        builder = builder.data_directory(profile_dir);
    }

    let (safe_x, safe_y, safe_w, safe_h) = match app.try_state::<AppState>() {
        Some(state) => compute_safe_bounds(app, &state, bounds),
        None => compute_safe_bounds_with_min_y(app, 72.0, bounds),
    };

    let child = window
        .add_child(
            builder,
            LogicalPosition::new(safe_x, safe_y),
            LogicalSize::new(safe_w, safe_h),
        )
        .map_err(|e| format!("Failed attaching child webview '{wv_label}': {e}"))?;

    if let Some(state) = app.try_state::<AppState>() {
        if let Ok(mut bc) = state.webview_bounds_cache.lock() {
            bc.insert(wv_label.to_string(), (safe_x, safe_y, safe_w, safe_h));
        }
        if let Ok(mut vc) = state.webview_visibility_cache.lock() {
            vc.insert(wv_label.to_string(), initial_url.is_some());
        }
    }

    if initial_url.is_none() {
        let _ = child.hide();
    }

    #[cfg(target_os = "windows")]
    attach_native_webview2_hooks(app, &child, wv_label, initial_url, is_prewarmed);

    #[cfg(not(target_os = "windows"))]
    {
        if is_prewarmed {
            if let Some(state) = app.try_state::<AppState>() {
                let prev = state.prewarming_in_flight.load(Ordering::Acquire);
                if prev > 0 {
                    state.prewarming_in_flight.fetch_sub(1, Ordering::Release);
                }
                if let Ok(mut pool) = state.prewarmed_labels.lock() {
                    pool.push_back(wv_label.to_string());
                }
            }
        }
        if let Some(target) = initial_url {
            if let Ok(u) = Url::parse(&target) {
                let _ = child.navigate(u);
            }
        }
    }

    Ok(())
}

/// Keeps 1-2 initialized non-private WebView2 children ready in RAM so opening/navigating a new tab takes 0ms.
pub fn ensure_prewarmed_pool(app: &AppHandle) {
    let Some(state) = app.try_state::<AppState>() else {
        return;
    };
    let target_pool = 1usize;

    let ready_len = state
        .prewarmed_labels
        .lock()
        .ok()
        .map(|mut q| {
            q.retain(|lbl| app.get_webview(lbl).is_some());
            q.len()
        })
        .unwrap_or(0);
    let in_flight = state.prewarming_in_flight.load(Ordering::Acquire);
    if ready_len + in_flight >= target_pool {
        return;
    }

    let Ok(pdir) = profile_data_dir(&state.app_data_dir) else {
        return;
    };
    let bounds = state.viewport.lock().map(|g| *g).unwrap_or_default();
    let warm_label = format!("wv-warm-{}", Uuid::new_v4());

    // Only push to `prewarmed_labels` after `attach_native_webview2_hooks` finishes on the WebView!
    state.prewarming_in_flight.fetch_add(1, Ordering::Release);
    if spawn_raw_webview(app, &warm_label, &bounds, false, pdir, None, true).is_err() {
        let prev = state.prewarming_in_flight.load(Ordering::Acquire);
        if prev > 0 {
            state.prewarming_in_flight.fetch_sub(1, Ordering::Release);
        }
        return;
    }

    if ready_len + in_flight + 1 < target_pool {
        let app_more = app.clone();
        tauri::async_runtime::spawn(async move {
            tokio::time::sleep(Duration::from_millis(250)).await;
            let _ = app_more.clone().run_on_main_thread(move || {
                ensure_prewarmed_pool(&app_more);
            });
        });
    }
}

fn schedule_pool_replenish(app: &AppHandle) {
    let app_bg = app.clone();
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(Duration::from_millis(2500)).await;
        let _ = app_bg.clone().run_on_main_thread(move || {
            ensure_prewarmed_pool(&app_bg);
        });
    });
}

pub fn spawn_or_claim_tab_webview(
    app: &AppHandle,
    state: &AppState,
    tab_id: &str,
    target_url: &str,
    bounds: &ViewportBounds,
    is_private: bool,
) -> Result<(), String> {
    let perf_host = Url::parse(target_url)
        .ok()
        .and_then(|u| u.host_str().map(str::to_string))
        .unwrap_or_else(|| target_url.to_string());
    if let Some(wv) = get_tab_webview(app, state, tab_id) {
        if let Some(lbl) = state
            .tab_webview_labels
            .lock()
            .ok()
            .and_then(|m| m.get(tab_id).cloned())
        {
            invalidate_webview_geometry_cache(state, &lbl);
        }
        record_last_requested_url(state, tab_id, target_url);
        let parsed = Url::parse(target_url).map_err(|e| e.to_string())?;
        if let Ok(mut map) = state.nav_perf.lock() {
            map.insert(tab_id.to_string(), (Instant::now(), perf_host.clone(), "existing"));
        }
        eprintln!("[Kova][Perf] t2_navigate host={perf_host} mode=existing");
        if wv.navigate(parsed).is_ok() {
            return Ok(());
        }
        // Stale or dead webview handle: tear down and recreate cleanly below
        let _ = close_tab_webview(app, state, tab_id);
    }

    let _ = Url::parse(target_url).map_err(|e| format!("Invalid URL '{target_url}': {e}"))?;

    // Non-private tabs claim a fully-initialized pre-warmed pool WebView when available
    if !is_private {
        let warm_opt = state.prewarmed_labels.lock().ok().and_then(|mut q| {
            while let Some(lbl) = q.pop_front() {
                if app.get_webview(&lbl).is_some() {
                    return Some(lbl);
                }
            }
            None
        });
        if let Some(warm_lbl) = warm_opt {
            if let Ok(mut m) = state.tab_webview_labels.lock() {
                m.insert(tab_id.to_string(), warm_lbl.clone());
            }
            if let Ok(mut rev) = state.webview_label_to_tab.lock() {
                rev.insert(warm_lbl.clone(), tab_id.to_string());
            }
            invalidate_webview_geometry_cache(state, &warm_lbl);
            update_hot_meta_for_tab(state, &warm_lbl, tab_id, target_url);
            record_last_requested_url(state, tab_id, target_url);
            if let Some(wv) = app.get_webview(&warm_lbl) {
                let parsed = Url::parse(target_url).map_err(|e| e.to_string())?;
                if let Ok(mut map) = state.nav_perf.lock() {
                    map.insert(tab_id.to_string(), (Instant::now(), perf_host.clone(), "pool"));
                }
                eprintln!("[Kova][Perf] t2_navigate host={perf_host} mode=pool");
                if wv.navigate(parsed).is_ok() {
                    schedule_pool_replenish(app);
                    return Ok(());
                }
                let _ = close_tab_webview(app, state, tab_id);
            }
        }
    }

    let pdir = profile_data_dir(&state.app_data_dir)?;
    let lbl = format!("wv-{}", Uuid::new_v4());
    if let Ok(mut m) = state.tab_webview_labels.lock() {
        m.insert(tab_id.to_string(), lbl.clone());
    }
    if let Ok(mut rev) = state.webview_label_to_tab.lock() {
        rev.insert(lbl.clone(), tab_id.to_string());
    }
    invalidate_webview_geometry_cache(state, &lbl);
    update_hot_meta_for_tab(state, &lbl, tab_id, target_url);
    record_last_requested_url(state, tab_id, target_url);

    if let Ok(mut map) = state.nav_perf.lock() {
        map.insert(tab_id.to_string(), (Instant::now(), perf_host.clone(), "cold"));
    }
    eprintln!("[Kova][Perf] t2_navigate host={perf_host} mode=cold");

    spawn_raw_webview(
        app,
        &lbl,
        bounds,
        is_private,
        pdir,
        Some(target_url.to_string()),
        false,
    )?;

    if !is_private {
        schedule_pool_replenish(app);
    }
    Ok(())
}

pub fn close_tab_webview(app: &AppHandle, state: &AppState, tab_id: &str) -> Result<(), String> {
    let lbl_opt = state
        .tab_webview_labels
        .lock()
        .ok()
        .and_then(|mut m| m.remove(tab_id));
    if let Some(lbl) = lbl_opt {
        if let Ok(mut rev) = state.webview_label_to_tab.lock() {
            rev.remove(&lbl);
        }
        if let Ok(mut hm) = state.webview_hot_meta.write() {
            hm.remove(&lbl);
        }
        if let Ok(mut bc) = state.webview_bounds_cache.lock() {
            bc.remove(&lbl);
        }
        if let Ok(mut vc) = state.webview_visibility_cache.lock() {
            vc.remove(&lbl);
        }
        if let Ok(mut toks) = state.webview_tokens.lock() {
            toks.remove(&lbl);
        }
        if let Some(wv) = app.get_webview(&lbl) {
            wv.close()
                .map_err(|e| format!("Failed closing webview '{lbl}': {e}"))?;
        }
    }
    Ok(())
}

pub fn reload_tab_webview(app: &AppHandle, state: &AppState, tab_id: &str) -> Result<(), String> {
    if let Some(wv) = get_tab_webview(app, state, tab_id) {
        wv.reload().map_err(|e| e.to_string())?;
    }
    Ok(())
}

pub fn stop_tab_webview(app: &AppHandle, state: &AppState, tab_id: &str) -> Result<(), String> {
    if let Some(wv) = get_tab_webview(app, state, tab_id) {
        wv.eval("window.stop();").map_err(|e| e.to_string())?;
    }
    Ok(())
}

pub fn go_back_webview(app: &AppHandle, state: &AppState, tab_id: &str) -> Result<(), String> {
    if let Some(wv) = get_tab_webview(app, state, tab_id) {
        #[cfg(target_os = "windows")]
        {
            wv.with_webview(|pwv| unsafe {
                if let Ok(core) = pwv.controller().CoreWebView2() {
                    let _ = core.GoBack();
                }
            })
            .map_err(|e| e.to_string())?;
        }
        #[cfg(not(target_os = "windows"))]
        {
            wv.eval("window.history.back();").map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}

pub fn go_forward_webview(app: &AppHandle, state: &AppState, tab_id: &str) -> Result<(), String> {
    if let Some(wv) = get_tab_webview(app, state, tab_id) {
        #[cfg(target_os = "windows")]
        {
            wv.with_webview(|pwv| unsafe {
                if let Ok(core) = pwv.controller().CoreWebView2() {
                    let _ = core.GoForward();
                }
            })
            .map_err(|e| e.to_string())?;
        }
        #[cfg(not(target_os = "windows"))]
        {
            wv.eval("window.history.forward();")
                .map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}

pub fn zoom_tab_webview(
    app: &AppHandle,
    state: &AppState,
    tab_id: &str,
    zoom_level: f64,
) -> Result<(), String> {
    let clamped = zoom_level.clamp(0.5, 2.5);
    if let Some(wv) = get_tab_webview(app, state, tab_id) {
        #[cfg(target_os = "windows")]
        {
            wv.with_webview(move |pwv| unsafe {
                let _ = pwv.controller().SetZoomFactor(clamped);
            })
            .map_err(|e| e.to_string())?;
        }
        #[cfg(not(target_os = "windows"))]
        {
            wv.set_zoom(clamped).map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}

fn build_mute_script(muted: bool) -> String {
    let val = if muted { "true" } else { "false" };
    format!(
        r#"(() => {{
  window.__kovaMuted = {val};
  document.querySelectorAll('audio, video').forEach((el) => {{
    el.muted = Boolean(window.__kovaMuted);
  }});
}})();"#
    )
}

pub fn mute_tab_webview(
    app: &AppHandle,
    state: &AppState,
    tab_id: &str,
    muted: bool,
) -> Result<(), String> {
    if let Some(wv) = get_tab_webview(app, state, tab_id) {
        wv.eval(build_mute_script(muted)).map_err(|e| e.to_string())?;
    }
    Ok(())
}

pub fn toggle_tab_media_play_pause(
    app: &AppHandle,
    state: &AppState,
    tab_id: &str,
) -> Result<(), String> {
    if let Some(wv) = get_tab_webview(app, state, tab_id) {
        wv.eval(
            r#"(() => {
  const media = Array.from(document.querySelectorAll('video, audio'));
  const playing = media.find((m) => !m.paused);
  if (playing) playing.pause();
  else if (media[0]) media[0].play?.();
})();"#,
        )
        .map_err(|e| e.to_string())?;
    }
    Ok(())
}

pub fn open_devtools_webview(app: &AppHandle, state: &AppState, tab_id: &str) -> Result<(), String> {
    let wv = get_tab_webview(app, state, tab_id)
        .ok_or_else(|| format!("No active web content to inspect for tab '{tab_id}'"))?;
    wv.open_devtools();
    Ok(())
}

pub fn eval_in_tab_webview(
    app: &AppHandle,
    state: &AppState,
    tab_id: &str,
    js: &str,
) -> Result<(), String> {
    let wv = get_tab_webview(app, state, tab_id)
        .ok_or_else(|| format!("WebView for tab '{tab_id}' not found"))?;
    wv.eval(js).map_err(|e| e.to_string())
}

pub async fn eval_tab_raw_async(
    app: &AppHandle,
    state: &AppState,
    tab_id: &str,
    script: &str,
    timeout_ms: u64,
) -> Result<String, String> {
    let wv = get_tab_webview(app, state, tab_id)
        .ok_or_else(|| format!("WebView for tab '{tab_id}' is not materialized"))?;
    let (tx, rx) = tokio::sync::oneshot::channel::<String>();
    let tx_slot = std::sync::Arc::new(std::sync::Mutex::new(Some(tx)));

    wv.eval_with_callback(script, move |raw| {
        if let Ok(mut guard) = tx_slot.lock() {
            if let Some(sender) = guard.take() {
                let decoded = serde_json::from_str::<String>(&raw).unwrap_or(raw);
                let _ = sender.send(decoded);
            }
        }
    })
    .map_err(|e| format!("Failed evaluating script on tab '{tab_id}': {e}"))?;

    tokio::time::timeout(Duration::from_millis(timeout_ms), rx)
        .await
        .map_err(|_| "Timed out waiting for WebView response".to_string())?
        .map_err(|_| "WebView eval channel closed".to_string())
}

fn compute_safe_bounds_with_min_y(
    app: &AppHandle,
    min_y: f64,
    bounds: &ViewportBounds,
) -> (f64, f64, f64, f64) {
    let main_win = app.get_window("main");
    let is_maximized = main_win
        .as_ref()
        .and_then(|w| w.is_maximized().ok())
        .unwrap_or(false);

    let (eff_x, eff_y, eff_w, eff_h) = if bounds.width >= 200.0 && bounds.height >= 200.0 {
        (bounds.x, bounds.y, bounds.width, bounds.height)
    } else {
        let (win_w, win_h) = main_win
            .as_ref()
            .and_then(|w| {
                let sz = w.inner_size().ok()?;
                let scale = w.scale_factor().ok().unwrap_or(1.0).max(0.5);
                Some((sz.width as f64 / scale, sz.height as f64 / scale))
            })
            .filter(|(w, h)| *w >= 200.0 && *h >= 200.0)
            .unwrap_or((1280.0, 820.0));
        let fallback_x = bounds.x.max(0.0);
        let fallback_y = bounds.y.max(min_y);
        (
            fallback_x,
            fallback_y,
            (win_w - fallback_x).max(200.0),
            (win_h - fallback_y).max(200.0),
        )
    };

    let safe_y = eff_y.max(min_y);
    let y_delta = (safe_y - eff_y).max(0.0);

    if is_maximized {
        (
            eff_x.max(0.0),
            safe_y,
            eff_w.max(200.0),
            (eff_h - y_delta).max(200.0),
        )
    } else {
        let inset = 4.0;
        let x = eff_x.max(inset);
        let x_delta = (x - eff_x).max(0.0);
        let w = (eff_w - x_delta - inset).max(200.0);
        let h = (eff_h - y_delta - inset).max(200.0);
        (x, safe_y, w, h)
    }
}

fn compute_safe_bounds(
    app: &AppHandle,
    state: &AppState,
    bounds: &ViewportBounds,
) -> (f64, f64, f64, f64) {
    compute_safe_bounds_with_min_y(app, state.min_chrome_height(), bounds)
}

#[inline]
fn set_webview_bounds_and_visibility(
    state: &AppState,
    label: &str,
    webview: &tauri::Webview,
    bounds: Option<(f64, f64, f64, f64)>,
    visible: bool,
) {
    let vis_changed = {
        let mut cache = state.webview_visibility_cache.lock().ok();
        match cache.as_mut() {
            Some(map) => {
                let prev = map.get(label).copied();
                if prev != Some(visible) {
                    map.insert(label.to_string(), visible);
                    true
                } else {
                    false
                }
            }
            None => true,
        }
    };

    if let Some((x, y, w, h)) = bounds {
        let changed = {
            let mut cache = state.webview_bounds_cache.lock().ok();
            match cache.as_mut() {
                Some(map) => {
                    let prev = map.get(label).copied();
                    let diff = match prev {
                        Some((px, py, pw, ph)) => {
                            (px - x).abs() >= 0.5
                                || (py - y).abs() >= 0.5
                                || (pw - w).abs() >= 0.5
                                || (ph - h).abs() >= 0.5
                        }
                        None => true,
                    };
                    if diff {
                        map.insert(label.to_string(), (x, y, w, h));
                    }
                    diff
                }
                None => true,
            }
        };
        if changed || (visible && vis_changed) {
            let _ = webview.set_position(LogicalPosition::new(x, y));
            let _ = webview.set_size(LogicalSize::new(w, h));
        }
    }

    if visible {
        // Ensure WRY Win32 child container HWND is shown (critical for pre-warmed tabs created hidden)
        let _ = webview.show();
        #[cfg(target_os = "windows")]
        {
            let _ = webview.with_webview(move |pwv| unsafe {
                use windows::Win32::Foundation::HWND;
                use windows::Win32::Graphics::Gdi::{
                    InvalidateRect, RedrawWindow, RDW_ALLCHILDREN, RDW_INVALIDATE, RDW_UPDATENOW,
                };
                let ctrl = pwv.controller();
                let _ = ctrl.SetIsVisible(true);
                let _ = ctrl.NotifyParentWindowPositionChanged();
                let mut parent = HWND::default();
                if ctrl.ParentWindow(&mut parent).is_ok() && !parent.0.is_null() {
                    let _ = InvalidateRect(Some(parent), None, false);
                    let _ = RedrawWindow(
                        Some(parent),
                        None,
                        None,
                        RDW_INVALIDATE | RDW_ALLCHILDREN | RDW_UPDATENOW,
                    );
                }
            });
        }
    } else if vis_changed {
        #[cfg(target_os = "windows")]
        {
            let _ = webview.with_webview(move |pwv| unsafe {
                let _ = pwv.controller().SetIsVisible(false);
            });
        }
        let _ = webview.hide();
    }
}

pub fn apply_fullscreen_physical_bounds(app: &AppHandle, state: &AppState) {
    let active_lbl = state.active_tab_id.lock().ok().and_then(|g| {
        g.as_deref().and_then(|tid| {
            state
                .tab_webview_labels
                .lock()
                .ok()
                .and_then(|m| m.get(tid).cloned())
        })
    });
    let Some(win) = app.get_window("main") else {
        return;
    };
    let (phys_w, phys_h) = window_win32::get_window_client_rect(&win).unwrap_or_else(|| {
        let sz = win.inner_size().unwrap_or(tauri::PhysicalSize { width: 1920, height: 1080 });
        (sz.width as i32, sz.height as i32)
    });
    if phys_w < 100 || phys_h < 100 {
        return;
    }

    for (label, webview) in app.webviews() {
        if label == "main" {
            continue;
        }
        let is_active = active_lbl.as_deref() == Some(label.as_str());
        if is_active {
            let _ = webview.show();
            #[cfg(target_os = "windows")]
            {
                let _ = webview.with_webview(move |pwv| unsafe {
                    use webview2_com::Microsoft::Web::WebView2::Win32::COREWEBVIEW2_MOVE_FOCUS_REASON_PROGRAMMATIC;
                    use windows::Win32::Foundation::{HWND, RECT};
                    use windows::Win32::Graphics::Gdi::{
                        InvalidateRect, RedrawWindow, RDW_ALLCHILDREN, RDW_INVALIDATE,
                        RDW_UPDATENOW,
                    };
                    let ctrl = pwv.controller();
                    let _ = ctrl.SetBounds(RECT {
                        left: 0,
                        top: 0,
                        right: phys_w,
                        bottom: phys_h,
                    });
                    let _ = ctrl.SetIsVisible(true);
                    let _ = ctrl.NotifyParentWindowPositionChanged();
                    let _ = ctrl.MoveFocus(COREWEBVIEW2_MOVE_FOCUS_REASON_PROGRAMMATIC);
                    let mut parent = HWND::default();
                    if ctrl.ParentWindow(&mut parent).is_ok() && !parent.0.is_null() {
                        let _ = InvalidateRect(Some(parent), None, false);
                        let _ = RedrawWindow(
                            Some(parent),
                            None,
                            None,
                            RDW_INVALIDATE | RDW_ALLCHILDREN | RDW_UPDATENOW,
                        );
                    }
                });
            }
            if let Ok(mut vc) = state.webview_visibility_cache.lock() {
                vc.insert(label, true);
            }
        } else {
            set_webview_bounds_and_visibility(state, &label, &webview, None, false);
        }
    }
}

pub fn apply_safe_viewport_bounds(
    app: &AppHandle,
    state: &AppState,
    bounds: &ViewportBounds,
    visible: bool,
) {
    if state.html_fullscreen.lock().map(|g| *g).unwrap_or(false) {
        apply_fullscreen_physical_bounds(app, state);
        return;
    }
    let overlay_active = state.is_overlay_active();
    let effective_visible = visible && !overlay_active;
    let (safe_x, safe_y, safe_w, safe_h) = compute_safe_bounds(app, state, bounds);

    let active_tab_id = state.active_tab_id.lock().ok().and_then(|g| g.clone());
    let split_pair = state.split_view.lock().ok().and_then(|g| g.clone());

    let active_wv_label = active_tab_id.as_deref().and_then(|tid| {
        state
            .tab_webview_labels
            .lock()
            .ok()
            .and_then(|m| m.get(tid).cloned())
    });

    if let Some((ref left_id, ref right_id, ratio)) = split_pair {
        let is_split_active = active_tab_id
            .as_deref()
            .map(|id| id == left_id || id == right_id)
            .unwrap_or(false);

        if is_split_active && effective_visible && safe_w >= 220.0 && safe_h >= 100.0 {
            let left_lbl = state
                .tab_webview_labels
                .lock()
                .ok()
                .and_then(|m| m.get(left_id).cloned());
            let right_lbl = state
                .tab_webview_labels
                .lock()
                .ok()
                .and_then(|m| m.get(right_id).cloned());

            let clamped = ratio.clamp(0.25, 0.75);
            let gap = 6.0;
            let left_w = ((safe_w - gap) * clamped).round().max(100.0);
            let right_x = safe_x + left_w + gap;
            let right_w = (safe_w - left_w - gap).max(100.0);

            for (label, webview) in app.webviews() {
                if label == "main" {
                    continue;
                }
                if left_lbl.as_deref() == Some(label.as_str()) {
                    set_webview_bounds_and_visibility(
                        state,
                        &label,
                        &webview,
                        Some((safe_x, safe_y, left_w, safe_h)),
                        true,
                    );
                } else if right_lbl.as_deref() == Some(label.as_str()) {
                    set_webview_bounds_and_visibility(
                        state,
                        &label,
                        &webview,
                        Some((right_x, safe_y, right_w, safe_h)),
                        true,
                    );
                } else {
                    set_webview_bounds_and_visibility(state, &label, &webview, None, false);
                }
            }
            return;
        }
    }

    for (label, webview) in app.webviews() {
        if label == "main" {
            continue;
        }
        let is_active = active_wv_label.as_deref() == Some(label.as_str());
        if is_active && effective_visible && safe_w >= 100.0 && safe_h >= 100.0 {
            set_webview_bounds_and_visibility(
                state,
                &label,
                &webview,
                Some((safe_x, safe_y, safe_w, safe_h)),
                true,
            );
        } else {
            set_webview_bounds_and_visibility(state, &label, &webview, None, false);
        }
    }
}

pub fn handle_window_resized(app: &AppHandle, physical_w: u32, physical_h: u32) {
    if physical_w < 100 || physical_h < 100 {
        return;
    }
    let Some(window) = app.get_window("main") else {
        return;
    };
    let Some(state) = app.try_state::<AppState>() else {
        return;
    };

    let scale = window.scale_factor().unwrap_or(1.0).max(0.5);
    let lw = (physical_w as f64) / scale;
    let lh = (physical_h as f64) / scale;

    let is_fs = state.html_fullscreen.lock().map(|g| *g).unwrap_or(false);
    if is_fs {
        apply_fullscreen_physical_bounds(app, &state);
        return;
    }
    let (sidebar_w, ai_w) = state
        .chrome_layout
        .lock()
        .ok()
        .map(|l| {
            let sw = if l.layout_mode == "vertical" && !l.sidebar_collapsed {
                240.0
            } else {
                0.0
            };
            (sw, 0.0)
        })
        .unwrap_or((0.0, 0.0));
    let top_h = state.min_chrome_height();

    let bounds = ViewportBounds {
        x: sidebar_w,
        y: top_h,
        width: (lw - sidebar_w - ai_w).max(1.0),
        height: (lh - top_h).max(1.0),
    };
    if let Ok(mut vp) = state.viewport.lock() {
        *vp = bounds;
    }

    let visible = state.viewport_visible.lock().map(|g| *g).unwrap_or(true);
    let split_active = state.split_view.lock().ok().and_then(|g| g.clone()).is_some();
    let is_external = split_active
        || state
            .active_tab_id
            .lock()
            .ok()
            .and_then(|id| {
                id.as_ref().and_then(|tid| {
                    state
                        .tabs
                        .lock()
                        .ok()
                        .and_then(|tabs| tabs.get(tid).map(|t| !is_internal_or_error_url(&t.url)))
                })
            })
            .unwrap_or(false);

    apply_safe_viewport_bounds(app, &state, &bounds, visible && is_external);
}

pub fn apply_privacy_blur_to_webviews(app: &AppHandle, enabled: bool) {
    let script = if enabled {
        PRIVACY_BLUR_ON_JS
    } else {
        PRIVACY_BLUR_OFF_JS
    };
    let warm: Vec<String> = app
        .try_state::<AppState>()
        .and_then(|s| s.prewarmed_labels.lock().ok().map(|q| q.iter().cloned().collect()))
        .unwrap_or_default();
    for (label, webview) in app.webviews() {
        if label == "main" || warm.iter().any(|w| w == &label) {
            continue;
        }
        let _ = webview.eval(script);
    }
}

pub fn push_shield_cosmetic_state(app: &AppHandle, state: &AppState) {
    let pairs: Vec<(String, String)> = state
        .tabs
        .lock()
        .ok()
        .map(|tabs| {
            tabs.iter()
                .filter(|(_, t)| !is_internal_or_error_url(&t.url) && !t.is_sleeping)
                .map(|(id, t)| (id.clone(), t.url.clone()))
                .collect()
        })
        .unwrap_or_default();
    let Ok(shield) = state.shield.read() else {
        return;
    };
    for (tid, url) in pairs {
        let on = shield.is_url_protection_enabled(&url);
        let script = if on {
            "(() => { window.__kovaShieldEnabled = true; })();"
        } else {
            "(() => { window.__kovaShieldEnabled = false; document.getElementById('kova-shield-css')?.remove(); })();"
        };
        let _ = eval_in_tab_webview(app, state, &tid, script);
    }
}

pub fn attach_shell_mic_permission(app: &AppHandle) {
    #[cfg(target_os = "windows")]
    {
        use webview2_com::Microsoft::Web::WebView2::Win32::{
            COREWEBVIEW2_PERMISSION_KIND, COREWEBVIEW2_PERMISSION_KIND_MICROPHONE,
            COREWEBVIEW2_PERMISSION_STATE_ALLOW,
        };
        use webview2_com::{take_pwstr, PermissionRequestedEventHandler};
        use windows_core::PWSTR;

        let Some(main_wv) = app.get_webview("main") else {
            return;
        };
        let _ = main_wv.with_webview(|pwv| unsafe {
            let Ok(core) = pwv.controller().CoreWebView2() else {
                return;
            };
            let mut token: i64 = 0;
            let _ = core.add_PermissionRequested(
                &PermissionRequestedEventHandler::create(Box::new(|_sender, args| {
                    let Some(args) = args else {
                        return Ok(());
                    };
                    let mut kind = COREWEBVIEW2_PERMISSION_KIND::default();
                    if args.PermissionKind(&mut kind).is_err()
                        || kind != COREWEBVIEW2_PERMISSION_KIND_MICROPHONE
                    {
                        return Ok(());
                    }
                    let mut uri_pwstr = PWSTR::null();
                    if args.Uri(&mut uri_pwstr).is_err() {
                        return Ok(());
                    }
                    let uri = take_pwstr(uri_pwstr).to_ascii_lowercase();
                    if uri.starts_with("http://tauri.localhost")
                        || uri.starts_with("https://tauri.localhost")
                        || uri.starts_with("tauri://localhost")
                        || uri.starts_with("http://localhost:")
                    {
                        let _ = args.SetState(COREWEBVIEW2_PERMISSION_STATE_ALLOW);
                    }
                    Ok(())
                })),
                &mut token,
            );
        });
    }
    #[cfg(not(target_os = "windows"))]
    let _ = app;
}

pub async fn capture_visible_page(
    app: &AppHandle,
    state: &AppState,
) -> Result<ScreenshotResult, String> {
    let tid = state
        .active_tab_id
        .lock()
        .map_err(|e| e.to_string())?
        .clone()
        .ok_or_else(|| "No active tab".to_string())?;
    let wv = get_tab_webview(app, state, &tid)
        .ok_or_else(|| "Open a website tab to capture a page screenshot.".to_string())?;

    #[cfg(target_os = "windows")]
    {
        use std::sync::{Arc, Mutex};
        use webview2_com::Microsoft::Web::WebView2::Win32::COREWEBVIEW2_CAPTURE_PREVIEW_IMAGE_FORMAT_PNG;
        use webview2_com::CapturePreviewCompletedHandler;
        use windows::Win32::System::Com::STREAM_SEEK_SET;
        use windows::Win32::UI::Shell::SHCreateMemStream;

        let (tx, rx) = tokio::sync::oneshot::channel::<Result<Vec<u8>, String>>();
        let tx_slot = Arc::new(Mutex::new(Some(tx)));

        wv.with_webview(move |pwv| unsafe {
            let Ok(core) = pwv.controller().CoreWebView2() else {
                if let Ok(mut g) = tx_slot.lock() {
                    if let Some(s) = g.take() {
                        let _ = s.send(Err("CoreWebView2 unavailable".to_string()));
                    }
                }
                return;
            };
            let Some(stream) = SHCreateMemStream(None) else {
                if let Ok(mut g) = tx_slot.lock() {
                    if let Some(s) = g.take() {
                        let _ = s.send(Err("SHCreateMemStream failed".to_string()));
                    }
                }
                return;
            };
            let stream_clone = stream.clone();
            let slot = tx_slot.clone();
            let _ = core.CapturePreview(
                COREWEBVIEW2_CAPTURE_PREVIEW_IMAGE_FORMAT_PNG,
                &stream,
                &CapturePreviewCompletedHandler::create(Box::new(move |hr| {
                    let res = if hr.is_err() {
                        Err("CapturePreview COM call failed".to_string())
                    } else if stream_clone.Seek(0, STREAM_SEEK_SET, None).is_err() {
                        Err("Failed seeking screenshot stream".to_string())
                    } else {
                        let mut bytes = Vec::new();
                        let mut chunk = [0u8; 16384];
                        loop {
                            let mut read: u32 = 0;
                            let r = stream_clone.Read(
                                chunk.as_mut_ptr() as *mut _,
                                chunk.len() as u32,
                                Some(&mut read),
                            );
                            if r.is_err() || read == 0 {
                                break;
                            }
                            bytes.extend_from_slice(&chunk[..read as usize]);
                        }
                        Ok(bytes)
                    };
                    if let Ok(mut g) = slot.lock() {
                        if let Some(s) = g.take() {
                            let _ = s.send(res);
                        }
                    }
                    Ok(())
                })),
            );
        })
        .map_err(|e| e.to_string())?;

        let bytes = tokio::time::timeout(Duration::from_secs(6), rx)
            .await
            .map_err(|_| "Screenshot capture timed out".to_string())?
            .map_err(|_| "Screenshot channel closed".to_string())??;

        let dir = app
            .path()
            .picture_dir()
            .or_else(|_| app.path().download_dir())
            .unwrap_or_else(|_| state.app_data_dir.clone())
            .join("Kova Screenshots");
        fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        let filename = format!("kova-{}.png", Utc::now().format("%Y%m%d-%H%M%S"));
        let dest = dir.join(filename);
        fs::write(&dest, &bytes).map_err(|e| format!("Failed writing PNG: {e}"))?;

        let data_url = format!("data:image/png;base64,{}", BASE64.encode(&bytes));
        return Ok(ScreenshotResult {
            path: dest.to_string_lossy().to_string(),
            data_url,
        });
    }

    #[cfg(not(target_os = "windows"))]
    {
        let _ = wv;
        Err("CapturePreview is only supported on Windows WebView2.".to_string())
    }
}

pub fn toggle_reader_mode_webview(
    app: &AppHandle,
    state: &AppState,
    tab_id: &str,
) -> Result<(), String> {
    eval_in_tab_webview(
        app,
        state,
        tab_id,
        r#"(() => {
  const existing = document.getElementById('kova-reader-overlay');
  if (existing) { existing.remove(); document.body.style.overflow = ''; return; }
  const root = document.querySelector('article, main, [role="main"]') || document.body;
  const title = document.title || location.hostname;
  const paragraphs = Array.from(root.querySelectorAll('h1,h2,h3,p,li,blockquote,pre'))
    .map(el => el.outerHTML).filter(Boolean).join('');
  const overlay = document.createElement('div');
  overlay.id = 'kova-reader-overlay';
  overlay.style.cssText = 'position:fixed;inset:0;z-index:2147483646;background:#0e1015;color:#e5e7eb;overflow-y:auto;padding:48px 24px;font-family:"Plus Jakarta Sans",Georgia,serif;';
  overlay.innerHTML = `<div style="max-width:720px;margin:0 auto;line-height:1.75;font-size:18px;">
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:28px;border-bottom:1px solid rgba(255,255,255,0.1);padding-bottom:14px;">
      <span style="font-size:12px;color:#60a5fa;font-weight:600;letter-spacing:0.06em;text-transform:uppercase;">Kova Reader</span>
      <button id="kova-reader-close" style="background:#1d2029;color:#f3f4f6;border:1px solid rgba(255,255,255,0.12);border-radius:8px;padding:6px 14px;cursor:pointer;font-size:12px;">Exit Reader</button>
    </div>
    <h1 style="font-size:30px;line-height:1.25;margin-bottom:24px;color:#fff;">${title.replace(/</g,'&lt;')}</h1>
    <div>${paragraphs || '<p>' + (root.innerText || '').slice(0, 12000).replace(/</g,'&lt;') + '</p>'}</div>
  </div>`;
  document.body.style.overflow = 'hidden';
  document.body.appendChild(overlay);
  document.getElementById('kova-reader-close')?.addEventListener('click', () => {
    overlay.remove();
    document.body.style.overflow = '';
  });
})();"#,
    )
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct FindEvalCounts {
    active_match: usize,
    total_matches: usize,
}

pub fn find_in_page_webview(
    app: &AppHandle,
    state: &AppState,
    tab_id: &str,
    query: &str,
    forward: bool,
) -> Result<(), String> {
    let Some(wv) = get_tab_webview(app, state, tab_id) else {
        let _ = app.emit_to(
            "main",
            "find-in-page-result",
            FindInPageResult {
                tab_id: tab_id.to_string(),
                query: query.to_string(),
                active_match: 0,
                total_matches: 0,
            },
        );
        return Ok(());
    };
    let query_json = serde_json::to_string(query).map_err(|e| e.to_string())?;
    let dir = if forward { 1 } else { -1 };
    let script = format!(
        r#"(() => {{
  const query = {query_json};
  const clearMarks = () => {{
    document.querySelectorAll('mark[data-kova-find]').forEach((m) => {{
      const p = m.parentNode;
      if (p) {{ p.replaceChild(document.createTextNode(m.textContent || ''), m); p.normalize(); }}
    }});
  }};
  if (!query) {{
    clearMarks(); window.__kovaFindQuery = ''; window.__kovaFindIdx = 0;
    return JSON.stringify({{ activeMatch: 0, totalMatches: 0 }});
  }}
  if (window.__kovaFindQuery !== query) {{
    clearMarks(); window.__kovaFindQuery = query; window.__kovaFindIdx = 0;
    const lowerQ = query.toLowerCase();
    const walker = document.createTreeWalker(document.body || document.documentElement, NodeFilter.SHOW_TEXT);
    const nodes = []; let n;
    while ((n = walker.nextNode())) {{
      const tag = n.parentElement ? n.parentElement.tagName : '';
      if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT') continue;
      if (n.nodeValue && n.nodeValue.toLowerCase().includes(lowerQ)) nodes.push(n);
    }}
    for (const tn of nodes) {{
      const text = tn.nodeValue; const lower = text.toLowerCase();
      let pos = 0; let idx = lower.indexOf(lowerQ, pos); if (idx === -1) continue;
      const frag = document.createDocumentFragment();
      while (idx !== -1) {{
        if (idx > pos) frag.appendChild(document.createTextNode(text.slice(pos, idx)));
        const mark = document.createElement('mark');
        mark.setAttribute('data-kova-find', '1');
        mark.textContent = text.slice(idx, idx + query.length);
        frag.appendChild(mark);
        pos = idx + query.length; idx = lower.indexOf(lowerQ, pos);
      }}
      if (pos < text.length) frag.appendChild(document.createTextNode(text.slice(pos)));
      tn.parentNode.replaceChild(frag, tn);
    }}
  }} else {{
    const marks = document.querySelectorAll('mark[data-kova-find]');
    if (marks.length > 0) window.__kovaFindIdx = (window.__kovaFindIdx + ({dir}) + marks.length) % marks.length;
  }}
  const marks = Array.from(document.querySelectorAll('mark[data-kova-find]'));
  if (marks.length === 0) return JSON.stringify({{ activeMatch: 0, totalMatches: 0 }});
  const idx = Math.max(0, Math.min(marks.length - 1, window.__kovaFindIdx || 0));
  marks.forEach((m, i) => {{
    m.style.cssText = i === idx ? 'background:#3b82f6;color:#fff;border-radius:2px;padding:0 1px;' : 'background:#facc15;color:#111;border-radius:2px;padding:0 1px;';
  }});
  marks[idx].scrollIntoView({{ behavior: 'smooth', block: 'center' }});
  return JSON.stringify({{ activeMatch: idx + 1, totalMatches: marks.length }});
}})();"#
    );

    let app_cb = app.clone();
    let tid_cb = tab_id.to_string();
    let q_cb = query.to_string();
    wv.eval_with_callback(script, move |raw| {
        let counts = parse_eval_json::<FindEvalCounts>(&raw).unwrap_or(FindEvalCounts {
            active_match: 0,
            total_matches: 0,
        });
        let _ = app_cb.emit_to(
            "main",
            "find-in-page-result",
            FindInPageResult {
                tab_id: tid_cb.clone(),
                query: q_cb.clone(),
                active_match: counts.active_match,
                total_matches: counts.total_matches,
            },
        );
    })
    .map_err(|e| e.to_string())
}

pub fn load_extension_in_active_webviews(app: &AppHandle, ext: &crate::models::ExtensionItem) {
    #[cfg(target_os = "windows")]
    {
        for (label, wv) in app.webviews() {
            if label == "main" {
                continue;
            }
            let app_cb = app.clone();
            let id = ext.id.clone();
            let path = ext.path.clone();
            let _ = wv.with_webview(move |pwv| {
                if let Ok(core) = unsafe { pwv.controller().CoreWebView2() } {
                    unsafe { add_extension_to_core(&app_cb, &core, id, path) };
                }
            });
            break;
        }
    }
    #[cfg(not(target_os = "windows"))]
    let _ = (app, ext);
}

pub fn set_extension_enabled_in_webviews(app: &AppHandle, wv_ext_id: &str, enabled: bool) {
    #[cfg(target_os = "windows")]
    {
        use webview2_com::Microsoft::Web::WebView2::Win32::{
            ICoreWebView2Profile7, ICoreWebView2_13,
        };
        use webview2_com::{
            take_pwstr, BrowserExtensionEnableCompletedHandler,
            ProfileGetBrowserExtensionsCompletedHandler,
        };
        use windows_core::{Interface, PWSTR};

        for (label, wv) in app.webviews() {
            if label == "main" {
                continue;
            }
            let target = wv_ext_id.to_string();
            let _ = wv.with_webview(move |pwv| unsafe {
                let Ok(core) = pwv.controller().CoreWebView2() else { return };
                let Ok(c13) = core.cast::<ICoreWebView2_13>() else { return };
                let Ok(prof) = c13.Profile() else { return };
                let Ok(p7) = prof.cast::<ICoreWebView2Profile7>() else { return };
                let _ = p7.GetBrowserExtensions(
                    &ProfileGetBrowserExtensionsCompletedHandler::create(Box::new(move |hr, list| {
                        if hr.is_err() {
                            return Ok(());
                        }
                        let Some(list) = list else { return Ok(()) };
                        let mut count = 0u32;
                        if list.Count(&mut count).is_err() {
                            return Ok(());
                        }
                        for i in 0..count {
                            if let Ok(item) = list.GetValueAtIndex(i) {
                                let mut pw = PWSTR::null();
                                if item.Id(&mut pw).is_ok() && take_pwstr(pw) == target {
                                    let _ = item.Enable(
                                        enabled,
                                        &BrowserExtensionEnableCompletedHandler::create(Box::new(|_| Ok(()))),
                                    );
                                }
                            }
                        }
                        Ok(())
                    })),
                );
            });
            break;
        }
    }
    #[cfg(not(target_os = "windows"))]
    let _ = (app, wv_ext_id, enabled);
}

pub fn remove_extension_from_webviews(app: &AppHandle, wv_ext_id: &str) {
    #[cfg(target_os = "windows")]
    {
        use webview2_com::Microsoft::Web::WebView2::Win32::{
            ICoreWebView2Profile7, ICoreWebView2_13,
        };
        use webview2_com::{
            take_pwstr, BrowserExtensionRemoveCompletedHandler,
            ProfileGetBrowserExtensionsCompletedHandler,
        };
        use windows_core::{Interface, PWSTR};

        for (label, wv) in app.webviews() {
            if label == "main" {
                continue;
            }
            let target = wv_ext_id.to_string();
            let _ = wv.with_webview(move |pwv| unsafe {
                let Ok(core) = pwv.controller().CoreWebView2() else { return };
                let Ok(c13) = core.cast::<ICoreWebView2_13>() else { return };
                let Ok(prof) = c13.Profile() else { return };
                let Ok(p7) = prof.cast::<ICoreWebView2Profile7>() else { return };
                let _ = p7.GetBrowserExtensions(
                    &ProfileGetBrowserExtensionsCompletedHandler::create(Box::new(move |hr, list| {
                        if hr.is_err() {
                            return Ok(());
                        }
                        let Some(list) = list else { return Ok(()) };
                        let mut count = 0u32;
                        if list.Count(&mut count).is_err() {
                            return Ok(());
                        }
                        for i in 0..count {
                            if let Ok(item) = list.GetValueAtIndex(i) {
                                let mut pw = PWSTR::null();
                                if item.Id(&mut pw).is_ok() && take_pwstr(pw) == target {
                                    let _ = item.Remove(
                                        &BrowserExtensionRemoveCompletedHandler::create(Box::new(|_| Ok(()))),
                                    );
                                }
                            }
                        }
                        Ok(())
                    })),
                );
            });
            break;
        }
    }
    #[cfg(not(target_os = "windows"))]
    let _ = (app, wv_ext_id);
}

// -----------------------------------------------------------------------------
// Tab Hibernation, Lock-Free Blocked Domain Collector & Debounced Shield Sync
// -----------------------------------------------------------------------------

pub fn emit_shield_stats_debounced(app: &AppHandle, state: &AppState) {
    let should_emit = state
        .last_shield_emit
        .lock()
        .map(|mut last| {
            if last.elapsed() >= Duration::from_millis(500) {
                *last = Instant::now();
                true
            } else {
                false
            }
        })
        .unwrap_or(false);
    if !should_emit {
        return;
    }

    let global_blocked = state.global_blocked.load(Ordering::Relaxed);
    let mut tab_counts = HashMap::new();
    if let Ok(counters) = state.tab_blocked.read() {
        for (tid, atomic) in counters.iter() {
            tab_counts.insert(tid.clone(), atomic.load(Ordering::Relaxed));
        }
    }
    if let Ok(mut tabs) = state.tabs.lock() {
        for (tid, cnt) in &tab_counts {
            if let Some(t) = tabs.get_mut(tid) {
                t.blocked_count = *cnt;
            }
        }
    }
    state.enqueue_db_write(DbWriteOp::SetSetting {
        key: "totalBlocked".to_string(),
        value: global_blocked.to_string(),
    });
    let _ = app.emit_to(
        "main",
        "shield-stats-tick",
        ShieldStatsTick {
            global_blocked,
            tab_counts,
        },
    );
}

pub fn resume_tab_if_suspended(app: &AppHandle, state: &AppState, tab_id: &str) {
    if let Ok(mut inf) = state.suspend_in_flight.lock() {
        inf.remove(tab_id);
    }
    if let Some(wv) = get_tab_webview(app, state, tab_id) {
        #[cfg(target_os = "windows")]
        {
            use webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2_3;
            use windows_core::Interface;
            let _ = wv.with_webview(|pwv| unsafe {
                if let Ok(core) = pwv.controller().CoreWebView2() {
                    if let Ok(core3) = core.cast::<ICoreWebView2_3>() {
                        let _ = core3.Resume();
                    }
                }
            });
        }
        #[cfg(not(target_os = "windows"))]
        let _ = wv;
    }
}

pub fn sleep_tab(app: &AppHandle, state: &AppState, tab_id: &str) -> Result<bool, String> {
    let touches_split = state
        .split_view
        .lock()
        .ok()
        .and_then(|sv| sv.as_ref().map(|(l, r, _)| l == tab_id || r == tab_id))
        .unwrap_or(false);
    if touches_split {
        return Ok(false);
    }

    let is_active = state
        .active_tab_id
        .lock()
        .ok()
        .and_then(|g| g.clone())
        .as_deref()
        == Some(tab_id);
    if is_active {
        return Ok(false);
    }

    let has_active_dl = state
        .active_downloads
        .lock()
        .ok()
        .map(|m| !m.is_empty())
        .unwrap_or(false);
    if has_active_dl {
        return Ok(false);
    }

    let eligible = {
        let tabs = state.tabs.lock().map_err(|e| e.to_string())?;
        let Some(tab) = tabs.get(tab_id) else {
            return Ok(false);
        };
        !(tab.is_sleeping
            || tab.is_pinned
            || tab.is_loading
            || is_internal_or_error_url(&tab.url)
            || tab.is_playing_audio)
    };
    if !eligible {
        return Ok(false);
    }

    if let Ok(inf) = state.suspend_in_flight.lock() {
        if inf.contains(tab_id) {
            return Ok(false);
        }
    }

    #[cfg(target_os = "windows")]
    if let Some(wv) = get_tab_webview(app, state, tab_id) {
        use webview2_com::Microsoft::Web::WebView2::Win32::{ICoreWebView2_3, ICoreWebView2_8};
        use webview2_com::TrySuspendCompletedHandler;
        use windows_core::{Interface, BOOL};

        let app_cb = app.clone();
        let tid_cb = tab_id.to_string();
        if let Ok(mut inf) = state.suspend_in_flight.lock() {
            inf.insert(tab_id.to_string());
        }
        let _ = wv.with_webview(move |pwv| unsafe {
            let ctrl = pwv.controller();
            let Ok(core) = ctrl.CoreWebView2() else {
                if let Some(st) = app_cb.try_state::<AppState>() {
                    if let Ok(mut inf) = st.suspend_in_flight.lock() {
                        inf.remove(&tid_cb);
                    }
                }
                return;
            };
            // Check live audio playback via ICoreWebView2_8 before suspending
            if let Ok(core8) = core.cast::<ICoreWebView2_8>() {
                let mut playing = BOOL(0);
                if core8.IsDocumentPlayingAudio(&mut playing).is_err() || playing.as_bool() {
                    if let Some(st) = app_cb.try_state::<AppState>() {
                        if let Ok(mut inf) = st.suspend_in_flight.lock() {
                            inf.remove(&tid_cb);
                        }
                    }
                    return;
                }
            }
            if let Ok(core3) = core.cast::<ICoreWebView2_3>() {
                let _ = ctrl.SetIsVisible(false);
                let app_done = app_cb.clone();
                let tid_done = tid_cb.clone();
                let handler = TrySuspendCompletedHandler::create(Box::new(
                    move |res, succeeded| {
                        if let Some(st) = app_done.try_state::<AppState>() {
                            if let Ok(mut inf) = st.suspend_in_flight.lock() {
                                inf.remove(&tid_done);
                            }
                            let suspended = res.is_ok() && succeeded;
                            if suspended {
                                let still_active = st
                                    .active_tab_id
                                    .lock()
                                    .ok()
                                    .and_then(|g| g.clone())
                                    .as_deref()
                                    == Some(tid_done.as_str());
                                if still_active {
                                    resume_tab_if_suspended(&app_done, &st, &tid_done);
                                    return Ok(());
                                }
                                if let Ok(mut tabs) = st.tabs.lock() {
                                    if let Some(tab) = tabs.get_mut(&tid_done) {
                                        tab.is_sleeping = true;
                                        tab.is_loading = false;
                                        emit_tab_updated(&app_done, tab);
                                    }
                                }
                                let _ = app_done.emit_to(
                                    "main",
                                    "tab-sleep-changed",
                                    TabSleepPayload {
                                        tab_id: tid_done.clone(),
                                        is_sleeping: true,
                                    },
                                );
                            }
                        }
                        Ok(())
                    },
                ));
                let _ = core3.TrySuspend(&handler);
            } else if let Some(st) = app_cb.try_state::<AppState>() {
                if let Ok(mut inf) = st.suspend_in_flight.lock() {
                    inf.remove(&tid_cb);
                }
            }
        });
        return Ok(true);
    }

    let updated = {
        let mut tabs = state.tabs.lock().map_err(|e| e.to_string())?;
        let Some(tab) = tabs.get_mut(tab_id) else {
            return Ok(false);
        };
        if tab.is_sleeping || is_internal_or_error_url(&tab.url) || tab.is_playing_audio {
            return Ok(false);
        }
        tab.is_sleeping = true;
        tab.is_loading = false;
        true
    };

    if updated {
        let _ = close_tab_webview(app, state, tab_id);
        let _ = app.emit_to(
            "main",
            "tab-sleep-changed",
            TabSleepPayload {
                tab_id: tab_id.to_string(),
                is_sleeping: true,
            },
        );
    }
    Ok(updated)
}

pub fn sleep_all_inactive_tabs(app: &AppHandle, state: &AppState) -> Result<usize, String> {
    let active_id = state.active_tab_id.lock().ok().and_then(|g| g.clone());
    let split = state.split_view.lock().ok().and_then(|g| g.clone());

    let candidates: Vec<String> = {
        let tabs = state.tabs.lock().map_err(|e| e.to_string())?;
        tabs.values()
            .filter(|t| {
                Some(t.id.as_str()) != active_id.as_deref()
                    && split
                        .as_ref()
                        .map(|(l, r, _)| t.id != *l && t.id != *r)
                        .unwrap_or(true)
                    && !t.is_sleeping
                    && !is_internal_or_error_url(&t.url)
            })
            .map(|t| t.id.clone())
            .collect()
    };

    let mut count = 0;
    for id in candidates {
        if sleep_tab(app, state, &id)? {
            count += 1;
        }
    }
    window_win32::purge_working_set();
    Ok(count)
}

pub fn spawn_background_loops(app: AppHandle) {
    // 1. Background blocked-domain collector (zero Mutex contention on COM WebResourceRequested)
    let app_dom = app.clone();
    tauri::async_runtime::spawn(async move {
        let mut rx_opt = app_dom
            .try_state::<AppState>()
            .and_then(|s| s.blocked_domain_rx.lock().ok().and_then(|mut g| g.take()));
        let Some(mut rx) = rx_opt.take() else {
            return;
        };
        while let Some((tid, domain)) = rx.recv().await {
            if let Some(state) = app_dom.try_state::<AppState>() {
                state.record_blocked_domain(&tid, &domain);
                emit_shield_stats_debounced(&app_dom, &state);
            }
        }
    });

    // 2. Idle Tab Hibernation Loop (every 30s)
    let app_sleep = app.clone();
    tauri::async_runtime::spawn(async move {
        loop {
            tokio::time::sleep(Duration::from_secs(30)).await;
            let Some(state) = app_sleep.try_state::<AppState>() else {
                continue;
            };
            let mins = state.hibernation_minutes.lock().map(|g| *g).unwrap_or(10);
            if mins == 0 {
                continue;
            }
            let mode = state
                .performance_mode
                .lock()
                .map(|g| g.clone())
                .unwrap_or_else(|_| "balanced".to_string());
            let idle_secs = match mode.as_str() {
                "ultra_low_ram" => 60,
                "max_speed" => mins.max(20) * 60,
                _ => mins * 60,
            };

            let active_id = state.active_tab_id.lock().ok().and_then(|g| g.clone());
            let now = Instant::now();
            let to_sleep: Vec<String> = {
                let tabs = state.tabs.lock().ok();
                let last_act = state.tab_last_active.lock().ok();
                match (tabs, last_act) {
                    (Some(tabs), Some(last_act)) => tabs
                        .values()
                        .filter(|t| {
                            Some(t.id.as_str()) != active_id.as_deref()
                                && !t.is_pinned
                                && !t.is_playing_audio
                                && !t.is_sleeping
                                && !is_internal_or_error_url(&t.url)
                                && last_act
                                    .get(&t.id)
                                    .map(|inst| now.duration_since(*inst).as_secs() >= idle_secs)
                                    .unwrap_or(false)
                        })
                        .map(|t| t.id.clone())
                        .collect(),
                    _ => Vec::new(),
                }
            };
            for id in to_sleep {
                let _ = sleep_tab(&app_sleep, &state, &id);
            }
        }
    });

    // 3. Silent Weekly Filter List Refresh (gracefully ignored offline)
    let app_flt = app.clone();
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(Duration::from_secs(15)).await;
        let should_refresh = app_flt
            .try_state::<AppState>()
            .and_then(|s| {
                s.db.lock().ok().and_then(|d| {
                    let last = d
                        .get_setting("shieldFiltersUpdatedAt")
                        .ok()
                        .flatten()
                        .and_then(|v| v.parse::<i64>().ok())
                        .unwrap_or(0);
                    Some(Utc::now().timestamp() - last >= 7 * 86_400)
                })
            })
            .unwrap_or(false);
        if !should_refresh {
            return;
        }
        let cache_dir = match app_flt.try_state::<AppState>() {
            Some(s) => resolve_shield_cache_dir(&s.app_data_dir),
            None => return,
        };
        if let Ok(_count) = KovaShield::sync_community_lists(&cache_dir).await {
            if let Some(state) = app_flt.try_state::<AppState>() {
                let now_str = Utc::now().timestamp().to_string();
                state.enqueue_db_write(DbWriteOp::SetSetting {
                    key: "shieldFiltersUpdatedAt".to_string(),
                    value: now_str,
                });
                let _ = state.rebuild_shield();
            }
        }
    });
}

pub fn page_edit_action_webview(
    app: &AppHandle,
    state: &AppState,
    tab_id: &str,
    action: &str,
    selection_text: Option<String>,
) -> Result<(), String> {
    let wv = get_tab_webview(app, state, tab_id)
        .ok_or_else(|| format!("WebView for tab '{tab_id}' not found"))?;

    // Copy directly via native Win32 clipboard (instant, zero focus race)
    if action == "copy" {
        if let Some(ref sel) = selection_text {
            if !sel.is_empty() {
                window_win32::write_clipboard_text(sel)?;
                return Ok(());
            }
        }
    }

    // Ensure overlay is cleared and child WebView2 regains focus before DOM edit actions
    state.set_overlay_active(false);
    let bounds = state.viewport.lock().map(|g| *g).unwrap_or_default();
    apply_safe_viewport_bounds(app, state, &bounds, true);

    #[cfg(target_os = "windows")]
    {
        let _ = wv.with_webview(|pwv| unsafe {
            use webview2_com::Microsoft::Web::WebView2::Win32::COREWEBVIEW2_MOVE_FOCUS_REASON_PROGRAMMATIC;
            let _ = pwv.controller().MoveFocus(COREWEBVIEW2_MOVE_FOCUS_REASON_PROGRAMMATIC);
        });
    }

    match action {
        "copy" => {
            wv.eval("document.execCommand('copy');").map_err(|e| e.to_string())
        }
        "paste" => {
            let clip_text = window_win32::read_clipboard_text()?;
            let text_json = serde_json::to_string(&clip_text).map_err(|e| e.to_string())?;
            let js = format!(
                r#"(() => {{
  const text = {text_json};
  const el = window.__kovaLastEditable || document.activeElement;
  if (!el) return;
  try {{ el.focus(); }} catch (_) {{}}
  const tag = el.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA') {{
    const saved = window.__kovaLastSel;
    const start = (saved && typeof saved.start === 'number') ? saved.start : (typeof el.selectionStart === 'number' ? el.selectionStart : el.value.length);
    const end = (saved && typeof saved.end === 'number') ? saved.end : (typeof el.selectionEnd === 'number' ? el.selectionEnd : el.value.length);
    const val = el.value || '';
    const next = val.slice(0, start) + text + val.slice(end);
    const proto = tag === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
    if (setter) setter.call(el, next); else el.value = next;
    try {{ el.setSelectionRange(start + text.length, start + text.length); }} catch (_) {{}}
    el.dispatchEvent(new InputEvent('input', {{ bubbles: true, inputType: 'insertFromPaste', data: text }}));
    el.dispatchEvent(new Event('change', {{ bubbles: true }}));
    window.__kovaLastSel = {{ start: start + text.length, end: start + text.length }};
  }} else if (el.isContentEditable || el.getAttribute('role') === 'textbox') {{
    const sel = window.getSelection();
    if (sel && window.__kovaLastRange && el.contains(window.__kovaLastRange.commonAncestorContainer)) {{
      sel.removeAllRanges();
      sel.addRange(window.__kovaLastRange);
    }}
    let ok = false;
    try {{ ok = document.execCommand('insertText', false, text); }} catch (_) {{}}
    if (!ok && sel && sel.rangeCount > 0) {{
      const r = sel.getRangeAt(0);
      r.deleteContents();
      const tn = document.createTextNode(text);
      r.insertNode(tn);
      r.setStartAfter(tn);
      r.collapse(true);
      sel.removeAllRanges();
      sel.addRange(r);
      el.dispatchEvent(new InputEvent('input', {{ bubbles: true, inputType: 'insertFromPaste', data: text }}));
    }}
  }}
}})();"#
            );
            wv.eval(&js).map_err(|e| e.to_string())
        }
        "cut" => {
            if let Some(ref sel) = selection_text {
                if !sel.is_empty() {
                    window_win32::write_clipboard_text(sel)?;
                }
            }
            let js = r#"(() => {
  const el = window.__kovaLastEditable || document.activeElement;
  if (!el) return;
  try { el.focus(); } catch (_) {}
  const tag = el.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA') {
    const saved = window.__kovaLastSel;
    const start = (saved && typeof saved.start === 'number') ? saved.start : (typeof el.selectionStart === 'number' ? el.selectionStart : 0);
    const end = (saved && typeof saved.end === 'number') ? saved.end : (typeof el.selectionEnd === 'number' ? el.selectionEnd : 0);
    if (end > start) {
      const val = el.value || '';
      const next = val.slice(0, start) + val.slice(end);
      const proto = tag === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
      if (setter) setter.call(el, next); else el.value = next;
      try { el.setSelectionRange(start, start); } catch (_) {}
      el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'deleteByCut' }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      window.__kovaLastSel = { start, end: start };
    }
  } else {
    const sel = window.getSelection();
    if (sel && window.__kovaLastRange && el.contains(window.__kovaLastRange.commonAncestorContainer)) {
      sel.removeAllRanges();
      sel.addRange(window.__kovaLastRange);
    }
    try { document.execCommand('delete'); } catch (_) {}
  }
})();"#;
            wv.eval(js).map_err(|e| e.to_string())
        }
        "selectAll" => {
            let js = r#"(() => {
  const el = window.__kovaLastEditable || document.activeElement;
  if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA')) {
    try { el.focus(); el.select(); } catch (_) {}
  } else if (el && el.isContentEditable) {
    try {
      el.focus();
      const r = document.createRange();
      r.selectNodeContents(el);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(r);
    } catch (_) {}
  } else {
    try { document.execCommand('selectAll'); } catch (_) {}
  }
})();"#;
            wv.eval(js).map_err(|e| e.to_string())
        }
        "print" => wv.eval("window.print();").map_err(|e| e.to_string()),
        _ => Err(format!("Unsupported page action: {action}")),
    }
}

pub fn open_split_view_internal(
    app: &AppHandle,
    state: &AppState,
    tab_a: String,
    tab_b: String,
) -> Result<SplitViewState, String> {
    if tab_a == tab_b {
        return Err("Pick two different tabs for Split View.".to_string());
    }
    let (a_url, a_priv, b_url, b_priv) = {
        let tabs = state.tabs.lock().map_err(|e| e.to_string())?;
        let ta = tabs
            .get(&tab_a)
            .ok_or_else(|| "Left tab not found".to_string())?;
        let tb = tabs
            .get(&tab_b)
            .ok_or_else(|| "Right tab not found".to_string())?;
        (ta.url.clone(), ta.is_private, tb.url.clone(), tb.is_private)
    };
    if a_url == "kova://start" || b_url == "kova://start" {
        return Err("Split View requires two loaded website tabs.".to_string());
    }
    let bounds = state.viewport.lock().map(|g| *g).unwrap_or_default();
    if get_tab_webview(app, state, &tab_a).is_none() {
        spawn_or_claim_tab_webview(app, state, &tab_a, &a_url, &bounds, a_priv)?;
    }
    if get_tab_webview(app, state, &tab_b).is_none() {
        spawn_or_claim_tab_webview(app, state, &tab_b, &b_url, &bounds, b_priv)?;
    }
    let ratio = 0.5;
    if let Ok(mut tabs) = state.tabs.lock() {
        for tid in [&tab_a, &tab_b] {
            if let Some(t) = tabs.get_mut(tid) {
                if t.is_sleeping {
                    t.is_sleeping = false;
                    let _ = app.emit_to(
                        "main",
                        "tab-sleep-changed",
                        TabSleepPayload {
                            tab_id: tid.clone(),
                            is_sleeping: false,
                        },
                    );
                }
            }
        }
    }
    if let Ok(mut sv) = state.split_view.lock() {
        *sv = Some((tab_a.clone(), tab_b.clone(), ratio));
    }
    if let Ok(mut layout) = state.chrome_layout.lock() {
        layout.split_view_open = true;
    }
    if let Ok(mut active) = state.active_tab_id.lock() {
        *active = Some(tab_a.clone());
    }
    let sv_state = SplitViewState {
        left_tab_id: tab_a,
        right_tab_id: tab_b,
        ratio,
    };
    let _ = app.emit_to("main", "split-view-changed", Some(sv_state.clone()));
    apply_safe_viewport_bounds(app, state, &bounds, true);
    Ok(sv_state)
}

pub fn set_split_view_ratio_internal(
    app: &AppHandle,
    state: &AppState,
    ratio: f64,
) -> Result<Option<SplitViewState>, String> {
    let clamped = ratio.clamp(0.25, 0.75);
    let updated = {
        let mut sv = state.split_view.lock().map_err(|e| e.to_string())?;
        if let Some((ref l, ref r, ref mut cur_ratio)) = *sv {
            *cur_ratio = clamped;
            Some(SplitViewState {
                left_tab_id: l.clone(),
                right_tab_id: r.clone(),
                ratio: clamped,
            })
        } else {
            None
        }
    };
    let bounds = state.viewport.lock().map(|g| *g).unwrap_or_default();
    let visible = state.viewport_visible.lock().map(|g| *g).unwrap_or(true);
    apply_safe_viewport_bounds(app, state, &bounds, visible);
    Ok(updated)
}

pub fn close_split_view_internal(app: &AppHandle, state: &AppState) {
    let had_split = state
        .split_view
        .lock()
        .map(|mut sv| sv.take().is_some())
        .unwrap_or(false);
    if let Ok(mut layout) = state.chrome_layout.lock() {
        layout.split_view_open = false;
    }
    if had_split {
        let _ = app.emit_to("main", "split-view-changed", None::<SplitViewState>);
        let bounds = state.viewport.lock().map(|g| *g).unwrap_or_default();
        let visible = state.viewport_visible.lock().map(|g| *g).unwrap_or(true);
        apply_safe_viewport_bounds(app, state, &bounds, visible);
    }
}

pub fn set_privacy_blur_internal(app: &AppHandle, state: &AppState, enabled: bool) {
    if let Ok(mut guard) = state.privacy_blur.lock() {
        *guard = enabled;
    }
    apply_privacy_blur_to_webviews(app, enabled);
    let _ = app.emit_to("main", "privacy-blur-changed", enabled);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn oauth_and_gsi_popups_match() {
        assert!(is_oauth_or_popup_url("about:blank"));
        assert!(is_oauth_or_popup_url(""));
        assert!(is_oauth_or_popup_url("blob:https://example.com/123"));
        assert!(is_oauth_or_popup_url("https://accounts.google.com/gsi/transform?client_id=x"));
        assert!(is_oauth_or_popup_url("https://accounts.google.com/gsi/select"));
        assert!(is_oauth_or_popup_url("https://accounts.google.com/o/oauth2/v2/auth"));
        assert!(is_oauth_or_popup_url("https://accounts.google.com/v3/signin/identifier"));
        assert!(is_oauth_or_popup_url("https://login.microsoftonline.com/common/oauth2"));
        assert!(is_oauth_or_popup_url("https://appleid.apple.com/auth/authorize"));
        assert!(is_oauth_or_popup_url("https://discord.com/oauth2/authorize"));
        assert!(is_oauth_or_popup_url("https://github.com/login/oauth/authorize"));
        assert!(!is_oauth_or_popup_url("https://myaccount.google.com/"));
        assert!(!is_oauth_or_popup_url("https://www.youtube.com/watch?v=abc"));
        assert!(!is_oauth_or_popup_url("https://github.com/Sukarexe/kova-browser"));
    }

    #[test]
    fn normalizes_windows_extended_paths() {
        assert_eq!(
            normalize_windows_download_path(r"\\?\C:\Users\me\Downloads\photo.png"),
            r"C:\Users\me\Downloads\photo.png"
        );
        assert_eq!(
            normalize_windows_download_path(r"\\?\UNC\server\share\file.zip"),
            r"\\server\share\file.zip"
        );
        assert_eq!(
            normalize_windows_download_path(r"C:\Users\me\Downloads\صورة.jpg"),
            r"C:\Users\me\Downloads\صورة.jpg"
        );
    }
}
