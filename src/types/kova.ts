export type LayoutMode = "compact" | "separate" | "vertical";
export type ThemeMode = "dark" | "light";
export type SurfaceMode = "solid" | "glass";
export type SearchEngineId = "google" | "youtube" | "github" | "duckduckgo";
export type PerformanceMode = "ultra_low_ram" | "balanced" | "max_speed";
export type KovaFinish = "ember" | "titanium" | "sage";

export interface YouTubeFastPrefs {
  enabled: boolean;
  preferFastCodec: boolean;
  disableHoverPreviews: boolean;
  disableAmbientMode: boolean;
  autoSkipAds: boolean;
  hoverPrefetch: boolean;
}

export interface Workspace {
  id: string;
  name: string;
  icon: string;
  color: string;
  isDefault: boolean;
  position: number;
}

export interface TabRecord {
  id: string;
  workspaceId: string;
  groupId: string | null;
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
  isPlayingAudio: boolean;
  blockedCount: number;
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

export interface TabGroup {
  id: string;
  workspaceId: string;
  name: string;
  color: string;
  collapsed: boolean;
  position: number;
}

export interface BookmarkItem {
  id: string;
  parentId: string | null;
  workspaceId: string | null;
  title: string;
  url: string | null;
  favicon: string | null;
  isFolder: boolean;
  position: number;
  createdAt: number;
}

export interface HistoryItem {
  id: string;
  url: string;
  title: string;
  favicon: string | null;
  visitCount: number;
  lastVisited: number;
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

export interface ShieldStatus {
  globalEnabled: boolean;
  ruleCount: number;
  totalBlocked: number;
  estimatedBytesSaved: number;
  whitelistedDomains: string[];
  customRules: string[];
}

export interface ShieldTabReport {
  tabId: string;
  blockedCount: number;
  recentDomains: string[];
  siteWhitelisted: boolean;
}

export interface ShieldStatsTick {
  globalBlocked: number;
  tabCounts: Record<string, number>;
}

export interface SelectionActionPayload {
  tabId: string;
  action: string;
  text: string;
}

export interface PerformanceStats {
  ramMb: number;
  totalSystemRamMb: number;
  activeWebviews: number;
  sleepingTabs: number;
  totalTabs: number;
  totalBlocked: number;
  performanceMode: PerformanceMode | string;
  windowsBuild: number;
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

export interface AiConfig {
  hasApiKey: boolean;
  apiKeyHint: string;
  model: string;
  wakeWord: string;
  ttsEnabled: boolean;
  ttsSpeed: number;
  ttsVoice: string;
}

export interface AiChatHistoryEntry {
  role: string;
  text: string;
}

export interface AiTurnRequest {
  text: string | null;
  audioBase64: string | null;
  audioMime: string | null;
  history: AiChatHistoryEntry[];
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

export interface YouTubeContext {
  isYoutube: boolean;
  title: string;
  channel: string;
  currentTimeSec: number;
  durationSec: number;
  chapters: [string, number][];
  transcriptExcerpt: string;
}

export interface SplitViewState {
  leftTabId: string;
  rightTabId: string;
  ratio: number;
}

export interface FindInPageResult {
  tabId: string;
  query: string;
  activeMatch: number;
  totalMatches: number;
}

export interface OmniboxSuggestion {
  kind: string;
  title: string;
  url: string;
  favicon: string | null;
}

export interface ScreenshotResult {
  path: string;
  dataUrl: string;
}

export interface QuickNote {
  id: string;
  title: string;
  content: string;
  updatedAt: number;
}

export interface TabHistoryEntry {
  url: string;
  title: string;
}

export interface BraveProfileInfo {
  channel: string;
  userDataDir: string;
  profileDirName: string;
  displayName: string;
  bookmarkCount: number;
  historySizeKb: number;
}

export interface BraveDiscoveryResult {
  braveRunning: boolean;
  profiles: BraveProfileInfo[];
}

export interface BraveMigrationReport {
  profilesMigrated: number;
  bookmarksImported: number;
  historyImported: number;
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

export interface CredentialItem {
  id: string;
  name: string;
  url: string;
  username: string;
  note: string | null;
  createdAt: number;
}

export interface AiChatMessage {
  id: string;
  role: "user" | "assistant" | "system";
  text: string;
  tools?: string[];
  timestamp: number;
}

export type VoiceFsmState =
  | "IDLE"
  | "LISTENING"
  | "PROCESSING"
  | "AWAITING_CONFIRMATION"
  | "SPEAKING"
  | "ERROR";
