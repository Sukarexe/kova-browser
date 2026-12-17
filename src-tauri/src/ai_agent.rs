use std::collections::HashMap;
use std::time::Duration;

use serde_json::{json, Value};
use tauri::{AppHandle, Emitter};
use uuid::Uuid;

use crate::ai_safety::{
    detect_high_risk_action, is_sensitive_field, is_sensitive_host, redact_sensitive_text,
    wrap_untrusted_content, BLOCKED_SENSITIVE_MSG, SYSTEM_PROMPT_SAFETY_HEADER,
};
use crate::models::{
    AiConfig, AiConfirmationPayload, AiTurnRequest, AiTurnResponse, SplitViewState,
    TabSleepPayload, YouTubeContext,
};
use crate::secure_vault;
use crate::state::AppState;
use crate::webview_manager;

const SNAPSHOT_SCRIPT: &str = r#"(() => {
  try {
    const blockedRe = /(card.?num|credit|debit|cvv|cvc|csc|expir|iban|swift|routing|bank|account.?num|password|passwd|passcode|pin|otp|2fa|totp|verif(y|ication).?code|phone|mobile|tel\b|ssn|social.?sec|national.?id|civil.?id|passport|secret|api.?key|token)/i;
    const isSensitiveEl = (el) => {
      const t = (el.getAttribute('type') || '').toLowerCase();
      if (t === 'password') return true;
      const ac = (el.getAttribute('autocomplete') || '').toLowerCase();
      if (/(cc-|card|cvv|cvc|exp|tel|one-time-code|password|iban|routing|ssn)/.test(ac)) return true;
      const desc = [
        el.getAttribute('name'), el.getAttribute('id'), el.getAttribute('placeholder'),
        el.getAttribute('aria-label'), el.closest('label')?.textContent
      ].filter(Boolean).join(' ');
      return blockedRe.test(desc);
    };
    document.querySelectorAll('[data-kova-id]').forEach(el => el.removeAttribute('data-kova-id'));
    const nodes = Array.from(document.querySelectorAll('a,button,input,textarea,select,[role="button"],[role="link"]'));
    const elements = [];
    let nextId = 1;
    for (const el of nodes) {
      if (nextId > 120) break;
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) continue;
      if (isSensitiveEl(el)) continue;
      const id = String(nextId++);
      el.setAttribute('data-kova-id', id);
      const label = (el.getAttribute('aria-label') || el.getAttribute('placeholder') || el.innerText || el.value || el.tagName).trim().slice(0, 80);
      elements.push({ id, tag: el.tagName.toLowerCase(), role: el.getAttribute('role') || '', type: el.getAttribute('type') || '', label });
    }
    const textExcerpt = (document.body?.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 3500);
    return JSON.stringify({ title: document.title || '', url: location.href, text_excerpt: textExcerpt, elements });
  } catch (e) {
    return JSON.stringify({ error: String(e) });
  }
})();"#;

const YT_CONTEXT_SCRIPT: &str = r#"(() => {
  try {
    const isYoutube = /(^|\.)youtube\.com$|youtu\.be$/i.test(location.hostname);
    if (!isYoutube) return JSON.stringify({ isYoutube: false, title: '', channel: '', currentTimeSec: 0, durationSec: 0, chapters: [], transcriptExcerpt: '' });
    const title = (document.querySelector('h1.ytd-watch-metadata yt-formatted-string, h1.title')?.textContent || document.title || '').trim();
    const channel = (document.querySelector('#owner #channel-name a')?.textContent || '').trim();
    const v = document.querySelector('video');
    const currentTimeSec = v ? Math.floor(v.currentTime || 0) : 0;
    const durationSec = v && Number.isFinite(v.duration) ? Math.floor(v.duration) : 0;
    const seen = new Set();
    const chapters = [];
    document.querySelectorAll('a[href*="&t="], ytd-macro-markers-list-item-renderer').forEach((el) => {
      if (chapters.length >= 20) return;
      const href = el.getAttribute('href') || '';
      const m = href.match(/[?&]t=(\d+)/);
      const text = (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 80);
      if (m && text && !seen.has(m[1])) {
        seen.add(m[1]);
        chapters.push([text, Number(m[1])]);
      }
    });
    const desc = (document.querySelector('#description-inline-expander, #description')?.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 2000);
    return JSON.stringify({ isYoutube: true, title, channel, currentTimeSec, durationSec, chapters, transcriptExcerpt: desc });
  } catch (_) {
    return JSON.stringify({ isYoutube: false, title: '', channel: '', currentTimeSec: 0, durationSec: 0, chapters: [], transcriptExcerpt: '' });
  }
})();"#;

