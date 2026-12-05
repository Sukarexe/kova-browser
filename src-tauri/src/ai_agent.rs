use std::time::Duration;

use serde_json::{json, Value};
use tauri::{AppHandle, Emitter, Manager};
use tokio::sync::oneshot;
use uuid::Uuid;

use crate::adblock_engine::AdblockEngine;
use crate::ai_safety;
use crate::models::{
    AiConfig, AiConfirmationPayload, AiTurnRequest, AiTurnResponse, ReaderStyle, SplitViewState,
    YouTubeContext,
};
use crate::reader_mode;
use crate::secure_vault;
use crate::state::AppState;
use crate::tab_hibernator;
use crate::webview_manager;

const MAX_TOOL_STEPS: usize = 6;

fn translate_http_error(status: u16, body: &str) -> String {
    let snippet = body.chars().take(220).collect::<String>();
    match status {
        400 => format!("Gemini Bad Request (400): {snippet}"),
        401 | 403 => "Gemini API Key rejected (401/403). Check your key in Settings -> Kova AI.".to_string(),
        404 => "Gemini model not found (404). Update Model Name in Settings -> Kova AI (e.g. gemini-2.5-flash).".to_string(),
        429 => "Gemini rate limit or quota exceeded (429). Wait a moment and try again.".to_string(),
        _ => format!("Gemini HTTP {status}: {snippet}"),
    }
}

fn load_decrypted_key_and_cfg(state: &AppState) -> Result<(String, AiConfig), String> {
    let db = state.db.lock().map_err(|e| e.to_string())?;
    let enc = db
        .get_setting("gemini_api_key_enc")?
        .unwrap_or_default();
    let raw_key = if enc.is_empty() {
        String::new()
    } else {
        secure_vault::decrypt_secret(&enc)?
    };
    let model = db
        .get_setting("ai_model")?
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| "gemini-2.5-flash".to_string());
    let wake_word = db
        .get_setting("ai_wake_word")?
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| "Jarvis".to_string());
    let tts_enabled = db
        .get_setting("ai_tts_enabled")?
        .map(|v| v != "false")
        .unwrap_or(true);
    let tts_speed = db
        .get_setting("ai_tts_speed")?
        .and_then(|s| s.parse::<f64>().ok())
        .map(|s| s.clamp(0.75, 1.5))
        .unwrap_or(1.05);
    let tts_voice = db.get_setting("ai_tts_voice")?.unwrap_or_default();

    let cfg = AiConfig {
        has_api_key: !raw_key.is_empty(),
        api_key_hint: secure_vault::mask_api_key(&raw_key),
        model,
        wake_word,
        tts_enabled,
        tts_speed,
        tts_voice,
    };
    Ok((raw_key, cfg))
}

pub fn get_ai_config(state: &AppState) -> Result<AiConfig, String> {
    let (_raw, cfg) = load_decrypted_key_and_cfg(state)?;
    Ok(cfg)
}

pub fn save_ai_config(
    state: &AppState,
    api_key: Option<String>,
    model: String,
    wake_word: String,
    tts_enabled: bool,
    tts_speed: f64,
    tts_voice: String,
) -> Result<AiConfig, String> {
    let db = state.db.lock().map_err(|e| e.to_string())?;
    if let Some(key) = api_key {
        let trimmed = key.trim();
        if !trimmed.is_empty() {
            let encrypted = secure_vault::encrypt_secret(trimmed)?;
            db.set_setting("gemini_api_key_enc", &encrypted)?;
        }
    }
    let clean_model = if model.trim().is_empty() {
        "gemini-2.5-flash".to_string()
    } else {
        model.trim().to_string()
    };
    let clean_wake = if wake_word.trim().is_empty() {
        "Jarvis".to_string()
    } else {
        wake_word.trim().to_string()
    };
    db.set_setting("ai_model", &clean_model)?;
    db.set_setting("ai_wake_word", &clean_wake)?;
    db.set_setting("ai_tts_enabled", if tts_enabled { "true" } else { "false" })?;
    db.set_setting("ai_tts_speed", &tts_speed.clamp(0.75, 1.5).to_string())?;
    db.set_setting("ai_tts_voice", tts_voice.trim())?;
    drop(db);

    get_ai_config(state)
}

pub async fn test_gemini_key(
    state: &AppState,
    api_key: String,
    model: String,
) -> Result<String, String> {
    let mut clean_key = api_key.trim().to_string();
    if clean_key.is_empty() {
        let encrypted = {
            let db = state.db.lock().map_err(|e| e.to_string())?;
            db.get_setting("gemini_api_key_enc")?
        };
        if let Some(enc) = encrypted.filter(|s| !s.trim().is_empty()) {
            clean_key = secure_vault::decrypt_secret(&enc)?;
        }
    }
    if clean_key.is_empty() {
        return Err("Enter or save a Gemini API key first.".to_string());
    }
    let clean_model = if model.trim().is_empty() {
        "gemini-2.5-flash"
    } else {
        model.trim()
    };
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(15))
        .build()
        .map_err(|e| format!("HTTP client error: {e}"))?;

    let url = format!(
        "https://generativelanguage.googleapis.com/v1beta/models/{clean_model}?key={clean_key}"
    );
    let resp = client
        .get(&url)
        .send()
        .await
        .map_err(|e| format!("Network error reaching Gemini API: {e}"))?;

    let status = resp.status().as_u16();
    if !resp.status().is_success() {
        let body = resp.text().await.unwrap_or_default();
        return Err(translate_http_error(status, &body));
    }
    Ok(format!("Connected to Gemini ({clean_model})."))
}

