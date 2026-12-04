use std::time::{Duration, Instant};

use tauri::{AppHandle, Emitter, Manager};

use crate::models::TabSleepPayload;
use crate::state::AppState;
use crate::webview_manager;
use crate::window_win32;

pub fn mode_limits(mode: &str) -> (usize, u64) {
    match mode {
        "ultra_low_ram" => (2, 60),
        "max_speed" => (12, 1200),
        _ => (5, 300),
    }
}

pub fn sleep_tab(app: &AppHandle, state: &AppState, tab_id: &str) -> Result<bool, String> {
    let should_sleep = {
        let tabs = state.tabs.lock().map_err(|e| e.to_string())?;
        let Some(tab) = tabs.get(tab_id) else {
            return Ok(false);
        };
        tab.url != "sequoia://start" && !tab.is_sleeping
    };

    if !should_sleep {
        return Ok(false);
    }

    // Best-effort capture of scrollY before destroying WebView2 process
    if let Some(webview) = app.get_webview(tab_id) {
        let app_cb = app.clone();
        let tid = tab_id.to_string();
        let _ = webview.eval_with_callback("window.scrollY || 0", move |raw| {
            if let Ok(scroll_y) = raw.trim().parse::<f64>() {
                if let Some(st) = app_cb.try_state::<AppState>() {
                    if let Ok(mut tabs) = st.tabs.lock() {
                        if let Some(t) = tabs.get_mut(&tid) {
                            t.scroll_y = scroll_y;
                        }
                    }
                }
            }
        });
    }

    webview_manager::close_tab_webview(app, tab_id)?;

    if let Ok(mut tabs) = state.tabs.lock() {
        if let Some(tab) = tabs.get_mut(tab_id) {
            tab.is_sleeping = true;
            tab.is_loading = false;
            tab.is_playing_audio = false;
        }
    }

    let _ = app.emit_to(
        "main",
        "tab-sleep-changed",
        TabSleepPayload {
            tab_id: tab_id.to_string(),
            is_sleeping: true,
        },
    );

    Ok(true)
}

pub fn sleep_all_inactive_tabs(app: &AppHandle, state: &AppState) -> Result<usize, String> {
    let active_id = state
        .active_tab_id
        .lock()
        .map_err(|e| e.to_string())?
        .clone();

    let candidates: Vec<String> = {
        let tabs = state.tabs.lock().map_err(|e| e.to_string())?;
        tabs.values()
            .filter(|t| {
                Some(t.id.as_str()) != active_id.as_deref()
                    && t.url != "sequoia://start"
                    && !t.is_sleeping
            })
            .map(|t| t.id.clone())
            .collect()
    };

    let mut slept = 0usize;
    for id in candidates {
        if sleep_tab(app, state, &id)? {
            slept += 1;
        }
    }

    window_win32::purge_working_set();
    Ok(slept)
}

pub fn spawn_hibernation_loop(app: AppHandle) {
    tauri::async_runtime::spawn(async move {
        let mut ticker = tokio::time::interval(Duration::from_secs(15));
        loop {
            ticker.tick().await;
            let Some(state) = app.try_state::<AppState>() else {
                continue;
            };

            let mode = state
                .performance_mode
                .lock()
                .map(|m| m.clone())
                .unwrap_or_else(|_| "balanced".to_string());
            let (max_live, idle_secs) = mode_limits(&mode);

            let active_id = state
                .active_tab_id
                .lock()
                .ok()
                .and_then(|g| g.clone());

            let live_labels: Vec<String> = app
                .webviews()
                .into_keys()
                .filter(|label| label != "main")
                .collect();

            if live_labels.is_empty() {
                continue;
            }

            let now = Instant::now();
            let mut to_sleep: Vec<String> = Vec::new();
            let mut remaining_live: Vec<(String, Instant)> = Vec::new();

            if let (Ok(tabs), Ok(last_active)) = (state.tabs.lock(), state.tab_last_active.lock()) {
                for label in &live_labels {
                    if active_id.as_deref() == Some(label.as_str()) {
                        continue;
                    }
                    let Some(tab) = tabs.get(label) else {
                        continue;
                    };
                    if tab.is_sleeping || tab.is_playing_audio || tab.url == "sequoia://start" {
                        continue;
                    }
                    let last = last_active.get(label).copied().unwrap_or(now);
                    let elapsed = now.duration_since(last).as_secs();
                    if !tab.is_pinned && elapsed >= idle_secs {
                        to_sleep.push(label.clone());
                    } else {
                        remaining_live.push((label.clone(), last));
                    }
                }
            }

            // Enforce strict live WebView cap by sleeping oldest inactive tabs
            let live_after_idle = live_labels.len().saturating_sub(to_sleep.len());
            if live_after_idle > max_live {
                remaining_live.sort_by_key(|(_, instant)| *instant);
                let excess = live_after_idle - max_live;
                for (id, _) in remaining_live.into_iter().take(excess) {
                    to_sleep.push(id);
                }
            }

            for id in to_sleep {
                let _ = sleep_tab(&app, &state, &id);
            }
        }
    });
}