pub fn get_ai_config(state: &AppState) -> Result<AiConfig, String> {
    let db = state.db.lock().map_err(|e| e.to_string())?;
    let enc_key = db.get_setting("gemini_api_key_enc")?.unwrap_or_default();
    let (has_api_key, api_key_hint) = if enc_key.trim().is_empty() {
        (false, String::new())
    } else {
        match secure_vault::decrypt_secret(&enc_key) {
            Ok(plain) if !plain.trim().is_empty() => (true, secure_vault::mask_api_key(&plain)),
            _ => (false, String::new()),
        }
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
        .unwrap_or(1.0)
        .clamp(0.75, 1.5);
    let tts_voice = db.get_setting("ai_tts_voice")?.unwrap_or_default();
    Ok(AiConfig {
        has_api_key,
        api_key_hint,
        model,
        wake_word,
        tts_enabled,
        tts_speed,
        tts_voice,
    })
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
            let enc = secure_vault::encrypt_secret(trimmed)?;
            db.set_setting("gemini_api_key_enc", &enc)?;
        }
    }
    db.set_setting(
        "ai_model",
        if model.trim().is_empty() {
            "gemini-2.5-flash"
        } else {
            model.trim()
        },
    )?;
    db.set_setting(
        "ai_wake_word",
        if wake_word.trim().is_empty() {
            "Jarvis"
        } else {
            wake_word.trim()
        },
    )?;
    db.set_setting("ai_tts_enabled", if tts_enabled { "true" } else { "false" })?;
    db.set_setting("ai_tts_speed", &tts_speed.clamp(0.75, 1.5).to_string())?;
    db.set_setting("ai_tts_voice", tts_voice.trim())?;
    drop(db);
    get_ai_config(state)
}

fn translate_http_error(status: u16, body: &str) -> String {
    let parsed_msg = serde_json::from_str::<Value>(body)
        .ok()
        .and_then(|v| v.pointer("/error/message").and_then(|m| m.as_str()).map(str::to_string))
        .unwrap_or_else(|| body.chars().take(180).collect());
    match status {
        400 => format!("Gemini Bad Request (400): {parsed_msg}"),
        401 | 403 => "Invalid or unauthorized Gemini API key (401/403). Check Kova AI Settings.".to_string(),
        404 => format!("Selected Gemini model not found (404): {parsed_msg}"),
        429 => "Gemini API rate limit or quota exceeded (429). Retry shortly.".to_string(),
        _ => format!("Gemini API error ({status}): {parsed_msg}"),
    }
}