fn gemini_tools_schema() -> Value {
    json!([{
        "functionDeclarations": [
            {
                "name": "list_tabs",
                "description": "List all open browser tabs with id, title, url, active, and sleeping flags.",
                "parameters": { "type": "OBJECT", "properties": {} }
            },
            {
                "name": "open_tab",
                "description": "Open an http:// or https:// URL in a new tab.",
                "parameters": {
                    "type": "OBJECT",
                    "properties": { "url": { "type": "STRING" } },
                    "required": ["url"]
                }
            },
            {
                "name": "close_tab",
                "description": "Close a tab by id (defaults to active tab).",
                "parameters": {
                    "type": "OBJECT",
                    "properties": { "tab_id": { "type": "STRING" } }
                }
            },
            {
                "name": "switch_tab",
                "description": "Activate and switch to a tab by tab_id.",
                "parameters": {
                    "type": "OBJECT",
                    "properties": { "tab_id": { "type": "STRING" } },
                    "required": ["tab_id"]
                }
            },
            {
                "name": "navigate",
                "description": "Navigate the active tab to a URL.",
                "parameters": {
                    "type": "OBJECT",
                    "properties": { "url": { "type": "STRING" } },
                    "required": ["url"]
                }
            },
            {
                "name": "web_search",
                "description": "Search the web in the active tab using Google.",
                "parameters": {
                    "type": "OBJECT",
                    "properties": { "query": { "type": "STRING" } },
                    "required": ["query"]
                }
            },
            {
                "name": "go_back",
                "description": "Go back in the active tab history.",
                "parameters": { "type": "OBJECT", "properties": {} }
            },
            {
                "name": "go_forward",
                "description": "Go forward in the active tab history.",
                "parameters": { "type": "OBJECT", "properties": {} }
            },
            {
                "name": "reload_tab",
                "description": "Reload the active tab.",
                "parameters": { "type": "OBJECT", "properties": {} }
            },
            {
                "name": "create_tab_group",
                "description": "Create a color-coded Tab Group and assign tabs to it.",
                "parameters": {
                    "type": "OBJECT",
                    "properties": {
                        "title": { "type": "STRING" },
                        "color": { "type": "STRING", "description": "Hex color like #0A84FF, #30D158, #FF9F0A, #BF5AF2" },
                        "tab_ids": { "type": "ARRAY", "items": { "type": "STRING" } }
                    },
                    "required": ["title", "color"]
                }
            },
            {
                "name": "organize_tabs_smart",
                "description": "Group all open tabs logically by topic using AI.",
                "parameters": { "type": "OBJECT", "properties": {} }
            },
            {
                "name": "sleep_inactive_tabs",
                "description": "Put inactive background external tabs to sleep to free RAM.",
                "parameters": { "type": "OBJECT", "properties": {} }
            },
            {
                "name": "bookmark_current_page",
                "description": "Bookmark the currently active webpage into Favorites.",
                "parameters": { "type": "OBJECT", "properties": {} }
            },
            {
                "name": "toggle_reader_mode",
                "description": "Toggle Kova Reader Mode on the active tab.",
                "parameters": { "type": "OBJECT", "properties": {} }
            },
            {
                "name": "open_split_view",
                "description": "Show two tabs side-by-side in Split View.",
                "parameters": {
                    "type": "OBJECT",
                    "properties": {
                        "tab_a": { "type": "STRING" },
                        "tab_b": { "type": "STRING" }
                    },
                    "required": ["tab_a", "tab_b"]
                }
            },
            {
                "name": "close_split_view",
                "description": "Exit Split View and return to single-tab layout.",
                "parameters": { "type": "OBJECT", "properties": {} }
            },
            {
                "name": "toggle_privacy_blur",
                "description": "Enable or disable Streamer Privacy Blur Shield.",
                "parameters": {
                    "type": "OBJECT",
                    "properties": { "enabled": { "type": "BOOLEAN" } },
                    "required": ["enabled"]
                }
            },
            {
                "name": "get_page_snapshot",
                "description": "Read compact visible page text and non-sensitive interactive elements with data-kova-id 1..120.",
                "parameters": { "type": "OBJECT", "properties": {} }
            },
            {
                "name": "click_element",
                "description": "Click an interactive element by kova_id from get_page_snapshot.",
                "parameters": {
                    "type": "OBJECT",
                    "properties": { "kova_id": { "type": "INTEGER" } },
                    "required": ["kova_id"]
                }
            },
            {
                "name": "type_into_element",
                "description": "Type text into a non-sensitive input element by kova_id from get_page_snapshot.",
                "parameters": {
                    "type": "OBJECT",
                    "properties": {
                        "kova_id": { "type": "INTEGER" },
                        "text": { "type": "STRING" }
                    },
                    "required": ["kova_id", "text"]
                }
            },
            {
                "name": "press_key",
                "description": "Send a key press (e.g. Enter, Escape, Tab) to the active element.",
                "parameters": {
                    "type": "OBJECT",
                    "properties": { "key": { "type": "STRING" } },
                    "required": ["key"]
                }
            },
            {
                "name": "scroll_page",
                "description": "Scroll active webpage up or down by amount in pixels.",
                "parameters": {
                    "type": "OBJECT",
                    "properties": {
                        "direction": { "type": "STRING", "description": "up or down" },
                        "amount": { "type": "INTEGER" }
                    },
                    "required": ["direction"]
                }
            },
            {
                "name": "extract_youtube_context",
                "description": "Extract YouTube video title, channel, current timestamp, duration, chapters, and description/caption snippet.",
                "parameters": { "type": "OBJECT", "properties": {} }
            },
            {
                "name": "youtube_seek_to",
                "description": "Seek active YouTube video player to timestamp in seconds.",
                "parameters": {
                    "type": "OBJECT",
                    "properties": { "seconds": { "type": "INTEGER" } },
                    "required": ["seconds"]
                }
            }
        ]
    }])
}

