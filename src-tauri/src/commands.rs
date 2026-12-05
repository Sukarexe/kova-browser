use std::collections::HashMap;
use std::time::Instant;

use chrono::Utc;
use tauri::{AppHandle, Emitter, Manager, State};
use uuid::Uuid;

use crate::adblock_engine::AdblockEngine;
use crate::agent_bridge;
use crate::ai_agent;
use crate::brave_migrator;
use crate::default_browser;
use crate::downloads;
use crate::extensions;
use crate::models::{
    AdblockStatus, AgentBridgeStatus, AgentBridgeTestResult, AiConfig, AiTurnRequest,
    AiTurnResponse, BookmarkItem, BraveDiscoveryResult, BraveMigrationOptions,
    BraveMigrationReport, ChromeLayout, CookieImportResult, CredentialItem, DefaultBrowserStatus,
    DownloadItem, ExtensionItem, HistoryItem, OmniboxSuggestion, PasswordCsvImportResult,
    PerformanceStats, PrivacyStat, Profile, ReaderStyle, ReadingListItem, SearchEngineItem,
    SplitViewState, TabGroup, TabHistoryEntry, TabRecord, TabSleepPayload, UserscriptItem,
    ViewportBounds, YouTubeContext,
};
use crate::reader_mode;
use crate::state::AppState;
use crate::tab_hibernator;
use crate::webview_manager;
use crate::window_win32;

fn sorted_profile_tabs(state: &AppState, profile_id: &str) -> Result<Vec<TabRecord>, String> {
    let tabs = state.tabs.lock().map_err(|e| e.to_string())?;
    let mut list: Vec<TabRecord> = tabs
        .values()
        .filter(|t| t.profile_id == profile_id)
        .cloned()
        .collect();
    list.sort_by(|a, b| {
        b.is_pinned
            .cmp(&a.is_pinned)
            .then_with(|| a.position.cmp(&b.position))
    });
    Ok(list)
}

fn sync_active_webview_visibility(app: &AppHandle, state: &AppState) -> Result<(), String> {
    let bounds = *state.viewport.lock().map_err(|e| e.to_string())?;
    let visible = *state.viewport_visible.lock().map_err(|e| e.to_string())?;
    let active_tab_id = state
        .active_tab_id
        .lock()
        .map_err(|e| e.to_string())?
        .clone();
    let split_active = state
        .split_view
        .lock()
        .map_err(|e| e.to_string())?
        .clone();

    let should_show = if !visible {
        false
    } else if let Some((ref l, ref r, _)) = split_active {
        let tabs = state.tabs.lock().map_err(|e| e.to_string())?;
        let active_in_split = active_tab_id
            .as_deref()
            .map(|id| id == l || id == r)
            .unwrap_or(false);
        if active_in_split {
            tabs.get(l).map(|t| t.url != "sequoia://start").unwrap_or(false)
                || tabs.get(r).map(|t| t.url != "sequoia://start").unwrap_or(false)
        } else if let Some(ref id) = active_tab_id {
            tabs.get(id)
                .map(|t| t.url != "sequoia://start" && !t.is_sleeping)
                .unwrap_or(false)
        } else {
            false
        }
    } else if let Some(ref id) = active_tab_id {
        let tabs = state.tabs.lock().map_err(|e| e.to_string())?;
        tabs.get(id)
            .map(|t| t.url != "sequoia://start" && !t.is_sleeping)
            .unwrap_or(false)
    } else {
        false
    };

    webview_manager::apply_safe_viewport_bounds(app, state, &bounds, should_show);
    Ok(())
}

fn derive_title_from_url(url: &str) -> String {
    if url == "sequoia://start" {
        return "Start Page".to_string();
    }
    url::Url::parse(url)
        .ok()
        .and_then(|u| u.host_str().map(|h| h.trim_start_matches("www.").to_string()))
        .filter(|h| !h.is_empty())
        .unwrap_or_else(|| url.to_string())
}

// =============================================================================
// Window & Theme Commands
// =============================================================================

#[tauri::command]
pub fn win_start_drag(window: tauri::Window) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        return window_win32::start_window_drag_win32(&window)
            .or_else(|_| window.start_dragging().map_err(|e| e.to_string()));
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
pub fn win_close(app: AppHandle, window: tauri::Window) -> Result<(), String> {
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
    vibrancy_mode: String,
) -> Result<(), String> {
    window_win32::apply_sequoia_window_effects(&window, is_dark, &vibrancy_mode);
    Ok(())
}

// =============================================================================
// Viewport Bounds, Airspace & Chrome Layout Synchronization
// =============================================================================

#[tauri::command]
pub fn push_overlay(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
) -> Result<(), String> {
    {
        let mut guard = state.active_overlays.lock().map_err(|e| e.to_string())?;
        guard.insert(id);
    }
    sync_active_webview_visibility(&app, &state)
}

#[tauri::command]
pub fn pop_overlay(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
) -> Result<(), String> {
    {
        let mut guard = state.active_overlays.lock().map_err(|e| e.to_string())?;
        guard.remove(&id);
    }
    sync_active_webview_visibility(&app, &state)
}

#[tauri::command]
pub fn clear_all_overlays(app: AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    {
        let mut guard = state.active_overlays.lock().map_err(|e| e.to_string())?;
        guard.clear();
    }
    sync_active_webview_visibility(&app, &state)
}

