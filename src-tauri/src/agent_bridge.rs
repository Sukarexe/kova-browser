use std::fs;
use std::path::{Path, PathBuf};
use std::time::Duration;

use chrono::Utc;
use serde_json::{json, Value};
use tauri::{AppHandle, Emitter, Manager};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream};
use uuid::Uuid;

use crate::models::{AgentBridgeStatus, AgentBridgeTestResult, TabRecord};
use crate::state::AppState;
use crate::webview_manager;

fn bridge_file_path() -> Result<PathBuf, String> {
    let base = std::env::var_os("LOCALAPPDATA")
        .or_else(|| std::env::var_os("APPDATA"))
        .map(PathBuf::from)
        .ok_or_else(|| "Unable to resolve LOCALAPPDATA directory".to_string())?;
    let dir = base.join("Kova");
    fs::create_dir_all(&dir).map_err(|e| format!("Failed creating Kova config dir: {e}"))?;
    Ok(dir.join("agent-bridge.json"))
}

fn token_preview(token: &str) -> String {
    if token.len() <= 10 {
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

fn write_bridge_file(
    path: &Path,
    token: &str,
    cdp_port: u16,
    mcp_port: u16,
) -> Result<(), String> {
    let payload = json!({
        "token": token,
        "cdp_port": cdp_port,
        "mcp_port": mcp_port,
        "cdp_url": format!("http://127.0.0.1:{cdp_port}"),
        "mcp_url": format!("http://127.0.0.1:{mcp_port}"),
        "pid": std::process::id(),
        "updated_at": Utc::now().to_rfc3339()
    });
    fs::write(path, serde_json::to_string_pretty(&payload).unwrap_or_default())
        .map_err(|e| format!("Failed writing agent-bridge.json: {e}"))
}

async fn read_http_request(
    stream: &mut TcpStream,
) -> Result<(String, String, Vec<(String, String)>, String), String> {
    let mut buf = Vec::with_capacity(4096);
    let mut tmp = [0u8; 2048];

    let header_end = loop {
        let n = tokio::time::timeout(Duration::from_secs(5), stream.read(&mut tmp))
            .await
            .map_err(|_| "HTTP read timeout".to_string())?
            .map_err(|e| e.to_string())?;
        if n == 0 {
            return Err("EOF".to_string());
        }
        buf.extend_from_slice(&tmp[..n]);
        if let Some(pos) = buf.windows(4).position(|w| w == b"\r\n\r\n") {
            break pos + 4;
        }
        if buf.len() > 64 * 1024 {
            return Err("Headers too large".to_string());
        }
    };

    let head_str = String::from_utf8_lossy(&buf[..header_end]).to_string();
    let mut lines = head_str.split("\r\n");
    let req_line = lines.next().unwrap_or("");
    let mut req_parts = req_line.split_whitespace();
    let method = req_parts.next().unwrap_or("").to_ascii_uppercase();
    let path = req_parts
        .next()
        .unwrap_or("/")
        .split('?')
        .next()
        .unwrap_or("/")
        .to_string();

    let mut headers = Vec::new();
    let mut content_len = 0usize;
    for line in lines {
        if let Some((k, v)) = line.split_once(':') {
            let key = k.trim().to_ascii_lowercase();
            let val = v.trim().to_string();
            if key == "content-length" {
                content_len = val.parse::<usize>().unwrap_or(0).min(1024 * 1024);
            }
            headers.push((key, val));
        }
    }

    let mut body = buf[header_end..].to_vec();
    while body.len() < content_len {
        let n = tokio::time::timeout(Duration::from_secs(5), stream.read(&mut tmp))
            .await
            .map_err(|_| "Body read timeout".to_string())?
            .map_err(|e| e.to_string())?;
        if n == 0 {
            break;
        }
        body.extend_from_slice(&tmp[..n]);
    }
    body.truncate(content_len);
    Ok((
        method,
        path,
        headers,
        String::from_utf8_lossy(&body).to_string(),
    ))
}

async fn write_json_response(
    stream: &mut TcpStream,
    status_code: u16,
    status_text: &str,
    payload: &Value,
) {
    let body = serde_json::to_string(payload).unwrap_or_else(|_| "{}".to_string());
    let resp = format!(
        "HTTP/1.1 {status_code} {status_text}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
        body.len()
    );
    let _ = stream.write_all(resp.as_bytes()).await;
}

fn list_tabs_json(app: &AppHandle) -> Value {
    let Some(state) = app.try_state::<AppState>() else {
        return json!([]);
    };
    let active_id = state.active_tab_id.lock().ok().and_then(|g| g.clone());
    let tabs: Vec<TabRecord> = state
        .tabs
        .lock()
        .ok()
        .map(|m| m.values().cloned().collect())
        .unwrap_or_default();
    let list: Vec<Value> = tabs
        .into_iter()
        .map(|t| {
            json!({
                "id": t.id,
                "workspaceId": t.workspace_id,
                "title": t.title,
                "url": t.url,
                "active": active_id.as_deref() == Some(t.id.as_str()),
                "sleeping": t.is_sleeping,
                "blockedCount": t.blocked_count,
            })
        })
        .collect();
    Value::Array(list)
}

fn target_tab_id(app: &AppHandle, requested: Option<&str>) -> Option<String> {
    let req = requested.map(str::trim).filter(|s| !s.is_empty());
    if let Some(id) = req {
        return Some(id.to_string());
    }
    app.try_state::<AppState>()
        .and_then(|st| st.active_tab_id.lock().ok().and_then(|g| g.clone()))
}

fn open_url_from_bridge(app: &AppHandle, url: &str) -> Result<String, String> {
    let trimmed = url.trim();
    if !(trimmed.starts_with("http://") || trimmed.starts_with("https://")) {
        return Err("Only http:// or https:// URLs are permitted".to_string());
    }
    app.emit_to("main", "open-url-in-new-tab", trimmed.to_string())
        .map_err(|e| e.to_string())?;
    Ok(trimmed.to_string())
}

fn reload_tab_from_bridge(app: &AppHandle, tab_id: Option<&str>) -> Result<String, String> {
    let id = target_tab_id(app, tab_id).ok_or_else(|| "No active tab to reload".to_string())?;
    let state = app
        .try_state::<AppState>()
        .ok_or_else(|| "AppState unavailable".to_string())?;
    webview_manager::reload_tab_webview(app, &state, &id)?;
    Ok(id)
}

async fn snapshot_tab_from_bridge(app: &AppHandle, tab_id: Option<&str>) -> Result<Value, String> {
    let id = target_tab_id(app, tab_id).ok_or_else(|| "No active tab to snapshot".to_string())?;
    let state = app
        .try_state::<AppState>()
        .ok_or_else(|| "AppState unavailable".to_string())?;
    let script = r#"(() => {
  try {
    const title = document.title || '';
    const url = location.href;
    const textExcerpt = (document.body?.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 3500);
    const interactive = Array.from(document.querySelectorAll('a,button,input,textarea,select'))
      .filter(el => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0;
      }).length;
    return JSON.stringify({ title, url, interactive_count: interactive, text_excerpt: textExcerpt, console_errors: [] });
  } catch (e) {
    return JSON.stringify({ error: String(e) });
  }
})();"#;
    let raw = webview_manager::eval_tab_raw_async(app, &state, &id, script, 4000).await?;
    serde_json::from_str::<Value>(&raw).map_err(|e| format!("Invalid snapshot JSON: {e}"))
}