const SNAPSHOT_SCRIPT: &str = r#"(() => {
  try {
    const sensRe = /(card.?num|credit|debit|cvv|cvc|csc|expir|iban|swift|routing|bank|account.?num|password|passwd|passcode|pin|otp|2fa|totp|verif(y|ication).?code|phone|mobile|tel\b|ssn|social.?sec|national.?id|civil.?id|passport|secret|api.?key|token)/i;
    const isSensitive = (el) => {
      const t = (el.getAttribute('type') || '').toLowerCase();
      if (t === 'password') return true;
      const ac = (el.getAttribute('autocomplete') || '').toLowerCase();
      if (/(cc-|card|cvv|cvc|exp|tel|one-time-code|password|iban|routing|ssn)/.test(ac)) return true;
      let lbl = '';
      if (el.id) {
        const l = document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
        if (l) lbl = l.textContent || '';
      }
      const desc = [el.getAttribute('name'), el.id, el.getAttribute('placeholder'), el.getAttribute('aria-label'), lbl].filter(Boolean).join(' ');
      return sensRe.test(desc);
    };
    document.querySelectorAll('[data-kova-id]').forEach((n) => n.removeAttribute('data-kova-id'));
    const elements = [];
    const nodes = document.querySelectorAll('a[href], button, input, select, textarea, [role="button"], [role="link"]');
    let counter = 1;
    for (const el of nodes) {
      if (counter > 120) break;
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) continue;
      if (isSensitive(el)) continue;
      el.setAttribute('data-kova-id', String(counter));
      const label = (el.getAttribute('aria-label') || el.getAttribute('placeholder') || el.textContent || el.getAttribute('value') || '').replace(/\s+/g, ' ').trim().slice(0, 80);
      elements.push({
        id: counter,
        tag: el.tagName.toLowerCase(),
        role: el.getAttribute('role') || '',
        type: el.getAttribute('type') || '',
        label
      });
      counter += 1;
    }
    const textExcerpt = (document.body?.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 3500);
    return JSON.stringify({ title: document.title || '', url: location.href || '', text_excerpt: textExcerpt, elements });
  } catch (err) {
    return JSON.stringify({ error: String(err) });
  }
})();"#;

const YT_CONTEXT_SCRIPT: &str = r#"(() => {
  try {
    const isYt = /(^|\.)youtube\.com$/i.test(location.hostname || '');
    if (!isYt) {
      return JSON.stringify({ isYoutube: false, title: document.title || '', channel: '', currentTimeSec: 0, durationSec: 0, chapters: [], transcriptExcerpt: '' });
    }
    const video = document.querySelector('video');
    const title = (document.querySelector('h1.ytd-watch-metadata, #title h1')?.textContent || document.title || '').replace(/\s+/g, ' ').trim();
    const channel = (document.querySelector('#channel-name a, ytd-channel-name a')?.textContent || '').replace(/\s+/g, ' ').trim();
    const currentTimeSec = video ? Math.floor(video.currentTime || 0) : 0;
    const durationSec = video && Number.isFinite(video.duration) ? Math.floor(video.duration) : 0;
    const chapters = [];
    document.querySelectorAll('ytd-macro-markers-list-item-renderer').forEach((item) => {
      if (chapters.length >= 25) return;
      const name = (item.querySelector('#details h4')?.textContent || '').trim();
      const timeStr = (item.querySelector('#time')?.textContent || '').trim();
      const parts = timeStr.split(':').map(Number);
      let secs = 0;
      if (parts.length === 2) secs = parts[0] * 60 + parts[1];
      else if (parts.length === 3) secs = parts[0] * 3600 + parts[1] * 60 + parts[2];
      if (name) chapters.push([name, secs]);
    });
    const desc = (document.querySelector('#description-inline-expander, ytd-text-inline-expander')?.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 2000);
    return JSON.stringify({ isYoutube: true, title, channel, currentTimeSec, durationSec, chapters, transcriptExcerpt: desc });
  } catch (_) {
    return JSON.stringify({ isYoutube: false, title: '', channel: '', currentTimeSec: 0, durationSec: 0, chapters: [], transcriptExcerpt: '' });
  }
})();"#;

fn active_tab_id_and_url(state: &AppState) -> Option<(String, String)> {
    let active_id = state.active_tab_id.lock().ok().and_then(|g| g.clone())?;
    let url = state
        .tabs
        .lock()
        .ok()
        .and_then(|tabs| tabs.get(&active_id).map(|t| t.url.clone()))
        .unwrap_or_default();
    Some((active_id, url))
}

async fn request_physical_confirmation(
    app: &AppHandle,
    state: &AppState,
    summary: String,
    site_host: String,
    element_label: String,
    risk_reason: String,
) -> Result<bool, String> {
    let action_id = Uuid::new_v4().to_string();
    let (tx, rx) = oneshot::channel::<bool>();

    if let Ok(mut pending) = state.pending_ai_confirmations.lock() {
        pending.insert(action_id.clone(), tx);
    }
    if let Ok(mut overlays) = state.active_overlays.lock() {
        overlays.insert("ai-safety-confirm".to_string());
    }
    let bounds = state.viewport.lock().map(|g| *g).unwrap_or_default();
    webview_manager::apply_safe_viewport_bounds(app, state, &bounds, false);

    let _ = app.emit_to(
        "main",
        "ai-confirmation-required",
        AiConfirmationPayload {
            action_id: action_id.clone(),
            summary,
            site_host,
            element_label,
            risk_reason,
        },
    );

    let approved = tokio::time::timeout(Duration::from_secs(30), rx)
        .await
        .ok()
        .and_then(|res| res.ok())
        .unwrap_or(false);

    if let Ok(mut pending) = state.pending_ai_confirmations.lock() {
        pending.remove(&action_id);
    }
    if let Ok(mut overlays) = state.active_overlays.lock() {
        overlays.remove("ai-safety-confirm");
    }
    let visible = state.viewport_visible.lock().map(|g| *g).unwrap_or(true);
    let is_external = active_tab_id_and_url(state)
        .map(|(_, u)| u != "sequoia://start" && u != "kova://start")
        .unwrap_or(false);
    webview_manager::apply_safe_viewport_bounds(app, state, &bounds, visible && is_external);

    Ok(approved)
}

