mod agent_bridge;
mod commands;
mod db;
mod default_browser;
mod extensions;
mod favicon_cache;
mod importer;
mod kova_shield;
mod models;
mod shield_rules;
mod state;
mod updater;
mod webview_manager;
mod window_win32;

use std::fs;
use std::path::{Path, PathBuf};

use tauri::{Emitter, Manager, WindowEvent};

use crate::state::AppState;

fn read_saved_setting_early(key: &str) -> Option<String> {
    let base = std::env::var_os("APPDATA").map(PathBuf::from)?;
    let db_path = base.join("com.kova.browser").join("kova.db");
    if !db_path.is_file() {
        return None;
    }
    let conn = rusqlite::Connection::open(&db_path).ok()?;
    conn.query_row(
        "SELECT value FROM settings WHERE key = ?1",
        rusqlite::params![key],
        |row| row.get::<_, String>(0),
    )
    .ok()
}

fn migrate_legacy_db_if_needed(app_data_dir: &Path) {
    let kova_db = app_data_dir.join("kova.db");
    if kova_db.exists() {
        return;
    }
    let Some(appdata) = std::env::var_os("APPDATA").map(PathBuf::from) else {
        return;
    };
    let legacy_dirs = [
        appdata.join("com.sequoia.safari"),
        appdata.join("com.sequoia.browser"),
    ];
    let Some(legacy_dir) = legacy_dirs
        .into_iter()
        .find(|d| d.join("sequoia.db").is_file() || d.join("kova.db").is_file())
    else {
        return;
    };
    let _ = fs::create_dir_all(app_data_dir);
    let src_db = if legacy_dir.join("sequoia.db").is_file() {
        legacy_dir.join("sequoia.db")
    } else {
        legacy_dir.join("kova.db")
    };
    let _ = fs::copy(src_db, kova_db);
}

pub fn extract_launch_urls(args: &[String]) -> Vec<String> {
    let mut urls = Vec::new();
    for arg in args.iter().skip(1) {
        let trimmed = arg.trim().trim_matches('"');
        if trimmed.is_empty() || trimmed.starts_with('-') {
            continue;
        }
        let lower = trimmed.to_ascii_lowercase();
        if lower.starts_with("http://")
            || lower.starts_with("https://")
            || lower.starts_with("file://")
        {
            urls.push(trimmed.to_string());
            continue;
        }
        let path = Path::new(trimmed);
        if path.is_file()
            && matches!(
                path.extension()
                    .and_then(|e| e.to_str())
                    .map(|s| s.to_ascii_lowercase())
                    .as_deref(),
                Some("html" | "htm" | "xhtml" | "pdf" | "svg" | "webp")
            )
        {
            if let Ok(u) = url::Url::from_file_path(path) {
                urls.push(u.to_string());
            }
        }
    }
    urls
}