pub async fn test_gemini_key(
    state: &AppState,
    api_key: String,
    model: String,
) -> Result<String, String> {
    let mut clean_key = api_key.trim().to_string();
    if clean_key.is_empty() {
        let enc = {
            let db = state.db.lock().map_err(|e| e.to_string())?;
            db.get_setting("gemini_api_key_enc")?
        };
        if let Some(e) = enc.filter(|s| !s.trim().is_empty()) {
            clean_key = secure_vault::decrypt_secret(&e)?;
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
    let resp = client
        .get(format!(
            "https://generativelanguage.googleapis.com/v1beta/models/{clean_model}?key={clean_key}"
        ))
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
            { "name": "list_tabs", "description": "List open tabs with id, workspaceId, title, url, active, sleeping.", "parameters": { "type": "OBJECT", "properties": {} } },
            { "name": "open_tab", "description": "Open an http:// or https:// URL in a new tab.", "parameters": { "type": "OBJECT", "properties": { "url": { "type": "STRING" } }, "required": ["url"] } },
            { "name": "close_tab", "description": "Close a tab by id (defaults to active).", "parameters": { "type": "OBJECT", "properties": { "tab_id": { "type": "STRING" } } } },
            { "name": "switch_tab", "description": "Activate a tab by id.", "parameters": { "type": "OBJECT", "properties": { "tab_id": { "type": "STRING" } }, "required": ["tab_id"] } },
            { "name": "navigate", "description": "Navigate the active tab to a URL.", "parameters": { "type": "OBJECT", "properties": { "url": { "type": "STRING" } }, "required": ["url"] } },
            { "name": "web_search", "description": "Search Google in a new tab.", "parameters": { "type": "OBJECT", "properties": { "query": { "type": "STRING" } }, "required": ["query"] } },
            { "name": "go_back", "description": "Go back in active tab.", "parameters": { "type": "OBJECT", "properties": {} } },
            { "name": "go_forward", "description": "Go forward in active tab.", "parameters": { "type": "OBJECT", "properties": {} } },
            { "name": "reload_tab", "description": "Reload active tab.", "parameters": { "type": "OBJECT", "properties": {} } },
            { "name": "sleep_inactive_tabs", "description": "Hibernate inactive background tabs to free RAM.", "parameters": { "type": "OBJECT", "properties": {} } },
            { "name": "organize_tabs_smart", "description": "Group open tabs in the active workspace by topic using AI.", "parameters": { "type": "OBJECT", "properties": {} } },
            { "name": "bookmark_current_page", "description": "Bookmark the active webpage.", "parameters": { "type": "OBJECT", "properties": {} } },
            { "name": "toggle_reader_mode", "description": "Toggle Kova Reader Mode on active tab.", "parameters": { "type": "OBJECT", "properties": {} } },
            { "name": "toggle_privacy_blur", "description": "Toggle Streamer Privacy Blur.", "parameters": { "type": "OBJECT", "properties": { "enabled": { "type": "BOOLEAN" } }, "required": ["enabled"] } },
            { "name": "get_page_snapshot", "description": "Inspect compact active page summary & interactive elements with data-kova-id.", "parameters": { "type": "OBJECT", "properties": {} } },
            { "name": "click_element", "description": "Click an element identified by data-kova-id.", "parameters": { "type": "OBJECT", "properties": { "kova_id": { "type": "STRING" } }, "required": ["kova_id"] } },
            { "name": "type_into_element", "description": "Type non-sensitive text into a form input identified by data-kova-id.", "parameters": { "type": "OBJECT", "properties": { "kova_id": { "type": "STRING" }, "text": { "type": "STRING" } }, "required": ["kova_id", "text"] } },
            { "name": "press_key", "description": "Send Enter or Escape on active page.", "parameters": { "type": "OBJECT", "properties": { "key": { "type": "STRING" } }, "required": ["key"] } },
            { "name": "scroll_page", "description": "Scroll active webpage up or down.", "parameters": { "type": "OBJECT", "properties": { "direction": { "type": "STRING" }, "amount": { "type": "INTEGER" } }, "required": ["direction"] } },
            { "name": "extract_youtube_context", "description": "Read active YouTube video title, channel, chapters, and description.", "parameters": { "type": "OBJECT", "properties": {} } },
            { "name": "youtube_seek_to", "description": "Seek active YouTube video to a timestamp in seconds.", "parameters": { "type": "OBJECT", "properties": { "seconds": { "type": "INTEGER" } }, "required": ["seconds"] } }
        ]
    }])
}

async fn request_physical_confirmation(
    app: &AppHandle,
    state: &AppState,
    tool_name: &str,
    risk_reason: String,
    summary: String,
) -> bool {
    let action_id = Uuid::new_v4().to_string();
    let (tx, rx) = tokio::sync::oneshot::channel::<bool>();
    if let Ok(mut map) = state.pending_ai_confirmations.lock() {
        map.insert(action_id.clone(), tx);
    }
    let _ = app.emit_to(
        "main",
        "ai-confirmation-required",
        AiConfirmationPayload {
            action_id: action_id.clone(),
            tool_name: tool_name.to_string(),
            risk_reason,
            summary,
        },
    );
    let approved = match tokio::time::timeout(Duration::from_secs(30), rx).await {
        Ok(Ok(val)) => val,
        _ => false,
    };
    if let Ok(mut map) = state.pending_ai_confirmations.lock() {
        map.remove(&action_id);
    }
    approved
}

fn active_tab_id_and_url(state: &AppState) -> Option<(String, String)> {
    let active_id = state.active_tab_id.lock().ok().and_then(|g| g.clone())?;
    let tabs = state.tabs.lock().ok()?;
    let url = tabs.get(&active_id)?.url.clone();
    Some((active_id, url))
}

