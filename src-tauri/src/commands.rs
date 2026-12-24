use std::collections::HashMap;
use std::sync::atomic::Ordering;
use std::time::Instant;

use chrono::Utc;
use tauri::{AppHandle, Manager, State};
use uuid::Uuid;

use crate::agent_bridge;
use crate::db::DbWriteOp;
use crate::default_browser;
use crate::extensions;
use crate::favicon_cache;
use crate::importer::{self, BrowserImportResult, DetectedBrowserProfile};
use crate::kova_shield::{resolve_shield_cache_dir, KovaShield};
use crate::models::{
    AgentBridgeStatus, AgentBridgeTestResult, BookmarkItem, ChromeLayout, DefaultBrowserStatus,
    DownloadItem, ExtensionItem, HistoryItem, OmniboxSuggestion, PerformanceStats, QuickNote,
    ScreenshotResult, SearchEngineItem, ShieldStatus, ShieldTabReport, SplitViewState, TabGroup,
    TabHistoryEntry, TabRecord, TabSleepPayload, UserscriptItem, ViewportBounds, Workspace,
    YouTubeFastPrefs,
};
use crate::state::AppState;
use crate::updater::{self, UpdateInfo};
use crate::webview_manager;
use crate::window_win32;

fn sorted_workspace_tabs(state: &AppState, workspace_id: &str) -> Result<Vec<TabRecord>, String> {
    let tabs = state.tabs.lock().map_err(|e| e.to_string())?;
    let mut list: Vec<TabRecord> = tabs
        .values()
        .filter(|t| t.workspace_id == workspace_id)
        .cloned()
        .collect();
    list.sort_by(|a, b| b.is_pinned.cmp(&a.is_pinned).then_with(|| a.position.cmp(&b.position)));
    Ok(list)
}

fn sync_active_webview_visibility(app: &AppHandle, state: &AppState) -> Result<(), String> {
    let bounds = *state.viewport.lock().map_err(|e| e.to_string())?;
    let visible = *state.viewport_visible.lock().map_err(|e| e.to_string())?;
    let active_tab_id = state.active_tab_id.lock().map_err(|e| e.to_string())?.clone();
    let split = state.split_view.lock().map_err(|e| e.to_string())?.clone();

    let should_show = if !visible {
        false
    } else if let Some((ref l, ref r, _)) = split {
        let tabs = state.tabs.lock().map_err(|e| e.to_string())?;
        let active_in_split = active_tab_id
            .as_deref()
            .map(|id| id == l || id == r)
            .unwrap_or(false);
        if active_in_split {
            tabs.get(l).map(|t| t.url != "kova://start").unwrap_or(false)
                || tabs.get(r).map(|t| t.url != "kova://start").unwrap_or(false)
        } else if let Some(ref id) = active_tab_id {
            tabs.get(id)
                .map(|t| t.url != "kova://start" && !t.is_sleeping)
                .unwrap_or(false)
        } else {
            false
        }
    } else if let Some(ref id) = active_tab_id {
        let tabs = state.tabs.lock().map_err(|e| e.to_string())?;
        tabs.get(id)
            .map(|t| t.url != "kova://start" && !t.is_sleeping)
            .unwrap_or(false)
    } else {
        false
    };

    webview_manager::apply_safe_viewport_bounds(app, state, &bounds, should_show);
    Ok(())
}

fn derive_title_from_url(url: &str) -> String {
    if url == "kova://start" {
        return "Start Page".to_string();
    }
    url::Url::parse(url)
        .ok()
        .and_then(|u| u.host_str().map(|h| h.trim_start_matches("www.").to_string()))
        .filter(|h| !h.is_empty())
        .unwrap_or_else(|| url.to_string())
}

// =============================================================================
// Window Controls (Iron Law 2: Direct Rust/Win32 IPC, Solid Opaque Default)
// =============================================================================

#[tauri::command]
pub fn win_start_drag(window: tauri::Window) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        window_win32::start_window_drag_win32(&window)
            .or_else(|_| window.start_dragging().map_err(|e| e.to_string()))
    }
    #[cfg(not(target_os = "windows"))]
    {
        window.start_dragging().map_err(|e| e.to_string())
    }
}

