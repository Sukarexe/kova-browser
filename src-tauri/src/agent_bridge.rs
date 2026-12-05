use std::fs;
use std::path::PathBuf;
use std::time::Duration;

use chrono::Utc;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use tauri::{AppHandle, Emitter, Manager};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream};
use uuid::Uuid;

use crate::models::{AgentBridgeStatus, AgentBridgeTestResult};
use crate::state::AppState;
use crate::webview_manager;

#[derive(Debug, Serialize, Deserialize)]
struct PersistedBridgeDiscovery {
    token: String,
    cdp_port: u16,
    mcp_port: u16,
    cdp_url: String,
    mcp_url: String,
    pid: u32,
    updated_at: i64,
}

fn discovery_file_path() -> PathBuf {
    let base = std::env::var_os("LOCALAPPDATA")
        .map(PathBuf::from)
        .or_else(|| std::env::var_os("APPDATA").map(PathBuf::from))
        .unwrap_or_else(std::env::temp_dir);
    base.join("Kova").join("agent-bridge.json")
}

fn load_or_create_token(path: &PathBuf) -> String {
    if let Ok(raw) = fs::read_to_string(path) {
        if let Ok(parsed) = serde_json::from_str::<PersistedBridgeDiscovery>(&raw) {
            if parsed.token.len() >= 32 {
                return parsed.token;
            }
        }
    }
    let mut bytes = [0u8; 32];
    bytes[..16].copy_from_slice(Uuid::new_v4().as_bytes());
    bytes[16..].copy_from_slice(Uuid::new_v4().as_bytes());
    hex::encode(bytes)
}

fn mask_token(token: &str) -> String {
    if token.len() <= 12 {
        return "****".to_string();
    }
    format!("{}...{}", &token[..6], &token[token.len() - 4..])
}

fn build_mcp_json_snippet(mcp_url: &str, token: &str) -> String {
    serde_json::to_string_pretty(&json!({
        "mcpServers": {
            "kova_browser": {
                "url": format!("{mcp_url}/mcp"),
                "headers": {
                    "Authorization": format!("Bearer {token}")
                }
            }
        }
    }))
    .unwrap_or_default()
}

fn write_discovery_file(path: &PathBuf, token: &str, cdp_port: u16, mcp_port: u16) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let payload = PersistedBridgeDiscovery {
        token: token.to_string(),
        cdp_port,
        mcp_port,
        cdp_url: format!("http://127.0.0.1:{cdp_port}"),
        mcp_url: format!("http://127.0.0.1:{mcp_port}"),
        pid: std::process::id(),
        updated_at: Utc::now().timestamp(),
    };
    let content = serde_json::to_string_pretty(&payload).map_err(|e| e.to_string())?;
    fs::write(path, content).map_err(|e| format!("Failed writing agent-bridge.json: {e}"))
}

