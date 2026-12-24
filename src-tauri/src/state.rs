use std::collections::{HashMap, HashSet, VecDeque};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicU64, AtomicUsize, Ordering};
use std::sync::{Arc, Mutex, RwLock};
use std::time::{Duration, Instant};

use crate::db::{spawn_db_writer, Database, DbWriteOp};
use crate::kova_shield::{resolve_shield_cache_dir, KovaShield};
use crate::models::{
    AgentBridgeStatus, ChromeLayout, DownloadItem, ExtensionItem, TabHistoryEntry, TabRecord,
    UserscriptItem, ViewportBounds, YouTubeFastPrefs,
};
use crate::window_win32;

pub type WebViewHotMeta = Arc<RwLock<(String, String, Arc<AtomicU64>)>>;

#[cfg(target_os = "windows")]
pub struct LiveDownloadOp(
    pub webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2DownloadOperation,
);

#[cfg(target_os = "windows")]
unsafe impl Send for LiveDownloadOp {}

#[cfg(target_os = "windows")]
unsafe impl Sync for LiveDownloadOp {}

pub struct AppState {
    pub db: Arc<Mutex<Database>>,
    pub db_tx: tokio::sync::mpsc::UnboundedSender<DbWriteOp>,
    pub blocked_domain_tx: tokio::sync::mpsc::UnboundedSender<(String, String)>,
    pub blocked_domain_rx: Mutex<Option<tokio::sync::mpsc::UnboundedReceiver<(String, String)>>>,
    pub app_data_dir: PathBuf,
    pub shield: Arc<RwLock<Arc<KovaShield>>>,
    pub global_blocked: Arc<AtomicU64>,
    pub tab_blocked: Arc<RwLock<HashMap<String, Arc<AtomicU64>>>>,
    pub tab_blocked_domains: Arc<Mutex<HashMap<String, VecDeque<String>>>>,
    pub tabs: Arc<Mutex<HashMap<String, TabRecord>>>,
    pub tab_webview_labels: Arc<Mutex<HashMap<String, String>>>,
    pub webview_label_to_tab: Arc<Mutex<HashMap<String, String>>>,
    pub webview_hot_meta: Arc<RwLock<HashMap<String, WebViewHotMeta>>>,
    pub webview_bounds_cache: Arc<Mutex<HashMap<String, (f64, f64, f64, f64)>>>,
    pub webview_visibility_cache: Arc<Mutex<HashMap<String, bool>>>,
    pub prewarmed_labels: Arc<Mutex<VecDeque<String>>>,
    pub prewarming_in_flight: Arc<AtomicUsize>,
    pub webview_tokens: Arc<Mutex<HashMap<String, Vec<i64>>>>,
    pub cached_userscripts: Arc<RwLock<Vec<UserscriptItem>>>,
    pub cached_extensions: Arc<RwLock<Vec<ExtensionItem>>>,
    pub last_shield_emit: Arc<Mutex<Instant>>,
    pub last_requested_url: Arc<Mutex<HashMap<String, String>>>,
    pub tab_history: Arc<Mutex<HashMap<String, (Vec<TabHistoryEntry>, usize)>>>,
    pub tab_last_active: Arc<Mutex<HashMap<String, Instant>>>,
    pub nav_perf: Arc<Mutex<HashMap<String, (Instant, String, &'static str)>>>,
    pub closed_tabs: Arc<Mutex<Vec<TabRecord>>>,
    pub active_tab_id: Arc<Mutex<Option<String>>>,
    pub active_workspace_id: Arc<Mutex<String>>,
    pub overlay_visible: Arc<AtomicBool>,
    pub viewport: Arc<Mutex<ViewportBounds>>,
    pub viewport_visible: Arc<Mutex<bool>>,
    pub chrome_layout: Arc<Mutex<ChromeLayout>>,
    pub html_fullscreen: Arc<Mutex<bool>>,
    pub pending_ai_prompts: Arc<Mutex<HashMap<String, String>>>,
    pub popup_menu_data: Arc<Mutex<Option<serde_json::Value>>>,
    pub split_view: Arc<Mutex<Option<(String, String, f64)>>>,
    pub privacy_blur: Arc<Mutex<bool>>,
    pub performance_mode: Arc<Mutex<String>>,
    pub hibernation_minutes: Arc<Mutex<u64>>,
    pub yt_prefs: Arc<Mutex<YouTubeFastPrefs>>,
    pub search_skin_enabled: Arc<AtomicBool>,
    pub kova_finish: Arc<Mutex<String>>,
    pub suspend_in_flight: Arc<Mutex<HashSet<String>>>,
    pub pending_launch_urls: Arc<Mutex<Vec<String>>>,
    pub active_downloads: Arc<Mutex<HashMap<String, DownloadItem>>>,
    #[cfg(target_os = "windows")]
    pub live_download_ops: Arc<Mutex<HashMap<String, LiveDownloadOp>>>,
    pub agent_bridge_token: Arc<Mutex<String>>,
    pub agent_bridge_status: Arc<Mutex<AgentBridgeStatus>>,
}

impl AppState {
    pub fn new(app_data_dir: PathBuf) -> Result<Self, String> {
        let db_path = app_data_dir.join("kova.db");
        let db = Database::open(&db_path)?;
        // Any downloads left in_progress from a previous process exit no longer have live COM ops
        let _ = db.mark_stale_downloads_interrupted();
        // Migrate legacy non-search engines (youtube / github) to Kova Search
        if let Ok(Some(cur_engine)) = db.get_setting("searchEngine") {
            if matches!(cur_engine.as_str(), "youtube" | "github") {
                let _ = db.set_setting("searchEngine", "google");
            }
        }

        let shield_enabled = db
            .get_setting("shieldEnabled")?
            .map(|v| v != "false")
            .unwrap_or(true);
        let whitelist = db.get_shield_whitelist()?;
        let custom_rules = db.get_shield_custom_rules()?;
        let shield_cache = resolve_shield_cache_dir(&app_data_dir);
        let shield = Arc::new(KovaShield::build(
            &shield_cache,
            shield_enabled,
            whitelist,
            custom_rules,
        ));

        let saved_global_blocked = db
            .get_setting("totalBlocked")?
            .and_then(|s| s.parse::<u64>().ok())
            .unwrap_or(0);

        let saved_perf = db.get_setting("performanceMode")?;
        let performance_mode = match saved_perf {
            Some(m) if !m.is_empty() => m,
            _ => {
                let ram = window_win32::total_system_ram_mb();
                let auto = if ram <= 4096 {
                    "ultra_low_ram".to_string()
                } else {
                    "balanced".to_string()
                };
                let _ = db.set_setting("performanceMode", &auto);
                auto
            }
        };

        let hibernation_minutes = db
            .get_setting("tabSleepMinutes")?
            .or_else(|| db.get_setting("hibernationMinutes").ok().flatten())
            .and_then(|s| s.parse::<u64>().ok())
            .unwrap_or(5);

        let yt_prefs: YouTubeFastPrefs = db
            .get_setting("ytPrefs")?
            .and_then(|raw| serde_json::from_str(&raw).ok())
            .unwrap_or_default();

        let search_skin_enabled = db
            .get_setting("kovaSearchSkinEnabled")?
            .map(|v| v != "false")
            .unwrap_or(true);

        let migrated_v206 = db
            .get_setting("kova_accent_migrated_v206")?
            .map(|v| v == "1")
            .unwrap_or(false);
        if !migrated_v206 {
            let stored_finish = db.get_setting("kovaFinish")?;
            if !matches!(stored_finish.as_deref(), Some("sky" | "titanium" | "sage")) {
                let _ = db.set_setting("kovaFinish", "sky");
            }
            let _ = db.set_setting("kova_accent_migrated_v206", "1");
        }

        let kova_finish = db
            .get_setting("kovaFinish")?
            .filter(|v| matches!(v.as_str(), "sky" | "titanium" | "sage"))
            .unwrap_or_else(|| "sky".to_string());

        let layout_mode = db
            .get_setting("layoutMode")?
            .unwrap_or_else(|| "separate".to_string());

        let bookmarks_bar_visible = db
            .get_setting("bookmarksBarVisible")?
            .map(|v| v == "true")
            .unwrap_or(false);

        let active_ws = db
            .get_workspaces()?
            .into_iter()
            .find(|w| w.is_default)
            .map(|w| w.id)
            .unwrap_or_else(|| "main".to_string());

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

        let mut initial_tabs = HashMap::new();
        let mut initial_last_req = HashMap::new();
        let mut last_active = HashMap::new();
        let mut tab_counters = HashMap::new();
        let now = Instant::now();
        let mut loaded_tabs = db.get_all_tabs()?;
        if !loaded_tabs.iter().any(|t| t.workspace_id == active_ws) {
            let seed_tab = TabRecord {
                id: uuid::Uuid::new_v4().to_string(),
                workspace_id: active_ws.clone(),
                group_id: None,
                url: "kova://start".to_string(),
                title: "Start Page".to_string(),
                favicon: None,
                is_pinned: false,
                is_private: false,
                is_muted: false,
                is_loading: false,
                can_go_back: false,
                can_go_forward: false,
                is_secure: true,
                theme_color: None,
                zoom_level: 1.0,
                position: 0,
                last_accessed: chrono::Utc::now().timestamp(),
                is_sleeping: false,
                is_playing_audio: false,
                blocked_count: 0,
            };
            let _ = db.upsert_tab(&seed_tab);
            loaded_tabs.push(seed_tab);
        }
        let initial_active_tab_id = loaded_tabs
            .iter()
            .filter(|t| t.workspace_id == active_ws)
            .min_by_key(|t| t.position)
            .map(|t| t.id.clone())
            .or_else(|| loaded_tabs.first().map(|t| t.id.clone()));
        for tab in loaded_tabs {
            if tab.url.starts_with("http://") || tab.url.starts_with("https://") {
                initial_last_req.insert(tab.id.clone(), tab.url.clone());
            }
            tab_counters.insert(tab.id.clone(), Arc::new(AtomicU64::new(0)));
            last_active.insert(tab.id.clone(), now);
            initial_tabs.insert(tab.id.clone(), tab);
        }

        let initial_userscripts = db.get_userscripts().unwrap_or_default();
        let initial_extensions = db.get_extensions().unwrap_or_default();
        let db_tx = spawn_db_writer(db_path);
        let (blocked_domain_tx, blocked_domain_rx) =
            tokio::sync::mpsc::unbounded_channel::<(String, String)>();

        Ok(Self {
            db: Arc::new(Mutex::new(db)),
            db_tx,
            blocked_domain_tx,
            blocked_domain_rx: Mutex::new(Some(blocked_domain_rx)),
            app_data_dir,
            shield: Arc::new(RwLock::new(shield)),
            global_blocked: Arc::new(AtomicU64::new(saved_global_blocked)),
            tab_blocked: Arc::new(RwLock::new(tab_counters)),
            tab_blocked_domains: Arc::new(Mutex::new(HashMap::new())),
            tabs: Arc::new(Mutex::new(initial_tabs)),
            tab_webview_labels: Arc::new(Mutex::new(HashMap::new())),
            webview_label_to_tab: Arc::new(Mutex::new(HashMap::new())),
            webview_hot_meta: Arc::new(RwLock::new(HashMap::new())),
            webview_bounds_cache: Arc::new(Mutex::new(HashMap::new())),
            webview_visibility_cache: Arc::new(Mutex::new(HashMap::new())),
            prewarmed_labels: Arc::new(Mutex::new(VecDeque::with_capacity(2))),
            prewarming_in_flight: Arc::new(AtomicUsize::new(0)),
            webview_tokens: Arc::new(Mutex::new(HashMap::new())),
            cached_userscripts: Arc::new(RwLock::new(initial_userscripts)),
            cached_extensions: Arc::new(RwLock::new(initial_extensions)),
            last_shield_emit: Arc::new(Mutex::new(Instant::now() - Duration::from_secs(10))),
            last_requested_url: Arc::new(Mutex::new(initial_last_req)),
            tab_history: Arc::new(Mutex::new(HashMap::new())),
            tab_last_active: Arc::new(Mutex::new(last_active)),
            nav_perf: Arc::new(Mutex::new(HashMap::new())),
            closed_tabs: Arc::new(Mutex::new(Vec::new())),
            active_tab_id: Arc::new(Mutex::new(initial_active_tab_id)),
            active_workspace_id: Arc::new(Mutex::new(active_ws)),
            overlay_visible: Arc::new(AtomicBool::new(false)),
            viewport: Arc::new(Mutex::new(ViewportBounds::default())),
            viewport_visible: Arc::new(Mutex::new(true)),
            chrome_layout: Arc::new(Mutex::new(ChromeLayout {
                layout_mode,
                sidebar_collapsed: false,
                bookmarks_bar_visible,
                find_bar_open: false,
                split_view_open: false,
            })),
            html_fullscreen: Arc::new(Mutex::new(false)),
            pending_ai_prompts: Arc::new(Mutex::new(HashMap::new())),
            popup_menu_data: Arc::new(Mutex::new(None)),
            split_view: Arc::new(Mutex::new(None)),
            privacy_blur: Arc::new(Mutex::new(false)),
            performance_mode: Arc::new(Mutex::new(performance_mode)),
            hibernation_minutes: Arc::new(Mutex::new(hibernation_minutes)),
            yt_prefs: Arc::new(Mutex::new(yt_prefs)),
            search_skin_enabled: Arc::new(AtomicBool::new(search_skin_enabled)),
            kova_finish: Arc::new(Mutex::new(kova_finish)),
            suspend_in_flight: Arc::new(Mutex::new(HashSet::new())),
            pending_launch_urls: Arc::new(Mutex::new(Vec::new())),
            active_downloads: Arc::new(Mutex::new(HashMap::new())),
            #[cfg(target_os = "windows")]
            live_download_ops: Arc::new(Mutex::new(HashMap::new())),
            agent_bridge_token: Arc::new(Mutex::new(String::new())),
            agent_bridge_status: Arc::new(Mutex::new(initial_bridge_status)),
        })
    }

