use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Profile {
    pub id: String,
    pub name: String,
    pub color: String,
    pub icon: String,
    pub is_default: bool,
    pub created_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TabGroup {
    pub id: String,
    pub profile_id: String,
    pub name: String,
    pub color: String,
    pub position: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TabRecord {
    pub id: String,
    pub group_id: Option<String>,
    pub profile_id: String,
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
    pub scroll_y: f64,
    pub is_playing_audio: bool,
    pub blocked_count: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HistoryItem {
    pub id: i64,
    pub profile_id: String,
    pub url: String,
    pub title: String,
    pub favicon: Option<String>,
    pub visit_count: i64,
    pub last_visited: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BookmarkItem {
    pub id: String,
    pub parent_id: Option<String>,
    pub title: String,
    pub url: Option<String>,
    pub favicon: Option<String>,
    pub is_folder: bool,
    pub position: i64,
    pub created_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReadingListItem {
    pub id: String,
    pub url: String,
    pub title: String,
    pub excerpt: Option<String>,
    pub favicon: Option<String>,
    pub is_read: bool,
    pub saved_at: i64,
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
pub struct PrivacyStat {
    pub domain: String,
    pub blocked_count: i64,
    pub last_blocked_at: i64,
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
            y: 84.0,
            width: 1280.0,
            height: 736.0,
        }
    }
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
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TabSleepPayload {
    pub tab_id: String,
    pub is_sleeping: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChromeLayout {
    pub tab_layout: String,
    pub sidebar_open: bool,
    pub find_bar_open: bool,
    #[serde(default)]
    pub ai_panel_open: bool,
}

impl Default for ChromeLayout {
    fn default() -> Self {
        Self {
            tab_layout: "separate".to_string(),
            sidebar_open: false,
            find_bar_open: false,
            ai_panel_open: false,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PerformanceStats {
    pub ram_mb: f64,
    pub total_system_ram_mb: u64,
    pub active_webviews: usize,
    pub sleeping_tabs: usize,
    pub total_tabs: usize,
    pub total_blocked: i64,
    pub performance_mode: String,
    pub windows_build: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchEngineItem {
    pub keyword: String,
    pub name: String,
    pub url_template: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CredentialItem {
    pub id: String,
    pub name: String,
    pub url: String,
    pub username: String,
    pub note: Option<String>,
    pub created_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BraveProfileInfo {
    pub channel: String,
    pub user_data_dir: String,
    pub profile_dir_name: String,
    pub display_name: String,
    pub bookmark_count: usize,
    pub history_size_kb: u64,
    pub has_sessions: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BraveDiscoveryResult {
    pub brave_running: bool,
    pub profiles: Vec<BraveProfileInfo>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BraveMigrationOptions {
    pub user_data_dir: String,
    pub profile_dir_names: Vec<String>,
    pub import_bookmarks: bool,
    pub import_history: bool,
    pub import_favicons: bool,
    pub import_sessions: bool,
    pub import_web_data: bool,
    pub import_preferences: bool,
    pub copy_site_data: bool,
    pub scan_extensions: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BraveImportProgress {
    pub step: String,
    pub percent: u8,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BraveExtensionInfo {
    pub id: String,
    pub name: String,
    pub version: String,
    pub category: String,
    pub suggested_userscript_name: Option<String>,
    pub suggested_match: Option<String>,
    pub suggested_code: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BraveMigrationReport {
    pub profiles_migrated: usize,
    pub bookmarks_imported: usize,
    pub history_imported: usize,
    pub favicons_imported: usize,
    pub tabs_imported: usize,
    pub tab_groups_imported: usize,
    pub search_engines_imported: usize,
    pub autofill_imported: usize,
    pub zooms_imported: usize,
    pub site_data_copied: bool,
    pub extensions: Vec<BraveExtensionInfo>,
    pub warnings: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PasswordCsvImportResult {
    pub imported_count: usize,
    pub deleted_source_file: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CookieImportResult {
    pub imported_count: usize,
    pub skipped_count: usize,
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
pub struct ReaderStyle {
    pub theme: String,
    pub font_family: String,
    pub font_size: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AdblockStatus {
    pub global_enabled: bool,
    pub whitelisted_domains: Vec<String>,
    pub total_blocked: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TabHistoryEntry {
    pub url: String,
    pub title: String,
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
pub struct AiConfig {
    pub has_api_key: bool,
    pub api_key_hint: String,
    pub model: String,
    pub wake_word: String,
    pub tts_enabled: bool,
    pub tts_speed: f64,
    pub tts_voice: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiChatMessage {
    pub role: String,
    pub text: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiTurnRequest {
    pub text: Option<String>,
    pub audio_base64: Option<String>,
    pub audio_mime: Option<String>,
    pub history: Vec<AiChatMessage>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiTurnResponse {
    pub reply: String,
    pub transcript: Option<String>,
    pub tools_used: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiConfirmationPayload {
    pub action_id: String,
    pub summary: String,
    pub site_host: String,
    pub element_label: String,
    pub risk_reason: String,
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
pub struct SelectionActionPayload {
    pub tab_id: String,
    pub action: String,
    pub text: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct YouTubeContext {
    pub is_youtube: bool,
    pub title: String,
    pub channel: String,
    pub current_time_sec: u64,
    pub duration_sec: u64,
    pub chapters: Vec<(String, u64)>,
    pub transcript_excerpt: String,
}