pub fn spawn_bridge_server(app: AppHandle) {
    let disc_path = discovery_file_path();
    let token = load_or_create_token(&disc_path);

    let (enabled, cdp_port, mcp_port) = if let Some(state) = app.try_state::<AppState>() {
        if let Ok(mut tok_guard) = state.agent_bridge_token.lock() {
            *tok_guard = token.clone();
        }
        state
            .agent_bridge_status
            .lock()
            .map(|s| (s.enabled, s.cdp_port, s.mcp_port))
            .unwrap_or((true, 9222, 9333))
    } else {
        (true, 9222, 9333)
    };

    if !enabled {
        let _ = write_discovery_file(&disc_path, &token, cdp_port, mcp_port);
        if let Some(state) = app.try_state::<AppState>() {
            if let Ok(mut st) = state.agent_bridge_status.lock() {
                st.running = false;
                st.token_preview = mask_token(&token);
                st.bridge_file_path = disc_path.to_string_lossy().to_string();
                st.mcp_json_snippet = build_mcp_json_snippet(&st.mcp_url, &token);
            }
        }
        return;
    }

    tauri::async_runtime::spawn(async move {
        let mut bound_listener: Option<(TcpListener, u16)> = None;
        for port in mcp_port..=mcp_port.saturating_add(7) {
            match TcpListener::bind(("127.0.0.1", port)).await {
                Ok(listener) => {
                    bound_listener = Some((listener, port));
                    break;
                }
                Err(_) => continue,
            }
        }

        let Some((listener, actual_port)) = bound_listener else {
            let msg = format!(
                "Unable to bind MCP bridge on 127.0.0.1:{mcp_port}..={}",
                mcp_port.saturating_add(7)
            );
            eprintln!("[kova-bridge] {msg}");
            if let Some(state) = app.try_state::<AppState>() {
                if let Ok(mut st) = state.agent_bridge_status.lock() {
                    st.running = false;
                    st.token_preview = mask_token(&token);
                    st.bridge_file_path = disc_path.to_string_lossy().to_string();
                    st.error = Some(msg);
                }
            }
            return;
        };

        let _ = write_discovery_file(&disc_path, &token, cdp_port, actual_port);
        let mcp_url = format!("http://127.0.0.1:{actual_port}");
        let cdp_url = format!("http://127.0.0.1:{cdp_port}");

        if let Some(state) = app.try_state::<AppState>() {
            if let Ok(mut st) = state.agent_bridge_status.lock() {
                st.running = true;
                st.mcp_port = actual_port;
                st.cdp_url = cdp_url.clone();
                st.mcp_url = mcp_url.clone();
                st.token_preview = mask_token(&token);
                st.bridge_file_path = disc_path.to_string_lossy().to_string();
                st.mcp_json_snippet = build_mcp_json_snippet(&mcp_url, &token);
                st.error = None;
            }
        }

        eprintln!("[kova-bridge] Listening on {mcp_url} (CDP {cdp_url})");

        loop {
            match listener.accept().await {
                Ok((stream, _peer)) => {
                    let app_conn = app.clone();
                    let tok_conn = token.clone();
                    tokio::spawn(async move {
                        handle_connection(stream, app_conn, tok_conn).await;
                    });
                }
                Err(err) => {
                    eprintln!("[kova-bridge] Accept error: {err}");
                    tokio::time::sleep(Duration::from_millis(100)).await;
                }
            }
        }
    });
}

async fn read_http_request(stream: &mut TcpStream) -> Result<(String, String, Vec<(String, String)>, String), String> {
    let mut buf = Vec::with_capacity(4096);
    let mut tmp = [0u8; 2048];
    let mut header_end: Option<usize> = None;

    while header_end.is_none() {
        let n = tokio::time::timeout(Duration::from_secs(5), stream.read(&mut tmp))
            .await
            .map_err(|_| "Request read timeout".to_string())?
            .map_err(|e| e.to_string())?;
        if n == 0 {
            return Err("EOF before headers".to_string());
        }
        buf.extend_from_slice(&tmp[..n]);
        if buf.len() > 1024 * 1024 {
            return Err("Header too large".to_string());
        }
        header_end = buf
            .windows(4)
            .position(|w| w == b"\r\n\r\n")
            .map(|pos| pos + 4);
    }

    let hdr_end = header_end.unwrap_or(buf.len());
    let header_str = String::from_utf8_lossy(&buf[..hdr_end]).to_string();
    let mut lines = header_str.split("\r\n");
    let request_line = lines.next().unwrap_or("");
    let mut parts = request_line.split_whitespace();
    let method = parts.next().unwrap_or("GET").to_ascii_uppercase();
    let path = parts
        .next()
        .unwrap_or("/")
        .split('?')
        .next()
        .unwrap_or("/")
        .to_string();

    let mut headers = Vec::new();
    let mut content_length: usize = 0;
    for line in lines {
        if let Some((k, v)) = line.split_once(':') {
            let key_lower = k.trim().to_ascii_lowercase();
            let val = v.trim().to_string();
            if key_lower == "content-length" {
                content_length = val.parse::<usize>().unwrap_or(0).min(2 * 1024 * 1024);
            }
            headers.push((key_lower, val));
        }
    }

    let mut body_bytes = buf[hdr_end..].to_vec();
    while body_bytes.len() < content_length {
        let n = tokio::time::timeout(Duration::from_secs(5), stream.read(&mut tmp))
            .await
            .map_err(|_| "Body read timeout".to_string())?
            .map_err(|e| e.to_string())?;
        if n == 0 {
            break;
        }
        body_bytes.extend_from_slice(&tmp[..n]);
    }
    body_bytes.truncate(content_length);
    let body = String::from_utf8_lossy(&body_bytes).to_string();
    Ok((method, path, headers, body))
}