    #[inline]
    pub fn enqueue_db_write(&self, op: DbWriteOp) {
        let _ = self.db_tx.send(op);
    }

    pub fn flush_db_writes(&self) {
        let total = self.global_blocked.load(Ordering::Relaxed);
        self.enqueue_db_write(DbWriteOp::SetSetting {
            key: "totalBlocked".to_string(),
            value: total.to_string(),
        });
        let (tx, rx) = tokio::sync::oneshot::channel();
        if self.db_tx.send(DbWriteOp::Flush(tx)).is_ok() {
            let _ = rx.blocking_recv();
        }
    }

    pub fn refresh_scripts_and_extensions_cache(&self) {
        if let Ok(db) = self.db.lock() {
            if let Ok(scripts) = db.get_userscripts() {
                if let Ok(mut g) = self.cached_userscripts.write() {
                    *g = scripts;
                }
            }
            if let Ok(exts) = db.get_extensions() {
                if let Ok(mut g) = self.cached_extensions.write() {
                    *g = exts;
                }
            }
        }
    }

    pub fn is_overlay_active(&self) -> bool {
        self.overlay_visible.load(Ordering::Acquire)
    }

    pub fn set_overlay_active(&self, active: bool) {
        self.overlay_visible.store(active, Ordering::Release);
    }

