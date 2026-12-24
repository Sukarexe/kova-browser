export type LayoutMode = "compact" | "separate" | "vertical";
export type ThemeMode = "dark" | "light";
export type SurfaceMode = "solid" | "glass";
export type SearchEngineId = "google" | "duckduckgo" | "bing" | "brave";
export type StartBackdrop = "obsidian-sky" | "midnight-grid" | "deep-graphite" | "custom";
export type PerformanceMode = "ultra_low_ram" | "balanced" | "max_speed";
export type KovaFinish = "sky" | "titanium" | "sage";
export type UiLanguage = "en" | "ar";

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
  zoomLevel?: number;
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

export interface PageContextMenuPayload {
  tabId: string;
  x: number;
  y: number;
  kind: string;
  isEditable: boolean;
  linkUri: string | null;
  sourceUri: string | null;
  selectionText: string | null;
  pageUri: string;
}

export interface DetectedBrowserProfile {
  id: string;
  browser: string;
  profileName: string;
  path: string;
  hasBookmarks: boolean;
  hasHistory: boolean;
  bookmarkCount: number;
}

export interface BrowserImportResult {
  browser: string;
  bookmarksImported: number;
  historyImported: number;
  topSitesImported: number;
  message: string;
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

export interface UpdateInfo {
  hasUpdate: boolean;
  currentVersion: string;
  latestVersion: string;
  tagName: string;
  releaseUrl: string;
  notesPreview: string;
  downloadUrl: string | null;
  assetName: string | null;
  assetSize: number;
  isMsi: boolean;
}

export interface UpdateProgressPayload {
  receivedBytes: number;
  totalBytes: number;
  percent: number;
  status: "downloading" | "installing" | "error";
  error: string | null;
}