async fn write_json_response(stream: &mut TcpStream, status_code: u16, status_text: &str, payload: &Value) {
    let body = serde_json::to_string(payload).unwrap_or_else(|_| "{}".to_string());
    let resp = format!(
        "HTTP/1.1 {status_code} {status_text}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
        body.len()
    );
    let _ = stream.write_all(resp.as_bytes()).await;
}

async fn handle_connection(mut stream: TcpStream, app: AppHandle, expected_token: String) {
    let Ok((method, path, headers, body)) = read_http_request(&mut stream).await else {
        return;
    };

    if method == "GET" && path == "/health" {
        let (cdp_url, mcp_url) = app
            .try_state::<AppState>()
            .and_then(|st| st.agent_bridge_status.lock().ok().map(|g| (g.cdp_url.clone(), g.mcp_url.clone())))
            .unwrap_or_else(|| ("http://127.0.0.1:9222".to_string(), "http://127.0.0.1:9333".to_string()));
        write_json_response(
            &mut stream,
            200,
            "OK",
            &json!({
                "status": "ok",
                "browser": "Kova",
                "version": "1.0.1",
                "cdp_url": cdp_url,
                "mcp_url": mcp_url
            }),
        )
        .await;
        return;
    }

    let auth_header = headers
        .iter()
        .find(|(k, _)| k == "authorization")
        .map(|(_, v)| v.as_str())
        .unwrap_or("");
    let expected_bearer = format!("Bearer {expected_token}");
    if auth_header != expected_bearer {
        write_json_response(
            &mut stream,
            401,
            "Unauthorized",
            &json!({ "error": "Invalid or missing Bearer token" }),
        )
        .await;
        return;
    }

    match (method.as_str(), path.as_str()) {
        ("GET", "/tabs") => {
            let tabs_val = list_tabs_json(&app);
            write_json_response(&mut stream, 200, "OK", &json!({ "tabs": tabs_val })).await;
        }
        ("POST", "/open") => {
            let parsed: Value = serde_json::from_str(&body).unwrap_or(Value::Null);
            let url = parsed.get("url").and_then(|v| v.as_str()).unwrap_or("");
            match open_url_from_bridge(&app, url) {
                Ok(()) => {
                    write_json_response(&mut stream, 200, "OK", &json!({ "ok": true, "url": url })).await;
                }
                Err(err) => {
                    write_json_response(&mut stream, 400, "Bad Request", &json!({ "error": err })).await;
                }
            }
        }
        ("POST", "/reload") => {
            let parsed: Value = serde_json::from_str(&body).unwrap_or(Value::Null);
            let tab_id = parsed.get("tab_id").and_then(|v| v.as_str());
            match reload_tab_from_bridge(&app, tab_id) {
                Ok(id) => {
                    write_json_response(&mut stream, 200, "OK", &json!({ "ok": true, "tab_id": id })).await;
                }
                Err(err) => {
                    write_json_response(&mut stream, 400, "Bad Request", &json!({ "error": err })).await;
                }
            }
        }
        ("POST", "/snapshot") => {
            let parsed: Value = serde_json::from_str(&body).unwrap_or(Value::Null);
            let tab_id = parsed.get("tab_id").and_then(|v| v.as_str());
            match snapshot_tab_from_bridge(&app, tab_id).await {
                Ok(snap) => write_json_response(&mut stream, 200, "OK", &snap).await,
                Err(err) => {
                    write_json_response(&mut stream, 400, "Bad Request", &json!({ "error": err })).await;
                }
            }
        }
        ("POST", "/mcp") | ("POST", "/") => {
            let rpc: Value = match serde_json::from_str(&body) {
                Ok(v) => v,
                Err(err) => {
                    write_json_response(
                        &mut stream,
                        400,
                        "Bad Request",
                        &json!({ "jsonrpc": "2.0", "id": null, "error": { "code": -32700, "message": format!("Invalid JSON: {err}") } }),
                    )
                    .await;
                    return;
                }
            };
            let reply = handle_mcp_rpc(&app, rpc).await;
            write_json_response(&mut stream, 200, "OK", &reply).await;
        }
        _ => {
            write_json_response(
                &mut stream,
                404,
                "Not Found",
                &json!({ "error": format!("Unknown endpoint {method} {path}") }),
            )
            .await;
        }
    }
}

