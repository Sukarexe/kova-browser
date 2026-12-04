export interface Profile {
  id: string;
  name: string;
  color: string;
  icon: string;
  isDefault: boolean;
  createdAt: number;
}

export interface TabGroup {
  id: string;
  profileId: string;
  name: string;
  color: string;
  position: number;
}

export interface TabRecord {
  id: string;
  groupId: string | null;
  profileId: string;
  url: string;
  title: string;
  favicon: string | null;
  isPinned: boolean;
  isPrivate: boolean;
  isMuted: boolean;
  isLoading: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
  isSecure: boolean;
  themeColor: string | null;
  zoomLevel: number;
  position: number;
  lastAccessed: number;
  isSleeping: boolean;
  scrollY: number;
  isPlayingAudio: boolean;
  blockedCount: number;
}

export interface HistoryItem {
  id: number;
  profileId: string;
  url: string;
  title: string;
  favicon: string | null;
  visitCount: number;
  lastVisited: number;
}

export interface BookmarkItem {
  id: string;
  parentId: string | null;
  title: string;
  url: string | null;
  favicon: string | null;
  isFolder: boolean;
  position: number;
  createdAt: number;
}

export interface ReadingListItem {
  id: string;
  url: string;
  title: string;
  excerpt: string | null;
  favicon: string | null;
  isRead: boolean;
  savedAt: number;
}

export interface DownloadItem {
  id: string;
  url: string;
  filename: string;
  filepath: string;
  totalBytes: number;
  receivedBytes: number;
  status: string;
  startedAt: number;
}

export interface UserscriptItem {
  id: string;
  name: string;
  matchPattern: string;
  code: string;
  enabled: boolean;
  createdAt: number;
}

export interface ExtensionItem {
  id: string;
  name: string;
  version: string;
  description: string;
  path: string;
  enabled: boolean;
  webviewExtId: string | null;
  hasContentScripts: boolean;
  installedAt: number;
}

export interface PrivacyStat {
  domain: string;
  blockedCount: number;
  lastBlockedAt: number;
}

export interface ViewportBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface TabUpdatedPayload {
  tabId: string;
  url: string;
  title: string;
  favicon: string | null;
  isLoading: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
  isSecure: boolean;
  themeColor: string | null;
  isSleeping: boolean;
  isPlayingAudio: boolean;
  blockedCount: number;
}

export interface TabSleepPayload {
  tabId: string;
  isSleeping: boolean;
}

export interface PerformanceStats {
  ramMb: number;
  totalSystemRamMb: number;
  activeWebviews: number;
  sleepingTabs: number;
  totalTabs: number;
  totalBlocked: number;
  performanceMode: string;
  windowsBuild: number;
}

export interface SearchEngineItem {
  keyword: string;
  name: string;
  urlTemplate: string;
}

export interface CredentialItem {
  id: string;
  name: string;
  url: string;
  username: string;
  note: string | null;
  createdAt: number;
}

export interface BraveProfileInfo {
  channel: string;
  userDataDir: string;
  profileDirName: string;
  displayName: string;
  bookmarkCount: number;
  historySizeKb: number;
  hasSessions: boolean;
}

export interface BraveDiscoveryResult {
  braveRunning: boolean;
  profiles: BraveProfileInfo[];
}

export interface BraveMigrationOptions {
  userDataDir: string;
  profileDirNames: string[];
  importBookmarks: boolean;
  importHistory: boolean;
  importFavicons: boolean;
  importSessions: boolean;
  importWebData: boolean;
  importPreferences: boolean;
  copySiteData: boolean;
  scanExtensions: boolean;
}

export interface BraveImportProgress {
  step: string;
  percent: number;
  message: string;
}

export interface BraveExtensionInfo {
  id: string;
  name: string;
  version: string;
  category: string;
  suggestedUserscriptName: string | null;
  suggestedMatch: string | null;
  suggestedCode: string | null;
}

export interface BraveMigrationReport {
  profilesMigrated: number;
  bookmarksImported: number;
  historyImported: number;
  faviconsImported: number;
  tabsImported: number;
  tabGroupsImported: number;
  searchEnginesImported: number;
  autofillImported: number;
  zoomsImported: number;
  siteDataCopied: boolean;
  extensions: BraveExtensionInfo[];
  warnings: string[];
}

export interface PasswordCsvImportResult {
  importedCount: number;
  deletedSourceFile: boolean;
}

export interface CookieImportResult {
  importedCount: number;
  skippedCount: number;
}

export interface OmniboxSuggestion {
  kind: string;
  title: string;
  url: string;
  favicon: string | null;
}

export interface ReaderStyle {
  theme: string;
  fontFamily: string;
  fontSize: number;
}

export interface AdblockStatus {
  globalEnabled: boolean;
  whitelistedDomains: string[];
  totalBlocked: number;
}

export interface TabHistoryEntry {
  url: string;
  title: string;
}

export interface FindInPageResult {
  tabId: string;
  query: string;
  activeMatch: number;
  totalMatches: number;
}

export interface DefaultBrowserStatus {
  isDefault: boolean;
  exePath: string;
  isDebugBuild: boolean;
  message: string;
}

export interface AgentBridgeStatus {
  enabled: boolean;
  running: boolean;
  cdpPort: number;
  mcpPort: number;
  cdpUrl: string;
  mcpUrl: string;
  tokenPreview: string;
  bridgeFilePath: string;
  mcpJsonSnippet: string;
  error: string | null;
}

export interface AgentBridgeTestResult {
  cdpOk: boolean;
  cdpBrowser: string | null;
  mcpOk: boolean;
  message: string;
}

export type ThemePreference = "light" | "dark" | "system";
export type ResolvedTheme = "light" | "dark";
export type VibrancyMode = "auto" | "mica" | "tabbed" | "strong_acrylic" | "solid" | "acrylic";
export type TabLayoutMode = "separate" | "compact";
export type SearchEngineId = "google" | "duckduckgo" | "bing" | "ecosia" | "perplexity";
export type WallpaperPresetId =
  | "sequoia-sunrise"
  | "sequoia-night"
  | "monterey-dawn"
  | "ventura-abstract"
  | "sonoma-horizon"
  | "minimal-frost";
export type ActivePopover =
  | "none"
  | "downloads"
  | "privacy"
  | "userscripts"
  | "settings"
  | "customize-start"
  | "share"
  | "nav-history"
  | "tab-context"
  | "performance"
  | "brave-migrator";

export interface AiConfig {
  hasApiKey: boolean;
  apiKeyHint: string;
  model: string;
  wakeWord: string;
  ttsEnabled: boolean;
  ttsSpeed: number;
  ttsVoice: string;
}

export type VoiceFsmState =
  | "IDLE"
  | "LISTENING"
  | "PROCESSING"
  | "AWAITING_CONFIRMATION"
  | "SPEAKING"
  | "ERROR";

export interface AiChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  toolsUsed?: string[];
  timestamp: number;
}

export interface AiTurnResponse {
  reply: string;
  transcript: string | null;
  toolsUsed: string[];
}

export interface AiConfirmationPayload {
  actionId: string;
  toolName: string;
  riskReason: string;
  summary: string;
}

export interface SplitViewState {
  leftTabId: string;
  rightTabId: string;
  ratio: number;
}

export interface SelectionActionPayload {
  tabId: string;
  action: string;
  text: string;
}

export interface YouTubeContext {
  isYoutube: boolean;
  title: string;
  channel: string;
  currentTimeSec: number;
  durationSec: number;
  chapters: [string, number][];
  transcriptExcerpt: string;
}