    pub fn min_chrome_height(&self) -> f64 {
        if self.html_fullscreen.lock().map(|g| *g).unwrap_or(false) {
            return 0.0;
        }
        let layout = self.chrome_layout.lock().ok();
        let (mode, bm_open, find_open, split_open) = match layout {
            Some(ref l) => (
                l.layout_mode.as_str(),
                l.bookmarks_bar_visible,
                l.find_bar_open,
                l.split_view_open,
            ),
            None => ("separate", false, false, false),
        };
        let base = match mode {
            "compact" | "vertical" => 38.0,
            _ => 78.0,
        };
        let bm_h = if bm_open { 30.0 } else { 0.0 };
        let find_h = if find_open { 36.0 } else { 0.0 };
        let split_h = if split_open { 28.0 } else { 0.0 };
        base + bm_h + find_h + split_h
    }

    pub fn tab_counter(&self, tab_id: &str) -> Arc<AtomicU64> {
        if let Ok(map) = self.tab_blocked.read() {
            if let Some(c) = map.get(tab_id) {
                return c.clone();
            }
        }
        if let Ok(mut map) = self.tab_blocked.write() {
            return map
                .entry(tab_id.to_string())
                .or_insert_with(|| Arc::new(AtomicU64::new(0)))
                .clone();
        }
        Arc::new(AtomicU64::new(0))
    }