fn list_tabs_json(app: &AppHandle) -> Vec<Value> {
    let Some(state) = app.try_state::<AppState>() else {
        return Vec::new();
    };
    let active_id = state.active_tab_id.lock().ok().and_then(|g| g.clone());
    let tabs = match state.tabs.lock() {
        Ok(guard) => guard.values().cloned().collect::<Vec<_>>(),
        Err(_) => Vec::new(),
    };
    tabs.into_iter()
        .map(|t| {
            json!({
                "id": t.id,
                "title": t.title,
                "url": t.url,
                "active": active_id.as_deref() == Some(t.id.as_str()),
                "sleeping": t.is_sleeping,
                "pinned": t.is_pinned,
                "private": t.is_private
            })
        })
        .collect()
}

fn resolve_target_tab_id(app: &AppHandle, requested_id: Option<&str>) -> Result<String, String> {
    if let Some(id) = requested_id.filter(|s| !s.trim().is_empty()) {
        return Ok(id.to_string());
    }
    let state = app
        .try_state::<AppState>()
        .ok_or_else(|| "AppState unavailable".to_string())?;
    let active = state
        .active_tab_id
        .lock()
        .map_err(|e| e.to_string())?
        .clone();
    active.ok_or_else(|| "No active tab".to_string())
}

fn open_url_from_bridge(app: &AppHandle, url: &str) -> Result<(), String> {
    let trimmed = url.trim();
    if !(trimmed.starts_with("http://") || trimmed.starts_with("https://")) {
        return Err("URL must start with http:// or https://".to_string());
    }
    app.emit_to("main", "open-url-in-new-tab", trimmed.to_string())
        .map_err(|e| e.to_string())
}

fn reload_tab_from_bridge(app: &AppHandle, tab_id: Option<&str>) -> Result<String, String> {
    let id = resolve_target_tab_id(app, tab_id)?;
    webview_manager::reload_tab_webview(app, &id)?;
    Ok(id)
}

const BRIDGE_SNAPSHOT_JS: &str = r#"(() => {
  try {
    const title = document.title || '';
    const url = location.href || '';
    const text = (document.body && document.body.innerText ? document.body.innerText : '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 3500);
    const interactiveCount = document.querySelectorAll('a[href], button, input, select, textarea, [role="button"]').length;
    return JSON.stringify({
      title,
      url,
      text_excerpt: text,
      interactive_count: interactiveCount,
      console_errors: []
    });
  } catch (err) {
    return JSON.stringify({ title: '', url: location.href || '', text_excerpt: '', interactive_count: 0, console_errors: [String(err)] });
  }
})();"#;

async fn snapshot_tab_from_bridge(app: &AppHandle, tab_id: Option<&str>) -> Result<Value, String> {
    let id = resolve_target_tab_id(app, tab_id)?;
    let raw = webview_manager::eval_tab_raw_async(app, &id, BRIDGE_SNAPSHOT_JS, 4000).await?;
    serde_json::from_str::<Value>(&raw)
        .map_err(|e| format!("Invalid snapshot JSON: {e}"))
}