async fn execute_tool(
    app: &AppHandle,
    state: &AppState,
    name: &str,
    args: &Value,
) -> Value {
    match name {
        "list_tabs" => {
            let active_id = state.active_tab_id.lock().ok().and_then(|g| g.clone());
            let list: Vec<Value> = state
                .tabs
                .lock()
                .map(|tabs| {
                    tabs.values()
                        .map(|t| {
                            json!({
                                "id": t.id,
                                "title": t.title,
                                "url": t.url,
                                "active": active_id.as_deref() == Some(t.id.as_str()),
                                "sleeping": t.is_sleeping
                            })
                        })
                        .collect()
                })
                .unwrap_or_default();
            json!({ "tabs": list })
        }
        "open_tab" => {
            let url = args.get("url").and_then(|v| v.as_str()).unwrap_or("");
            if !(url.starts_with("http://") || url.starts_with("https://")) {
                return json!({ "error": "URL must start with http:// or https://" });
            }
            let _ = app.emit_to("main", "open-url-in-new-tab", url.to_string());
            json!({ "ok": true, "url": url })
        }
        "close_tab" => {
            let tid = args
                .get("tab_id")
                .and_then(|v| v.as_str())
                .map(str::to_string)
                .or_else(|| active_tab_id_and_url(state).map(|(id, _)| id));
            if let Some(id) = tid {
                let _ = app.emit_to("main", "ai-action-close-tab", id.clone());
                json!({ "ok": true, "tab_id": id })
            } else {
                json!({ "error": "No tab found to close" })
            }
        }
        "switch_tab" => {
            let tid = args.get("tab_id").and_then(|v| v.as_str()).unwrap_or("");
            if tid.is_empty() {
                return json!({ "error": "Missing tab_id" });
            }
            let _ = app.emit_to("main", "ai-action-switch-tab", tid.to_string());
            json!({ "ok": true, "tab_id": tid })
        }
        "navigate" => {
            let url = args.get("url").and_then(|v| v.as_str()).unwrap_or("").trim();
            if !(url.starts_with("http://") || url.starts_with("https://")) {
                return json!({ "error": "URL must start with http:// or https://" });
            }
            let Some((tid, _)) = active_tab_id_and_url(state) else {
                return json!({ "error": "No active tab" });
            };
            let _ = app.emit_to(
                "main",
                "ai-action-navigate-tab",
                json!({ "tabId": tid, "url": url }),
            );
            json!({ "ok": true, "url": url })
        }
        "web_search" => {
            let q = args.get("query").and_then(|v| v.as_str()).unwrap_or("").trim();
            if q.is_empty() {
                return json!({ "error": "Empty search query" });
            }
            let encoded = url::form_urlencoded::byte_serialize(q.as_bytes()).collect::<String>();
            let url = format!("https://www.google.com/search?q={encoded}");
            if let Some((tid, _)) = active_tab_id_and_url(state) {
                let _ = app.emit_to(
                    "main",
                    "ai-action-navigate-tab",
                    json!({ "tabId": tid, "url": url }),
                );
            } else {
                let _ = app.emit_to("main", "open-url-in-new-tab", url.clone());
            }
            json!({ "ok": true, "url": url })
        }
        "go_back" => {
            if let Some((tid, _)) = active_tab_id_and_url(state) {
                let _ = webview_manager::go_back_webview(app, &tid);
                json!({ "ok": true })
            } else {
                json!({ "error": "No active tab" })
            }
        }
        "go_forward" => {
            if let Some((tid, _)) = active_tab_id_and_url(state) {
                let _ = webview_manager::go_forward_webview(app, &tid);
                json!({ "ok": true })
            } else {
                json!({ "error": "No active tab" })
            }
        }
        "reload_tab" => {
            if let Some((tid, _)) = active_tab_id_and_url(state) {
                let _ = webview_manager::reload_tab_webview(app, &tid);
                json!({ "ok": true })
            } else {
                json!({ "error": "No active tab" })
            }
        }
        "create_tab_group" => {
            let title = args.get("title").and_then(|v| v.as_str()).unwrap_or("Group");
            let color = args.get("color").and_then(|v| v.as_str()).unwrap_or("#0A84FF");
            let tab_ids: Vec<String> = args
                .get("tab_ids")
                .and_then(|v| v.as_array())
                .map(|arr| {
                    arr.iter()
                        .filter_map(|v| v.as_str().map(str::to_string))
                        .collect()
                })
                .unwrap_or_default();

            let profile_id = state
                .active_profile_id
                .lock()
                .ok()
                .map(|g| g.clone())
                .unwrap_or_else(|| "default".to_string());
            let created = state
                .db
                .lock()
                .ok()
                .and_then(|db| db.create_tab_group(&profile_id, title, color).ok());
            let Some(group) = created else {
                return json!({ "error": "Failed creating tab group" });
            };
            let mut updated_tabs = Vec::new();
            if let Ok(mut tabs) = state.tabs.lock() {
                for tid in &tab_ids {
                    if let Some(t) = tabs.get_mut(tid) {
                        t.group_id = Some(group.id.clone());
                        updated_tabs.push(t.clone());
                    }
                }
            }
            if let Ok(db) = state.db.lock() {
                for t in &updated_tabs {
                    let _ = db.upsert_tab(t);
                }
            }
            let _ = app.emit_to("main", "tabs-reorganized", true);
            json!({ "ok": true, "group_id": group.id, "assigned": updated_tabs.len() })
        }
        "organize_tabs_smart" => match organize_tabs_with_ai(app, state).await {
            Ok(summary) => json!({ "ok": true, "summary": summary }),
            Err(err) => json!({ "error": err }),
        },
        "sleep_inactive_tabs" => {
            let count = tab_hibernator::sleep_all_inactive_tabs(app, state).unwrap_or(0);
            json!({ "ok": true, "slept_count": count })
        }
        "bookmark_current_page" => {
            let _ = app.emit_to("main", "native-shortcut", "bookmark-page");
            json!({ "ok": true })
        }
        "toggle_reader_mode" => {
            if let Some((tid, _)) = active_tab_id_and_url(state) {
                let script = reader_mode::build_toggle_reader_script(&ReaderStyle {
                    theme: "white".to_string(),
                    font_family: "san-francisco".to_string(),
                    font_size: 18,
                });
                let _ = webview_manager::eval_in_tab_webview(app, &tid, &script);
                json!({ "ok": true })
            } else {
                json!({ "error": "No active tab" })
            }
        }
        "open_split_view" => {
            let tab_a = args.get("tab_a").and_then(|v| v.as_str()).unwrap_or("");
            let tab_b = args.get("tab_b").and_then(|v| v.as_str()).unwrap_or("");
            if tab_a.is_empty() || tab_b.is_empty() || tab_a == tab_b {
                return json!({ "error": "Provide two distinct tab IDs" });
            }
            match open_split_view_internal(app, state, tab_a.to_string(), tab_b.to_string()) {
                Ok(sv) => json!({ "ok": true, "split_view": sv }),
                Err(err) => json!({ "error": err }),
            }
        }
        "close_split_view" => {
            close_split_view_internal(app, state);
            json!({ "ok": true })
        }
        "toggle_privacy_blur" => {
            let enabled = args.get("enabled").and_then(|v| v.as_bool()).unwrap_or(true);
            set_privacy_blur_internal(app, state, enabled);
            json!({ "ok": true, "enabled": enabled })
        }
        "get_page_snapshot" => {
            let Some((tid, url)) = active_tab_id_and_url(state) else {
                return json!({ "error": "No active tab" });
            };
            if ai_safety::is_sensitive_host(&url) {
                return json!({
                    "notice": ai_safety::BLOCKED_SENSITIVE_MSG,
                    "url": url,
                    "text": "",
                    "elements": []
                });
            }
            match webview_manager::eval_tab_raw_async(app, &tid, SNAPSHOT_SCRIPT, 4000).await {
                Ok(raw) => {
                    let parsed: Value = serde_json::from_str(&raw).unwrap_or(Value::Null);
                    let wrapped = ai_safety::wrap_untrusted_content(
                        &serde_json::to_string(&parsed).unwrap_or_default(),
                    );
                    json!({ "snapshot": wrapped })
                }
                Err(err) => json!({ "error": err }),
            }
        }
        "type_into_element" => {
            let kova_id = args.get("kova_id").and_then(|v| v.as_u64()).unwrap_or(0);
            let text = args.get("text").and_then(|v| v.as_str()).unwrap_or("");
            let Some((tid, url)) = active_tab_id_and_url(state) else {
                return json!({ "error": "No active tab" });
            };
            if ai_safety::is_sensitive_host(&url) {
                return json!({ "error": ai_safety::BLOCKED_SENSITIVE_MSG });
            }
            let inspect_js = format!(
                "(() => {{ const el = document.querySelector('[data-kova-id=\"{kova_id}\"]'); if (!el) return JSON.stringify({{ found: false }}); return JSON.stringify({{ found: true, type: el.getAttribute('type') || '', autocomplete: el.getAttribute('autocomplete') || '', descriptor: [el.getAttribute('name'), el.id, el.getAttribute('placeholder'), el.getAttribute('aria-label')].filter(Boolean).join(' ') }}); }})();"
            );
            let Ok(meta_raw) = webview_manager::eval_tab_raw_async(app, &tid, &inspect_js, 2500).await else {
                return json!({ "error": "Failed to inspect target element" });
            };
            let meta: Value = serde_json::from_str(&meta_raw).unwrap_or(Value::Null);
            if !meta.get("found").and_then(|v| v.as_bool()).unwrap_or(false) {
                return json!({ "error": format!("Element kova_id={kova_id} not found") });
            }
            let ft = meta.get("type").and_then(|v| v.as_str()).unwrap_or("");
            let ac = meta.get("autocomplete").and_then(|v| v.as_str()).unwrap_or("");
            let desc = meta.get("descriptor").and_then(|v| v.as_str()).unwrap_or("");
            if ai_safety::is_sensitive_field(ft, ac, desc) {
                return json!({ "error": ai_safety::BLOCKED_SENSITIVE_MSG });
            }
            let text_json = serde_json::to_string(text).unwrap_or_else(|_| "\"\"".to_string());
            let type_js = format!(
                "(() => {{ const el = document.querySelector('[data-kova-id=\"{kova_id}\"]'); if (!el) return JSON.stringify({{ ok: false }}); el.focus(); el.value = {text_json}; el.dispatchEvent(new Event('input', {{ bubbles: true }})); el.dispatchEvent(new Event('change', {{ bubbles: true }})); return JSON.stringify({{ ok: true }}); }})();"
            );
            let _ = webview_manager::eval_tab_raw_async(app, &tid, &type_js, 2500).await;
            json!({ "ok": true })
        }
        "click_element" => {
            let kova_id = args.get("kova_id").and_then(|v| v.as_u64()).unwrap_or(0);
            let Some((tid, url)) = active_tab_id_and_url(state) else {
                return json!({ "error": "No active tab" });
            };
            let inspect_js = format!(
                "(() => {{ const el = document.querySelector('[data-kova-id=\"{kova_id}\"]'); if (!el) return JSON.stringify({{ found: false }}); return JSON.stringify({{ found: true, type: el.getAttribute('type') || '', autocomplete: el.getAttribute('autocomplete') || '', label: (el.getAttribute('aria-label') || el.textContent || el.getAttribute('value') || '').trim().slice(0, 120) }}); }})();"
            );
            let Ok(meta_raw) = webview_manager::eval_tab_raw_async(app, &tid, &inspect_js, 2500).await else {
                return json!({ "error": "Failed to inspect target element" });
            };
            let meta: Value = serde_json::from_str(&meta_raw).unwrap_or(Value::Null);
            if !meta.get("found").and_then(|v| v.as_bool()).unwrap_or(false) {
                return json!({ "error": format!("Element kova_id={kova_id} not found") });
            }
            let ft = meta.get("type").and_then(|v| v.as_str()).unwrap_or("");
            let ac = meta.get("autocomplete").and_then(|v| v.as_str()).unwrap_or("");
            let label = meta.get("label").and_then(|v| v.as_str()).unwrap_or("");
            if ai_safety::is_sensitive_field(ft, ac, label) {
                return json!({ "error": ai_safety::BLOCKED_SENSITIVE_MSG });
            }
            if let Some(reason) = ai_safety::detect_high_risk_action(&url, label, "click") {
                let host = AdblockEngine::extract_domain(&url).unwrap_or_else(|| url.clone());
                let approved = request_physical_confirmation(
                    app,
                    state,
                    format!("Click \"{label}\" on {host}"),
                    host,
                    label.to_string(),
                    reason,
                )
                .await
                .unwrap_or(false);
                if !approved {
                    return json!({ "cancelled": true, "message": "User did not approve high-risk click." });
                }
            }
            let click_js = format!(
                "(() => {{ const el = document.querySelector('[data-kova-id=\"{kova_id}\"]'); if (!el) return JSON.stringify({{ ok: false }}); el.click(); return JSON.stringify({{ ok: true }}); }})();"
            );
            let _ = webview_manager::eval_tab_raw_async(app, &tid, &click_js, 2500).await;
            json!({ "ok": true })
        }
        "press_key" => {
            let key = args.get("key").and_then(|v| v.as_str()).unwrap_or("Enter");
            let Some((tid, url)) = active_tab_id_and_url(state) else {
                return json!({ "error": "No active tab" });
            };
            if key.eq_ignore_ascii_case("Enter") {
                if let Some(reason) = ai_safety::detect_high_risk_action(&url, "Submit / Enter", "enter") {
                    let host = AdblockEngine::extract_domain(&url).unwrap_or_else(|| url.clone());
                    let approved = request_physical_confirmation(
                        app,
                        state,
                        format!("Submit form / press Enter on {host}"),
                        host,
                        "Enter".to_string(),
                        reason,
                    )
                    .await
                    .unwrap_or(false);
                    if !approved {
                        return json!({ "cancelled": true, "message": "User cancelled form submission." });
                    }
                }
            }
            let key_json = serde_json::to_string(key).unwrap_or_else(|_| "\"Enter\"".to_string());
            let js = format!(
                "(() => {{ const el = document.activeElement || document.body; el.dispatchEvent(new KeyboardEvent('keydown', {{ key: {key_json}, bubbles: true }})); if ({key_json} === 'Enter' && el.form) {{ el.form.requestSubmit ? el.form.requestSubmit() : el.form.submit(); }} return 'ok'; }})();"
            );
            let _ = webview_manager::eval_tab_raw_async(app, &tid, &js, 2500).await;
            json!({ "ok": true })
        }
        "scroll_page" => {
            let dir = args.get("direction").and_then(|v| v.as_str()).unwrap_or("down");
            let amount = args.get("amount").and_then(|v| v.as_i64()).unwrap_or(480).clamp(50, 4000);
            let delta = if dir.eq_ignore_ascii_case("up") { -amount } else { amount };
            if let Some((tid, _)) = active_tab_id_and_url(state) {
                let _ = webview_manager::eval_in_tab_webview(
                    app,
                    &tid,
                    &format!("window.scrollBy({{ top: {delta}, behavior: 'smooth' }});"),
                );
                json!({ "ok": true, "scrolled": delta })
            } else {
                json!({ "error": "No active tab" })
            }
        }
        "extract_youtube_context" => match extract_youtube_context_for_active(app, state).await {
            Ok(ctx) => json!({ "youtube": ai_safety::wrap_untrusted_content(&serde_json::to_string(&ctx).unwrap_or_default()) }),
            Err(err) => json!({ "error": err }),
        },
        "youtube_seek_to" => {
            let secs = args.get("seconds").and_then(|v| v.as_u64()).unwrap_or(0);
            match youtube_seek_active(app, state, secs) {
                Ok(()) => json!({ "ok": true, "seconds": secs }),
                Err(err) => json!({ "error": err }),
            }
        }
        _ => json!({ "error": format!("Unknown tool '{name}'") }),
    }
}