#[tauri::command]
pub fn win_minimize(window: tauri::Window) -> Result<(), String> {
    window.minimize().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn win_toggle_maximize(window: tauri::Window) -> Result<(), String> {
    if window.is_maximized().map_err(|e| e.to_string())? {
        window.unmaximize().map_err(|e| e.to_string())
    } else {
        window.maximize().map_err(|e| e.to_string())
    }
}

#[tauri::command]
pub fn win_close(app: AppHandle, state: State<'_, AppState>, window: tauri::Window) -> Result<(), String> {
    state.flush_db_writes();
    for (label, webview) in app.webviews() {
        if label != "main" {
            let _ = webview.close();
        }
    }
    let _ = window.destroy();
    app.exit(0);
    Ok(())
}

#[tauri::command]
pub fn win_toggle_fullscreen(window: tauri::Window) -> Result<bool, String> {
    let next = !window.is_fullscreen().map_err(|e| e.to_string())?;
    window.set_fullscreen(next).map_err(|e| e.to_string())?;
    Ok(next)
}

#[tauri::command]
pub fn set_window_theme(
    window: tauri::Window,
    is_dark: bool,
    surface_mode: String,
) -> Result<(), String> {
    window_win32::apply_window_surface(&window, is_dark, &surface_mode);
    Ok(())
}

// =============================================================================
// Declarative Overlay Visibility Guard & Viewport Bounds
// =============================================================================

#[tauri::command]
pub fn set_overlay_visible(
    app: AppHandle,
    state: State<'_, AppState>,
    _visible: bool,
) -> Result<(), String> {
    // Active webpage must stay 100% visible behind popovers/context menus/panels.
    state.set_overlay_active(false);
    sync_active_webview_visibility(&app, &state)
}

#[tauri::command]
pub fn clear_all_overlays(app: AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    state.set_overlay_active(false);
    if let Some(tid) = state.active_tab_id.lock().ok().and_then(|g| g.clone()) {
        if let Some(lbl) = state
            .tab_webview_labels
            .lock()
            .ok()
            .and_then(|m| m.get(&tid).cloned())
        {
            webview_manager::invalidate_webview_geometry_cache(&state, &lbl);
        }
    }
    sync_active_webview_visibility(&app, &state)
}

#[tauri::command]
pub fn set_chrome_layout(
    app: AppHandle,
    state: State<'_, AppState>,
    layout_mode: String,
    sidebar_collapsed: bool,
    bookmarks_bar_visible: bool,
    find_bar_open: bool,
    split_view_open: bool,
) -> Result<(), String> {
    {
        let mut guard = state.chrome_layout.lock().map_err(|e| e.to_string())?;
        *guard = ChromeLayout {
            layout_mode,
            sidebar_collapsed,
            bookmarks_bar_visible,
            find_bar_open,
            split_view_open,
        };
    }
    sync_active_webview_visibility(&app, &state)
}

#[tauri::command]
pub fn sync_viewport_bounds(
    app: AppHandle,
    state: State<'_, AppState>,
    x: f64,
    y: f64,
    width: f64,
    height: f64,
    visible: bool,
) -> Result<(), String> {
    {
        let mut vp = state.viewport.lock().map_err(|e| e.to_string())?;
        *vp = ViewportBounds { x, y, width, height };
    }
    {
        let mut vis = state.viewport_visible.lock().map_err(|e| e.to_string())?;
        *vis = visible;
    }
    sync_active_webview_visibility(&app, &state)
}

#[tauri::command]
pub fn take_pending_launch_urls(state: State<'_, AppState>) -> Result<Vec<String>, String> {
    let mut guard = state.pending_launch_urls.lock().map_err(|e| e.to_string())?;
    Ok(guard.drain(..).collect())
}

// =============================================================================
// Default Browser
// =============================================================================

#[tauri::command]
pub fn check_default_browser() -> DefaultBrowserStatus {
    default_browser::check_is_default_browser()
}

#[tauri::command]
pub fn set_default_browser() -> Result<DefaultBrowserStatus, String> {
    default_browser::set_as_default_browser()
}

// =============================================================================
// Workspaces & Tabs
// =============================================================================

#[tauri::command]
pub fn get_workspaces(state: State<'_, AppState>) -> Result<Vec<Workspace>, String> {
    let db = state.db.lock().map_err(|e| e.to_string())?;
    db.get_workspaces()
}

#[tauri::command]
pub fn create_workspace(
    state: State<'_, AppState>,
    name: String,
    icon: String,
    color: String,
) -> Result<Workspace, String> {
    let db = state.db.lock().map_err(|e| e.to_string())?;
    db.create_workspace(&name, &icon, &color)
}

#[tauri::command]
pub fn switch_workspace(
    app: AppHandle,
    state: State<'_, AppState>,
    workspace_id: String,
) -> Result<Vec<TabRecord>, String> {
    webview_manager::close_split_view_internal(&app, &state);
    {
        let mut ws = state.active_workspace_id.lock().map_err(|e| e.to_string())?;
        *ws = workspace_id.clone();
    }
    let list = sorted_workspace_tabs(&state, &workspace_id)?;
    let next_active = list.iter().max_by_key(|t| t.last_accessed).map(|t| t.id.clone());
    {
        let mut act = state.active_tab_id.lock().map_err(|e| e.to_string())?;
        *act = next_active.clone();
    }
    if let Some(tid) = next_active {
        let info = {
            let mut tabs = state.tabs.lock().map_err(|e| e.to_string())?;
            tabs.get_mut(&tid).map(|t| {
                let u = t.url.clone();
                let priv_flag = t.is_private;
                if u != "kova://start" {
                    t.is_sleeping = false;
                }
                (u, priv_flag)
            })
        };
        if let Some((u, is_priv)) = info {
            if u != "kova://start" && webview_manager::get_tab_webview(&app, &state, &tid).is_none()
            {
                let bounds = *state.viewport.lock().map_err(|e| e.to_string())?;
                webview_manager::spawn_or_claim_tab_webview(&app, &state, &tid, &u, &bounds, is_priv)?;
            }
        }
    }
    sync_active_webview_visibility(&app, &state)?;
    Ok(list)
}

#[tauri::command]
pub fn delete_workspace(state: State<'_, AppState>, id: String) -> Result<(), String> {
    {
        let mut tabs = state.tabs.lock().map_err(|e| e.to_string())?;
        for t in tabs.values_mut() {
            if t.workspace_id == id {
                t.workspace_id = "main".to_string();
            }
        }
    }
    let db = state.db.lock().map_err(|e| e.to_string())?;
    db.delete_workspace(&id)
}

#[tauri::command]
pub fn get_tabs(state: State<'_, AppState>) -> Result<Vec<TabRecord>, String> {
    let ws = state.active_workspace_id.lock().map_err(|e| e.to_string())?.clone();
    sorted_workspace_tabs(&state, &ws)
}

#[tauri::command]
pub async fn create_tab(
    app: AppHandle,
    state: State<'_, AppState>,
    url: Option<String>,
    is_private: Option<bool>,
    group_id: Option<String>,
    workspace_id: Option<String>,
) -> Result<TabRecord, String> {
    let t0 = Instant::now();
    let target_url = url
        .map(|u| u.trim().to_string())
        .filter(|u| !u.is_empty())
        .unwrap_or_else(|| "kova://start".to_string());
    let private = is_private.unwrap_or(false);
    let ws = workspace_id.unwrap_or_else(|| {
        state
            .active_workspace_id
            .lock()
            .ok()
            .map(|g| g.clone())
            .unwrap_or_else(|| "main".to_string())
    });

    let tab_id = Uuid::new_v4().to_string();
    let now = Utc::now().timestamp();
    let bounds = *state.viewport.lock().map_err(|e| e.to_string())?;
    let position = {
        let tabs = state.tabs.lock().map_err(|e| e.to_string())?;
        tabs.values()
            .filter(|t| t.workspace_id == ws)
            .map(|t| t.position)
            .max()
            .unwrap_or(-1)
            + 1
    };

    let tab = TabRecord {
        id: tab_id.clone(),
        workspace_id: ws,
        group_id,
        url: target_url.clone(),
        title: derive_title_from_url(&target_url),
        favicon: None,
        is_pinned: false,
        is_private: private,
        is_muted: false,
        is_loading: target_url != "kova://start",
        can_go_back: false,
        can_go_forward: false,
        is_secure: target_url.starts_with("https://") || target_url.starts_with("kova://"),
        theme_color: None,
        zoom_level: 1.0,
        position,
        last_accessed: now,
        is_sleeping: false,
        is_playing_audio: false,
        blocked_count: 0,
    };

    {
        let mut tabs = state.tabs.lock().map_err(|e| e.to_string())?;
        tabs.insert(tab_id.clone(), tab.clone());
    }
    if let Ok(mut la) = state.tab_last_active.lock() {
        la.insert(tab_id.clone(), Instant::now());
    }
    {
        let mut active = state.active_tab_id.lock().map_err(|e| e.to_string())?;
        *active = Some(tab_id.clone());
    }
    state.set_overlay_active(false);
    state.enqueue_db_write(DbWriteOp::UpsertTab(tab.clone()));

    if target_url != "kova://start" {
        webview_manager::spawn_or_claim_tab_webview(
            &app,
            &state,
            &tab_id,
            &target_url,
            &bounds,
            private,
        )?;
    }

    sync_active_webview_visibility(&app, &state)?;
    eprintln!("[kova-perf] tab_create_ms={:.2}", t0.elapsed().as_secs_f64() * 1000.0);
    Ok(tab)
}

#[tauri::command]
pub fn close_tab(
    app: AppHandle,
    state: State<'_, AppState>,
    tab_id: String,
) -> Result<Option<String>, String> {
    let touches_split = state
        .split_view
        .lock()
        .ok()
        .and_then(|sv| sv.as_ref().map(|(l, r, _)| l == &tab_id || r == &tab_id))
        .unwrap_or(false);
    if touches_split {
        webview_manager::close_split_view_internal(&app, &state);
    }
    webview_manager::close_tab_webview(&app, &state, &tab_id)?;

    let removed = state.tabs.lock().map_err(|e| e.to_string())?.remove(&tab_id);
    if let Some(tab) = removed {
        if let Ok(mut closed) = state.closed_tabs.lock() {
            closed.push(tab);
            if closed.len() > 20 {
                let excess = closed.len() - 20;
                closed.drain(0..excess);
            }
        }
    }
    if let Ok(mut hm) = state.tab_history.lock() {
        hm.remove(&tab_id);
    }
    if let Ok(mut lr) = state.last_requested_url.lock() {
        lr.remove(&tab_id);
    }
    state.enqueue_db_write(DbWriteOp::DeleteTab(tab_id.clone()));

    let ws = state.active_workspace_id.lock().map_err(|e| e.to_string())?.clone();
    let next_active_id = {
        let mut active = state.active_tab_id.lock().map_err(|e| e.to_string())?;
        if active.as_deref() == Some(tab_id.as_str()) {
            let tabs = state.tabs.lock().map_err(|e| e.to_string())?;
            *active = tabs
                .values()
                .filter(|t| t.workspace_id == ws)
                .max_by_key(|t| t.last_accessed)
                .map(|t| t.id.clone());
        }
        active.clone()
    };

    sync_active_webview_visibility(&app, &state)?;
    Ok(next_active_id)
}

#[tauri::command]
pub async fn reopen_closed_tab(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<Option<TabRecord>, String> {
    let last_closed = state.closed_tabs.lock().map_err(|e| e.to_string())?.pop();
    let Some(old) = last_closed else {
        return Ok(None);
    };
    let reopened = create_tab(
        app,
        state,
        Some(old.url),
        Some(old.is_private),
        old.group_id,
        Some(old.workspace_id),
    )
    .await?;
    Ok(Some(reopened))
}

#[tauri::command]
pub async fn activate_tab(
    app: AppHandle,
    state: State<'_, AppState>,
    tab_id: String,
) -> Result<(), String> {
    let t0 = Instant::now();
    let (target_url, is_private, was_sleeping) = {
        let mut tabs = state.tabs.lock().map_err(|e| e.to_string())?;
        let tab = tabs
            .get_mut(&tab_id)
            .ok_or_else(|| format!("Tab '{tab_id}' not found"))?;
        let was_sleeping = tab.is_sleeping;
        tab.last_accessed = Utc::now().timestamp();
        tab.is_sleeping = false;
        (tab.url.clone(), tab.is_private, was_sleeping)
    };

    if let Ok(mut la) = state.tab_last_active.lock() {
        la.insert(tab_id.clone(), Instant::now());
    }
    {
        let mut active = state.active_tab_id.lock().map_err(|e| e.to_string())?;
        *active = Some(tab_id.clone());
    }
    state.set_overlay_active(false);
    if let Some(lbl) = state
        .tab_webview_labels
        .lock()
        .ok()
        .and_then(|m| m.get(&tab_id).cloned())
    {
        webview_manager::invalidate_webview_geometry_cache(&state, &lbl);
    }

    if target_url != "kova://start" && webview_manager::get_tab_webview(&app, &state, &tab_id).is_none()
    {
        let bounds = *state.viewport.lock().map_err(|e| e.to_string())?;
        webview_manager::spawn_or_claim_tab_webview(
            &app,
            &state,
            &tab_id,
            &target_url,
            &bounds,
            is_private,
        )?;
    } else if target_url != "kova://start" {
        webview_manager::resume_tab_if_suspended(&app, &state, &tab_id);
    }

    if was_sleeping {
        let _ = tauri::Emitter::emit_to(
            &app,
            "main",
            "tab-sleep-changed",
            TabSleepPayload {
                tab_id: tab_id.clone(),
                is_sleeping: false,
            },
        );
    }

    let res = sync_active_webview_visibility(&app, &state);
    eprintln!("[kova-perf] tab_switch_ms={:.2}", t0.elapsed().as_secs_f64() * 1000.0);
    res
}

#[tauri::command]
pub async fn navigate_tab(
    app: AppHandle,
    state: State<'_, AppState>,
    tab_id: String,
    url: String,
) -> Result<TabRecord, String> {
    let target_url = url.trim().to_string();
    let bounds = *state.viewport.lock().map_err(|e| e.to_string())?;

    state.tab_counter(&tab_id).store(0, Ordering::Relaxed);
    if let Ok(mut map) = state.tab_blocked_domains.lock() {
        map.remove(&tab_id);
    }

    let (is_private, updated_tab) = {
        let mut tabs = state.tabs.lock().map_err(|e| e.to_string())?;
        let tab = tabs
            .get_mut(&tab_id)
            .ok_or_else(|| format!("Tab '{tab_id}' not found"))?;
        tab.url = target_url.clone();
        tab.title = derive_title_from_url(&target_url);
        tab.is_loading = target_url != "kova://start";
        tab.is_secure = target_url.starts_with("https://") || target_url.starts_with("kova://");
        tab.theme_color = None;
        tab.blocked_count = 0;
        tab.last_accessed = Utc::now().timestamp();
        (tab.is_private, tab.clone())
    };

    {
        let mut active = state.active_tab_id.lock().map_err(|e| e.to_string())?;
        *active = Some(tab_id.clone());
    }
    state.set_overlay_active(false);
    state.enqueue_db_write(DbWriteOp::UpsertTab(updated_tab.clone()));

    if target_url == "kova://start" {
        let touches_split = state
            .split_view
            .lock()
            .ok()
            .and_then(|sv| sv.as_ref().map(|(l, r, _)| l == &tab_id || r == &tab_id))
            .unwrap_or(false);
        if touches_split {
            webview_manager::close_split_view_internal(&app, &state);
        }
        webview_manager::close_tab_webview(&app, &state, &tab_id)?;
    } else {
        webview_manager::spawn_or_claim_tab_webview(
            &app,
            &state,
            &tab_id,
            &target_url,
            &bounds,
            is_private,
        )?;
        if let Some(lbl) = state
            .tab_webview_labels
            .lock()
            .ok()
            .and_then(|m| m.get(&tab_id).cloned())
        {
            webview_manager::invalidate_webview_geometry_cache(&state, &lbl);
        }
    }

    sync_active_webview_visibility(&app, &state)?;
    Ok(updated_tab)
}

#[tauri::command]
pub fn reload_tab(app: AppHandle, state: State<'_, AppState>, tab_id: String) -> Result<(), String> {
    webview_manager::reload_tab_webview(&app, &state, &tab_id)
}

#[tauri::command]
pub fn stop_tab(app: AppHandle, state: State<'_, AppState>, tab_id: String) -> Result<(), String> {
    webview_manager::stop_tab_webview(&app, &state, &tab_id)?;
    if let Ok(mut tabs) = state.tabs.lock() {
        if let Some(t) = tabs.get_mut(&tab_id) {
            t.is_loading = false;
        }
    }
    Ok(())
}

#[tauri::command]
pub fn go_back(app: AppHandle, state: State<'_, AppState>, tab_id: String) -> Result<(), String> {
    webview_manager::go_back_webview(&app, &state, &tab_id)
}

#[tauri::command]
pub fn go_forward(app: AppHandle, state: State<'_, AppState>, tab_id: String) -> Result<(), String> {
    webview_manager::go_forward_webview(&app, &state, &tab_id)
}

#[tauri::command]
pub fn pin_tab(state: State<'_, AppState>, tab_id: String) -> Result<bool, String> {
    let updated = {
        let mut tabs = state.tabs.lock().map_err(|e| e.to_string())?;
        let t = tabs.get_mut(&tab_id).ok_or_else(|| "Tab not found".to_string())?;
        t.is_pinned = !t.is_pinned;
        t.clone()
    };
    state.enqueue_db_write(DbWriteOp::UpsertTab(updated.clone()));
    Ok(updated.is_pinned)
}

#[tauri::command]
pub fn mute_tab(app: AppHandle, state: State<'_, AppState>, tab_id: String) -> Result<bool, String> {
    let muted = {
        let mut tabs = state.tabs.lock().map_err(|e| e.to_string())?;
        let t = tabs.get_mut(&tab_id).ok_or_else(|| "Tab not found".to_string())?;
        t.is_muted = !t.is_muted;
        t.is_muted
    };
    webview_manager::mute_tab_webview(&app, &state, &tab_id, muted)?;
    Ok(muted)
}

#[tauri::command]
pub fn toggle_tab_media(
    app: AppHandle,
    state: State<'_, AppState>,
    tab_id: String,
) -> Result<(), String> {
    webview_manager::toggle_tab_media_play_pause(&app, &state, &tab_id)
}

#[tauri::command]
pub async fn duplicate_tab(
    app: AppHandle,
    state: State<'_, AppState>,
    tab_id: String,
) -> Result<TabRecord, String> {
    let (url, is_private, group_id, workspace_id) = {
        let tabs = state.tabs.lock().map_err(|e| e.to_string())?;
        let t = tabs.get(&tab_id).ok_or_else(|| "Tab not found".to_string())?;
        (
            t.url.clone(),
            t.is_private,
            t.group_id.clone(),
            t.workspace_id.clone(),
        )
    };
    create_tab(app, state, Some(url), Some(is_private), group_id, Some(workspace_id)).await
}

#[tauri::command]
pub fn reorder_tabs(state: State<'_, AppState>, ordered_ids: Vec<String>) -> Result<(), String> {
    {
        let mut tabs = state.tabs.lock().map_err(|e| e.to_string())?;
        for (idx, id) in ordered_ids.iter().enumerate() {
            if let Some(t) = tabs.get_mut(id) {
                t.position = idx as i64;
            }
        }
    }
    state.enqueue_db_write(DbWriteOp::UpdateTabPositions(ordered_ids));
    Ok(())
}

#[tauri::command]
pub fn close_other_tabs(
    app: AppHandle,
    state: State<'_, AppState>,
    keep_tab_id: String,
) -> Result<Vec<TabRecord>, String> {
    let ws = state.active_workspace_id.lock().map_err(|e| e.to_string())?.clone();
    let to_close: Vec<String> = {
        let tabs = state.tabs.lock().map_err(|e| e.to_string())?;
        tabs.values()
            .filter(|t| t.workspace_id == ws && t.id != keep_tab_id && !t.is_pinned)
            .map(|t| t.id.clone())
            .collect()
    };
    for tid in to_close {
        let _ = close_tab(app.clone(), state.clone(), tid);
    }
    let _ = activate_tab(app, state.clone(), keep_tab_id);
    sorted_workspace_tabs(&state, &ws)
}

#[tauri::command]
pub fn zoom_tab(
    app: AppHandle,
    state: State<'_, AppState>,
    tab_id: String,
    zoom_level: f64,
) -> Result<f64, String> {
    let clamped = zoom_level.clamp(0.5, 2.5);
    webview_manager::zoom_tab_webview(&app, &state, &tab_id, clamped)?;
    let updated = state.tabs.lock().ok().and_then(|mut tabs| {
        tabs.get_mut(&tab_id).map(|t| {
            t.zoom_level = clamped;
            t.clone()
        })
    });
    if let Some(tab) = updated {
        webview_manager::emit_tab_updated(&app, &tab);
    }
    Ok(clamped)
}

#[tauri::command]
pub fn open_devtools(app: AppHandle, state: State<'_, AppState>, tab_id: String) -> Result<(), String> {
    webview_manager::open_devtools_webview(&app, &state, &tab_id)
}

#[tauri::command]
pub fn find_in_page(
    app: AppHandle,
    state: State<'_, AppState>,
    tab_id: String,
    query: String,
    forward: Option<bool>,
) -> Result<(), String> {
    webview_manager::find_in_page_webview(&app, &state, &tab_id, &query, forward.unwrap_or(true))
}

#[tauri::command]
pub fn get_tab_history(
    state: State<'_, AppState>,
    tab_id: String,
) -> Result<Vec<TabHistoryEntry>, String> {
    let map = state.tab_history.lock().map_err(|e| e.to_string())?;
    Ok(map.get(&tab_id).map(|(e, _)| e.clone()).unwrap_or_default())
}

#[tauri::command]
pub fn toggle_reader_mode(
    app: AppHandle,
    state: State<'_, AppState>,
    tab_id: String,
) -> Result<(), String> {
    webview_manager::toggle_reader_mode_webview(&app, &state, &tab_id)
}

#[tauri::command]
pub async fn capture_visible_page(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<ScreenshotResult, String> {
    webview_manager::capture_visible_page(&app, &state).await
}

// =============================================================================
// Tab Groups
// =============================================================================

#[tauri::command]
pub fn get_tab_groups(state: State<'_, AppState>) -> Result<Vec<TabGroup>, String> {
    let ws = state.active_workspace_id.lock().map_err(|e| e.to_string())?.clone();
    let db = state.db.lock().map_err(|e| e.to_string())?;
    db.get_tab_groups(Some(&ws))
}

#[tauri::command]
pub fn create_tab_group(
    state: State<'_, AppState>,
    name: String,
    color: String,
) -> Result<TabGroup, String> {
    let ws = state.active_workspace_id.lock().map_err(|e| e.to_string())?.clone();
    let db = state.db.lock().map_err(|e| e.to_string())?;
    db.create_tab_group(&ws, &name, &color)
}

#[tauri::command]
pub fn delete_tab_group(state: State<'_, AppState>, id: String) -> Result<(), String> {
    {
        let mut tabs = state.tabs.lock().map_err(|e| e.to_string())?;
        for t in tabs.values_mut() {
            if t.group_id.as_deref() == Some(id.as_str()) {
                t.group_id = None;
            }
        }
    }
    let db = state.db.lock().map_err(|e| e.to_string())?;
    db.delete_tab_group(&id)
}

#[tauri::command]
pub fn assign_tab_to_group(
    state: State<'_, AppState>,
    tab_id: String,
    group_id: Option<String>,
) -> Result<(), String> {
    let updated = {
        let mut tabs = state.tabs.lock().map_err(|e| e.to_string())?;
        let t = tabs.get_mut(&tab_id).ok_or_else(|| "Tab not found".to_string())?;
        t.group_id = group_id;
        t.clone()
    };
    state.enqueue_db_write(DbWriteOp::UpsertTab(updated));
    Ok(())
}

// =============================================================================
// Bookmarks, History & Omnibox
// =============================================================================

#[tauri::command]
pub fn get_bookmarks(state: State<'_, AppState>) -> Result<Vec<BookmarkItem>, String> {
    let db = state.db.lock().map_err(|e| e.to_string())?;
    db.get_bookmarks()
}

#[tauri::command]
pub fn add_bookmark(
    state: State<'_, AppState>,
    parent_id: Option<String>,
    title: String,
    url: Option<String>,
    favicon: Option<String>,
    is_folder: bool,
) -> Result<BookmarkItem, String> {
    let ws = state.active_workspace_id.lock().ok().map(|g| g.clone());
    let db = state.db.lock().map_err(|e| e.to_string())?;
    db.add_bookmark(
        parent_id.as_deref(),
        ws.as_deref(),
        &title,
        url.as_deref(),
        favicon.as_deref(),
        is_folder,
    )
}

#[tauri::command]
pub fn delete_bookmark(state: State<'_, AppState>, id: String) -> Result<(), String> {
    let db = state.db.lock().map_err(|e| e.to_string())?;
    db.delete_bookmark(&id)
}

#[tauri::command]
pub fn get_history(state: State<'_, AppState>, limit: Option<i64>) -> Result<Vec<HistoryItem>, String> {
    let db = state.db.lock().map_err(|e| e.to_string())?;
    db.get_history(limit.unwrap_or(100))
}

#[tauri::command]
pub fn clear_history(state: State<'_, AppState>) -> Result<(), String> {
    let db = state.db.lock().map_err(|e| e.to_string())?;
    db.clear_history()
}

#[tauri::command]
pub fn search_omnibox(
    state: State<'_, AppState>,
    query: String,
) -> Result<Vec<OmniboxSuggestion>, String> {
    let trimmed = query.trim();
    if trimmed.is_empty() {
        return Ok(Vec::new());
    }
    let db = state.db.lock().map_err(|e| e.to_string())?;
    let mut results = Vec::new();
    for bm in db.search_bookmarks(trimmed, 5)? {
        if let Some(u) = bm.url {
            results.push(OmniboxSuggestion {
                kind: "bookmark".to_string(),
                title: bm.title,
                url: u,
                favicon: bm.favicon,
            });
        }
    }
    for h in db.search_history(trimmed, 6)? {
        if !results.iter().any(|r| r.url == h.url) {
            results.push(OmniboxSuggestion {
                kind: "history".to_string(),
                title: h.title,
                url: h.url,
                favicon: h.favicon,
            });
        }
    }
    Ok(results)
}

// =============================================================================
// Kova Shield (Custom Rust Blocker)
// =============================================================================

#[tauri::command]
pub fn get_shield_status(state: State<'_, AppState>) -> Result<ShieldStatus, String> {
    let shield = state.shield.read().map_err(|e| e.to_string())?.clone();
    let total_blocked = state.global_blocked.load(Ordering::Relaxed);
    Ok(ShieldStatus {
        global_enabled: shield.is_global_enabled(),
        rule_count: shield.rule_count(),
        total_blocked,
        estimated_bytes_saved: total_blocked.saturating_mul(28 * 1024),
        whitelisted_domains: shield.whitelisted_domains(),
        custom_rules: shield.custom_rules(),
    })
}

#[tauri::command]
pub fn get_shield_tab_report(
    state: State<'_, AppState>,
    tab_id: String,
) -> Result<ShieldTabReport, String> {
    let url = state
        .tabs
        .lock()
        .ok()
        .and_then(|m| m.get(&tab_id).map(|t| t.url.clone()))
        .unwrap_or_default();
    let blocked_count = state.tab_counter(&tab_id).load(Ordering::Relaxed);
    let recent_domains = state.get_tab_recent_domains(&tab_id);
    let site_whitelisted = state
        .shield
        .read()
        .map(|s| s.is_site_whitelisted(&url))
        .unwrap_or(false);
    Ok(ShieldTabReport {
        tab_id,
        blocked_count,
        recent_domains,
        site_whitelisted,
    })
}

#[tauri::command]
pub fn toggle_shield_global(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<ShieldStatus, String> {
    let next = !state
        .shield
        .read()
        .map_err(|e| e.to_string())?
        .is_global_enabled();
    {
        let db = state.db.lock().map_err(|e| e.to_string())?;
        db.set_setting("shieldEnabled", if next { "true" } else { "false" })?;
    }
    state.rebuild_shield()?;
    webview_manager::push_shield_cosmetic_state(&app, &state);
    get_shield_status(state)
}

#[tauri::command]
pub fn toggle_shield_domain(
    app: AppHandle,
    state: State<'_, AppState>,
    domain: String,
) -> Result<ShieldStatus, String> {
    let clean = KovaShield::normalize_domain(&domain);
    {
        let db = state.db.lock().map_err(|e| e.to_string())?;
        let cur = db.get_shield_whitelist()?;
        if cur.contains(&clean) {
            db.remove_whitelist_domain(&clean)?;
        } else {
            db.add_whitelist_domain(&clean)?;
        }
    }
    state.rebuild_shield()?;
    webview_manager::push_shield_cosmetic_state(&app, &state);
    get_shield_status(state)
}

#[tauri::command]
pub fn add_shield_custom_rule(
    state: State<'_, AppState>,
    rule: String,
) -> Result<ShieldStatus, String> {
    {
        let db = state.db.lock().map_err(|e| e.to_string())?;
        db.add_shield_custom_rule(&rule)?;
    }
    state.rebuild_shield()?;
    get_shield_status(state)
}

#[tauri::command]
pub fn remove_shield_custom_rule(
    state: State<'_, AppState>,
    rule: String,
) -> Result<ShieldStatus, String> {
    {
        let db = state.db.lock().map_err(|e| e.to_string())?;
        db.remove_shield_custom_rule(&rule)?;
    }
    state.rebuild_shield()?;
    get_shield_status(state)
}

#[tauri::command]
pub async fn sync_shield_community_lists(state: State<'_, AppState>) -> Result<usize, String> {
    let cache_dir = resolve_shield_cache_dir(&state.app_data_dir);
    KovaShield::sync_community_lists(&cache_dir).await?;
    state.enqueue_db_write(DbWriteOp::SetSetting {
        key: "shieldFiltersUpdatedAt".to_string(),
        value: Utc::now().timestamp().to_string(),
    });
    state.rebuild_shield()
}

// =============================================================================
// Downloads, Userscripts, Extensions & Notes
// =============================================================================

#[tauri::command]
pub fn get_downloads(state: State<'_, AppState>) -> Result<Vec<DownloadItem>, String> {
    let db = state.db.lock().map_err(|e| e.to_string())?;
    db.get_downloads()
}

#[tauri::command]
pub fn clear_downloads(state: State<'_, AppState>) -> Result<(), String> {
    if let Ok(mut active) = state.active_downloads.lock() {
        active.clear();
    }
    let db = state.db.lock().map_err(|e| e.to_string())?;
    db.clear_downloads()
}

#[tauri::command]
pub fn remove_download(state: State<'_, AppState>, id: String) -> Result<(), String> {
    if let Ok(mut active) = state.active_downloads.lock() {
        active.remove(&id);
    }
    let db = state.db.lock().map_err(|e| e.to_string())?;
    db.delete_download(&id)
}

fn resolve_existing_download_path(
    state: &State<'_, AppState>,
    id: Option<&str>,
    fallback_filepath: &str,
) -> Result<std::path::PathBuf, String> {
    let mut candidate = fallback_filepath.to_string();
    if let Some(dl_id) = id {
        if let Ok(db) = state.db.lock() {
            if let Ok(Some(item)) = db.get_download_by_id(dl_id) {
                if !item.filepath.trim().is_empty() {
                    candidate = item.filepath;
                }
            }
        }
    }
    let normalized = webview_manager::normalize_windows_download_path(&candidate);
    let path = std::path::PathBuf::from(&normalized);
    if !path.exists() {
        return Err("FILE_NOT_FOUND".to_string());
    }
    Ok(path)
}

#[tauri::command]
pub fn open_download_file(
    state: State<'_, AppState>,
    id: Option<String>,
    filepath: String,
) -> Result<(), String> {
    let resolved = resolve_existing_download_path(&state, id.as_deref(), &filepath)?;
    #[cfg(target_os = "windows")]
    {
        use windows::Win32::Foundation::HWND;
        use windows::Win32::UI::Shell::ShellExecuteW;
        use windows::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;
        use windows_core::{w, HSTRING};

        let resolved_str = resolved.to_string_lossy().to_string();
        let target = HSTRING::from(resolved_str.as_str());
        let parent_str = resolved
            .parent()
            .map(|p| p.to_string_lossy().to_string())
            .unwrap_or_default();
        let parent_dir = HSTRING::from(parent_str.as_str());
        let dir_param = if parent_str.is_empty() {
            windows_core::PCWSTR::null()
        } else {
            windows_core::PCWSTR::from_raw(parent_dir.as_ptr())
        };
        let res = unsafe {
            ShellExecuteW(
                Some(HWND::default()),
                w!("open"),
                &target,
                None,
                dir_param,
                SW_SHOWNORMAL,
            )
        };
        if (res.0 as isize) <= 32 {
            return Err(format!("Could not open file (Windows code {})", res.0 as isize));
        }
    }
    Ok(())
}

#[tauri::command]
pub fn show_in_explorer(
    state: State<'_, AppState>,
    id: Option<String>,
    filepath: String,
) -> Result<(), String> {
    let resolved = resolve_existing_download_path(&state, id.as_deref(), &filepath)?;
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        let resolved_str = resolved.to_string_lossy().to_string();
        std::process::Command::new("explorer.exe")
            .raw_arg(format!("/select,\"{resolved_str}\""))
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
pub fn cancel_download(app: AppHandle, state: State<'_, AppState>, id: String) -> Result<(), String> {
    webview_manager::cancel_download(&app, &state, &id)
}

#[tauri::command]
pub fn get_userscripts(state: State<'_, AppState>) -> Result<Vec<UserscriptItem>, String> {
    let db = state.db.lock().map_err(|e| e.to_string())?;
    db.get_userscripts()
}

#[tauri::command]
pub fn save_userscript(
    state: State<'_, AppState>,
    id: Option<String>,
    name: String,
    match_pattern: String,
    code: String,
    enabled: bool,
) -> Result<UserscriptItem, String> {
    let saved = {
        let db = state.db.lock().map_err(|e| e.to_string())?;
        db.save_userscript(id.as_deref(), &name, &match_pattern, &code, enabled)?
    };
    state.refresh_scripts_and_extensions_cache();
    Ok(saved)
}

#[tauri::command]
pub fn toggle_userscript(state: State<'_, AppState>, id: String) -> Result<bool, String> {
    let toggled = {
        let db = state.db.lock().map_err(|e| e.to_string())?;
        db.toggle_userscript(&id)?
    };
    state.refresh_scripts_and_extensions_cache();
    Ok(toggled)
}

#[tauri::command]
pub fn delete_userscript(state: State<'_, AppState>, id: String) -> Result<(), String> {
    {
        let db = state.db.lock().map_err(|e| e.to_string())?;
        db.delete_userscript(&id)?;
    }
    state.refresh_scripts_and_extensions_cache();
    Ok(())
}

#[tauri::command]
pub fn list_extensions(state: State<'_, AppState>) -> Result<Vec<ExtensionItem>, String> {
    let db = state.db.lock().map_err(|e| e.to_string())?;
    db.get_extensions()
}

#[tauri::command]
pub fn install_unpacked_extension(
    app: AppHandle,
    state: State<'_, AppState>,
    folder_path: String,
) -> Result<ExtensionItem, String> {
    let ext = extensions::install_unpacked_folder(
        &state.app_data_dir,
        std::path::Path::new(folder_path.trim()),
    )?;
    {
        let db = state.db.lock().map_err(|e| e.to_string())?;
        db.upsert_extension(&ext)?;
    }
    state.refresh_scripts_and_extensions_cache();
    webview_manager::load_extension_in_active_webviews(&app, &ext);
    Ok(ext)
}

#[tauri::command]
pub fn toggle_extension(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
) -> Result<ExtensionItem, String> {
    let updated = {
        let db = state.db.lock().map_err(|e| e.to_string())?;
        db.toggle_extension(&id)?
    };
    state.refresh_scripts_and_extensions_cache();
    if let Some(ref wv_id) = updated.webview_ext_id {
        webview_manager::set_extension_enabled_in_webviews(&app, wv_id, updated.enabled);
    } else if updated.enabled {
        webview_manager::load_extension_in_active_webviews(&app, &updated);
    }
    Ok(updated)
}

#[tauri::command]
pub fn remove_extension(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
) -> Result<(), String> {
    let removed = {
        let db = state.db.lock().map_err(|e| e.to_string())?;
        db.delete_extension(&id)?
    };
    state.refresh_scripts_and_extensions_cache();
    if let Some(ext) = removed {
        if let Some(ref wv_id) = ext.webview_ext_id {
            webview_manager::remove_extension_from_webviews(&app, wv_id);
        }
        extensions::remove_extension_files(&ext.path);
    }
    Ok(())
}

#[tauri::command]
pub fn get_notes(state: State<'_, AppState>) -> Result<Vec<QuickNote>, String> {
    let db = state.db.lock().map_err(|e| e.to_string())?;
    db.get_notes()
}

#[tauri::command]
pub fn save_note(
    state: State<'_, AppState>,
    id: Option<String>,
    title: String,
    content: String,
) -> Result<QuickNote, String> {
    let db = state.db.lock().map_err(|e| e.to_string())?;
    db.save_note(id.as_deref(), &title, &content)
}

#[tauri::command]
pub fn delete_note(state: State<'_, AppState>, id: String) -> Result<(), String> {
    let db = state.db.lock().map_err(|e| e.to_string())?;
    db.delete_note(&id)
}

// =============================================================================
// Settings, Performance & Hibernation
// =============================================================================

#[tauri::command]
pub fn get_all_settings(state: State<'_, AppState>) -> Result<HashMap<String, String>, String> {
    let db = state.db.lock().map_err(|e| e.to_string())?;
    db.get_all_settings()
}

#[tauri::command]
pub fn set_setting(state: State<'_, AppState>, key: String, value: String) -> Result<(), String> {
    if key == "hibernationMinutes" {
        if let Ok(m) = value.parse::<u64>() {
            if let Ok(mut g) = state.hibernation_minutes.lock() {
                *g = m;
            }
        }
    }
    let db = state.db.lock().map_err(|e| e.to_string())?;
    db.set_setting(&key, &value)
}

fn compute_performance_stats(app: &AppHandle, state: &AppState) -> Result<PerformanceStats, String> {
    let active_webviews = app.webviews().keys().filter(|k| *k != "main" && *k != "popup-menu").count();
    let (total_tabs, sleeping_tabs) = {
        let tabs = state.tabs.lock().map_err(|e| e.to_string())?;
        let sleeping = tabs.values().filter(|t| t.is_sleeping).count();
        (tabs.len(), sleeping)
    };
    let performance_mode = state.performance_mode.lock().map_err(|e| e.to_string())?.clone();
    Ok(PerformanceStats {
        ram_mb: window_win32::get_kova_ram_mb(),
        total_system_ram_mb: window_win32::total_system_ram_mb(),
        active_webviews,
        sleeping_tabs,
        total_tabs,
        total_blocked: state.global_blocked.load(Ordering::Relaxed),
        performance_mode,
        windows_build: window_win32::windows_build_number(),
    })
}

#[tauri::command]
pub fn sleep_tab(app: AppHandle, state: State<'_, AppState>, tab_id: String) -> Result<bool, String> {
    webview_manager::sleep_tab(&app, &state, &tab_id)
}

#[tauri::command]
pub fn purge_ram_now(app: AppHandle, state: State<'_, AppState>) -> Result<PerformanceStats, String> {
    let _ = webview_manager::sleep_all_inactive_tabs(&app, &state)?;
    compute_performance_stats(&app, &state)
}

#[tauri::command]
pub fn get_performance_stats(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<PerformanceStats, String> {
    compute_performance_stats(&app, &state)
}

#[tauri::command]
pub fn set_performance_mode(state: State<'_, AppState>, mode: String) -> Result<(), String> {
    let normalized = match mode.as_str() {
        "ultra_low_ram" | "max_speed" => mode,
        _ => "balanced".to_string(),
    };
    {
        let mut g = state.performance_mode.lock().map_err(|e| e.to_string())?;
        *g = normalized.clone();
    }
    let db = state.db.lock().map_err(|e| e.to_string())?;
    db.set_setting("performanceMode", &normalized)
}

// =============================================================================
// Safe Multi-Browser Importer (Bookmarks & History Only — Chrome, Edge, Brave, Firefox)
// =============================================================================

#[tauri::command]
pub fn discover_installed_browsers() -> Vec<DetectedBrowserProfile> {
    importer::discover_installed_browsers()
}

#[tauri::command]
pub fn import_browser_data(
    state: State<'_, AppState>,
    profile_path: String,
    browser: String,
    import_bookmarks: bool,
    import_history: bool,
) -> Result<BrowserImportResult, String> {
    let db = state.db.lock().map_err(|e| e.to_string())?;
    importer::import_browser_data(&db, &profile_path, &browser, import_bookmarks, import_history)
}

#[tauri::command]
pub fn get_top_sites(
    state: State<'_, AppState>,
    limit: Option<i64>,
) -> Result<Vec<HistoryItem>, String> {
    let db = state.db.lock().map_err(|e| e.to_string())?;
    db.get_top_sites(limit.unwrap_or(12).clamp(1, 30))
}

#[tauri::command]
pub fn read_clipboard_text() -> Result<String, String> {
    window_win32::read_clipboard_text()
}

#[tauri::command]
pub fn write_clipboard_text(text: String) -> Result<(), String> {
    window_win32::write_clipboard_text(&text)
}

#[tauri::command]
pub fn page_edit_action(
    app: AppHandle,
    state: State<'_, AppState>,
    tab_id: String,
    action: String,
    selection_text: Option<String>,
) -> Result<(), String> {
    webview_manager::page_edit_action_webview(&app, &state, &tab_id, &action, selection_text)
}

#[tauri::command]
pub fn ask_ai_about_page(
    app: AppHandle,
    state: State<'_, AppState>,
    provider: String,
    page_url: String,
    page_title: String,
    selection_text: Option<String>,
    ui_language: String,
) -> Result<(), String> {
    let sel = selection_text.unwrap_or_default().trim().to_string();
    let is_ar = ui_language == "ar";
    let prompt = if !sel.is_empty() {
        if is_ar {
            format!("اشرح لي هذا النص من الصفحة ({page_url}):\n\n\"{sel}\"")
        } else {
            format!("Explain this excerpt from the page ({page_url}):\n\n\"{sel}\"")
        }
    } else if is_ar {
        format!("لخّص لي هذه الصفحة واشرح أهم ما فيها:\n{page_title}\n{page_url}")
    } else {
        format!("Summarize this page and explain its key points:\n{page_title}\n{page_url}")
    };

    // Always copy prompt to system clipboard as instant backup
    let _ = window_win32::write_clipboard_text(&prompt);

    if provider.eq_ignore_ascii_case("chatgpt") {
        let encoded = url::form_urlencoded::byte_serialize(prompt.as_bytes()).collect::<String>();
        let target = format!("https://chatgpt.com/?q={encoded}");
        webview_manager::open_url_in_new_tab_immediate(&app, &target);
    } else {
        if let Some(new_tab_id) =
            webview_manager::open_url_in_new_tab_with_id(&app, "https://gemini.google.com/app")
        {
            if let Ok(mut pending) = state.pending_ai_prompts.lock() {
                pending.insert(new_tab_id, prompt);
            }
        }
    }
    Ok(())
}

#[tauri::command]
pub fn read_image_data_url(path: String) -> Result<String, String> {
    use base64::engine::general_purpose::STANDARD as BASE64;
    use base64::Engine;
    let p = std::path::Path::new(path.trim());
    let meta = std::fs::metadata(p).map_err(|e| format!("Image not accessible: {e}"))?;
    if meta.len() > 8 * 1024 * 1024 {
        return Err("Image is larger than 8 MB.".to_string());
    }
    let bytes = std::fs::read(p).map_err(|e| format!("Failed reading image: {e}"))?;
    let mime = if bytes.starts_with(&[0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A]) {
        "image/png"
    } else if bytes.starts_with(&[0xFF, 0xD8, 0xFF]) {
        "image/jpeg"
    } else if bytes.len() >= 12 && &bytes[..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
        "image/webp"
    } else {
        return Err("Supported formats: PNG, JPEG, or WebP.".to_string());
    };
    Ok(format!("data:{mime};base64,{}", BASE64.encode(&bytes)))
}

#[tauri::command]
pub async fn save_remote_asset(
    app: AppHandle,
    state: State<'_, AppState>,
    url: String,
    save_path: String,
) -> Result<DownloadItem, String> {
    let clean_url = url.trim().to_string();
    if !(clean_url.starts_with("http://") || clean_url.starts_with("https://")) {
        return Err("Only HTTP/HTTPS assets can be saved.".to_string());
    }
    let client = reqwest::Client::builder()
        .user_agent(concat!("Kova/", env!("CARGO_PKG_VERSION")))
        .timeout(std::time::Duration::from_secs(30))
        .build()
        .map_err(|e| e.to_string())?;
    let resp = client
        .get(&clean_url)
        .send()
        .await
        .map_err(|e| format!("Failed downloading asset: {e}"))?;
    if !resp.status().is_success() {
        return Err(format!("Server returned HTTP {}", resp.status().as_u16()));
    }
    let bytes = resp.bytes().await.map_err(|e| e.to_string())?;
    let dest = std::path::PathBuf::from(save_path.trim());
    if let Some(parent) = dest.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    std::fs::write(&dest, &bytes).map_err(|e| format!("Failed saving file: {e}"))?;
    let filename = dest
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("saved-file")
        .to_string();
    let item = DownloadItem {
        id: Uuid::new_v4().to_string(),
        url: clean_url,
        filename,
        filepath: dest.to_string_lossy().to_string(),
        total_bytes: bytes.len() as i64,
        received_bytes: bytes.len() as i64,
        status: "completed".to_string(),
        started_at: Utc::now().timestamp(),
    };
    state.enqueue_db_write(DbWriteOp::UpsertDownload(item.clone()));
    let _ = tauri::Emitter::emit_to(&app, "main", "download-updated", item.clone());
    Ok(item)
}

#[tauri::command]
pub fn view_page_source(
    app: AppHandle,
    state: State<'_, AppState>,
    tab_id: String,
) -> Result<(), String> {
    let url = state
        .tabs
        .lock()
        .ok()
        .and_then(|m| m.get(&tab_id).map(|t| t.url.clone()))
        .unwrap_or_default();
    if url.starts_with("http://") || url.starts_with("https://") {
        let src_url = format!("view-source:{url}");
        webview_manager::open_url_in_new_tab_immediate(&app, &src_url);
    }
    Ok(())
}

#[tauri::command]
pub fn get_search_engines(state: State<'_, AppState>) -> Result<Vec<SearchEngineItem>, String> {
    let db = state.db.lock().map_err(|e| e.to_string())?;
    db.get_search_engines()
}

// =============================================================================
// Antigravity & Codex Agent Bridges
// =============================================================================

#[tauri::command]
pub fn get_agent_bridge_status(state: State<'_, AppState>) -> AgentBridgeStatus {
    agent_bridge::get_status(&state)
}

#[tauri::command]
pub fn update_agent_bridge_config(
    state: State<'_, AppState>,
    enabled: bool,
    cdp_port: u16,
    mcp_port: u16,
) -> Result<AgentBridgeStatus, String> {
    agent_bridge::update_config(&state, enabled, cdp_port, mcp_port)
}

#[tauri::command]
pub fn auto_link_codex(state: State<'_, AppState>) -> Result<String, String> {
    agent_bridge::auto_link_codex(&state)
}

#[tauri::command]
pub fn auto_link_antigravity(state: State<'_, AppState>) -> Result<String, String> {
    agent_bridge::auto_link_antigravity(&state)
}

#[tauri::command]
pub async fn test_agent_bridge_connection(
    state: State<'_, AppState>,
) -> Result<AgentBridgeTestResult, String> {
    let s = agent_bridge::get_status(&state);
    Ok(agent_bridge::test_connection(s.cdp_url, s.mcp_url).await)
}

// =============================================================================
// Split View & Privacy Blur
// =============================================================================

#[tauri::command]
pub fn open_split_view(
    app: AppHandle,
    state: State<'_, AppState>,
    left_tab_id: String,
    right_tab_id: String,
) -> Result<SplitViewState, String> {
    webview_manager::open_split_view_internal(&app, &state, left_tab_id, right_tab_id)
}

#[tauri::command]
pub fn set_split_view_ratio(
    app: AppHandle,
    state: State<'_, AppState>,
    ratio: f64,
) -> Result<Option<SplitViewState>, String> {
    webview_manager::set_split_view_ratio_internal(&app, &state, ratio)
}

#[tauri::command]
pub fn close_split_view(app: AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    webview_manager::close_split_view_internal(&app, &state);
    Ok(())
}

#[tauri::command]
pub fn toggle_privacy_blur(
    app: AppHandle,
    state: State<'_, AppState>,
    enabled: bool,
) -> Result<bool, String> {
    webview_manager::set_privacy_blur_internal(&app, &state, enabled);
    Ok(enabled)
}

// =============================================================================
// v2.0.5: YouTube Fast-Start, Kova Search Skin, Finish Swatches & Favicon Cache
// =============================================================================

#[tauri::command]
pub fn get_yt_fast_prefs(state: State<'_, AppState>) -> Result<YouTubeFastPrefs, String> {
    state.yt_prefs.lock().map(|g| g.clone()).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn set_yt_fast_prefs(
    app: AppHandle,
    state: State<'_, AppState>,
    prefs: YouTubeFastPrefs,
) -> Result<(), String> {
    let serialized = serde_json::to_string(&prefs).map_err(|e| e.to_string())?;
    {
        let mut g = state.yt_prefs.lock().map_err(|e| e.to_string())?;
        *g = prefs;
    }
    state.enqueue_db_write(DbWriteOp::SetSetting {
        key: "ytPrefs".to_string(),
        value: serialized,
    });
    webview_manager::broadcast_yt_prefs(&app, &state);
    Ok(())
}

#[tauri::command]
pub fn set_kova_search_skin(
    app: AppHandle,
    state: State<'_, AppState>,
    enabled: bool,
) -> Result<(), String> {
    state.search_skin_enabled.store(enabled, Ordering::Release);
    state.enqueue_db_write(DbWriteOp::SetSetting {
        key: "kovaSearchSkinEnabled".to_string(),
        value: if enabled { "true".to_string() } else { "false".to_string() },
    });
    webview_manager::broadcast_search_prefs(&app, &state);
    Ok(())
}

#[tauri::command]
pub fn set_kova_finish(
    app: AppHandle,
    state: State<'_, AppState>,
    finish: String,
) -> Result<(), String> {
    let norm = match finish.as_str() {
        "titanium" => "titanium",
        "sage" => "sage",
        _ => "sky",
    };
    {
        let mut g = state.kova_finish.lock().map_err(|e| e.to_string())?;
        *g = norm.to_string();
    }
    state.enqueue_db_write(DbWriteOp::SetSetting {
        key: "kovaFinish".to_string(),
        value: norm.to_string(),
    });
    webview_manager::broadcast_search_prefs(&app, &state);
    Ok(())
}

#[tauri::command]
pub fn set_tab_sleep_minutes(state: State<'_, AppState>, minutes: u64) -> Result<(), String> {
    {
        let mut g = state.hibernation_minutes.lock().map_err(|e| e.to_string())?;
        *g = minutes;
    }
    state.enqueue_db_write(DbWriteOp::SetSetting {
        key: "tabSleepMinutes".to_string(),
        value: minutes.to_string(),
    });
    Ok(())
}

#[tauri::command]
pub async fn get_cached_favicon(
    state: State<'_, AppState>,
    url: String,
) -> Result<Option<String>, String> {
    let dir = state.app_data_dir.clone();
    let db = state.db.clone();
    favicon_cache::get_or_fetch_favicon_data_uri(&dir, &db, &url).await
}

#[tauri::command]
pub fn clear_favicon_cache(state: State<'_, AppState>) -> Result<(), String> {
    favicon_cache::clear_all_cached_favicons(&state.app_data_dir, &state.db)
}

// =============================================================================
// Floating Popup Menu Window (keeps active webpage 100% visible behind menus)
// =============================================================================

#[tauri::command]
pub fn open_popup_menu(
    app: AppHandle,
    state: State<'_, AppState>,
    data: serde_json::Value,
    width: f64,
    height: f64,
) -> Result<(), String> {
    webview_manager::open_floating_popup_menu(&app, &state, data, width, height);
    Ok(())
}

#[tauri::command]
pub fn get_popup_menu_data(state: State<'_, AppState>) -> Result<Option<serde_json::Value>, String> {
    state
        .popup_menu_data
        .lock()
        .map(|g| g.clone())
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn hide_popup_menu(app: AppHandle) -> Result<(), String> {
    webview_manager::hide_floating_popup_menu(&app);
    Ok(())
}

#[tauri::command]
pub fn emit_to_main(app: AppHandle, event: String, payload: serde_json::Value) -> Result<(), String> {
    use tauri::Emitter;
    app.emit_to("main", &event, payload).map_err(|e| e.to_string())
}

// =============================================================================
// In-App Auto-Updater (GitHub Releases Latest, zero server/signing required)
// =============================================================================

#[tauri::command]
pub async fn check_for_update() -> Result<UpdateInfo, String> {
    updater::check_for_update().await
}

#[tauri::command]
pub async fn download_and_install_update(
    app: AppHandle,
    state: State<'_, AppState>,
    download_url: String,
    asset_name: String,
    is_msi: bool,
) -> Result<(), String> {
    updater::download_and_launch_update(&app, download_url, asset_name, is_msi).await?;
    state.flush_db_writes();
    for (label, wv) in app.webviews() {
        if label != "main" {
            let _ = wv.close();
        }
    }
    if let Some(win) = app.get_window("main") {
        let _ = win.destroy();
    }
    app.exit(0);
    Ok(())
}