async fn handle_mcp_rpc(app: &AppHandle, rpc: Value) -> Value {
    let id = rpc.get("id").cloned().unwrap_or(Value::Null);
    let method = rpc.get("method").and_then(|v| v.as_str()).unwrap_or("");

    match method {
        "initialize" => json!({
            "jsonrpc": "2.0",
            "id": id,
            "result": {
                "protocolVersion": "2024-11-05",
                "capabilities": { "tools": {} },
                "serverInfo": { "name": "kova-browser-bridge", "version": "1.0.1" }
            }
        }),
        "notifications/initialized" => json!({ "jsonrpc": "2.0", "id": id, "result": {} }),
        "tools/list" => json!({
            "jsonrpc": "2.0",
            "id": id,
            "result": {
                "tools": [
                    {
                        "name": "kova_list_tabs",
                        "description": "List all open Kova browser tabs with id, title, url, and active state.",
                        "inputSchema": { "type": "object", "properties": {} }
                    },
                    {
                        "name": "kova_open_url",
                        "description": "Open an http:// or https:// URL in a new Kova tab.",
                        "inputSchema": {
                            "type": "object",
                            "properties": { "url": { "type": "string" } },
                            "required": ["url"]
                        }
                    },
                    {
                        "name": "kova_get_page_snapshot",
                        "description": "Get compact title, URL, visible text excerpt (up to 3500 chars), and interactive element count from the active or specified Kova tab.",
                        "inputSchema": {
                            "type": "object",
                            "properties": { "tab_id": { "type": "string" } }
                        }
                    },
                    {
                        "name": "kova_reload_tab",
                        "description": "Reload the active or specified Kova browser tab.",
                        "inputSchema": {
                            "type": "object",
                            "properties": { "tab_id": { "type": "string" } }
                        }
                    }
                ]
            }
        }),
        "tools/call" => {
            let params = rpc.get("params").cloned().unwrap_or(Value::Null);
            let tool_name = params.get("name").and_then(|v| v.as_str()).unwrap_or("");
            let args = params.get("arguments").cloned().unwrap_or(Value::Null);

            let tool_res: Result<Value, String> = match tool_name {
                "kova_list_tabs" => Ok(json!({ "tabs": list_tabs_json(app) })),
                "kova_open_url" => {
                    let url = args.get("url").and_then(|v| v.as_str()).unwrap_or("");
                    open_url_from_bridge(app, url).map(|_| json!({ "ok": true, "url": url }))
                }
                "kova_get_page_snapshot" => {
                    let tid = args.get("tab_id").and_then(|v| v.as_str());
                    snapshot_tab_from_bridge(app, tid).await
                }
                "kova_reload_tab" => {
                    let tid = args.get("tab_id").and_then(|v| v.as_str());
                    reload_tab_from_bridge(app, tid).map(|id_res| json!({ "ok": true, "tab_id": id_res }))
                }
                _ => Err(format!("Unknown tool '{tool_name}'")),
            };

            match tool_res {
                Ok(data) => json!({
                    "jsonrpc": "2.0",
                    "id": id,
                    "result": {
                        "content": [{ "type": "text", "text": serde_json::to_string_pretty(&data).unwrap_or_default() }]
                    }
                }),
                Err(err) => json!({
                    "jsonrpc": "2.0",
                    "id": id,
                    "result": {
                        "isError": true,
                        "content": [{ "type": "text", "text": err }]
                    }
                }),
            }
        }
        _ => json!({
            "jsonrpc": "2.0",
            "id": id,
            "error": { "code": -32601, "message": format!("Method '{method}' not found") }
        }),
    }
}

