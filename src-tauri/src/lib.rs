mod adblock_engine;
mod agent_bridge;
mod ai_agent;
mod ai_safety;
mod brave_migrator;
mod commands;
mod database;
mod default_browser;
mod downloads;
mod extensions;
mod models;
mod reader_mode;
mod secure_vault;
mod state;
mod tab_hibernator;
mod userscripts;
mod webview_manager;
mod window_win32;

use std::fs;
use std::path::{Path, PathBuf};

use tauri::{Emitter, Manager, WindowEvent};

use crate::state::AppState;

fn system_prefers_dark_mode() -> bool {
    #[cfg(target_os = "windows")]
    unsafe {
        use windows::Win32::System::Registry::{
            RegGetValueW, HKEY_CURRENT_USER, RRF_RT_REG_DWORD,
        };
        use windows_core::w;

        let mut val: u32 = 1;
        let mut size: u32 = std::mem::size_of::<u32>() as u32;
        let status = RegGetValueW(
            HKEY_CURRENT_USER,
            w!(r"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize"),
            w!("AppsUseLightTheme"),
            RRF_RT_REG_DWORD,
            None,
            Some(&mut val as *mut _ as *mut core::ffi::c_void),
            Some(&mut size),
        );
        if status.is_ok() {
            return val == 0;
        }
    }
    false
}

fn read_saved_setting_early(key: &str) -> Option<String> {
    let base = std::env::var_os("APPDATA").map(PathBuf::from)?;
    let candidates = [
        base.join("com.kova.browser").join("kova.db"),
        base.join("com.sequoia.safari").join("sequoia.db"),
    ];
    for db_path in candidates {
        if !db_path.exists() {
            continue;
        }
        if let Ok(conn) = rusqlite::Connection::open(&db_path) {
            if let Ok(val) = conn.query_row(
                "SELECT value FROM settings WHERE key = ?1",
                rusqlite::params![key],
                |row| row.get::<_, String>(0),
            ) {
                return Some(val);
            }
        }
    }
    None
}

fn copy_dir_missing(src: &Path, dst: &Path) -> std::io::Result<()> {
    if !src.is_dir() {
        return Ok(());
    }
    fs::create_dir_all(dst)?;
    for entry in fs::read_dir(src)? {
        let entry = entry?;
        let path = entry.path();
        let target = dst.join(entry.file_name());
        if path.is_dir() {
            copy_dir_missing(&path, &target)?;
        } else if path.is_file() && !target.exists() {
            let _ = fs::copy(&path, &target);
        }
    }
    Ok(())
}

