use std::collections::{HashMap, HashSet};
use std::path::PathBuf;
use std::sync::{Arc, Mutex, RwLock};
use std::time::Instant;

use crate::adblock_engine::AdblockEngine;
use crate::database::Database;
use crate::models::{
    AgentBridgeStatus, ChromeLayout, DownloadItem, TabHistoryEntry, TabRecord, ViewportBounds,
};
use crate::window_win32;

pub struct AppState {
    pub db: Arc<Mutex<Database>>,
    pub tabs: Arc<Mutex<HashMap<String, TabRecord>>>,
    pub last_requested_url: Arc<Mutex<HashMap<String, String>>>,
    pub active_tab_id: Arc<Mutex<Option<String>>>,
    pub active_profile_id: Arc<Mutex<String>>,
    pub viewport: Arc<Mutex<ViewportBounds>>,
    pub viewport_visible: Arc<Mutex<bool>>,
    pub active_overlays: Arc<Mutex<HashSet<String>>>,
    pub pending_launch_urls: Arc<Mutex<Vec<String>>>,
    pub chrome_layout: Arc<Mutex<ChromeLayout>>,
    pub closed_tabs: Arc<Mutex<Vec<TabRecord>>>,
    pub app_data_dir: PathBuf,
    pub adblock: Arc<RwLock<AdblockEngine>>,
    pub active_downloads: Arc<Mutex<HashMap<String, DownloadItem>>>,
    pub tab_history: Arc<Mutex<HashMap<String, (Vec<TabHistoryEntry>, usize)>>>,
    pub performance_mode: Arc<Mutex<String>>,
    pub tab_last_active: Arc<Mutex<HashMap<String, Instant>>>,
    pub agent_bridge_token: Arc<Mutex<String>>,
    pub agent_bridge_status: Arc<Mutex<AgentBridgeStatus>>,
    pub split_view: Arc<Mutex<Option<(String, String, f64)>>>,
    pub privacy_blur_enabled: Arc<Mutex<bool>>,
    pub html_fullscreen: Arc<Mutex<bool>>,
    pub pending_ai_confirmations: Arc<Mutex<HashMap<String, tokio::sync::oneshot::Sender<bool>>>>,
}