fn configure_webview2_startup_flags() {
    let mode = read_saved_setting_early("performanceMode").unwrap_or_else(|| {
        if window_win32::total_system_ram_mb() <= 4096 {
            "ultra_low_ram".to_string()
        } else {
            "balanced".to_string()
        }
    });

    let mut args: Vec<String> = vec![
        "--process-per-site",
        "--disable-quic",
        "--enable-features=BackForwardCache,ParallelDownloading",
        "--disable-background-networking",
        "--disable-component-update",
        "--disable-default-apps",
        "--disable-sync",
        "--disable-translate",
        "--disable-domain-reliability",
        "--disable-breakpad",
        "--disable-renderer-backgrounding=false",
        "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection,OptimizationHints,MediaRouter,CalculateNativeWinOcclusion,InterestFeedContentSuggestions",
    ]
    .into_iter()
    .map(str::to_string)
    .collect();

    let bridge_enabled = read_saved_setting_early("agent_bridge_enabled")
        .map(|v| v != "false")
        .unwrap_or(true);
    if bridge_enabled {
        let cdp_port = read_saved_setting_early("cdp_port")
            .and_then(|s| s.parse::<u16>().ok())
            .filter(|&p| p >= 1024)
            .unwrap_or(9222);
        args.push(format!("--remote-debugging-port={cdp_port}"));
        args.push("--remote-debugging-address=127.0.0.1".to_string());
    }

    match mode.as_str() {
        "ultra_low_ram" => {
            args.push("--renderer-process-limit=2".to_string());
            args.push("--js-flags=--max-old-space-size=192".to_string());
            args.push("--disk-cache-size=52428800".to_string());
        }
        "max_speed" => {
            args.push("--disk-cache-size=314572800".to_string());
        }
        _ => {
            args.push("--renderer-process-limit=5".to_string());
            args.push("--disk-cache-size=157286400".to_string());
        }
    }

    let existing = std::env::var("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS").unwrap_or_default();
    let combined = if existing.trim().is_empty() {
        args.join(" ")
    } else {
        format!("{existing} {}", args.join(" "))
    };
    std::env::set_var("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS", combined);
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let boot_start = std::time::Instant::now();
    configure_webview2_startup_flags();

    tauri::Builder::default()
        // Law 8: Single-Instance MUST be the very first plugin
        .plugin(tauri_plugin_single_instance::init(|app, args, _cwd| {
            if let Some(window) = app.get_window("main") {
                let _ = window.unminimize();
                let _ = window.show();
                let _ = window.set_focus();
            }
            for url in extract_launch_urls(&args) {
                let _ = app.emit_to("main", "open-url-in-new-tab", url);
            }
        }))
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .on_window_event(|window, event| {
            if window.label() == "main" {
                if let WindowEvent::Resized(size) = event {
                    webview_manager::handle_window_resized(
                        window.app_handle(),
                        size.width,
                        size.height,
                    );
                }
            }
        })
        .setup(move |app| {
            let app_data_dir = app
                .path()
                .app_data_dir()
                .map_err(|e| format!("Failed resolving app_data_dir: {e}"))?;

            migrate_legacy_db_if_needed(&app_data_dir);

            let app_state = AppState::new(app_data_dir)?;
            let cli_args: Vec<String> = std::env::args().collect();
            let cli_urls = extract_launch_urls(&cli_args);
            if !cli_urls.is_empty() {
                if let Ok(mut pending) = app_state.pending_launch_urls.lock() {
                    pending.extend(cli_urls);
                }
            }

            let (theme_pref, surface_mode) = {
                let db = app_state.db.lock().map_err(|e| e.to_string())?;
                let theme = db
                    .get_setting("theme")?
                    .unwrap_or_else(|| "dark".to_string());
                let surface = db
                    .get_setting("surfaceMode")?
                    .unwrap_or_else(|| "solid".to_string());
                (theme, surface)
            };
            let is_dark = match theme_pref.as_str() {
                "light" => false,
                "system" => window_win32::system_prefers_dark_mode(),
                _ => true,
            };

            app.manage(app_state);
            agent_bridge::spawn_bridge_server(app.handle().clone());

            if let Some(window) = app.get_window("main") {
                window_win32::apply_window_surface(&window, is_dark, &surface_mode);
            }
            webview_manager::attach_shell_mic_permission(app.handle());
            eprintln!(
                "[kova-perf] boot_to_window_ms={:.2}",
                boot_start.elapsed().as_secs_f64() * 1000.0
            );

            // Delay pre-warming spare WebView pool by 800ms so initial paint is uncontended
            let app_warm = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                tokio::time::sleep(std::time::Duration::from_millis(800)).await;
                let _ = app_warm.clone().run_on_main_thread(move || {
                    webview_manager::ensure_prewarmed_pool(&app_warm);
                });
            });

            webview_manager::spawn_background_loops(app.handle().clone());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            // Window & Theme
            commands::win_start_drag,
            commands::win_minimize,
            commands::win_toggle_maximize,
            commands::win_close,
            commands::win_toggle_fullscreen,
            commands::set_window_theme,
            // Overlays, Viewport & Launch URLs
            commands::set_overlay_visible,
            commands::clear_all_overlays,
            commands::set_chrome_layout,
            commands::sync_viewport_bounds,
            commands::take_pending_launch_urls,
            // Default Browser
            commands::check_default_browser,
            commands::set_default_browser,
            // Workspaces & Tabs
            commands::get_workspaces,
            commands::create_workspace,
            commands::switch_workspace,
            commands::delete_workspace,
            commands::get_tabs,
            commands::create_tab,
            commands::close_tab,
            commands::close_other_tabs,
            commands::reopen_closed_tab,
            commands::activate_tab,
            commands::navigate_tab,
            commands::reload_tab,
            commands::stop_tab,
            commands::go_back,
            commands::go_forward,
            commands::pin_tab,
            commands::mute_tab,
            commands::toggle_tab_media,
            commands::duplicate_tab,
            commands::reorder_tabs,
            commands::zoom_tab,
            commands::open_devtools,
            commands::find_in_page,
            commands::get_tab_history,
            commands::toggle_reader_mode,
            commands::capture_visible_page,
            // Tab Groups
            commands::get_tab_groups,
            commands::create_tab_group,
            commands::delete_tab_group,
            commands::assign_tab_to_group,
            // Bookmarks & History
            commands::get_bookmarks,
            commands::add_bookmark,
            commands::delete_bookmark,
            commands::get_history,
            commands::clear_history,
            commands::search_omnibox,
            // Kova Shield
            commands::get_shield_status,
            commands::get_shield_tab_report,
            commands::toggle_shield_global,
            commands::toggle_shield_domain,
            commands::add_shield_custom_rule,
            commands::remove_shield_custom_rule,
            commands::sync_shield_community_lists,
            // Downloads, Userscripts, Extensions & Notes
            commands::get_downloads,
            commands::clear_downloads,
            commands::remove_download,
            commands::open_download_file,
            commands::show_in_explorer,
            commands::cancel_download,
            commands::get_userscripts,
            commands::save_userscript,
            commands::toggle_userscript,
            commands::delete_userscript,
            commands::list_extensions,
            commands::install_unpacked_extension,
            commands::toggle_extension,
            commands::remove_extension,
            commands::get_notes,
            commands::save_note,
            commands::delete_note,
            // Settings & Performance
            commands::get_all_settings,
            commands::set_setting,
            commands::sleep_tab,
            commands::purge_ram_now,
            commands::get_performance_stats,
            commands::set_performance_mode,
            // Safe Multi-Browser Importer & Page Context Menu Actions
            commands::discover_installed_browsers,
            commands::import_browser_data,
            commands::get_top_sites,
            commands::read_clipboard_text,
            commands::write_clipboard_text,
            commands::page_edit_action,
            commands::ask_ai_about_page,
            commands::read_image_data_url,
            commands::save_remote_asset,
            commands::view_page_source,
            commands::get_search_engines,
            // Agent Bridges
            commands::get_agent_bridge_status,
            commands::update_agent_bridge_config,
            commands::auto_link_codex,
            commands::auto_link_antigravity,
            commands::test_agent_bridge_connection,
            // Split View & Privacy Blur
            commands::open_split_view,
            commands::set_split_view_ratio,
            commands::close_split_view,
            commands::toggle_privacy_blur,
            // v2.0.5: YouTube Fast-Start, Kova Search Skin, Finish & Favicon Cache
            commands::get_yt_fast_prefs,
            commands::set_yt_fast_prefs,
            commands::set_kova_search_skin,
            commands::set_kova_finish,
            commands::set_tab_sleep_minutes,
            commands::get_cached_favicon,
            commands::clear_favicon_cache,
            // Floating Popup Menu & In-App Auto-Updater
            commands::open_popup_menu,
            commands::get_popup_menu_data,
            commands::hide_popup_menu,
            commands::emit_to_main,
            commands::check_for_update,
            commands::download_and_install_update,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Kova Browser application");
}