fn migrate_legacy_sequoia_data(app_data_dir: &Path) {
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
        .find(|dir| dir.join("sequoia.db").is_file() || dir.join("kova.db").is_file())
    else {
        return;
    };

    if let Err(err) = fs::create_dir_all(app_data_dir) {
        eprintln!("[kova-migrate] Failed to create data dir: {err}");
        return;
    }

    let src_db = if legacy_dir.join("sequoia.db").is_file() {
        legacy_dir.join("sequoia.db")
    } else {
        legacy_dir.join("kova.db")
    };
    if let Err(err) = fs::copy(&src_db, &kova_db) {
        eprintln!("[kova-migrate] Failed to copy legacy DB: {err}");
    } else {
        for suffix in ["-wal", "-shm"] {
            let sidecar_src = PathBuf::from(format!("{}{suffix}", src_db.display()));
            let sidecar_dst = PathBuf::from(format!("{}{suffix}", kova_db.display()));
            if sidecar_src.is_file() && !sidecar_dst.exists() {
                let _ = fs::copy(sidecar_src, sidecar_dst);
            }
        }
    }

    for folder in ["filters", "extensions", "profiles"] {
        let src_sub = legacy_dir.join(folder);
        let dst_sub = app_data_dir.join(folder);
        if let Err(err) = copy_dir_missing(&src_sub, &dst_sub) {
            eprintln!("[kova-migrate] Failed copying '{folder}': {err}");
        }
    }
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
                path.extension().and_then(|e| e.to_str()).map(|s| s.to_ascii_lowercase()).as_deref(),
                Some("html" | "htm" | "xhtml" | "pdf" | "svg" | "webp")
            )
        {
            if let Ok(file_url) = url::Url::from_file_path(path) {
                urls.push(file_url.to_string());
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
        "--enable-gpu-rasterization",
        "--enable-zero-copy",
        "--ignore-gpu-blocklist",
        "--disable-background-networking",
        "--disable-component-update",
        "--disable-default-apps",
        "--disable-sync",
        "--disable-translate",
        "--disable-domain-reliability",
        "--disable-breakpad",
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
            args.push("--media-cache-size=26214400".to_string());
            args.push("--disable-background-timer-throttling=false".to_string());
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
    configure_webview2_startup_flags();

    tauri::Builder::default()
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
        .setup(|app| {
            let app_data_dir = app
                .path()
                .app_data_dir()
                .map_err(|e| format!("Failed to resolve app_data_dir: {e}"))?;

            migrate_legacy_sequoia_data(&app_data_dir);

            let app_state = AppState::new(app_data_dir)?;
            let cli_args: Vec<String> = std::env::args().collect();
            let cli_urls = extract_launch_urls(&cli_args);
            if !cli_urls.is_empty() {
                if let Ok(mut pending) = app_state.pending_launch_urls.lock() {
                    pending.extend(cli_urls);
                }
            }

            let (theme_pref, vibrancy_mode) = {
                let db = app_state.db.lock().map_err(|e| e.to_string())?;
                let theme = db
                    .get_setting("theme")?
                    .unwrap_or_else(|| "system".to_string());
                let mode = db
                    .get_setting("vibrancyMode")?
                    .unwrap_or_else(|| "auto".to_string());
                (theme, mode)
            };
            let is_dark = match theme_pref.as_str() {
                "dark" => true,
                "light" => false,
                _ => system_prefers_dark_mode(),
            };

            let filters_dir = app_state.app_data_dir.join("filters");
            let has_cached_filters = fs::read_dir(&filters_dir)
                .map(|entries| {
                    entries
                        .flatten()
                        .any(|e| e.path().extension().and_then(|s| s.to_str()) == Some("txt"))
                })
                .unwrap_or(false);

            let initial_rules = app_state
                .adblock
                .read()
                .map(|e| e.rule_count())
                .unwrap_or(0);
            eprintln!("[kova-adblock] Engine initialized with {initial_rules} active rules");

            app.manage(app_state);
            agent_bridge::spawn_bridge_server(app.handle().clone());

            if !has_cached_filters {
                let bg_app = app.handle().clone();
                let bg_filters_dir = filters_dir.clone();
                tauri::async_runtime::spawn(async move {
                    if let Ok(lines) =
                        adblock_engine::AdblockEngine::download_filter_lists(bg_filters_dir).await
                    {
                        if let Some(state) = bg_app.try_state::<AppState>() {
                            if let Ok(mut engine) = state.adblock.write() {
                                engine.reload_from_disk();
                                eprintln!(
                                    "[kova-adblock] Background filter update finished ({lines} lines downloaded, {} active rules)",
                                    engine.rule_count()
                                );
                            }
                        }
                    }
                });
            }

            if let Some(window) = app.get_window("main") {
                window_win32::apply_sequoia_window_effects(&window, is_dark, &vibrancy_mode);
            }
            webview_manager::attach_shell_mic_permission(app.handle());

            tab_hibernator::spawn_hibernation_loop(app.handle().clone());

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
            // Viewport & Chrome Layout
            commands::sync_viewport_bounds,
            commands::set_overlay_active,
            commands::push_overlay,
            commands::pop_overlay,
            commands::clear_all_overlays,
            commands::set_chrome_layout,
            commands::take_pending_launch_urls,
            // Default Browser
            commands::check_default_browser,
            commands::set_default_browser,
            // Tabs
            commands::get_tabs,
            commands::create_tab,
            commands::close_tab,
            commands::reopen_closed_tab,
            commands::activate_tab,
            commands::navigate_tab,
            commands::reload_tab,
            commands::stop_tab,
            commands::go_back,
            commands::go_forward,
            commands::pin_tab,
            commands::mute_tab,
            commands::duplicate_tab,
            commands::reorder_tabs,
            commands::zoom_tab,
            commands::open_devtools,
            commands::find_in_page,
            commands::get_tab_history,
            // Tab Groups
            commands::get_tab_groups,
            commands::create_tab_group,
            commands::rename_tab_group,
            commands::delete_tab_group,
            commands::assign_tab_to_group,
            // Profiles
            commands::get_profiles,
            commands::create_profile,
            commands::switch_profile,
            commands::delete_profile,
            // Bookmarks & Reading List
            commands::get_bookmarks,
            commands::add_bookmark,
            commands::delete_bookmark,
            commands::get_reading_list,
            commands::add_to_reading_list,
            commands::toggle_reading_list_read,
            commands::delete_reading_list_item,
            // History & Omnibox
            commands::get_history,
            commands::get_frequently_visited,
            commands::search_omnibox,
            commands::clear_history,
            // Privacy & Adblock
            commands::get_privacy_stats,
            commands::get_adblock_status,
            commands::toggle_adblock_global,
            commands::toggle_adblock_domain,
            commands::update_filter_lists,
            // Reader Mode
            commands::toggle_reader_mode,
            commands::update_reader_style,
            // Userscripts
            commands::get_userscripts,
            commands::save_userscript,
            commands::toggle_userscript,
            commands::delete_userscript,
            // Downloads
            commands::get_downloads,
            commands::start_download,
            commands::open_download_file,
            commands::show_in_explorer,
            commands::clear_downloads,
            // Settings
            commands::get_all_settings,
            commands::set_setting,
            // Performance & Hibernation
            commands::sleep_tab,
            commands::purge_ram_now,
            commands::get_performance_stats,
            commands::set_performance_mode,
            // Deep Brave Migrator
            commands::discover_brave_profiles,
            commands::check_brave_running,
            commands::run_brave_migration,
            commands::import_brave_passwords_csv,
            commands::import_cookies_file,
            commands::get_search_engines,
            commands::get_credentials,
            commands::delete_credential,
            // Chrome Extensions Loader
            commands::list_extensions,
            commands::install_unpacked_extension,
            commands::toggle_extension,
            commands::remove_extension,
            // Antigravity & Codex Agent Bridge
            commands::get_agent_bridge_status,
            commands::update_agent_bridge_config,
            commands::auto_link_codex,
            commands::auto_link_antigravity,
            commands::test_agent_bridge_connection,
            // Kova AI ("Jarvis"), Split View & Privacy Blur
            commands::get_ai_config,
            commands::save_ai_config,
            commands::test_gemini_key,
            commands::ai_send_turn,
            commands::resolve_ai_confirmation,
            commands::organize_tabs_with_ai,
            commands::get_youtube_context,
            commands::youtube_seek_to,
            commands::open_split_view,
            commands::set_split_view_ratio,
            commands::close_split_view,
            commands::toggle_privacy_blur,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Kova Browser application");
}