pub fn get_status(state: &AppState) -> AgentBridgeStatus {
    let token = state
        .agent_bridge_token
        .lock()
        .map(|g| g.clone())
        .unwrap_or_default();
    let mut status = state
        .agent_bridge_status
        .lock()
        .map(|g| g.clone())
        .unwrap_or_else(|_| AgentBridgeStatus {
            enabled: true,
            running: false,
            cdp_port: 9222,
            mcp_port: 9333,
            cdp_url: "http://127.0.0.1:9222".to_string(),
            mcp_url: "http://127.0.0.1:9333".to_string(),
            token_preview: mask_token(&token),
            bridge_file_path: discovery_file_path().to_string_lossy().to_string(),
            mcp_json_snippet: String::new(),
            error: None,
        });
    if status.mcp_json_snippet.is_empty() && !token.is_empty() {
        status.mcp_json_snippet = build_mcp_json_snippet(&status.mcp_url, &token);
    }
    if status.bridge_file_path.is_empty() {
        status.bridge_file_path = discovery_file_path().to_string_lossy().to_string();
    }
    status
}

pub fn update_config(
    state: &AppState,
    enabled: bool,
    cdp_port: u16,
    mcp_port: u16,
) -> Result<AgentBridgeStatus, String> {
    let safe_cdp = cdp_port.max(1024);
    let safe_mcp = mcp_port.max(1024);
    {
        let db = state.db.lock().map_err(|e| e.to_string())?;
        db.set_setting("agent_bridge_enabled", if enabled { "true" } else { "false" })?;
        db.set_setting("cdp_port", &safe_cdp.to_string())?;
        db.set_setting("mcp_port", &safe_mcp.to_string())?;
    }
    if let Ok(mut st) = state.agent_bridge_status.lock() {
        st.enabled = enabled;
        st.cdp_port = safe_cdp;
        st.mcp_port = safe_mcp;
        st.cdp_url = format!("http://127.0.0.1:{safe_cdp}");
        st.mcp_url = format!("http://127.0.0.1:{safe_mcp}");
    }
    Ok(get_status(state))
}

fn upsert_toml_section(original: &str, header: &str, section_body: &str) -> String {
    let lines: Vec<&str> = original.lines().collect();
    let mut out: Vec<String> = Vec::new();
    let mut skip = false;

    for line in lines {
        let trimmed = line.trim();
        if trimmed.starts_with('[') && trimmed.ends_with(']') {
            if trimmed == header {
                skip = true;
                continue;
            } else {
                skip = false;
            }
        }
        if !skip {
            out.push(line.to_string());
        }
    }

    while out.last().map(|l| l.trim().is_empty()).unwrap_or(false) {
        out.pop();
    }
    if !out.is_empty() {
        out.push(String::new());
    }
    out.push(section_body.trim_end().to_string());
    out.push(String::new());
    out.join("\n")
}

pub fn auto_link_codex(state: &AppState) -> Result<String, String> {
    let home = std::env::var_os("USERPROFILE")
        .or_else(|| std::env::var_os("HOME"))
        .map(PathBuf::from)
        .ok_or_else(|| "Unable to locate user home directory".to_string())?;
    let codex_dir = home.join(".codex");
    fs::create_dir_all(&codex_dir).map_err(|e| e.to_string())?;
    let config_path = codex_dir.join("config.toml");

    let existing = if config_path.is_file() {
        let bak_path = codex_dir.join("config.toml.bak");
        let _ = fs::copy(&config_path, &bak_path);
        fs::read_to_string(&config_path).map_err(|e| e.to_string())?
    } else {
        String::new()
    };

    let status = get_status(state);
    let token = state
        .agent_bridge_token
        .lock()
        .map_err(|e| e.to_string())?
        .clone();

    let section = format!(
        "[mcp_servers.kova_browser]\nurl = \"{}/mcp\"\nhttp_headers = {{ Authorization = \"Bearer {token}\" }}",
        status.mcp_url
    );
    let updated = upsert_toml_section(&existing, "[mcp_servers.kova_browser]", &section);
    fs::write(&config_path, updated).map_err(|e| format!("Failed writing config.toml: {e}"))?;

    Ok(format!(
        "Linked Kova MCP server into {} (backup saved to config.toml.bak).",
        config_path.display()
    ))
}