async fn handle_mcp_json_rpc(app: &AppHandle, body: &str) -> Value {
    let Ok(req) = serde_json::from_str::<Value>(body) else {
        return json!({
            "jsonrpc": "2.0",
            "id": Value::Null,
            "error": { "code": -32700, "message": "Parse error" }
        });
    };
    let id = req.get("id").cloned().unwrap_or(Value::Null);
    let method = req.get("method").and_then(|v| v.as_str()).unwrap_or("");
    let params = req.get("params").cloned().unwrap_or(Value::Null);

    match method {
        "initialize" => json!({
            "jsonrpc": "2.0",
            "id": id,
            "result": {
                "protocolVersion": "2024-11-05",
                "capabilities": { "tools": {} },
                "serverInfo": { "name": "kova-browser-bridge", "version": env!("CARGO_PKG_VERSION") }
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
                        "description": "List open Kova tabs with id, workspaceId, title, url, active, sleeping, and blockedCount.",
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
                        "description": "Get title, URL, text excerpt (max 3500 chars), and interactive element count from the active or specified tab.",
                        "inputSchema": {
                            "type": "object",
                            "properties": { "tab_id": { "type": "string" } }
                        }
                    },
                    {
                        "name": "kova_reload_tab",
                        "description": "Reload the active or specified Kova tab.",
                        "inputSchema": {
                            "type": "object",
                            "properties": { "tab_id": { "type": "string" } }
                        }
                    }
                ]
            }
        }),
        "tools/call" => {
            let tool = params.get("name").and_then(|v| v.as_str()).unwrap_or("");
            let args = params.get("arguments").cloned().unwrap_or(Value::Null);
            let call_res: Result<String, String> = match tool {
                "kova_list_tabs" => {
                    Ok(serde_json::to_string_pretty(&list_tabs_json(app)).unwrap_or_default())
                }
                "kova_open_url" => {
                    let u = args.get("url").and_then(|v| v.as_str()).unwrap_or("");
                    open_url_from_bridge(app, u).map(|opened| format!("Opened {opened}"))
                }
                "kova_reload_tab" => {
                    let tid = args.get("tab_id").and_then(|v| v.as_str());
                    reload_tab_from_bridge(app, tid).map(|id| format!("Reloaded tab {id}"))
                }
                "kova_get_page_snapshot" => {
                    let tid = args.get("tab_id").and_then(|v| v.as_str());
                    snapshot_tab_from_bridge(app, tid)
                        .await
                        .map(|v| serde_json::to_string_pretty(&v).unwrap_or_default())
                }
                _ => Err(format!("Unknown tool '{tool}'")),
            };

            match call_res {
                Ok(text) => json!({
                    "jsonrpc": "2.0",
                    "id": id,
                    "result": { "content": [{ "type": "text", "text": text }], "isError": false }
                }),
                Err(err) => json!({
                    "jsonrpc": "2.0",
                    "id": id,
                    "result": { "content": [{ "type": "text", "text": err }], "isError": true }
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

async fn handle_connection(mut stream: TcpStream, app: AppHandle, expected_token: String) {
    let Ok((method, path, headers, body)) = read_http_request(&mut stream).await else {
        return;
    };

    if method == "GET" && path == "/health" {
        let (cdp_url, mcp_url) = app
            .try_state::<AppState>()
            .and_then(|st| {
                st.agent_bridge_status
                    .lock()
                    .ok()
                    .map(|g| (g.cdp_url.clone(), g.mcp_url.clone()))
            })
            .unwrap_or_else(|| {
                (
                    "http://127.0.0.1:9222".to_string(),
                    "http://127.0.0.1:9333".to_string(),
                )
            });
        write_json_response(
            &mut stream,
            200,
            "OK",
            &json!({
                "status": "ok",
                "browser": "Kova",
                "version": env!("CARGO_PKG_VERSION"),
                "cdp_url": cdp_url,
                "mcp_url": mcp_url
            }),
        )
        .await;
        return;
    }

    let auth = headers
        .iter()
        .find(|(k, _)| k == "authorization")
        .map(|(_, v)| v.as_str())
        .unwrap_or("");
    if auth != format!("Bearer {expected_token}") {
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
            write_json_response(
                &mut stream,
                200,
                "OK",
                &json!({ "tabs": list_tabs_json(&app) }),
            )
            .await;
        }
        ("POST", "/open") => {
            let parsed: Value = serde_json::from_str(&body).unwrap_or(Value::Null);
            let url = parsed.get("url").and_then(|v| v.as_str()).unwrap_or("");
            match open_url_from_bridge(&app, url) {
                Ok(opened) => {
                    write_json_response(&mut stream, 200, "OK", &json!({ "ok": true, "url": opened }))
                        .await
                }
                Err(err) => {
                    write_json_response(&mut stream, 400, "Bad Request", &json!({ "error": err }))
                        .await
                }
            }
        }
        ("POST", "/reload") => {
            let parsed: Value = serde_json::from_str(&body).unwrap_or(Value::Null);
            let tid = parsed.get("tab_id").and_then(|v| v.as_str());
            match reload_tab_from_bridge(&app, tid) {
                Ok(id) => {
                    write_json_response(&mut stream, 200, "OK", &json!({ "ok": true, "tabId": id }))
                        .await
                }
                Err(err) => {
                    write_json_response(&mut stream, 400, "Bad Request", &json!({ "error": err }))
                        .await
                }
            }
        }
        ("POST", "/snapshot") => {
            let parsed: Value = serde_json::from_str(&body).unwrap_or(Value::Null);
            let tid = parsed.get("tab_id").and_then(|v| v.as_str());
            match snapshot_tab_from_bridge(&app, tid).await {
                Ok(val) => write_json_response(&mut stream, 200, "OK", &val).await,
                Err(err) => {
                    write_json_response(&mut stream, 400, "Bad Request", &json!({ "error": err }))
                        .await
                }
            }
        }
        ("POST", "/mcp") | ("POST", "/") => {
            let rpc = handle_mcp_json_rpc(&app, &body).await;
            write_json_response(&mut stream, 200, "OK", &rpc).await;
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

pub fn spawn_bridge_server(app: AppHandle) {
    let Some(state) = app.try_state::<AppState>() else {
        return;
    };

    let (enabled, cdp_port, requested_mcp_port) = state
        .agent_bridge_status
        .lock()
        .ok()
        .map(|s| (s.enabled, s.cdp_port, s.mcp_port))
        .unwrap_or((true, 9222, 9333));

    if !enabled {
        return;
    }

    let token = format!("{}{}", Uuid::new_v4().simple(), Uuid::new_v4().simple());
    if let Ok(mut g) = state.agent_bridge_token.lock() {
        *g = token.clone();
    }

    let preview = token_preview(&token);
    let file_path = bridge_file_path().unwrap_or_default();
    let file_str = file_path.to_string_lossy().to_string();

    tauri::async_runtime::spawn(async move {
        let mut bound_listener = None;
        let mut bound_port = requested_mcp_port;
        for port in requested_mcp_port..=requested_mcp_port.saturating_add(7).min(9340) {
            if let Ok(listener) = TcpListener::bind(("127.0.0.1", port)).await {
                bound_port = port;
                bound_listener = Some(listener);
                break;
            }
        }

        let cdp_url = format!("http://127.0.0.1:{cdp_port}");
        let mcp_url = format!("http://127.0.0.1:{bound_port}");

        let Some(listener) = bound_listener else {
            if let Some(st) = app.try_state::<AppState>() {
                if let Ok(mut g) = st.agent_bridge_status.lock() {
                    g.running = false;
                    g.error = Some(format!(
                        "Could not bind localhost MCP port {requested_mcp_port}..=9340"
                    ));
                }
            }
            return;
        };

        if !file_str.is_empty() {
            let _ = write_bridge_file(&file_path, &token, cdp_port, bound_port);
        }

        if let Some(st) = app.try_state::<AppState>() {
            if let Ok(mut g) = st.agent_bridge_status.lock() {
                g.enabled = true;
                g.running = true;
                g.cdp_port = cdp_port;
                g.mcp_port = bound_port;
                g.cdp_url = cdp_url.clone();
                g.mcp_url = mcp_url.clone();
                g.token_preview = preview;
                g.bridge_file_path = file_str;
                g.mcp_json_snippet = build_mcp_json_snippet(&mcp_url, &token);
                g.error = None;
            }
        }

        eprintln!("[kova-bridge] Listening on {mcp_url} (CDP {cdp_url})");

        loop {
            match listener.accept().await {
                Ok((stream, _addr)) => {
                    let app_conn = app.clone();
                    let tok_conn = token.clone();
                    tauri::async_runtime::spawn(async move {
                        handle_connection(stream, app_conn, tok_conn).await;
                    });
                }
                Err(_) => break,
            }
        }
    });
}

pub fn get_status(state: &AppState) -> AgentBridgeStatus {
    state
        .agent_bridge_status
        .lock()
        .map(|g| g.clone())
        .unwrap_or(AgentBridgeStatus {
            enabled: true,
            running: false,
            cdp_port: 9222,
            mcp_port: 9333,
            cdp_url: "http://127.0.0.1:9222".to_string(),
            mcp_url: "http://127.0.0.1:9333".to_string(),
            token_preview: String::new(),
            bridge_file_path: String::new(),
            mcp_json_snippet: String::new(),
            error: None,
        })
}

pub fn update_config(
    state: &AppState,
    enabled: bool,
    cdp_port: u16,
    mcp_port: u16,
) -> Result<AgentBridgeStatus, String> {
    if cdp_port < 1024 || mcp_port < 1024 || cdp_port == mcp_port {
        return Err("Ports must be >= 1024 and distinct from each other.".to_string());
    }
    let db = state.db.lock().map_err(|e| e.to_string())?;
    db.set_setting("agent_bridge_enabled", if enabled { "true" } else { "false" })?;
    db.set_setting("cdp_port", &cdp_port.to_string())?;
    db.set_setting("mcp_port", &mcp_port.to_string())?;
    drop(db);

    if let Ok(mut g) = state.agent_bridge_status.lock() {
        g.enabled = enabled;
        g.cdp_port = cdp_port;
        g.mcp_port = mcp_port;
        g.cdp_url = format!("http://127.0.0.1:{cdp_port}");
        g.mcp_url = format!("http://127.0.0.1:{mcp_port}");
    }
    Ok(get_status(state))
}

fn user_home_dir() -> Result<PathBuf, String> {
    std::env::var_os("USERPROFILE")
        .or_else(|| std::env::var_os("HOME"))
        .map(PathBuf::from)
        .ok_or_else(|| "Unable to resolve user home directory".to_string())
}

fn backup_if_exists(path: &Path) -> Result<(), String> {
    if path.is_file() {
        let bak = PathBuf::from(format!("{}.bak", path.display()));
        fs::copy(path, &bak).map_err(|e| format!("Failed creating .bak backup: {e}"))?;
    }
    Ok(())
}

pub fn auto_link_codex(state: &AppState) -> Result<String, String> {
    let status = get_status(state);
    let token = state
        .agent_bridge_token
        .lock()
        .map_err(|e| e.to_string())?
        .clone();
    if token.is_empty() {
        return Err("Bridge token unavailable; start Kova with Agent Bridge enabled.".to_string());
    }

    let codex_dir = user_home_dir()?.join(".codex");
    fs::create_dir_all(&codex_dir).map_err(|e| e.to_string())?;
    let cfg_path = codex_dir.join("config.toml");
    backup_if_exists(&cfg_path)?;

    let existing = fs::read_to_string(&cfg_path).unwrap_or_default();
    let header = "[mcp_servers.kova_browser]";
    let block = format!(
        "{header}\nurl = \"{}/mcp\"\nbearer_token_env_var = \"KOVA_BRIDGE_TOKEN\"\n# Local token synced in {}\nhttp_headers = {{ Authorization = \"Bearer {token}\" }}\n",
        status.mcp_url, status.bridge_file_path
    );

    let updated = if let Some(start) = existing.find(header) {
        let after = &existing[start + header.len()..];
        let end = after
            .find("\n[")
            .map(|rel| start + header.len() + rel + 1)
            .unwrap_or(existing.len());
        format!("{}{}{}", &existing[..start], block, &existing[end..])
    } else if existing.trim().is_empty() {
        block
    } else {
        format!("{}\n\n{}", existing.trim_end(), block)
    };

    fs::write(&cfg_path, updated).map_err(|e| format!("Failed writing config.toml: {e}"))?;
    Ok(format!("Linked Codex MCP server in {}", cfg_path.display()))
}

pub fn auto_link_antigravity(state: &AppState) -> Result<String, String> {
    let status = get_status(state);
    let token = state
        .agent_bridge_token
        .lock()
        .map_err(|e| e.to_string())?
        .clone();
    if token.is_empty() {
        return Err("Bridge token unavailable.".to_string());
    }

    let home = user_home_dir()?;
    let target = home
        .join(".gemini")
        .join("antigravity")
        .join("mcp_config.json");
    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    backup_if_exists(&target)?;

    let mut root = fs::read_to_string(&target)
        .ok()
        .and_then(|s| serde_json::from_str::<Value>(&s).ok())
        .filter(|v| v.is_object())
        .unwrap_or_else(|| json!({ "mcpServers": {} }));

    if !root.get("mcpServers").map(|v| v.is_object()).unwrap_or(false) {
        root["mcpServers"] = json!({});
    }
    root["mcpServers"]["kova_browser"] = json!({
        "url": format!("{}/mcp", status.mcp_url),
        "headers": {
            "Authorization": format!("Bearer {token}")
        }
    });

    fs::write(&target, serde_json::to_string_pretty(&root).unwrap_or_default())
        .map_err(|e| format!("Failed writing mcp_config.json: {e}"))?;
    Ok(format!(
        "Linked Kova MCP server in {} (.bak backup created)",
        target.display()
    ))
}

pub async fn test_connection(cdp_url: String, mcp_url: String) -> AgentBridgeTestResult {
    let client = match reqwest::Client::builder()
        .timeout(Duration::from_secs(3))
        .build()
    {
        Ok(c) => c,
        Err(e) => {
            return AgentBridgeTestResult {
                cdp_ok: false,
                cdp_browser: None,
                mcp_ok: false,
                message: format!("HTTP client error: {e}"),
            }
        }
    };

    let (cdp_ok, cdp_browser) = match client.get(format!("{cdp_url}/json/version")).send().await {
        Ok(resp) if resp.status().is_success() => {
            let v: Value = resp.json().await.unwrap_or(Value::Null);
            (
                true,
                v.get("Browser").and_then(|b| b.as_str()).map(str::to_string),
            )
        }
        _ => (false, None),
    };

    let mcp_ok = matches!(
        client.get(format!("{mcp_url}/health")).send().await,
        Ok(r) if r.status().is_success()
    );

    let message = match (cdp_ok, mcp_ok) {
        (true, true) => format!(
            "Both CDP ({}) and MCP ({mcp_url}) responded on 127.0.0.1.",
            cdp_browser.as_deref().unwrap_or("WebView2")
        ),
        (false, true) => "MCP Bridge is online; open a website tab so WebView2 CDP activates.".to_string(),
        (true, false) => "CDP is online, but localhost MCP server is not responding.".to_string(),
        (false, false) => "Neither CDP nor MCP responded. Ensure Agent Bridge is enabled.".to_string(),
    };

    AgentBridgeTestResult {
        cdp_ok,
        cdp_browser,
        mcp_ok,
        message,
    }
}