    pub fn record_blocked_domain(&self, tab_id: &str, domain: &str) {
        if let Ok(mut map) = self.tab_blocked_domains.lock() {
            let ring = map
                .entry(tab_id.to_string())
                .or_insert_with(|| VecDeque::with_capacity(50));
            if let Some(pos) = ring.iter().position(|d| d == domain) {
                ring.remove(pos);
            }
            if ring.len() >= 50 {
                ring.pop_back();
            }
            ring.push_front(domain.to_string());
        }
    }

    pub fn get_tab_recent_domains(&self, tab_id: &str) -> Vec<String> {
        self.tab_blocked_domains
            .lock()
            .ok()
            .and_then(|map| map.get(tab_id).map(|ring| ring.iter().cloned().collect()))
            .unwrap_or_default()
    }

    pub fn rebuild_shield(&self) -> Result<usize, String> {
        let (enabled, whitelist, custom_rules) = {
            let db = self.db.lock().map_err(|e| e.to_string())?;
            let en = db
                .get_setting("shieldEnabled")?
                .map(|v| v != "false")
                .unwrap_or(true);
            let wl = db.get_shield_whitelist()?;
            let custom = db.get_shield_custom_rules()?;
            (en, wl, custom)
        };
        let next = Arc::new(KovaShield::build(
            &resolve_shield_cache_dir(&self.app_data_dir),
            enabled,
            whitelist,
            custom_rules,
        ));
        let count = next.rule_count();
        if let Ok(mut guard) = self.shield.write() {
            *guard = next;
        }
        Ok(count)
    }
}