pub async fn run_ai_turn(
    app: AppHandle,
    state: &AppState,
    req: AiTurnRequest,
) -> Result<AiTurnResponse, String> {
    let (api_key, cfg) = load_decrypted_key_and_cfg(state)?;
    if api_key.is_empty() {
        return Err("No Gemini API key configured. Open Settings -> Kova AI to add your encrypted API key.".to_string());
    }

    let (active_title, active_url) = active_tab_id_and_url(state)
        .and_then(|(id, url)| {
            state
                .tabs
                .lock()
                .ok()
                .and_then(|tabs| tabs.get(&id).map(|t| (t.title.clone(), url)))
        })
        .unwrap_or_else(|| ("Start Page".to_string(), "sequoia://start".to_string()));

    let mut contents: Vec<Value> = req
        .history
        .iter()
        .rev()
        .take(10)
        .collect::<Vec<_>>()
        .into_iter()
        .rev()
        .map(|m| {
            json!({
                "role": if m.role == "assistant" { "model" } else { "user" },
                "parts": [{ "text": m.text }]
            })
        })
        .collect();

    let mut user_parts: Vec<Value> = Vec::new();
    let context_note = format!(
        "[Browser Context: active_title=\"{active_title}\", active_url=\"{active_url}\", assistant_name=\"{}\"]",
        cfg.wake_word
    );
    if let Some(ref audio_b64) = req.audio_base64 {
        let mime = req
            .audio_mime
            .as_deref()
            .filter(|s| !s.trim().is_empty())
            .unwrap_or("audio/webm");
        user_parts.push(json!({
            "inlineData": {
                "mimeType": mime,
                "data": audio_b64
            }
        }));
        user_parts.push(json!({
            "text": format!("{context_note}\nListen carefully to the user's audio command (Arabic, English, or mixed), execute any appropriate browser tools, and reply concisely.")
        }));
    }
    if let Some(ref text) = req.text {
        if !text.trim().is_empty() {
            user_parts.push(json!({
                "text": format!("{context_note}\n{}", text.trim())
            }));
        }
    }
    if user_parts.is_empty() {
        return Err("Provide text or voice audio for Jarvis.".to_string());
    }
    contents.push(json!({ "role": "user", "parts": user_parts }));

    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(25))
        .build()
        .map_err(|e| format!("HTTP client error: {e}"))?;

    let endpoint = format!(
        "https://generativelanguage.googleapis.com/v1beta/models/{}:generateContent?key={api_key}",
        cfg.model
    );

    let tools_schema = gemini_tools_schema();
    let mut tools_used: Vec<String> = Vec::new();
    let mut final_reply = String::new();

    for _step in 0..=MAX_TOOL_STEPS {
        let body = json!({
            "systemInstruction": {
                "parts": [{ "text": ai_safety::SYSTEM_PROMPT_SAFETY_HEADER }]
            },
            "contents": contents,
            "tools": tools_schema
        });

        let resp = client
            .post(&endpoint)
            .json(&body)
            .send()
            .await
            .map_err(|e| format!("Network error calling Gemini: {e}"))?;

        let status = resp.status().as_u16();
        let resp_text = resp.text().await.unwrap_or_default();
        if !(200..300).contains(&status) {
            return Err(translate_http_error(status, &resp_text));
        }

        let resp_json: Value = serde_json::from_str(&resp_text)
            .map_err(|e| format!("Invalid Gemini response JSON: {e}"))?;

        let parts = resp_json
            .get("candidates")
            .and_then(|c| c.get(0))
            .and_then(|c| c.get("content"))
            .and_then(|c| c.get("parts"))
            .and_then(|p| p.as_array())
            .cloned()
            .unwrap_or_default();

        if parts.is_empty() {
            final_reply = "Done.".to_string();
            break;
        }

        contents.push(json!({ "role": "model", "parts": parts }));

        let mut function_calls: Vec<(String, Value)> = Vec::new();
        for part in &parts {
            if let Some(fc) = part.get("functionCall") {
                let name = fc.get("name").and_then(|v| v.as_str()).unwrap_or("").to_string();
                let args = fc.get("args").cloned().unwrap_or_else(|| json!({}));
                if !name.is_empty() {
                    function_calls.push((name, args));
                }
            } else if let Some(txt) = part.get("text").and_then(|v| v.as_str()) {
                if !txt.trim().is_empty() {
                    if !final_reply.is_empty() {
                        final_reply.push('\n');
                    }
                    final_reply.push_str(txt.trim());
                }
            }
        }

        if function_calls.is_empty() || tools_used.len() >= MAX_TOOL_STEPS {
            break;
        }

        let mut response_parts: Vec<Value> = Vec::new();
        for (name, args) in function_calls {
            if tools_used.len() >= MAX_TOOL_STEPS {
                break;
            }
            tools_used.push(name.clone());
            let result = execute_tool(&app, state, &name, &args).await;
            let redacted_str = ai_safety::redact_sensitive_text(
                &serde_json::to_string(&result).unwrap_or_default(),
            );
            let redacted_val: Value = serde_json::from_str(&redacted_str).unwrap_or(result);
            response_parts.push(json!({
                "functionResponse": {
                    "name": name,
                    "response": redacted_val
                }
            }));
        }
        contents.push(json!({ "role": "user", "parts": response_parts }));
    }

    if final_reply.trim().is_empty() {
        final_reply = "Done.".to_string();
    }

    Ok(AiTurnResponse {
        reply: ai_safety::redact_sensitive_text(&final_reply),
        transcript: req.text.map(|s| ai_safety::redact_sensitive_text(&s)),
        tools_used,
    })
}