async fn execute_tool(
    app: &AppHandle,
    state: &AppState,
    name: &str,
    args: &Value,
) -> Result<Value, String> {
    match name {
        "list_tabs" => {
            let active = state.active_tab_id.lock().ok().and_then(|g| g.clone());
            let list: Vec<Value> = state
                .tabs
                .lock()
                .map_err(|e| e.to_string())?
                .values()
                .map(|t| {
                    json!({
                        "id": t.id,
                        "workspaceId": t.workspace_id,
                        "title": t.title,
                        "url": t.url,
                        "active": active.as_deref() == Some(t.id.as_str()),
                        "sleeping": t.is_sleeping
                    })
                })
                .collect();
            Ok(json!({ "tabs": list }))
        }
        "open_tab" => {
            let url = args.get("url").and_then(|v| v.as_str()).unwrap_or("").trim();
            if !(url.starts_with("http://") || url.starts_with("https://")) {
                return Err("Only http:// or https:// URLs can be opened".to_string());
            }
            let _ = app.emit_to("main", "open-url-in-new-tab", url);
            Ok(json!({ "opened": url }))
        }
        "web_search" => {
            let q = args.get("query").and_then(|v| v.as_str()).unwrap_or("").trim();
            if q.is_empty() {
                return Err("Query cannot be empty".to_string());
            }
            let search_url = format!("https://www.google.com/search?q={}", url::form_urlencoded::byte_serialize(q.as_bytes()).collect::<String>());
            let _ = app.emit_to("main", "open-url-in-new-tab", search_url);
            Ok(json!({ "searched": q }))
        }
        "close_tab" => {
            let target = args
                .get("tab_id")
                .and_then(|v| v.as_str())
                .map(str::to_string)
                .or_else(|| state.active_tab_id.lock().ok().and_then(|g| g.clone()))
                .ok_or_else(|| "No active tab".to_string())?;
            let _ = app.emit_to("main", "ai-action-close-tab", &target);
            Ok(json!({ "closed": target }))
        }
        "switch_tab" => {
            let tid = args
                .get("tab_id")
                .and_then(|v| v.as_str())
                .ok_or_else(|| "Missing tab_id".to_string())?;
            let _ = app.emit_to("main", "ai-action-switch-tab", tid);
            Ok(json!({ "switchedTo": tid }))
        }
        "navigate" => {
            let url = args.get("url").and_then(|v| v.as_str()).unwrap_or("").trim();
            if !(url.starts_with("http://") || url.starts_with("https://")) {
                return Err("Only http:// or https:// URLs can be navigated".to_string());
            }
            let Some((tid, _)) = active_tab_id_and_url(state) else {
                return Err("No active tab".to_string());
            };
            let _ = app.emit_to("main", "ai-action-navigate-tab", json!({ "tabId": tid, "url": url }));
            Ok(json!({ "navigated": url }))
        }
        "go_back" => {
            if let Some((tid, _)) = active_tab_id_and_url(state) {
                webview_manager::go_back_webview(app, state, &tid)?;
            }
            Ok(json!({ "ok": true }))
        }
        "go_forward" => {
            if let Some((tid, _)) = active_tab_id_and_url(state) {
                webview_manager::go_forward_webview(app, state, &tid)?;
            }
            Ok(json!({ "ok": true }))
        }
        "reload_tab" => {
            if let Some((tid, _)) = active_tab_id_and_url(state) {
                webview_manager::reload_tab_webview(app, state, &tid)?;
            }
            Ok(json!({ "ok": true }))
        }
        "sleep_inactive_tabs" => {
            let count = webview_manager::sleep_all_inactive_tabs(app, state)?;
            Ok(json!({ "sleptCount": count }))
        }
        "organize_tabs_smart" => {
            let summary = organize_tabs_with_ai(app, state).await?;
            Ok(json!({ "summary": summary }))
        }
        "bookmark_current_page" => {
            let tab_opt = active_tab_id_and_url(state).and_then(|(tid, _)| {
                state.tabs.lock().ok().and_then(|m| m.get(&tid).cloned())
            });
            let Some(tab) = tab_opt else {
                return Err("No active tab".to_string());
            };
            if tab.url == "kova://start" {
                return Err("Cannot bookmark Start Page".to_string());
            }
            let db = state.db.lock().map_err(|e| e.to_string())?;
            db.add_bookmark(
                Some("favorites"),
                Some(&tab.workspace_id),
                &tab.title,
                Some(&tab.url),
                tab.favicon.as_deref(),
                false,
            )?;
            let _ = app.emit_to("main", "bookmarks-updated", true);
            Ok(json!({ "bookmarked": tab.url }))
        }
        "toggle_reader_mode" => {
            let Some((tid, url)) = active_tab_id_and_url(state) else {
                return Err("No active tab".to_string());
            };
            if url == "kova://start" {
                return Err("Open an article tab to use Reader Mode".to_string());
            }
            webview_manager::toggle_reader_mode_webview(app, state, &tid)?;
            Ok(json!({ "toggled": true }))
        }
        "toggle_privacy_blur" => {
            let enabled = args.get("enabled").and_then(|v| v.as_bool()).unwrap_or(true);
            set_privacy_blur_internal(app, state, enabled);
            Ok(json!({ "privacyBlur": enabled }))
        }
        "get_page_snapshot" => {
            let Some((tid, url)) = active_tab_id_and_url(state) else {
                return Err("No active tab".to_string());
            };
            if is_sensitive_host(&url) {
                return Ok(json!({ "blocked": true, "message": BLOCKED_SENSITIVE_MSG }));
            }
            let raw = webview_manager::eval_tab_raw_async(app, state, &tid, SNAPSHOT_SCRIPT, 4000).await?;
            Ok(json!({ "snapshot": wrap_untrusted_content(&raw) }))
        }
        "type_into_element" => {
            let kova_id = args.get("kova_id").and_then(|v| v.as_str()).unwrap_or("");
            let text = args.get("text").and_then(|v| v.as_str()).unwrap_or("");
            let Some((tid, url)) = active_tab_id_and_url(state) else {
                return Err("No active tab".to_string());
            };
            if is_sensitive_host(&url) {
                return Ok(json!({ "error": BLOCKED_SENSITIVE_MSG }));
            }
            let id_json = serde_json::to_string(kova_id).unwrap_or_default();
            let inspect_js = format!(
                "(() => {{ const el = document.querySelector('[data-kova-id=' + {id_json} + ']'); if (!el) return JSON.stringify({{ found: false }}); return JSON.stringify({{ found: true, type: el.getAttribute('type') || '', ac: el.getAttribute('autocomplete') || '', desc: [el.getAttribute('name'), el.getAttribute('id'), el.getAttribute('placeholder'), el.getAttribute('aria-label')].filter(Boolean).join(' ') }}); }})();"
            );
            let meta_raw = webview_manager::eval_tab_raw_async(app, state, &tid, &inspect_js, 2500).await?;
            let meta: Value = serde_json::from_str(&meta_raw).unwrap_or(Value::Null);
            if !meta.get("found").and_then(|v| v.as_bool()).unwrap_or(false) {
                return Err("Element not found; call get_page_snapshot first.".to_string());
            }
            let ft = meta.get("type").and_then(|v| v.as_str()).unwrap_or("");
            let ac = meta.get("ac").and_then(|v| v.as_str()).unwrap_or("");
            let desc = meta.get("desc").and_then(|v| v.as_str()).unwrap_or("");
            if is_sensitive_field(ft, ac, desc) {
                return Ok(json!({ "error": BLOCKED_SENSITIVE_MSG }));
            }
            let text_json = serde_json::to_string(text).unwrap_or_default();
            let type_js = format!(
                "(() => {{ const el = document.querySelector('[data-kova-id=' + {id_json} + ']'); if (!el) return; el.focus(); el.value = {text_json}; el.dispatchEvent(new Event('input', {{ bubbles: true }})); el.dispatchEvent(new Event('change', {{ bubbles: true }})); }})();"
            );
            webview_manager::eval_in_tab_webview(app, state, &tid, &type_js)?;
            Ok(json!({ "typedInto": kova_id }))
        }
        "click_element" => {
            let kova_id = args.get("kova_id").and_then(|v| v.as_str()).unwrap_or("");
            let Some((tid, url)) = active_tab_id_and_url(state) else {
                return Err("No active tab".to_string());
            };
            let id_json = serde_json::to_string(kova_id).unwrap_or_default();
            let inspect_js = format!(
                "(() => {{ const el = document.querySelector('[data-kova-id=' + {id_json} + ']'); if (!el) return JSON.stringify({{ found: false }}); return JSON.stringify({{ found: true, label: (el.getAttribute('aria-label') || el.innerText || el.value || '').trim().slice(0, 120), type: el.getAttribute('type') || '', ac: el.getAttribute('autocomplete') || '' }}); }})();"
            );
            let meta_raw = webview_manager::eval_tab_raw_async(app, state, &tid, &inspect_js, 2500).await?;
            let meta: Value = serde_json::from_str(&meta_raw).unwrap_or(Value::Null);
            if !meta.get("found").and_then(|v| v.as_bool()).unwrap_or(false) {
                return Err("Element not found; call get_page_snapshot first.".to_string());
            }
            let label = meta.get("label").and_then(|v| v.as_str()).unwrap_or("");
            if let Some(reason) = detect_high_risk_action(&url, label, "click") {
                let approved = request_physical_confirmation(
                    app,
                    state,
                    "click_element",
                    reason,
                    format!("Click \"{label}\" on {url}"),
                )
                .await;
                if !approved {
                    return Ok(json!({ "cancelled": true, "message": "User denied high-risk click confirmation." }));
                }
            }
            let click_js = format!(
                "(() => {{ const el = document.querySelector('[data-kova-id=' + {id_json} + ']'); if (el) el.click(); }})();"
            );
            webview_manager::eval_in_tab_webview(app, state, &tid, &click_js)?;
            Ok(json!({ "clicked": kova_id }))
        }
        "press_key" => {
            let key = args.get("key").and_then(|v| v.as_str()).unwrap_or("Enter");
            let Some((tid, url)) = active_tab_id_and_url(state) else {
                return Err("No active tab".to_string());
            };
            if key.eq_ignore_ascii_case("Enter") {
                if let Some(reason) = detect_high_risk_action(&url, "submit", "enter") {
                    let approved = request_physical_confirmation(
                        app,
                        state,
                        "press_key",
                        reason,
                        format!("Press Enter on {url}"),
                    )
                    .await;
                    if !approved {
                        return Ok(json!({ "cancelled": true }));
                    }
                }
            }
            let key_json = serde_json::to_string(key).unwrap_or_else(|_| "\"Enter\"".to_string());
            let js = format!(
                "(() => {{ const el = document.activeElement || document.body; el.dispatchEvent(new KeyboardEvent('keydown', {{ key: {key_json}, bubbles: true }})); if ({key_json} === 'Enter' && el.form) el.form.requestSubmit?.(); }})();"
            );
            webview_manager::eval_in_tab_webview(app, state, &tid, &js)?;
            Ok(json!({ "pressed": key }))
        }
        "scroll_page" => {
            let dir = args.get("direction").and_then(|v| v.as_str()).unwrap_or("down");
            let amount = args.get("amount").and_then(|v| v.as_i64()).unwrap_or(550);
            let delta = if dir.eq_ignore_ascii_case("up") {
                -amount.abs()
            } else {
                amount.abs()
            };
            let Some((tid, _)) = active_tab_id_and_url(state) else {
                return Err("No active tab".to_string());
            };
            webview_manager::eval_in_tab_webview(
                app,
                state,
                &tid,
                &format!("window.scrollBy({{ top: {delta}, behavior: 'smooth' }});"),
            )?;
            Ok(json!({ "scrolled": delta }))
        }
        "extract_youtube_context" => {
            let ctx = extract_youtube_context_for_active(app, state).await?;
            Ok(serde_json::to_value(ctx).unwrap_or(Value::Null))
        }
        "youtube_seek_to" => {
            let sec = args.get("seconds").and_then(|v| v.as_u64()).unwrap_or(0);
            youtube_seek_active(app, state, sec)?;
            Ok(json!({ "seekedTo": sec }))
        }
        _ => Err(format!("Unknown tool '{name}'")),
    }
}