pub fn auto_link_antigravity(state: &AppState) -> Result<String, String> {
    let home = std::env::var_os("USERPROFILE")
        .or_else(|| std::env::var_os("HOME"))
        .map(PathBuf::from)
        .ok_or_else(|| "Unable to locate user home directory".to_string())?;
    let ag_dir = home.join(".gemini").join("antigravity");
    fs::create_dir_all(&ag_dir).map_err(|e| e.to_string())?;
    let cfg_path = ag_dir.join("mcp_config.json");

    let mut root_val: Value = if cfg_path.is_file() {
        let bak_path = ag_dir.join("mcp_config.json.bak");
        let _ = fs::copy(&cfg_path, &bak_path);
        let raw = fs::read_to_string(&cfg_path).map_err(|e| e.to_string())?;
        serde_json::from_str(&raw).unwrap_or_else(|_| json!({}))
    } else {
        json!({})
    };

    let status = get_status(state);
    let token = state
        .agent_bridge_token
        .lock()
        .map_err(|e| e.to_string())?
        .clone();

    if !root_val.is_object() {
        root_val = json!({});
    }
    let root_obj = root_val.as_object_mut().ok_or_else(|| "Invalid JSON root".to_string())?;
    if !root_obj.get("mcpServers").map(|v| v.is_object()).unwrap_or(false) {
        root_obj.insert("mcpServers".to_string(), json!({}));
    }
    if let Some(servers) = root_obj.get_mut("mcpServers").and_then(|v| v.as_object_mut()) {
        servers.insert(
            "kova_browser".to_string(),
            json!({
                "serverUrl": format!("{}/mcp", status.mcp_url),
                "headers": {
                    "Authorization": format!("Bearer {token}")
                }
            }),
        );
    }

    let formatted = serde_json::to_string_pretty(&root_val).map_err(|e| e.to_string())?;
    fs::write(&cfg_path, formatted).map_err(|e| format!("Failed writing mcp_config.json: {e}"))?;

    Ok(format!(
        "Linked Kova MCP server into {} (backup saved to mcp_config.json.bak).",
        cfg_path.display()
    ))
}

pub async fn test_connection(cdp_url: String, mcp_url: String) -> AgentBridgeTestResult {
    let client = match reqwest::Client::builder()
        .timeout(Duration::from_secs(3))
        .build()
    {
        Ok(c) => c,
        Err(err) => {
            return AgentBridgeTestResult {
                cdp_ok: false,
                cdp_browser: None,
                mcp_ok: false,
                message: format!("HTTP client error: {err}"),
            };
        }
    };

    let cdp_res = client.get(format!("{cdp_url}/json/version")).send().await;
    let (cdp_ok, cdp_browser) = match cdp_res {
        Ok(resp) if resp.status().is_success() => {
            let body: Value = resp.json().await.unwrap_or(Value::Null);
            let browser = body
                .get("Browser")
                .and_then(|v| v.as_str())
                .map(str::to_string);
            (true, browser)
        }
        _ => (false, None),
    };

    let mcp_ok = matches!(
        client.get(format!("{mcp_url}/health")).send().await,
        Ok(resp) if resp.status().is_success()
    );

    let message = match (cdp_ok, mcp_ok) {
        (true, true) => format!(
            "Connected to CDP ({}) and MCP Bridge ({mcp_url})",
            cdp_browser.as_deref().unwrap_or("WebView2")
        ),
        (false, true) => format!(
            "MCP Bridge OK ({mcp_url}). Open any webpage tab to initialize CDP on {cdp_url}."
        ),
        (true, false) => format!("CDP OK ({cdp_url}), but MCP Bridge on {mcp_url} did not respond."),
        (false, false) => "Both CDP and MCP endpoints are offline or restarting.".to_string(),
    };

    AgentBridgeTestResult {
        cdp_ok,
        cdp_browser,
        mcp_ok,
        message,
    }
}