#[tauri::command]
pub fn set_overlay_active(
    app: AppHandle,
    state: State<'_, AppState>,
    active: bool,
) -> Result<(), String> {
    {
        let mut guard = state.active_overlays.lock().map_err(|e| e.to_string())?;
        if active {
            guard.insert("legacy-overlay".to_string());
        } else {
            guard.remove("legacy-overlay");
        }
    }
    sync_active_webview_visibility(&app, &state)
}

#[tauri::command]
pub fn take_pending_launch_urls(state: State<'_, AppState>) -> Result<Vec<String>, String> {
    let mut guard = state
        .pending_launch_urls
        .lock()
        .map_err(|e| e.to_string())?;
    Ok(guard.drain(..).collect())
}

#[tauri::command]
pub fn check_default_browser() -> DefaultBrowserStatus {
    default_browser::check_is_default_browser()
}

#[tauri::command]
pub fn set_default_browser() -> Result<DefaultBrowserStatus, String> {
    default_browser::set_as_default_browser()
}

#[tauri::command]
pub fn set_chrome_layout(
    app: AppHandle,
    state: State<'_, AppState>,
    tab_layout: String,
    sidebar_open: bool,
    find_bar_open: bool,
    ai_panel_open: Option<bool>,
) -> Result<(), String> {
    {
        let mut guard = state.chrome_layout.lock().map_err(|e| e.to_string())?;
        *guard = ChromeLayout {
            tab_layout,
            sidebar_open,
            find_bar_open,
            ai_panel_open: ai_panel_open.unwrap_or(false),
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
        *vp = ViewportBounds {
            x,
            y,
            width,
            height,
        };
    }
    {
        let mut vis = state.viewport_visible.lock().map_err(|e| e.to_string())?;
        *vis = visible;
    }
    sync_active_webview_visibility(&app, &state)
}

// =============================================================================
// Tab Lifecycle & Navigation Commands
// =============================================================================

#[tauri::command]
pub fn get_tabs(state: State<'_, AppState>) -> Result<Vec<TabRecord>, String> {
    let profile_id = state
        .active_profile_id
        .lock()
        .map_err(|e| e.to_string())?
        .clone();
    sorted_profile_tabs(&state, &profile_id)
}

#[tauri::command]
pub async fn create_tab(
    app: AppHandle,
    state: State<'_, AppState>,
    url: Option<String>,
    is_private: Option<bool>,
    group_id: Option<String>,
) -> Result<TabRecord, String> {
    let target_url = url
        .map(|u| u.trim().to_string())
        .filter(|u| !u.is_empty())
        .unwrap_or_else(|| "sequoia://start".to_string());
    let private = is_private.unwrap_or(false);

    let tab_id = Uuid::new_v4().to_string();
    let now = Utc::now().timestamp();
    let profile_id = state
        .active_profile_id
        .lock()
        .map_err(|e| e.to_string())?
        .clone();
    let bounds = *state.viewport.lock().map_err(|e| e.to_string())?;

    let position = {
        let tabs = state.tabs.lock().map_err(|e| e.to_string())?;
        tabs.values()
            .filter(|t| t.profile_id == profile_id)
            .map(|t| t.position)
            .max()
            .unwrap_or(-1)
            + 1
    };

    let tab = TabRecord {
        id: tab_id.clone(),
        group_id,
        profile_id: profile_id.clone(),
        url: target_url.clone(),
        title: derive_title_from_url(&target_url),
        favicon: None,
        is_pinned: false,
        is_private: private,
        is_muted: false,
        is_loading: target_url != "sequoia://start",
        can_go_back: false,
        can_go_forward: false,
        is_secure: target_url.starts_with("https://") || target_url.starts_with("sequoia://"),
        theme_color: None,
        zoom_level: 1.0,
        position,
        last_accessed: now,
        is_sleeping: false,
        scroll_y: 0.0,
        is_playing_audio: false,
        blocked_count: 0,
    };

    {
        let mut tabs = state.tabs.lock().map_err(|e| e.to_string())?;
        tabs.insert(tab_id.clone(), tab.clone());
    }
    if let Ok(mut last_active) = state.tab_last_active.lock() {
        last_active.insert(tab_id.clone(), Instant::now());
    }
    {
        let mut active = state.active_tab_id.lock().map_err(|e| e.to_string())?;
        *active = Some(tab_id.clone());
    }

    if let Ok(db) = state.db.lock() {
        let _ = db.upsert_tab(&tab);
    }

    if target_url != "sequoia://start" {
        let profile_dir = webview_manager::profile_data_dir(&state.app_data_dir, &profile_id)?;
        webview_manager::spawn_tab_webview(
            &app,
            &tab_id,
            &target_url,
            &bounds,
            private,
            profile_dir,
        )?;
    }

    sync_active_webview_visibility(&app, &state)?;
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
        ai_agent::close_split_view_internal(&app, &state);
    }
    webview_manager::close_tab_webview(&app, &tab_id)?;

    let removed = state.tabs.lock().map_err(|e| e.to_string())?.remove(&tab_id);
    if let Some(tab) = removed {
        state.closed_tabs.lock().map_err(|e| e.to_string())?.push(tab);
    }
    if let Ok(mut history_map) = state.tab_history.lock() {
        history_map.remove(&tab_id);
    }
    if let Ok(mut last_req) = state.last_requested_url.lock() {
        last_req.remove(&tab_id);
    }
    if let Ok(db) = state.db.lock() {
        let _ = db.delete_tab(&tab_id);
    }

    let profile_id = state
        .active_profile_id
        .lock()
        .map_err(|e| e.to_string())?
        .clone();

    let next_active_id = {
        let mut active = state.active_tab_id.lock().map_err(|e| e.to_string())?;
        if active.as_deref() == Some(tab_id.as_str()) {
            let tabs = state.tabs.lock().map_err(|e| e.to_string())?;
            *active = tabs
                .values()
                .filter(|t| t.profile_id == profile_id)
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
    let last_closed = state
        .closed_tabs
        .lock()
        .map_err(|e| e.to_string())?
        .pop();
    let Some(old_tab) = last_closed else {
        return Ok(None);
    };
    let reopened = create_tab(
        app,
        state,
        Some(old_tab.url),
        Some(old_tab.is_private),
        old_tab.group_id,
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
    let (target_url, is_private, profile_id, was_sleeping) = {
        let mut tabs = state.tabs.lock().map_err(|e| e.to_string())?;
        let tab = tabs
            .get_mut(&tab_id)
            .ok_or_else(|| format!("Tab '{tab_id}' not found"))?;
        let was_sleeping = tab.is_sleeping;
        tab.last_accessed = Utc::now().timestamp();
        tab.is_sleeping = false;
        (
            tab.url.clone(),
            tab.is_private,
            tab.profile_id.clone(),
            was_sleeping,
        )
    };

    if let Ok(mut last_active) = state.tab_last_active.lock() {
        last_active.insert(tab_id.clone(), Instant::now());
    }

    {
        let mut active = state.active_tab_id.lock().map_err(|e| e.to_string())?;
        *active = Some(tab_id.clone());
    }

    // Lazily materialize sleeping or persisted tabs
    if target_url != "sequoia://start" && app.get_webview(&tab_id).is_none() {
        let bounds = *state.viewport.lock().map_err(|e| e.to_string())?;
        let profile_dir = webview_manager::profile_data_dir(&state.app_data_dir, &profile_id)?;
        webview_manager::spawn_tab_webview(
            &app,
            &tab_id,
            &target_url,
            &bounds,
            is_private,
            profile_dir,
        )?;
    }

    if was_sleeping {
        let _ = app.emit_to(
            "main",
            "tab-sleep-changed",
            TabSleepPayload {
                tab_id: tab_id.clone(),
                is_sleeping: false,
            },
        );
    }

    sync_active_webview_visibility(&app, &state)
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

    let (is_private, profile_id, updated_tab) = {
        let mut tabs = state.tabs.lock().map_err(|e| e.to_string())?;
        let tab = tabs
            .get_mut(&tab_id)
            .ok_or_else(|| format!("Tab '{tab_id}' not found"))?;
        tab.url = target_url.clone();
        tab.title = derive_title_from_url(&target_url);
        tab.is_loading = target_url != "sequoia://start";
        tab.is_secure = target_url.starts_with("https://") || target_url.starts_with("sequoia://");
        tab.theme_color = None;
        tab.blocked_count = 0;
        tab.last_accessed = Utc::now().timestamp();
        (tab.is_private, tab.profile_id.clone(), tab.clone())
    };

    if let Ok(db) = state.db.lock() {
        let _ = db.upsert_tab(&updated_tab);
    }

    if target_url == "sequoia://start" {
        let touches_split = state
            .split_view
            .lock()
            .ok()
            .and_then(|sv| sv.as_ref().map(|(l, r, _)| l == &tab_id || r == &tab_id))
            .unwrap_or(false);
        if touches_split {
            ai_agent::close_split_view_internal(&app, &state);
        }
        webview_manager::close_tab_webview(&app, &tab_id)?;
    } else if app.get_webview(&tab_id).is_some() {
        webview_manager::navigate_tab_webview(&app, &tab_id, &target_url)?;
    } else {
        let profile_dir = webview_manager::profile_data_dir(&state.app_data_dir, &profile_id)?;
        webview_manager::spawn_tab_webview(
            &app,
            &tab_id,
            &target_url,
            &bounds,
            is_private,
            profile_dir,
        )?;
    }

    sync_active_webview_visibility(&app, &state)?;
    Ok(updated_tab)
}

#[tauri::command]
pub fn reload_tab(app: AppHandle, tab_id: String) -> Result<(), String> {
    webview_manager::reload_tab_webview(&app, &tab_id)
}

#[tauri::command]
pub fn stop_tab(app: AppHandle, state: State<'_, AppState>, tab_id: String) -> Result<(), String> {
    webview_manager::stop_tab_webview(&app, &tab_id)?;
    if let Ok(mut tabs) = state.tabs.lock() {
        if let Some(tab) = tabs.get_mut(&tab_id) {
            tab.is_loading = false;
        }
    }
    Ok(())
}

#[tauri::command]
pub fn go_back(app: AppHandle, tab_id: String) -> Result<(), String> {
    webview_manager::go_back_webview(&app, &tab_id)
}

#[tauri::command]
pub fn go_forward(app: AppHandle, tab_id: String) -> Result<(), String> {
    webview_manager::go_forward_webview(&app, &tab_id)
}

#[tauri::command]
pub fn pin_tab(state: State<'_, AppState>, tab_id: String) -> Result<bool, String> {
    let updated = {
        let mut tabs = state.tabs.lock().map_err(|e| e.to_string())?;
        let tab = tabs
            .get_mut(&tab_id)
            .ok_or_else(|| format!("Tab '{tab_id}' not found"))?;
        tab.is_pinned = !tab.is_pinned;
        tab.clone()
    };
    if let Ok(db) = state.db.lock() {
        let _ = db.upsert_tab(&updated);
    }
    Ok(updated.is_pinned)
}

#[tauri::command]
pub fn mute_tab(app: AppHandle, state: State<'_, AppState>, tab_id: String) -> Result<bool, String> {
    let muted = {
        let mut tabs = state.tabs.lock().map_err(|e| e.to_string())?;
        let tab = tabs
            .get_mut(&tab_id)
            .ok_or_else(|| format!("Tab '{tab_id}' not found"))?;
        tab.is_muted = !tab.is_muted;
        tab.is_muted
    };
    webview_manager::mute_tab_webview(&app, &tab_id, muted)?;
    Ok(muted)
}

#[tauri::command]
pub async fn duplicate_tab(
    app: AppHandle,
    state: State<'_, AppState>,
    tab_id: String,
) -> Result<TabRecord, String> {
    let (url, is_private, group_id) = {
        let tabs = state.tabs.lock().map_err(|e| e.to_string())?;
        let tab = tabs
            .get(&tab_id)
            .ok_or_else(|| format!("Tab '{tab_id}' not found"))?;
        (tab.url.clone(), tab.is_private, tab.group_id.clone())
    };
    create_tab(app, state, Some(url), Some(is_private), group_id).await
}

#[tauri::command]
pub fn reorder_tabs(state: State<'_, AppState>, ordered_ids: Vec<String>) -> Result<(), String> {
    {
        let mut tabs = state.tabs.lock().map_err(|e| e.to_string())?;
        for (idx, id) in ordered_ids.iter().enumerate() {
            if let Some(tab) = tabs.get_mut(id) {
                tab.position = idx as i64;
            }
        }
    }
    let db = state.db.lock().map_err(|e| e.to_string())?;
    db.update_tab_positions(&ordered_ids)
}

#[tauri::command]
pub fn zoom_tab(
    app: AppHandle,
    state: State<'_, AppState>,
    tab_id: String,
    zoom_level: f64,
) -> Result<f64, String> {
    let clamped = zoom_level.clamp(0.25, 3.0);
    webview_manager::zoom_tab_webview(&app, &tab_id, clamped)?;
    let tab_url = if let Ok(mut tabs) = state.tabs.lock() {
        if let Some(tab) = tabs.get_mut(&tab_id) {
            tab.zoom_level = clamped;
            Some(tab.url.clone())
        } else {
            None
        }
    } else {
        None
    };
    if let Some(url) = tab_url {
        if let Some(host) = AdblockEngine::extract_domain(&url) {
            if let Ok(db) = state.db.lock() {
                let _ = db.upsert_site_zoom(&host, clamped);
            }
        }
    }
    Ok(clamped)
}

#[tauri::command]
pub fn open_devtools(app: AppHandle, tab_id: String) -> Result<(), String> {
    webview_manager::open_devtools_webview(&app, &tab_id)
}

#[tauri::command]
pub fn find_in_page(
    app: AppHandle,
    tab_id: String,
    query: String,
    forward: Option<bool>,
) -> Result<(), String> {
    webview_manager::find_in_page_webview(&app, &tab_id, &query, forward.unwrap_or(true))
}

#[tauri::command]
pub fn get_tab_history(
    state: State<'_, AppState>,
    tab_id: String,
) -> Result<Vec<TabHistoryEntry>, String> {
    let history_map = state.tab_history.lock().map_err(|e| e.to_string())?;
    Ok(history_map
        .get(&tab_id)
        .map(|(entries, _)| entries.clone())
        .unwrap_or_default())
}

// =============================================================================
// Tab Groups Commands
// =============================================================================

#[tauri::command]
pub fn get_tab_groups(state: State<'_, AppState>) -> Result<Vec<TabGroup>, String> {
    let profile_id = state
        .active_profile_id
        .lock()
        .map_err(|e| e.to_string())?
        .clone();
    let db = state.db.lock().map_err(|e| e.to_string())?;
    db.get_tab_groups(&profile_id)
}

#[tauri::command]
pub fn create_tab_group(
    state: State<'_, AppState>,
    name: String,
    color: String,
) -> Result<TabGroup, String> {
    let profile_id = state
        .active_profile_id
        .lock()
        .map_err(|e| e.to_string())?
        .clone();
    let db = state.db.lock().map_err(|e| e.to_string())?;
    db.create_tab_group(&profile_id, &name, &color)
}

#[tauri::command]
pub fn rename_tab_group(
    state: State<'_, AppState>,
    id: String,
    name: String,
) -> Result<(), String> {
    let db = state.db.lock().map_err(|e| e.to_string())?;
    db.rename_tab_group(&id, &name)
}

#[tauri::command]
pub fn delete_tab_group(state: State<'_, AppState>, id: String) -> Result<(), String> {
    {
        let mut tabs = state.tabs.lock().map_err(|e| e.to_string())?;
        for tab in tabs.values_mut() {
            if tab.group_id.as_deref() == Some(id.as_str()) {
                tab.group_id = None;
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
        let tab = tabs
            .get_mut(&tab_id)
            .ok_or_else(|| format!("Tab '{tab_id}' not found"))?;
        tab.group_id = group_id;
        tab.clone()
    };
    let db = state.db.lock().map_err(|e| e.to_string())?;
    db.upsert_tab(&updated)
}

// =============================================================================
// Profiles Commands
// =============================================================================

#[tauri::command]
pub fn get_profiles(state: State<'_, AppState>) -> Result<Vec<Profile>, String> {
    let db = state.db.lock().map_err(|e| e.to_string())?;
    db.get_profiles()
}

#[tauri::command]
pub fn create_profile(
    state: State<'_, AppState>,
    name: String,
    color: String,
    icon: String,
) -> Result<Profile, String> {
    let db = state.db.lock().map_err(|e| e.to_string())?;
    db.create_profile(&name, &color, &icon)
}

#[tauri::command]
pub fn switch_profile(
    app: AppHandle,
    state: State<'_, AppState>,
    profile_id: String,
) -> Result<Vec<TabRecord>, String> {
    let existing_tab_ids: Vec<String> = {
        let tabs = state.tabs.lock().map_err(|e| e.to_string())?;
        tabs.keys().cloned().collect()
    };
    for id in existing_tab_ids {
        let _ = webview_manager::close_tab_webview(&app, &id);
    }

    let loaded_tabs = {
        let db = state.db.lock().map_err(|e| e.to_string())?;
        let exists = db.get_profiles()?.into_iter().any(|p| p.id == profile_id);
        if !exists {
            return Err(format!("Profile '{profile_id}' not found"));
        }
        db.get_tabs(&profile_id)?
    };

    let active_target = loaded_tabs
        .iter()
        .max_by_key(|t| t.last_accessed)
        .map(|t| t.id.clone());

    {
        let mut active_profile = state.active_profile_id.lock().map_err(|e| e.to_string())?;
        *active_profile = profile_id.clone();
    }

    let mut active_spawn_info: Option<(String, String, bool)> = None;
    {
        let mut tabs = state.tabs.lock().map_err(|e| e.to_string())?;
        tabs.clear();
        for mut t in loaded_tabs {
            let is_target = active_target.as_deref() == Some(t.id.as_str());
            if t.url != "sequoia://start" && !is_target {
                t.is_sleeping = true;
            } else if is_target {
                t.is_sleeping = false;
                if t.url != "sequoia://start" {
                    active_spawn_info = Some((t.id.clone(), t.url.clone(), t.is_private));
                }
            }
            tabs.insert(t.id.clone(), t);
        }
    }

    {
        let mut active_tab = state.active_tab_id.lock().map_err(|e| e.to_string())?;
        *active_tab = active_target;
    }

    if let Some((tid, target_url, is_private)) = active_spawn_info {
        let bounds = *state.viewport.lock().map_err(|e| e.to_string())?;
        let profile_dir = webview_manager::profile_data_dir(&state.app_data_dir, &profile_id)?;
        webview_manager::spawn_tab_webview(
            &app,
            &tid,
            &target_url,
            &bounds,
            is_private,
            profile_dir,
        )?;
    }

    sync_active_webview_visibility(&app, &state)?;
    sorted_profile_tabs(&state, &profile_id)
}

#[tauri::command]
pub fn delete_profile(state: State<'_, AppState>, id: String) -> Result<(), String> {
    let active_profile = state
        .active_profile_id
        .lock()
        .map_err(|e| e.to_string())?
        .clone();
    if active_profile == id {
        return Err("Switch to another profile before deleting the active profile".to_string());
    }
    let db = state.db.lock().map_err(|e| e.to_string())?;
    db.delete_profile(&id)
}

// =============================================================================
// Bookmarks & Reading List Commands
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
    let db = state.db.lock().map_err(|e| e.to_string())?;
    db.add_bookmark(
        parent_id.as_deref(),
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
pub fn get_reading_list(state: State<'_, AppState>) -> Result<Vec<ReadingListItem>, String> {
    let db = state.db.lock().map_err(|e| e.to_string())?;
    db.get_reading_list()
}

#[tauri::command]
pub fn add_to_reading_list(
    state: State<'_, AppState>,
    url: String,
    title: String,
    excerpt: Option<String>,
    favicon: Option<String>,
) -> Result<ReadingListItem, String> {
    let db = state.db.lock().map_err(|e| e.to_string())?;
    db.add_to_reading_list(&url, &title, excerpt.as_deref(), favicon.as_deref())
}

#[tauri::command]
pub fn toggle_reading_list_read(state: State<'_, AppState>, id: String) -> Result<bool, String> {
    let db = state.db.lock().map_err(|e| e.to_string())?;
    db.toggle_reading_list_read(&id)
}

#[tauri::command]
pub fn delete_reading_list_item(state: State<'_, AppState>, id: String) -> Result<(), String> {
    let db = state.db.lock().map_err(|e| e.to_string())?;
    db.delete_reading_list_item(&id)
}

// =============================================================================
// History & Omnibox Commands
// =============================================================================

#[tauri::command]
pub fn get_history(
    state: State<'_, AppState>,
    limit: Option<i64>,
) -> Result<Vec<HistoryItem>, String> {
    let profile_id = state
        .active_profile_id
        .lock()
        .map_err(|e| e.to_string())?
        .clone();
    let db = state.db.lock().map_err(|e| e.to_string())?;
    db.get_history(&profile_id, limit.unwrap_or(100))
}

#[tauri::command]
pub fn get_frequently_visited(
    state: State<'_, AppState>,
    limit: Option<i64>,
) -> Result<Vec<HistoryItem>, String> {
    let profile_id = state
        .active_profile_id
        .lock()
        .map_err(|e| e.to_string())?
        .clone();
    let db = state.db.lock().map_err(|e| e.to_string())?;
    db.get_frequently_visited(&profile_id, limit.unwrap_or(12))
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

    let profile_id = state
        .active_profile_id
        .lock()
        .map_err(|e| e.to_string())?
        .clone();
    let db = state.db.lock().map_err(|e| e.to_string())?;

    let mut results = Vec::new();
    for bm in db.search_bookmarks(trimmed, 5)? {
        if let Some(url) = bm.url {
            results.push(OmniboxSuggestion {
                kind: "bookmark".to_string(),
                title: bm.title,
                url,
                favicon: bm.favicon,
            });
        }
    }

    for item in db.search_history(&profile_id, trimmed, 6)? {
        if !results.iter().any(|r| r.url == item.url) {
            results.push(OmniboxSuggestion {
                kind: "history".to_string(),
                title: item.title,
                url: item.url,
                favicon: item.favicon,
            });
        }
    }

    Ok(results)
}

#[tauri::command]
pub fn clear_history(state: State<'_, AppState>) -> Result<(), String> {
    let profile_id = state
        .active_profile_id
        .lock()
        .map_err(|e| e.to_string())?
        .clone();
    let db = state.db.lock().map_err(|e| e.to_string())?;
    db.clear_history(&profile_id)
}

// =============================================================================
// Privacy & Adblock Commands
// =============================================================================

#[tauri::command]
pub fn get_privacy_stats(state: State<'_, AppState>) -> Result<Vec<PrivacyStat>, String> {
    let db = state.db.lock().map_err(|e| e.to_string())?;
    db.get_privacy_stats()
}

#[tauri::command]
pub fn get_adblock_status(state: State<'_, AppState>) -> Result<AdblockStatus, String> {
    let (global_enabled, whitelisted_domains) = {
        let engine = state.adblock.read().map_err(|e| e.to_string())?;
        (engine.is_global_enabled(), engine.whitelisted_domains_list())
    };
    let total_blocked = {
        let db = state.db.lock().map_err(|e| e.to_string())?;
        db.get_privacy_stats()?
            .into_iter()
            .map(|s| s.blocked_count)
            .sum()
    };
    Ok(AdblockStatus {
        global_enabled,
        whitelisted_domains,
        total_blocked,
    })
}

fn sync_cosmetic_adblock_to_open_webviews(app: &AppHandle, state: &AppState) {
    let tab_urls: Vec<(String, String)> = state
        .tabs
        .lock()
        .ok()
        .map(|tabs| {
            tabs.iter()
                .filter(|(_, t)| t.url != "sequoia://start" && !t.is_sleeping)
                .map(|(id, t)| (id.clone(), t.url.clone()))
                .collect()
        })
        .unwrap_or_default();

    let Ok(engine) = state.adblock.read() else {
        return;
    };
    for (tid, url) in tab_urls {
        let script = engine.get_cosmetic_update_js(&url);
        let _ = webview_manager::eval_in_tab_webview(app, &tid, &script);
    }
}

#[tauri::command]
pub fn toggle_adblock_global(app: AppHandle, state: State<'_, AppState>) -> Result<bool, String> {
    let enabled = {
        let mut engine = state.adblock.write().map_err(|e| e.to_string())?;
        engine.toggle_global()
    };
    {
        let db = state.db.lock().map_err(|e| e.to_string())?;
        db.set_setting("adblockEnabled", if enabled { "true" } else { "false" })?;
    }
    sync_cosmetic_adblock_to_open_webviews(&app, &state);
    Ok(enabled)
}

#[tauri::command]
pub fn toggle_adblock_domain(
    app: AppHandle,
    state: State<'_, AppState>,
    domain: String,
) -> Result<bool, String> {
    let (enabled_for_domain, whitelisted_json) = {
        let mut engine = state.adblock.write().map_err(|e| e.to_string())?;
        let enabled = engine.toggle_domain(&domain);
        let json = serde_json::to_string(&engine.whitelisted_domains_list())
            .map_err(|e| e.to_string())?;
        (enabled, json)
    };
    {
        let db = state.db.lock().map_err(|e| e.to_string())?;
        db.set_setting("adblockWhitelistedDomains", &whitelisted_json)?;
    }
    sync_cosmetic_adblock_to_open_webviews(&app, &state);
    Ok(enabled_for_domain)
}

#[tauri::command]
pub async fn update_filter_lists(state: State<'_, AppState>) -> Result<usize, String> {
    let filters_dir = state.app_data_dir.join("filters");
    let count = AdblockEngine::download_filter_lists(filters_dir).await?;
    let mut engine = state.adblock.write().map_err(|e| e.to_string())?;
    engine.reload_from_disk();
    Ok(count)
}

// =============================================================================
// Reader Mode Commands
// =============================================================================

#[tauri::command]
pub fn toggle_reader_mode(
    app: AppHandle,
    tab_id: String,
    theme: Option<String>,
    font_family: Option<String>,
    font_size: Option<u32>,
) -> Result<(), String> {
    let style = ReaderStyle {
        theme: theme.unwrap_or_else(|| "white".to_string()),
        font_family: font_family.unwrap_or_else(|| "san-francisco".to_string()),
        font_size: font_size.unwrap_or(18),
    };
    let script = reader_mode::build_toggle_reader_script(&style);
    webview_manager::eval_in_tab_webview(&app, &tab_id, &script)
}

#[tauri::command]
pub fn update_reader_style(
    app: AppHandle,
    tab_id: String,
    theme: String,
    font_family: String,
    font_size: u32,
) -> Result<(), String> {
    let style = ReaderStyle {
        theme,
        font_family,
        font_size,
    };
    let script = reader_mode::build_update_reader_style_script(&style);
    webview_manager::eval_in_tab_webview(&app, &tab_id, &script)
}

// =============================================================================
// Userscripts Commands
// =============================================================================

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
    let db = state.db.lock().map_err(|e| e.to_string())?;
    db.save_userscript(id.as_deref(), &name, &match_pattern, &code, enabled)
}

#[tauri::command]
pub fn toggle_userscript(state: State<'_, AppState>, id: String) -> Result<bool, String> {
    let db = state.db.lock().map_err(|e| e.to_string())?;
    db.toggle_userscript(&id)
}

#[tauri::command]
pub fn delete_userscript(state: State<'_, AppState>, id: String) -> Result<(), String> {
    let db = state.db.lock().map_err(|e| e.to_string())?;
    db.delete_userscript(&id)
}

// =============================================================================
// Downloads Commands
// =============================================================================

#[tauri::command]
pub fn get_downloads(state: State<'_, AppState>) -> Result<Vec<DownloadItem>, String> {
    let db = state.db.lock().map_err(|e| e.to_string())?;
    db.get_downloads()
}

#[tauri::command]
pub async fn start_download(app: AppHandle, url: String) -> Result<DownloadItem, String> {
    downloads::start_http_download(app, url).await
}

#[tauri::command]
pub fn open_download_file(filepath: String) -> Result<(), String> {
    downloads::open_download_file(&filepath)
}

#[tauri::command]
pub fn show_in_explorer(filepath: String) -> Result<(), String> {
    downloads::show_in_explorer(&filepath)
}

#[tauri::command]
pub fn clear_downloads(state: State<'_, AppState>) -> Result<(), String> {
    let db = state.db.lock().map_err(|e| e.to_string())?;
    db.clear_downloads()
}

// =============================================================================
// Settings Commands
// =============================================================================

#[tauri::command]
pub fn get_all_settings(state: State<'_, AppState>) -> Result<HashMap<String, String>, String> {
    let db = state.db.lock().map_err(|e| e.to_string())?;
    db.get_all_settings()
}

#[tauri::command]
pub fn set_setting(state: State<'_, AppState>, key: String, value: String) -> Result<(), String> {
    let db = state.db.lock().map_err(|e| e.to_string())?;
    db.set_setting(&key, &value)
}

// =============================================================================
// Performance, RAM Monitor & Tab Hibernation Commands
// =============================================================================

fn compute_performance_stats(app: &AppHandle, state: &AppState) -> Result<PerformanceStats, String> {
    let active_webviews = app.webviews().keys().filter(|k| *k != "main").count();
    let (total_tabs, sleeping_tabs) = {
        let tabs = state.tabs.lock().map_err(|e| e.to_string())?;
        let sleeping = tabs.values().filter(|t| t.is_sleeping).count();
        (tabs.len(), sleeping)
    };
    let total_blocked = {
        let db = state.db.lock().map_err(|e| e.to_string())?;
        db.get_privacy_stats()?
            .into_iter()
            .map(|s| s.blocked_count)
            .sum()
    };
    let performance_mode = state
        .performance_mode
        .lock()
        .map_err(|e| e.to_string())?
        .clone();

    Ok(PerformanceStats {
        ram_mb: window_win32::get_sequoia_ram_mb(),
        total_system_ram_mb: window_win32::total_system_ram_mb(),
        active_webviews,
        sleeping_tabs,
        total_tabs,
        total_blocked,
        performance_mode,
        windows_build: window_win32::windows_build_number(),
    })
}

#[tauri::command]
pub fn sleep_tab(app: AppHandle, state: State<'_, AppState>, tab_id: String) -> Result<bool, String> {
    tab_hibernator::sleep_tab(&app, &state, &tab_id)
}

#[tauri::command]
pub fn purge_ram_now(app: AppHandle, state: State<'_, AppState>) -> Result<PerformanceStats, String> {
    let _ = tab_hibernator::sleep_all_inactive_tabs(&app, &state)?;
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
        let mut guard = state.performance_mode.lock().map_err(|e| e.to_string())?;
        *guard = normalized.clone();
    }
    let db = state.db.lock().map_err(|e| e.to_string())?;
    db.set_setting("performanceMode", &normalized)
}

// =============================================================================
// Deep Brave Browser Migrator Commands
// =============================================================================

#[tauri::command]
pub fn discover_brave_profiles(custom_path: Option<String>) -> BraveDiscoveryResult {
    brave_migrator::discover_brave_profiles(custom_path)
}

#[tauri::command]
pub fn check_brave_running() -> bool {
    brave_migrator::is_brave_running()
}

#[tauri::command]
pub async fn run_brave_migration(
    app: AppHandle,
    state: State<'_, AppState>,
    options: BraveMigrationOptions,
) -> Result<BraveMigrationReport, String> {
    brave_migrator::run_migration(&app, &state, options)
}

#[tauri::command]
pub fn import_brave_passwords_csv(
    state: State<'_, AppState>,
    csv_path: String,
    delete_after: bool,
) -> Result<PasswordCsvImportResult, String> {
    brave_migrator::import_brave_passwords_csv(&state, &csv_path, delete_after)
}

#[tauri::command]
pub async fn import_cookies_file(
    app: AppHandle,
    state: State<'_, AppState>,
    file_path: String,
) -> Result<CookieImportResult, String> {
    brave_migrator::import_cookies_file(&app, &state, &file_path).await
}

#[tauri::command]
pub fn get_search_engines(state: State<'_, AppState>) -> Result<Vec<SearchEngineItem>, String> {
    let db = state.db.lock().map_err(|e| e.to_string())?;
    db.get_search_engines()
}

#[tauri::command]
pub fn get_credentials(state: State<'_, AppState>) -> Result<Vec<CredentialItem>, String> {
    let db = state.db.lock().map_err(|e| e.to_string())?;
    db.get_credentials()
}

#[tauri::command]
pub fn delete_credential(state: State<'_, AppState>, id: String) -> Result<(), String> {
    let db = state.db.lock().map_err(|e| e.to_string())?;
    db.delete_credential(&id)
}

// =============================================================================
// Unpacked Chrome Extensions Loader Commands
// =============================================================================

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
    if let Some(ext) = removed {
        if let Some(ref wv_id) = ext.webview_ext_id {
            webview_manager::remove_extension_from_webviews(&app, wv_id);
        }
        extensions::remove_extension_files(&ext.path);
    }
    Ok(())
}

// =============================================================================
// Antigravity & Codex Agent Bridge Commands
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
    let status = agent_bridge::get_status(&state);
    Ok(agent_bridge::test_connection(status.cdp_url, status.mcp_url).await)
}

// =============================================================================
// Kova AI ("Jarvis"), Split View & Streamer Privacy Blur Commands
// =============================================================================

#[tauri::command]
pub fn get_ai_config(state: State<'_, AppState>) -> Result<AiConfig, String> {
    ai_agent::get_ai_config(&state)
}

#[tauri::command]
pub fn save_ai_config(
    state: State<'_, AppState>,
    api_key: Option<String>,
    model: String,
    wake_word: String,
    tts_enabled: bool,
    tts_speed: f64,
    tts_voice: String,
) -> Result<AiConfig, String> {
    ai_agent::save_ai_config(
        &state,
        api_key,
        model,
        wake_word,
        tts_enabled,
        tts_speed,
        tts_voice,
    )
}

#[tauri::command]
pub async fn test_gemini_key(
    state: State<'_, AppState>,
    api_key: String,
    model: String,
) -> Result<String, String> {
    ai_agent::test_gemini_key(&state, api_key, model).await
}

#[tauri::command]
pub async fn ai_send_turn(
    app: AppHandle,
    state: State<'_, AppState>,
    req: AiTurnRequest,
) -> Result<AiTurnResponse, String> {
    ai_agent::run_ai_turn(app, &state, req).await
}

#[tauri::command]
pub fn resolve_ai_confirmation(
    state: State<'_, AppState>,
    action_id: String,
    approved: bool,
) -> Result<(), String> {
    let sender = {
        let mut pending = state
            .pending_ai_confirmations
            .lock()
            .map_err(|e| e.to_string())?;
        pending.remove(&action_id)
    };
    if let Some(tx) = sender {
        let _ = tx.send(approved);
    }
    Ok(())
}

#[tauri::command]
pub async fn organize_tabs_with_ai(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<String, String> {
    ai_agent::organize_tabs_with_ai(&app, &state).await
}

#[tauri::command]
pub async fn get_youtube_context(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<YouTubeContext, String> {
    ai_agent::extract_youtube_context_for_active(&app, &state).await
}

#[tauri::command]
pub fn youtube_seek_to(
    app: AppHandle,
    state: State<'_, AppState>,
    seconds: u64,
) -> Result<(), String> {
    ai_agent::youtube_seek_active(&app, &state, seconds)
}

#[tauri::command]
pub fn open_split_view(
    app: AppHandle,
    state: State<'_, AppState>,
    left_tab_id: String,
    right_tab_id: String,
) -> Result<SplitViewState, String> {
    ai_agent::open_split_view_internal(&app, &state, left_tab_id, right_tab_id)
}

#[tauri::command]
pub fn set_split_view_ratio(
    app: AppHandle,
    state: State<'_, AppState>,
    ratio: f64,
) -> Result<Option<SplitViewState>, String> {
    ai_agent::set_split_view_ratio_internal(&app, &state, ratio)
}

#[tauri::command]
pub fn close_split_view(app: AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    ai_agent::close_split_view_internal(&app, &state);
    Ok(())
}

#[tauri::command]
pub fn toggle_privacy_blur(
    app: AppHandle,
    state: State<'_, AppState>,
    enabled: bool,
) -> Result<bool, String> {
    ai_agent::set_privacy_blur_internal(&app, &state, enabled);
    Ok(enabled)
}