pub async fn organize_tabs_with_ai(app: &AppHandle, state: &AppState) -> Result<String, String> {
    let (api_key, cfg) = load_decrypted_key_and_cfg(state)?;
    if api_key.is_empty() {
        return Err("Configure a Gemini API key in Settings -> Kova AI to organize tabs.".to_string());
    }

    let profile_id = state
        .active_profile_id
        .lock()
        .ok()
        .map(|g| g.clone())
        .unwrap_or_else(|| "default".to_string());
    let tab_summaries: Vec<Value> = state
        .tabs
        .lock()
        .map(|tabs| {
            tabs.values()
                .filter(|t| t.profile_id == profile_id && !t.is_private)
                .map(|t| {
                    let domain = AdblockEngine::extract_domain(&t.url).unwrap_or_else(|| "home".to_string());
                    json!({ "id": t.id, "title": t.title, "domain": domain })
                })
                .collect()
        })
        .unwrap_or_default();

    if tab_summaries.len() < 2 {
        return Ok("Need at least 2 open tabs to organize into groups.".to_string());
    }

    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(20))
        .build()
        .map_err(|e| format!("HTTP client error: {e}"))?;
    let endpoint = format!(
        "https://generativelanguage.googleapis.com/v1beta/models/{}:generateContent?key={api_key}",
        cfg.model
    );

    let prompt = format!(
        "Group these browser tabs into 2 to 5 concise topic groups. Return ONLY valid JSON in the shape {{\"groups\":[{{\"name\":\"Work\",\"color\":\"#0A84FF\",\"tabIds\":[\"id1\"]}}]}}. Allowed colors: #0A84FF, #30D158, #FF9F0A, #BF5AF2, #FF453A, #64D2FF.\nTabs:\n{}",
        serde_json::to_string(&tab_summaries).unwrap_or_default()
    );

    let resp = client
        .post(&endpoint)
        .json(&json!({
            "contents": [{ "role": "user", "parts": [{ "text": prompt }] }],
            "generationConfig": { "responseMimeType": "application/json" }
        }))
        .send()
        .await
        .map_err(|e| format!("Gemini network error: {e}"))?;

    let status = resp.status().as_u16();
    let raw = resp.text().await.unwrap_or_default();
    if !(200..300).contains(&status) {
        return Err(translate_http_error(status, &raw));
    }

    let parsed_resp: Value = serde_json::from_str(&raw).map_err(|e| e.to_string())?;
    let text = parsed_resp
        .get("candidates")
        .and_then(|c| c.get(0))
        .and_then(|c| c.get("content"))
        .and_then(|c| c.get("parts"))
        .and_then(|p| p.get(0))
        .and_then(|p| p.get("text"))
        .and_then(|t| t.as_str())
        .unwrap_or("{}");
    let group_plan: Value = serde_json::from_str(text).map_err(|e| format!("AI returned invalid group JSON: {e}"))?;
    let groups = group_plan
        .get("groups")
        .and_then(|g| g.as_array())
        .cloned()
        .unwrap_or_default();

    let mut created_count = 0usize;
    for g in &groups {
        let name = g.get("name").and_then(|v| v.as_str()).unwrap_or("").trim();
        let color = g.get("color").and_then(|v| v.as_str()).unwrap_or("#0A84FF");
        let ids: Vec<String> = g
            .get("tabIds")
            .and_then(|v| v.as_array())
            .map(|a| a.iter().filter_map(|v| v.as_str().map(str::to_string)).collect())
            .unwrap_or_default();
        if name.is_empty() || ids.is_empty() {
            continue;
        }
        let created = state
            .db
            .lock()
            .ok()
            .and_then(|db| db.create_tab_group(&profile_id, name, color).ok());
        let Some(group) = created else {
            continue;
        };
        let mut updated_tabs = Vec::new();
        if let Ok(mut tabs) = state.tabs.lock() {
            for tid in &ids {
                if let Some(tab) = tabs.get_mut(tid) {
                    tab.group_id = Some(group.id.clone());
                    updated_tabs.push(tab.clone());
                }
            }
        }
        if let Ok(db) = state.db.lock() {
            for tab in &updated_tabs {
                let _ = db.upsert_tab(tab);
            }
        }
        created_count += 1;
    }

    let _ = app.emit_to("main", "tabs-reorganized", true);
    Ok(format!("Organized tabs into {created_count} groups."))
}