pub async fn run_ai_turn(
    app: AppHandle,
    state: &AppState,
    req: AiTurnRequest,
) -> Result<AiTurnResponse, String> {
    let (api_key, model) = {
        let db = state.db.lock().map_err(|e| e.to_string())?;
        let enc = db
            .get_setting("gemini_api_key_enc")?
            .ok_or_else(|| "Gemini API key not configured. Add it in Settings → Kova AI.".to_string())?;
        let key = secure_vault::decrypt_secret(&enc)?;
        if key.trim().is_empty() {
            return Err("Gemini API key is empty. Add it in Settings → Kova AI.".to_string());
        }
        let m = db
            .get_setting("ai_model")?
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| "gemini-2.5-flash".to_string());
        (key, m)
    };

    let active_ctx = active_tab_id_and_url(state)
        .map(|(tid, u)| format!("Active tab id={tid}, url={u}"))
        .unwrap_or_else(|| "Active tab: Start Page".to_string());

    let mut contents: Vec<Value> = req
        .history
        .iter()
        .take(12)
        .map(|h| {
            json!({
                "role": if h.role == "assistant" { "model" } else { "user" },
                "parts": [{ "text": h.text }]
            })
        })
        .collect();

    let mut user_parts = Vec::new();
    if let (Some(b64), Some(mime)) = (req.audio_base64, req.audio_mime) {
        if !b64.trim().is_empty() {
            user_parts.push(json!({
                "inline_data": { "mime_type": mime, "data": b64 }
            }));
        }
    }
    let prompt_text = req
        .text
        .unwrap_or_else(|| "Listen to the attached voice command and help the user inside Kova Browser.".to_string());
    user_parts.push(json!({ "text": format!("[Browser Context: {active_ctx}]\n{prompt_text}") }));
    contents.push(json!({ "role": "user", "parts": user_parts }));

    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(25))
        .build()
        .map_err(|e| format!("HTTP client error: {e}"))?;
    let endpoint = format!(
        "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={api_key}"
    );
    let tools = gemini_tools_schema();
    let mut tools_used = Vec::new();

    for _step in 0..6 {
        let payload = json!({
            "system_instruction": { "parts": [{ "text": SYSTEM_PROMPT_SAFETY_HEADER }] },
            "contents": contents,
            "tools": tools,
            "generationConfig": { "temperature": 0.4 }
        });
        let resp = client
            .post(&endpoint)
            .json(&payload)
            .send()
            .await
            .map_err(|e| format!("Network error reaching Gemini API: {e}"))?;
        let status = resp.status().as_u16();
        let body = resp.text().await.unwrap_or_default();
        if status < 200 || status >= 300 {
            return Err(translate_http_error(status, &body));
        }

        let parsed: Value =
            serde_json::from_str(&body).map_err(|e| format!("Invalid Gemini JSON: {e}"))?;
        let Some(candidate) = parsed.pointer("/candidates/0/content") else {
            return Err("Gemini returned an empty response.".to_string());
        };
        let parts = candidate
            .get("parts")
            .and_then(|v| v.as_array())
            .cloned()
            .unwrap_or_default();
        contents.push(json!({ "role": "model", "parts": parts }));

        let mut fn_responses = Vec::new();
        let mut text_out = String::new();
        for p in &parts {
            if let Some(t) = p.get("text").and_then(|v| v.as_str()) {
                if !text_out.is_empty() {
                    text_out.push('\n');
                }
                text_out.push_str(t);
            }
            if let Some(fc) = p.get("functionCall") {
                let fname = fc.get("name").and_then(|v| v.as_str()).unwrap_or("");
                let fargs = fc.get("args").cloned().unwrap_or(Value::Null);
                tools_used.push(fname.to_string());
                let res = match execute_tool(&app, state, fname, &fargs).await {
                    Ok(v) => v,
                    Err(err) => json!({ "error": err }),
                };
                fn_responses.push(json!({
                    "functionResponse": { "name": fname, "response": { "result": res } }
                }));
            }
        }

        if fn_responses.is_empty() {
            let safe_reply = redact_sensitive_text(text_out.trim());
            return Ok(AiTurnResponse {
                reply: if safe_reply.is_empty() {
                    "Done.".to_string()
                } else {
                    safe_reply
                },
                transcript: None,
                tools_used,
            });
        }
        contents.push(json!({ "role": "user", "parts": fn_responses }));
    }

    Ok(AiTurnResponse {
        reply: "Stopped after reaching the 6-step tool limit for safety.".to_string(),
        transcript: None,
        tools_used,
    })
}