impl AppState {
    pub fn new(app_data_dir: PathBuf) -> Result<Self, String> {
        let db_path = app_data_dir.join("kova.db");
        let db = Database::open(&db_path)?;

        let default_profile_id = db
            .get_profiles()?
            .into_iter()
            .find(|p| p.is_default)
            .map(|p| p.id)
            .unwrap_or_else(|| "default".to_string());

        let adblock_enabled = db
            .get_setting("adblockEnabled")?
            .map(|v| v != "false")
            .unwrap_or(true);

        let whitelisted: HashSet<String> = db
            .get_setting("adblockWhitelistedDomains")?
            .and_then(|raw| serde_json::from_str::<Vec<String>>(&raw).ok())
            .unwrap_or_default()
            .into_iter()
            .collect();

        let saved_perf = db.get_setting("performanceMode")?;
        let performance_mode = match saved_perf {
            Some(mode) if !mode.is_empty() => mode,
            _ => {
                let ram = window_win32::total_system_ram_mb();
                let auto_mode = if ram <= 4096 {
                    "ultra_low_ram".to_string()
                } else {
                    "balanced".to_string()
                };
                let _ = db.set_setting("performanceMode", &auto_mode);
                auto_mode
            }
        };

        let tab_layout = db
            .get_setting("tabLayout")?
            .unwrap_or_else(|| "separate".to_string());

        let bridge_enabled = db
            .get_setting("agent_bridge_enabled")?
            .map(|v| v != "false")
            .unwrap_or(true);
        let cdp_port = db
            .get_setting("cdp_port")?
            .and_then(|s| s.parse::<u16>().ok())
            .filter(|&p| p >= 1024)
            .unwrap_or(9222);
        let mcp_port = db
            .get_setting("mcp_port")?
            .and_then(|s| s.parse::<u16>().ok())
            .filter(|&p| p >= 1024)
            .unwrap_or(9333);

        let initial_bridge_status = AgentBridgeStatus {
            enabled: bridge_enabled,
            running: false,
            cdp_port,
            mcp_port,
            cdp_url: format!("http://127.0.0.1:{cdp_port}"),
            mcp_url: format!("http://127.0.0.1:{mcp_port}"),
            token_preview: String::new(),
            bridge_file_path: String::new(),
            mcp_json_snippet: String::new(),
            error: None,
        };

        let adblock = AdblockEngine::new(app_data_dir.join("filters"), adblock_enabled, whitelisted);

        let mut initial_tabs = HashMap::new();
        let mut initial_last_requested = HashMap::new();
        let mut last_active = HashMap::new();
        let now = Instant::now();
        for mut tab in db.get_tabs(&default_profile_id)? {
            // Persisted external tabs start sleeping so startup takes 0 extra WebView2 RAM
            if tab.url != "sequoia://start" {
                tab.is_sleeping = true;
            }
            if tab.url.starts_with("http://") || tab.url.starts_with("https://") {
                initial_last_requested.insert(tab.id.clone(), tab.url.clone());
            }
            last_active.insert(tab.id.clone(), now);
            initial_tabs.insert(tab.id.clone(), tab);
        }

        Ok(Self {
            db: Arc::new(Mutex::new(db)),
            tabs: Arc::new(Mutex::new(initial_tabs)),
            last_requested_url: Arc::new(Mutex::new(initial_last_requested)),
            active_tab_id: Arc::new(Mutex::new(None)),
            active_profile_id: Arc::new(Mutex::new(default_profile_id)),
            viewport: Arc::new(Mutex::new(ViewportBounds::default())),
            viewport_visible: Arc::new(Mutex::new(true)),
            active_overlays: Arc::new(Mutex::new(HashSet::new())),
            pending_launch_urls: Arc::new(Mutex::new(Vec::new())),
            chrome_layout: Arc::new(Mutex::new(ChromeLayout {
                tab_layout,
                sidebar_open: false,
                find_bar_open: false,
                ai_panel_open: false,
            })),
            closed_tabs: Arc::new(Mutex::new(Vec::new())),
            app_data_dir,
            adblock: Arc::new(RwLock::new(adblock)),
            active_downloads: Arc::new(Mutex::new(HashMap::new())),
            tab_history: Arc::new(Mutex::new(HashMap::new())),
            performance_mode: Arc::new(Mutex::new(performance_mode)),
            tab_last_active: Arc::new(Mutex::new(last_active)),
            agent_bridge_token: Arc::new(Mutex::new(String::new())),
            agent_bridge_status: Arc::new(Mutex::new(initial_bridge_status)),
            split_view: Arc::new(Mutex::new(None)),
            privacy_blur_enabled: Arc::new(Mutex::new(false)),
            html_fullscreen: Arc::new(Mutex::new(false)),
            pending_ai_confirmations: Arc::new(Mutex::new(HashMap::new())),
        })
    }

    pub fn is_overlay_active(&self) -> bool {
        self.active_overlays
            .lock()
            .map(|g| !g.is_empty())
            .unwrap_or(false)
    }

    pub fn min_chrome_height(&self) -> f64 {
        if self.html_fullscreen.lock().map(|g| *g).unwrap_or(false) {
            return 0.0;
        }
        let layout = self.chrome_layout.lock().ok();
        let (tab_layout, find_open) = match layout {
            Some(ref l) => (l.tab_layout.as_str(), l.find_bar_open),
            None => ("separate", false),
        };
        let split_open = self.split_view.lock().map(|g| g.is_some()).unwrap_or(false);
        let base = if tab_layout == "compact" { 52.0 } else { 84.0 };
        let find_h = if find_open { 36.0 } else { 0.0 };
        let split_h = if split_open { 26.0 } else { 0.0 };
        base + find_h + split_h
    }
}
