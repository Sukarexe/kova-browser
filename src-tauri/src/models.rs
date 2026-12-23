use serde::{Deserialize, Serialize};
use std::collections::HashMap;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Workspace {
    pub id: String,
    pub name: String,
    pub icon: String,
    pub color: String,
    pub is_default: bool,
    pub position: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TabRecord {
    pub id: String,
    pub workspace_id: String,
    pub group_id: Option<String>,
    pub url: String,
    pub title: String,
    pub favicon: Option<String>,
    pub is_pinned: bool,
    pub is_private: bool,
    pub is_muted: bool,
    pub is_loading: bool,
    pub can_go_back: bool,
    pub can_go_forward: bool,
    pub is_secure: bool,
    pub theme_color: Option<String>,
    pub zoom_level: f64,
    pub position: i64,
    pub last_accessed: i64,
    pub is_sleeping: bool,
    pub is_playing_audio: bool,
    pub blocked_count: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TabUpdatedPayload {
    pub tab_id: String,
    pub url: String,
    pub title: String,
    pub favicon: Option<String>,
    pub is_loading: bool,
    pub can_go_back: bool,
    pub can_go_forward: bool,
    pub is_secure: bool,
    pub theme_color: Option<String>,
    pub is_sleeping: bool,
    pub is_playing_audio: bool,
    pub blocked_count: u64,
    pub zoom_level: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TabSleepPayload {
    pub tab_id: String,
    pub is_sleeping: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TabGroup {
    pub id: String,
    pub workspace_id: String,
    pub name: String,
    pub color: String,
    pub collapsed: bool,
    pub position: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BookmarkItem {
    pub id: String,
    pub parent_id: Option<String>,
    pub workspace_id: Option<String>,
    pub title: String,
    pub url: Option<String>,
    pub favicon: Option<String>,
    pub is_folder: bool,
    pub position: i64,
    pub created_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HistoryItem {
    pub id: String,
    pub url: String,
    pub title: String,
    pub favicon: Option<String>,
    pub visit_count: i64,
    pub last_visited: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DownloadItem {
    pub id: String,
    pub url: String,
    pub filename: String,
    pub filepath: String,
    pub total_bytes: i64,
    pub received_bytes: i64,
    pub status: String,
    pub started_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UserscriptItem {
    pub id: String,
    pub name: String,
    pub match_pattern: String,
    pub code: String,
    pub enabled: bool,
    pub created_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExtensionItem {
    pub id: String,
    pub name: String,
    pub version: String,
    pub description: String,
    pub path: String,
    pub enabled: bool,
    pub webview_ext_id: Option<String>,
    pub has_content_scripts: bool,
    pub installed_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ShieldStatus {
    pub global_enabled: bool,
    pub rule_count: usize,
    pub total_blocked: u64,
    pub estimated_bytes_saved: u64,
    pub whitelisted_domains: Vec<String>,
    pub custom_rules: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ShieldTabReport {
    pub tab_id: String,
    pub blocked_count: u64,
    pub recent_domains: Vec<String>,
    pub site_whitelisted: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ShieldStatsTick {
    pub global_blocked: u64,
    pub tab_counts: HashMap<String, u64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PerformanceStats {
    pub ram_mb: f64,
    pub total_system_ram_mb: u64,
    pub active_webviews: usize,
    pub sleeping_tabs: usize,
    pub total_tabs: usize,
    pub total_blocked: u64,
    pub performance_mode: String,
    pub windows_build: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DefaultBrowserStatus {
    pub is_default: bool,
    pub exe_path: String,
    pub is_debug_build: bool,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentBridgeStatus {
    pub enabled: bool,
    pub running: bool,
    pub cdp_port: u16,
    pub mcp_port: u16,
    pub cdp_url: String,
    pub mcp_url: String,
    pub token_preview: String,
    pub bridge_file_path: String,
    pub mcp_json_snippet: String,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentBridgeTestResult {
    pub cdp_ok: bool,
    pub cdp_browser: Option<String>,
    pub mcp_ok: bool,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PageContextMenuPayload {
    pub tab_id: String,
    pub x: f64,
    pub y: f64,
    pub kind: String,
    pub is_editable: bool,
    pub link_uri: Option<String>,
    pub source_uri: Option<String>,
    pub selection_text: Option<String>,
    pub page_uri: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SplitViewState {
    pub left_tab_id: String,
    pub right_tab_id: String,
    pub ratio: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChromeLayout {
    pub layout_mode: String,
    pub sidebar_collapsed: bool,
    pub bookmarks_bar_visible: bool,
    pub find_bar_open: bool,
    pub split_view_open: bool,
}

impl Default for ChromeLayout {
    fn default() -> Self {
        Self {
            layout_mode: "separate".to_string(),
            sidebar_collapsed: false,
            bookmarks_bar_visible: false,
            find_bar_open: false,
            split_view_open: false,
        }
    }
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ViewportBounds {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

impl Default for ViewportBounds {
    fn default() -> Self {
        Self {
            x: 0.0,
            y: 72.0,
            width: 1280.0,
            height: 748.0,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FindInPageResult {
    pub tab_id: String,
    pub query: String,
    pub active_match: usize,
    pub total_matches: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OmniboxSuggestion {
    pub kind: String,
    pub title: String,
    pub url: String,
    pub favicon: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScreenshotResult {
    pub path: String,
    pub data_url: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct QuickNote {
    pub id: String,
    pub title: String,
    pub content: String,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TabHistoryEntry {
    pub url: String,
    pub title: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchEngineItem {
    pub id: String,
    pub keyword: String,
    pub name: String,
    pub url_template: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct YouTubeFastPrefs {
    pub enabled: bool,
    pub prefer_fast_codec: bool,
    pub disable_hover_previews: bool,
    pub disable_ambient_mode: bool,
    pub auto_skip_ads: bool,
    pub hover_prefetch: bool,
}

impl Default for YouTubeFastPrefs {
    fn default() -> Self {
        Self {
            enabled: true,
            prefer_fast_codec: true,
            disable_hover_previews: true,
            disable_ambient_mode: true,
            auto_skip_ads: true,
            hover_prefetch: true,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchSkinPrefs {
    pub enabled: bool,
    pub finish: String,
    pub accent: String,
    pub accent_ink: String,
}

impl SearchSkinPrefs {
    pub fn from_finish(enabled: bool, finish: &str) -> Self {
        let (norm, accent, ink) = match finish {
            "titanium" => ("titanium", "#d4d8e1", "#0f1013"),
            "sage" => ("sage", "#5fa37d", "#0c1610"),
            _ => ("sky", "#38bdf8", "#08131a"),
        };
        Self {
            enabled,
            finish: norm.to_string(),
            accent: accent.to_string(),
            accent_ink: ink.to_string(),
        }
    }
}