pub async fn organize_tabs_with_ai(app: &AppHandle, state: &AppState) -> Result<String, String> {
    let (api_key, model) = {
        let db = state.db.lock().map_err(|e| e.to_string())?;
        let enc = db
            .get_setting("gemini_api_key_enc")?
            .ok_or_else(|| "Add a Gemini API key in Settings → Kova AI first.".to_string())?;
        let key = secure_vault::decrypt_secret(&enc)?;
        let m = db
            .get_setting("ai_model")?
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| "gemini-2.5-flash".to_string());
        (key, m)
    };

    let active_ws = state
        .active_workspace_id
        .lock()
        .map_err(|e| e.to_string())?
        .clone();
    let tab_summaries: Vec<Value> = {
        let tabs = state.tabs.lock().map_err(|e| e.to_string())?;
        tabs.values()
            .filter(|t| t.workspace_id == active_ws && t.url != "kova://start")
            .map(|t| json!({ "id": t.id, "title": t.title, "url": t.url }))
            .collect()
    };
    if tab_summaries.len() < 2 {
        return Err("Open at least 2 webpage tabs in this workspace to organize.".to_string());
    }

    let prompt = format!(
        "Group these browser tabs into 2 to 5 concise topic groups. Return ONLY valid JSON matching {{\"groups\": [{{\"name\": \"Work\", \"color\": \"#3b82f6\", \"tabIds\": [\"...\"]}}]}}. Allowed colors: #3b82f6, #10b981, #8b5cf6, #f59e0b, #ef4444. Tabs:\n{}",
        serde_json::to_string(&tab_summaries).unwrap_or_default()
    );
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(20))
        .build()
        .map_err(|e| e.to_string())?;
    let resp = client
        .post(format!(
            "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={api_key}"
        ))
        .json(&json!({
            "contents": [{ "role": "user", "parts": [{ "text": prompt }] }],
            "generationConfig": { "responseMimeType": "application/json", "temperature": 0.2 }
        }))
        .send()
        .await
        .map_err(|e| e.to_string())?;
    let status = resp.status().as_u16();
    let body = resp.text().await.unwrap_or_default();
    if status < 200 || status >= 300 {
        return Err(translate_http_error(status, &body));
    }

    let val: Value = serde_json::from_str(&body).map_err(|e| e.to_string())?;
    let raw_json = val
        .pointer("/candidates/0/content/parts/0/text")
        .and_then(|v| v.as_str())
        .ok_or_else(|| "Empty grouping response".to_string())?;
    let plan: Value = serde_json::from_str(raw_json).map_err(|e| e.to_string())?;
    let groups = plan
        .get("groups")
        .and_then(|v| v.as_array())
        .ok_or_else(|| "Missing groups array".to_string())?;

    let mut assigned_map: HashMap<String, String> = HashMap::new();
    let db = state.db.lock().map_err(|e| e.to_string())?;
    let mut created_names = Vec::new();
    for g in groups {
        let gname = g.get("name").and_then(|v| v.as_str()).unwrap_or("Group");
        let gcolor = g.get("color").and_then(|v| v.as_str()).unwrap_or("#3b82f6");
        let grp = db.create_tab_group(&active_ws, gname, gcolor)?;
        created_names.push(gname.to_string());
        if let Some(ids) = g.get("tabIds").and_then(|v| v.as_array()) {
            for idv in ids {
                if let Some(tid) = idv.as_str() {
                    assigned_map.insert(tid.to_string(), grp.id.clone());
                }
            }
        }
    }
    if let Ok(mut tabs) = state.tabs.lock() {
        for (tid, gid) in assigned_map {
            if let Some(t) = tabs.get_mut(&tid) {
                t.group_id = Some(gid);
                let _ = db.upsert_tab(t);
            }
        }
    }
    drop(db);
    let _ = app.emit_to("main", "tabs-reorganized", true);
    Ok(format!("Organized tabs into: {}", created_names.join(", ")))
}