pub async fn extract_youtube_context_for_active(
    app: &AppHandle,
    state: &AppState,
) -> Result<YouTubeContext, String> {
    let Some((tid, _)) = active_tab_id_and_url(state) else {
        return Err("No active tab".to_string());
    };
    let raw = webview_manager::eval_tab_raw_async(app, &tid, YT_CONTEXT_SCRIPT, 3500).await?;
    serde_json::from_str::<YouTubeContext>(&raw)
        .map_err(|e| format!("Failed parsing YouTube context: {e}"))
}

pub fn youtube_seek_active(app: &AppHandle, state: &AppState, seconds: u64) -> Result<(), String> {
    let Some((tid, _)) = active_tab_id_and_url(state) else {
        return Err("No active tab".to_string());
    };
    webview_manager::eval_in_tab_webview(
        app,
        &tid,
        &format!("(() => {{ const v = document.querySelector('video'); if (v) {{ v.currentTime = {seconds}; v.play?.(); }} }})();"),
    )
}

pub fn open_split_view_internal(
    app: &AppHandle,
    state: &AppState,
    tab_a: String,
    tab_b: String,
) -> Result<SplitViewState, String> {
    let (a_url, a_priv, a_prof, b_url, b_priv, b_prof) = {
        let tabs = state.tabs.lock().map_err(|e| e.to_string())?;
        let ta = tabs.get(&tab_a).ok_or_else(|| "Left tab not found".to_string())?;
        let tb = tabs.get(&tab_b).ok_or_else(|| "Right tab not found".to_string())?;
        (
            ta.url.clone(),
            ta.is_private,
            ta.profile_id.clone(),
            tb.url.clone(),
            tb.is_private,
            tb.profile_id.clone(),
        )
    };
    if a_url == "sequoia://start" || b_url == "sequoia://start" {
        return Err("Split View requires two loaded website tabs.".to_string());
    }

    let bounds = state.viewport.lock().map(|g| *g).unwrap_or_default();
    if app.get_webview(&tab_a).is_none() {
        let pdir = webview_manager::profile_data_dir(&state.app_data_dir, &a_prof)?;
        webview_manager::spawn_tab_webview(app, &tab_a, &a_url, &bounds, a_priv, pdir)?;
    }
    if app.get_webview(&tab_b).is_none() {
        let pdir = webview_manager::profile_data_dir(&state.app_data_dir, &b_prof)?;
        webview_manager::spawn_tab_webview(app, &tab_b, &b_url, &bounds, b_priv, pdir)?;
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
                        crate::models::TabSleepPayload {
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
    if let Ok(mut active) = state.active_tab_id.lock() {
        *active = Some(tab_a.clone());
    }

    let sv_state = SplitViewState {
        left_tab_id: tab_a,
        right_tab_id: tab_b,
        ratio,
    };
    let _ = app.emit_to("main", "split-view-changed", Some(sv_state.clone()));
    webview_manager::apply_safe_viewport_bounds(app, state, &bounds, true);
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
    webview_manager::apply_safe_viewport_bounds(app, state, &bounds, visible);
    Ok(updated)
}

pub fn close_split_view_internal(app: &AppHandle, state: &AppState) {
    let had_split = state
        .split_view
        .lock()
        .map(|mut sv| sv.take().is_some())
        .unwrap_or(false);
    if had_split {
        let _ = app.emit_to("main", "split-view-changed", None::<SplitViewState>);
        let bounds = state.viewport.lock().map(|g| *g).unwrap_or_default();
        let visible = state.viewport_visible.lock().map(|g| *g).unwrap_or(true);
        webview_manager::apply_safe_viewport_bounds(app, state, &bounds, visible);
    }
}

pub fn set_privacy_blur_internal(app: &AppHandle, state: &AppState, enabled: bool) {
    if let Ok(mut guard) = state.privacy_blur_enabled.lock() {
        *guard = enabled;
    }
    webview_manager::apply_privacy_blur_to_webviews(app, enabled);
    let _ = app.emit_to("main", "privacy-blur-changed", enabled);
}