pub async fn extract_youtube_context_for_active(
    app: &AppHandle,
    state: &AppState,
) -> Result<YouTubeContext, String> {
    let Some((tid, _)) = active_tab_id_and_url(state) else {
        return Err("No active tab".to_string());
    };
    let raw = webview_manager::eval_tab_raw_async(app, state, &tid, YT_CONTEXT_SCRIPT, 3500).await?;
    serde_json::from_str::<YouTubeContext>(&raw).map_err(|e| format!("Invalid YouTube context: {e}"))
}

pub fn youtube_seek_active(app: &AppHandle, state: &AppState, seconds: u64) -> Result<(), String> {
    let Some((tid, _)) = active_tab_id_and_url(state) else {
        return Err("No active tab".to_string());
    };
    webview_manager::eval_in_tab_webview(
        app,
        state,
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
    let (a_url, a_priv, b_url, b_priv) = {
        let tabs = state.tabs.lock().map_err(|e| e.to_string())?;
        let ta = tabs.get(&tab_a).ok_or_else(|| "Left tab not found".to_string())?;
        let tb = tabs.get(&tab_b).ok_or_else(|| "Right tab not found".to_string())?;
        (ta.url.clone(), ta.is_private, tb.url.clone(), tb.is_private)
    };
    if a_url == "kova://start" || b_url == "kova://start" {
        return Err("Split View requires two loaded website tabs.".to_string());
    }

    let bounds = state.viewport.lock().map(|g| *g).unwrap_or_default();
    if webview_manager::get_tab_webview(app, state, &tab_a).is_none() {
        webview_manager::spawn_or_claim_tab_webview(app, state, &tab_a, &a_url, &bounds, a_priv)?;
    }
    if webview_manager::get_tab_webview(app, state, &tab_b).is_none() {
        webview_manager::spawn_or_claim_tab_webview(app, state, &tab_b, &b_url, &bounds, b_priv)?;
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
    if let Ok(mut layout) = state.chrome_layout.lock() {
        layout.split_view_open = false;
    }
    if had_split {
        let _ = app.emit_to("main", "split-view-changed", None::<SplitViewState>);
        let bounds = state.viewport.lock().map(|g| *g).unwrap_or_default();
        let visible = state.viewport_visible.lock().map(|g| *g).unwrap_or(true);
        webview_manager::apply_safe_viewport_bounds(app, state, &bounds, visible);
    }
}

pub fn set_privacy_blur_internal(app: &AppHandle, state: &AppState, enabled: bool) {
    if let Ok(mut guard) = state.privacy_blur.lock() {
        *guard = enabled;
    }
    webview_manager::apply_privacy_blur_to_webviews(app, enabled);
    let _ = app.emit_to("main", "privacy-blur-changed", enabled);
}
