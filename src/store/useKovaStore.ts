import { create } from "zustand";
import { invoke } from "@tauri-apps/api/core";
import { getVersion } from "@tauri-apps/api/app";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import type {
  AiChatMessage,
  AiConfig,
  AiConfirmationPayload,
  AiTurnResponse,
  BookmarkItem,
  DownloadItem,
  ExtensionItem,
  FindInPageResult,
  HistoryItem,
  KovaFinish,
  LayoutMode,
  PerformanceStats,
  QuickNote,
  ScreenshotResult,
  SearchEngineId,
  SelectionActionPayload,
  ShieldStatus,
  ShieldStatsTick,
  SplitViewState,
  SurfaceMode,
  TabGroup,
  TabRecord,
  TabSleepPayload,
  TabUpdatedPayload,
  ThemeMode,
  UserscriptItem,
  VoiceFsmState,
  Workspace,
  YouTubeFastPrefs,
} from "../types/kova";
import { SEARCH_ENGINES, resolveInputToUrl } from "../utils/searchUrl";

export { SEARCH_ENGINES };
export const buildNavigationUrl = (raw: string, engine: SearchEngineId): string =>
  resolveInputToUrl(raw, engine) ?? "kova://start";
import {
  VoiceCaptureSession,
  playChime,
  speakJarvisReply,
  stopSpeaking,
} from "../utils/jarvisVoice";

export type SettingsTabId =
  | "general"
  | "appearance"
  | "shield"
  | "ai"
  | "extensions"
  | "migrator"
  | "bridges";

let activeRecorder: VoiceCaptureSession | null = null;
let listenersInitialized = false;

interface KovaStore {
  initialized: boolean;
  appVersion: string;
  workspaces: Workspace[];
  activeWorkspaceId: string;
  tabs: TabRecord[];
  activeTabId: string | null;
  tabGroups: TabGroup[];
  bookmarks: BookmarkItem[];
  history: HistoryItem[];
  downloads: DownloadItem[];
  notes: QuickNote[];
  userscripts: UserscriptItem[];
  extensions: ExtensionItem[];

  // Preferences
  theme: ThemeMode;
  surfaceMode: SurfaceMode;
  layoutMode: LayoutMode;
  searchEngine: SearchEngineId;
  sidebarCollapsed: boolean;
  bookmarksBarVisible: boolean;
  kovaFinish: KovaFinish;
  grainEnabled: boolean;
  kovaSearchSkinEnabled: boolean;
  tabSleepMinutes: number;
  ytPrefs: YouTubeFastPrefs;
  faviconCache: Record<string, string>;

  // Live Feature State
  shield: ShieldStatus;
  globalBlockedCount: number;
  perfStats: PerformanceStats | null;
  splitView: SplitViewState | null;
  privacyBlur: boolean;
  isHtmlFullscreen: boolean;
  isMaximized: boolean;

  // Find Bar & Omnibox
  findBarOpen: boolean;
  findQuery: string;
  findResult: FindInPageResult | null;
  omniboxFocusTrigger: number;
  omniboxDropdownOpen: boolean;

  // Overlays / Modals / Popovers
  settingsOpen: boolean;
  settingsTab: SettingsTabId;
  commandPaletteOpen: boolean;
  shieldOpen: boolean;
  downloadsOpen: boolean;
  notesOpen: boolean;
  migratorOpen: boolean;
  overflowOpen: boolean;
  bookmarksOpen: boolean;
  historyOpen: boolean;
  tabContextMenu: { tabId: string; x: number; y: number } | null;
  toastMessage: { text: string; kind: "info" | "error" | "success" } | null;
  screenshotPreview: ScreenshotResult | null;

  // Kova AI ("Jarvis")
  aiPanelOpen: boolean;
  aiConfig: AiConfig;
  aiMessages: AiChatMessage[];
  voiceState: VoiceFsmState;
  audioLevel: number;
  aiError: string | null;
  wakeModeEnabled: boolean;
  pendingAiConfirmation: AiConfirmationPayload | null;

  // Actions
  bootstrap: () => Promise<void>;
  setupListeners: () => Promise<UnlistenFn>;
  syncChromeLayout: () => Promise<void>;
  showToast: (text: string, kind?: "info" | "error" | "success") => void;

  // Tabs & Workspaces
  createTab: (url?: string, isPrivate?: boolean, groupId?: string | null) => Promise<void>;
  closeTab: (tabId: string) => Promise<void>;
  reopenClosedTab: () => Promise<void>;
  activateTab: (tabId: string) => Promise<void>;
  navigateTab: (tabId: string, rawInput: string) => Promise<void>;
  navigateActive: (rawInput: string) => Promise<void>;
  reloadTab: (tabId?: string) => Promise<void>;
  stopTab: (tabId?: string) => Promise<void>;
  goBack: (tabId?: string) => Promise<void>;
  goForward: (tabId?: string) => Promise<void>;
  togglePinTab: (tabId: string) => Promise<void>;
  toggleMuteTab: (tabId: string) => Promise<void>;
  toggleTabMedia: (tabId: string) => Promise<void>;
  duplicateTab: (tabId: string) => Promise<void>;
  sleepTab: (tabId: string) => Promise<void>;
  zoomTab: (tabId: string, level: number) => Promise<void>;
  openDevTools: (tabId?: string) => Promise<void>;
  toggleReaderMode: (tabId?: string) => Promise<void>;
  captureScreenshot: () => Promise<void>;

  switchWorkspace: (workspaceId: string) => Promise<void>;
  createWorkspace: (name: string, icon: string, color: string) => Promise<void>;
  deleteWorkspace: (id: string) => Promise<void>;

  // Bookmarks, History & Notes
  refreshBookmarks: () => Promise<void>;
  toggleCurrentBookmark: () => Promise<void>;
  addBookmark: (title: string, url: string, parentId?: string | null) => Promise<void>;
  deleteBookmark: (id: string) => Promise<void>;
  refreshHistory: () => Promise<void>;
  clearHistory: () => Promise<void>;
  refreshNotes: () => Promise<void>;
  saveNote: (id: string, title: string, content: string) => Promise<void>;
  deleteNote: (id: string) => Promise<void>;

  // Shield & Performance
  refreshShield: () => Promise<void>;
  toggleShieldGlobal: () => Promise<void>;
  toggleShieldDomain: (domain: string) => Promise<void>;
  addShieldRule: (rule: string) => Promise<void>;
  removeShieldRule: (rule: string) => Promise<void>;
  syncShieldLists: () => Promise<number>;
  refreshPerfStats: () => Promise<void>;
  purgeRamNow: () => Promise<void>;
  setPerformanceMode: (mode: string) => Promise<void>;

  // Layout, Theme & Preferences
  setTheme: (theme: ThemeMode) => Promise<void>;
  setSurfaceMode: (surface: SurfaceMode) => Promise<void>;
  setLayoutMode: (layout: LayoutMode) => Promise<void>;
  setSearchEngine: (engine: SearchEngineId) => Promise<void>;
  setSidebarCollapsed: (collapsed: boolean) => void;
  setBookmarksBarVisible: (visible: boolean) => Promise<void>;
  setKovaFinish: (finish: KovaFinish) => Promise<void>;
  setGrainEnabled: (enabled: boolean) => Promise<void>;
  setKovaSearchSkinEnabled: (enabled: boolean) => Promise<void>;
  setTabSleepMinutes: (minutes: number) => Promise<void>;
  setYtPrefs: (prefs: YouTubeFastPrefs) => Promise<void>;
  loadFavicon: (url: string) => Promise<string | null>;
  clearFaviconCache: () => Promise<void>;

  // Split View & Privacy Blur
  toggleSplitView: () => Promise<void>;
  closeSplitView: () => Promise<void>;
  togglePrivacyBlur: (force?: boolean) => Promise<void>;

  // Find Bar
  setFindBarOpen: (open: boolean) => void;
  findInPage: (query: string, forward?: boolean) => Promise<void>;
  triggerOmniboxFocus: () => void;
  setOmniboxDropdownOpen: (open: boolean) => void;

  // UI Overlays
  openSettings: (tab?: SettingsTabId) => void;
  closeSettings: () => void;
  setCommandPaletteOpen: (open: boolean) => void;
  setShieldOpen: (open: boolean) => void;
  setDownloadsOpen: (open: boolean) => void;
  setNotesOpen: (open: boolean) => void;
  setMigratorOpen: (open: boolean) => void;
  setOverflowOpen: (open: boolean) => void;
  setBookmarksOpen: (open: boolean) => void;
  setHistoryOpen: (open: boolean) => void;
  setTabContextMenu: (menu: { tabId: string; x: number; y: number } | null) => void;
  closeAllPopovers: () => void;
  dismissScreenshotPreview: () => void;

  // Downloads, Userscripts, Extensions
  refreshDownloads: () => Promise<void>;
  clearDownloads: () => Promise<void>;
  refreshUserscripts: () => Promise<void>;
  refreshExtensions: () => Promise<void>;

  // Kova AI ("Jarvis")
  setAiPanelOpen: (open: boolean) => void;
  refreshAiConfig: () => Promise<void>;
  setWakeModeEnabled: (enabled: boolean) => void;
  sendAiTextTurn: (prompt: string) => Promise<void>;
  toggleVoiceTurn: () => Promise<void>;
  stopVoiceSession: () => void;
  resolveAiConfirmation: (actionId: string, approved: boolean) => Promise<void>;
  organizeTabsWithAi: () => Promise<void>;
}

let toastTimer: number | null = null;

export const useKovaStore = create<KovaStore>((set, get) => ({
  initialized: false,
  appVersion: "2.0.5",
  workspaces: [],
  activeWorkspaceId: "main",
  tabs: [],
  activeTabId: null,
  tabGroups: [],
  bookmarks: [],
  history: [],
  downloads: [],
  notes: [],
  userscripts: [],
  extensions: [],

  theme: "dark",
  surfaceMode: "solid",
  layoutMode: "separate",
  searchEngine: "google",
  sidebarCollapsed: false,
  bookmarksBarVisible: false,
  kovaFinish: "sky",
  grainEnabled: true,
  kovaSearchSkinEnabled: true,
  tabSleepMinutes: 5,
  ytPrefs: {
    enabled: true,
    preferFastCodec: true,
    disableHoverPreviews: true,
    disableAmbientMode: true,
    autoSkipAds: true,
    hoverPrefetch: true,
  },
  faviconCache: {},

  shield: {
    globalEnabled: true,
    ruleCount: 0,
    totalBlocked: 0,
    estimatedBytesSaved: 0,
    whitelistedDomains: [],
    customRules: [],
  },
  globalBlockedCount: 0,
  perfStats: null,
  splitView: null,
  privacyBlur: false,
  isHtmlFullscreen: false,
  isMaximized: false,

  findBarOpen: false,
  findQuery: "",
  findResult: null,
  omniboxFocusTrigger: 0,
  omniboxDropdownOpen: false,

  settingsOpen: false,
  settingsTab: "general",
  commandPaletteOpen: false,
  shieldOpen: false,
  downloadsOpen: false,
  notesOpen: false,
  migratorOpen: false,
  overflowOpen: false,
  bookmarksOpen: false,
  historyOpen: false,
  tabContextMenu: null,
  toastMessage: null,
  screenshotPreview: null,

  aiPanelOpen: false,
  aiConfig: {
    hasApiKey: false,
    apiKeyHint: "",
    model: "gemini-2.5-flash",
    wakeWord: "Jarvis",
    ttsEnabled: true,
    ttsSpeed: 1.05,
    ttsVoice: "",
  },
  aiMessages: [
    {
      id: "welcome",
      role: "assistant",
      text: "Kova AI ready. Press Alt+Space or click the orb to speak, or ask anything here.",
      timestamp: Date.now(),
    },
  ],
  voiceState: "IDLE",
  audioLevel: 0,
  aiError: null,
  wakeModeEnabled: false,
  pendingAiConfirmation: null,

  showToast: (text, kind = "info") => {
    if (toastTimer !== null) clearTimeout(toastTimer);
    set({ toastMessage: { text, kind } });
    toastTimer = window.setTimeout(() => {
      set({ toastMessage: null });
    }, 3600);
  },

  syncChromeLayout: async () => {
    const s = get();
    await invoke("set_chrome_layout", {
      layoutMode: s.layoutMode,
      sidebarCollapsed: s.sidebarCollapsed,
      aiPanelOpen: s.aiPanelOpen,
      findBarOpen: s.findBarOpen,
      splitViewOpen: Boolean(s.splitView),
    }).catch(() => {});
  },

  bootstrap: async () => {
    try {
      const [
        settings,
        workspaces,
        tabs,
        groups,
        bookmarks,
        shield,
        downloads,
        aiConfig,
        perfStats,
        pendingUrls,
        appVersion,
      ] = await Promise.all([
        invoke<Record<string, string>>("get_all_settings"),
        invoke<Workspace[]>("get_workspaces"),
        invoke<TabRecord[]>("get_tabs"),
        invoke<TabGroup[]>("get_tab_groups"),
        invoke<BookmarkItem[]>("get_bookmarks"),
        invoke<ShieldStatus>("get_shield_status"),
        invoke<DownloadItem[]>("get_downloads"),
        invoke<AiConfig>("get_ai_config"),
        invoke<PerformanceStats>("get_performance_stats"),
        invoke<string[]>("take_pending_launch_urls"),
        getVersion().catch(() => "2.0.6"),
      ]);

      const theme = (settings.theme === "light" ? "light" : "dark") as ThemeMode;
      const surfaceMode = (settings.surfaceMode === "glass" ? "glass" : "solid") as SurfaceMode;
      const layoutMode = (["compact", "separate", "vertical"].includes(settings.layoutMode)
        ? settings.layoutMode
        : "separate") as LayoutMode;
      const searchEngine = (["google", "youtube", "github", "duckduckgo"].includes(
        settings.searchEngine
      )
        ? settings.searchEngine
        : "google") as SearchEngineId;
      const activeWorkspaceId =
        settings.activeWorkspaceId && workspaces.some((w) => w.id === settings.activeWorkspaceId)
          ? settings.activeWorkspaceId
          : workspaces[0]?.id ?? "main";
      const kovaFinish: KovaFinish =
        settings.kovaFinish === "titanium" || settings.kovaFinish === "sage"
          ? settings.kovaFinish
          : "sky";
      const grainEnabled = settings.grainEnabled !== "false";
      const kovaSearchSkinEnabled = settings.kovaSearchSkinEnabled !== "false";
      const tabSleepMinutes = Number.isFinite(Number(settings.tabSleepMinutes))
        ? Number(settings.tabSleepMinutes)
        : 5;
      const ytPrefs = await invoke<YouTubeFastPrefs>("get_yt_fast_prefs").catch(() => get().ytPrefs);

      document.documentElement.setAttribute("data-theme", theme);
      document.documentElement.setAttribute("data-surface", surfaceMode);
      document.documentElement.setAttribute("data-kova-finish", kovaFinish);
      document.documentElement.setAttribute("data-kova-grain", grainEnabled ? "on" : "off");
      try {
        localStorage.setItem("kova-finish", kovaFinish);
        localStorage.setItem("kova-grain", grainEnabled ? "on" : "off");
      } catch {}

      await invoke("set_window_theme", {
        isDark: theme === "dark",
        surfaceMode,
      }).catch(() => {});

      const firstActive = tabs[0]?.id ?? null;
      set({
        initialized: true,
        appVersion,
        workspaces,
        activeWorkspaceId,
        tabs,
        activeTabId: firstActive,
        tabGroups: groups,
        bookmarks,
        shield,
        globalBlockedCount: shield.totalBlocked,
        downloads,
        aiConfig,
        perfStats,
        theme,
        surfaceMode,
        layoutMode,
        searchEngine,
        bookmarksBarVisible: settings.bookmarksBarVisible === "true",
        kovaFinish,
        grainEnabled,
        kovaSearchSkinEnabled,
        tabSleepMinutes,
        ytPrefs,
      });

      await get().syncChromeLayout();

      if (pendingUrls && pendingUrls.length > 0) {
        for (const u of pendingUrls) {
          await get().createTab(u);
        }
      } else if (firstActive) {
        await invoke("activate_tab", { tabId: firstActive }).catch((err) => {
          console.error("[kova-boot] activate_tab failed:", err);
        });
      } else {
        await get().createTab("kova://start");
      }
    } catch (err) {
      set({ initialized: true });
      get().showToast(`Startup error: ${String(err)}`, "error");
    }
  },

  setupListeners: async () => {
    if (listenersInitialized) return () => {};
    listenersInitialized = true;
    const unlisteners: UnlistenFn[] = [];

    unlisteners.push(
      await listen<TabUpdatedPayload>("tab-updated", (e) => {
        const p = e.payload;
        set((state) => ({
          tabs: state.tabs.map((t) =>
            t.id === p.tabId
              ? {
                  ...t,
                  title: p.title ?? t.title,
                  url: p.url ?? t.url,
                  favicon: p.favicon ?? t.favicon,
                  isLoading: p.isLoading ?? t.isLoading,
                  canGoBack: p.canGoBack ?? t.canGoBack,
                  canGoForward: p.canGoForward ?? t.canGoForward,
                  isSecure: p.isSecure ?? t.isSecure,
                  themeColor: p.themeColor ?? t.themeColor,
                  isSleeping: p.isSleeping ?? t.isSleeping,
                  isPlayingAudio: p.isPlayingAudio ?? t.isPlayingAudio,
                  blockedCount: p.blockedCount ?? t.blockedCount,
                }
              : t
          ),
        }));
      })
    );

    unlisteners.push(
      await listen<TabSleepPayload>("tab-sleep-changed", (e) => {
        set((state) => ({
          tabs: state.tabs.map((t) =>
            t.id === e.payload.tabId ? { ...t, isSleeping: e.payload.isSleeping } : t
          ),
        }));
      })
    );

    unlisteners.push(
      await listen<ShieldStatsTick>("shield-stats-tick", (e) => {
        const { globalBlocked, tabCounts } = e.payload;
        set((state) => ({
          globalBlockedCount: globalBlocked,
          shield: { ...state.shield, totalBlocked: globalBlocked },
          tabs: state.tabs.map((t) =>
            tabCounts[t.id] !== undefined ? { ...t, blockedCount: tabCounts[t.id] } : t
          ),
        }));
      })
    );

    unlisteners.push(
      await listen<boolean>("html-fullscreen-changed", (e) => {
        set({ isHtmlFullscreen: e.payload });
      })
    );

    unlisteners.push(
      await listen<string>("open-url-in-new-tab", (e) => {
        get().createTab(e.payload);
      })
    );

    unlisteners.push(
      await listen<{ tabs: TabRecord[]; activeTabId: string | null }>("tabs-state-sync", (e) => {
        set({
          tabs: e.payload.tabs,
          activeTabId: e.payload.activeTabId,
          findResult: null,
          overflowOpen: false,
          shieldOpen: false,
          downloadsOpen: false,
          notesOpen: false,
          tabContextMenu: null,
          omniboxDropdownOpen: false,
        });
      })
    );

    unlisteners.push(
      await listen<DownloadItem>("download-updated", (e) => {
        const item = e.payload;
        set((state) => {
          const exists = state.downloads.some((d) => d.id === item.id);
          return {
            downloads: exists
              ? state.downloads.map((d) => (d.id === item.id ? item : d))
              : [item, ...state.downloads],
          };
        });
      })
    );

    unlisteners.push(
      await listen<FindInPageResult>("find-in-page-result", (e) => {
        set({ findResult: e.payload });
      })
    );

    unlisteners.push(
      await listen<boolean>("bookmarks-updated", () => {
        get().refreshBookmarks();
      })
    );

    unlisteners.push(
      await listen<boolean>("tabs-reorganized", async () => {
        const [tabs, groups] = await Promise.all([
          invoke<TabRecord[]>("get_tabs"),
          invoke<TabGroup[]>("get_tab_groups"),
        ]);
        set({ tabs, tabGroups: groups });
      })
    );

    unlisteners.push(
      await listen<AiConfirmationPayload>("ai-confirmation-required", (e) => {
        playChime("confirm");
        set({
          pendingAiConfirmation: e.payload,
          voiceState: "AWAITING_CONFIRMATION",
        });
      })
    );

    unlisteners.push(
      await listen<SplitViewState | null>("split-view-changed", (e) => {
        set({ splitView: e.payload });
        get().syncChromeLayout();
      })
    );

    unlisteners.push(
      await listen<{ kovaSearchSkinEnabled?: boolean }>("settings-updated", (e) => {
        if (typeof e.payload.kovaSearchSkinEnabled === "boolean") {
          set({ kovaSearchSkinEnabled: e.payload.kovaSearchSkinEnabled });
        }
      })
    );

    unlisteners.push(
      await listen<boolean>("privacy-blur-changed", (e) => {
        set({ privacyBlur: e.payload });
      })
    );

    unlisteners.push(
      await listen<SelectionActionPayload>("kova-selection-action", (e) => {
        const { action, text } = e.payload;
        const promptMap: Record<string, string> = {
          explain: `Explain this selected text clearly:\n"${text}"`,
          summarize: `Summarize these key points concisely:\n"${text}"`,
          translate: `Translate this text cleanly (to Arabic if English, or to English if Arabic):\n"${text}"`,
        };
        set({ aiPanelOpen: true });
        get().syncChromeLayout();
        get().sendAiTextTurn(promptMap[action] || `Help with: "${text}"`);
      })
    );

    unlisteners.push(
      await listen<string>("ai-action-close-tab", (e) => {
        get().closeTab(e.payload);
      })
    );

    unlisteners.push(
      await listen<string>("ai-action-switch-tab", (e) => {
        get().activateTab(e.payload);
      })
    );

    unlisteners.push(
      await listen<{ tabId: string; url: string }>("ai-action-navigate-tab", (e) => {
        get().navigateTab(e.payload.tabId, e.payload.url);
      })
    );

    unlisteners.push(
      await listen<string>("native-shortcut", (e) => {
        const act = e.payload;
        const s = get();
        const activeId = s.activeTabId;
        if (act === "new-tab") s.createTab();
        else if (act === "new-private-tab") s.createTab("kova://start", true);
        else if (act === "close-tab" && activeId) s.closeTab(activeId);
        else if (act === "reopen-closed-tab") s.reopenClosedTab();
        else if (act === "focus-omnibox") s.triggerOmniboxFocus();
        else if (act === "reload-tab") s.reloadTab();
        else if (act === "go-back") s.goBack();
        else if (act === "go-forward") s.goForward();
        else if (act === "toggle-find") s.setFindBarOpen(!s.findBarOpen);
        else if (act === "toggle-sidebar") {
          s.setSidebarCollapsed(!s.sidebarCollapsed);
        } else if (act === "toggle-reader") s.toggleReaderMode();
        else if (act === "bookmark-page") s.toggleCurrentBookmark();
        else if (act === "toggle-downloads") s.setDownloadsOpen(!s.downloadsOpen);
        else if (act === "open-settings") s.openSettings("general");
        else if (act === "open-devtools") s.openDevTools();
        else if (act === "toggle-fullscreen") {
          invoke<boolean>("win_toggle_fullscreen")
            .then((fs) => set({ isHtmlFullscreen: fs }))
            .catch(() => {});
        } else if (act === "zoom-in" && activeId) {
          const cur = s.tabs.find((t) => t.id === activeId)?.zoomLevel ?? 1.0;
          s.zoomTab(activeId, Math.min(2.5, Number((cur + 0.1).toFixed(2))));
        } else if (act === "zoom-out" && activeId) {
          const cur = s.tabs.find((t) => t.id === activeId)?.zoomLevel ?? 1.0;
          s.zoomTab(activeId, Math.max(0.5, Number((cur - 0.1).toFixed(2))));
        } else if (act === "zoom-reset" && activeId) {
          s.zoomTab(activeId, 1.0);
        } else if (act === "next-tab" && s.tabs.length > 1 && activeId) {
          const idx = s.tabs.findIndex((t) => t.id === activeId);
          const next = s.tabs[(idx + 1) % s.tabs.length];
          if (next) s.activateTab(next.id);
        } else if (act === "prev-tab" && s.tabs.length > 1 && activeId) {
          const idx = s.tabs.findIndex((t) => t.id === activeId);
          const prev = s.tabs[(idx - 1 + s.tabs.length) % s.tabs.length];
          if (prev) s.activateTab(prev.id);
        } else if (act.startsWith("tab-")) {
          const num = parseInt(act.replace("tab-", ""), 10);
          if (!Number.isNaN(num)) {
            const target = num === 9 ? s.tabs[s.tabs.length - 1] : s.tabs[num - 1];
            if (target) s.activateTab(target.id);
          }
        } else if (act === "toggle-jarvis") {
          set({ aiPanelOpen: true });
          s.syncChromeLayout();
          s.toggleVoiceTurn();
        } else if (act === "open-command-palette") {
          s.setCommandPaletteOpen(!s.commandPaletteOpen);
        } else if (act === "toggle-ai-panel") {
          set({ aiPanelOpen: !s.aiPanelOpen });
          s.syncChromeLayout();
        } else if (act === "toggle-split-view") {
          s.toggleSplitView();
        } else if (act === "toggle-privacy-blur") {
          s.togglePrivacyBlur();
        }
      })
    );

    return () => {
      unlisteners.forEach((fn) => fn());
      listenersInitialized = false;
    };
  },

  createTab: async (url = "kova://start", isPrivate = false, groupId = null) => {
    try {
      const wsId = get().activeWorkspaceId;
      const tab = await invoke<TabRecord>("create_tab", {
        url,
        isPrivate,
        groupId,
        workspaceId: wsId,
      });
      set((state) => {
        const exists = state.tabs.some((t) => t.id === tab.id);
        return {
          tabs: exists
            ? state.tabs.map((t) => (t.id === tab.id ? tab : t))
            : [...state.tabs, tab],
          activeTabId: tab.id,
          findResult: null,
          overflowOpen: false,
          shieldOpen: false,
          downloadsOpen: false,
          notesOpen: false,
          tabContextMenu: null,
          omniboxDropdownOpen: false,
          ...(url === "kova://start"
            ? { omniboxFocusTrigger: state.omniboxFocusTrigger + 1 }
            : {}),
        };
      });
      invoke("set_overlay_visible", { visible: false }).catch(() => {});
    } catch (err) {
      get().showToast(`Could not open tab: ${String(err)}`, "error");
    }
  },

  closeTab: async (tabId) => {
    try {
      const nextId = await invoke<string | null>("close_tab", { tabId });
      const tabs = await invoke<TabRecord[]>("get_tabs");
      if (tabs.length === 0) {
        set({ tabs: [], activeTabId: null });
        await get().createTab("kova://start");
        return;
      }
      set({ tabs, activeTabId: nextId ?? tabs[0]?.id ?? null });
    } catch (err) {
      get().showToast(`Close tab error: ${String(err)}`, "error");
    }
  },

  reopenClosedTab: async () => {
    const reopened = await invoke<TabRecord | null>("reopen_closed_tab").catch(() => null);
    if (reopened) {
      set((state) => ({
        tabs: [...state.tabs, reopened],
        activeTabId: reopened.id,
      }));
    }
  },

  activateTab: async (tabId) => {
    // Iron Law #5: Clicking an inactive tab NEVER focuses the omnibox
    set({
      activeTabId: tabId,
      findResult: null,
      overflowOpen: false,
      shieldOpen: false,
      downloadsOpen: false,
      notesOpen: false,
      tabContextMenu: null,
      omniboxDropdownOpen: false,
    });
    invoke("set_overlay_visible", { visible: false }).catch(() => {});
    await invoke("activate_tab", { tabId }).catch(() => {});
  },

  navigateTab: async (tabId, rawInput) => {
    const trimmed = rawInput.trim();
    if (!trimmed) return;
    const url = resolveInputToUrl(trimmed, get().searchEngine);
    if (!url) return;
    if (!tabId || !get().tabs.some((t) => t.id === tabId)) {
      await get().createTab(url);
      return;
    }
    try {
      const t0 = performance.now();
      const updated = await invoke<TabRecord>("navigate_tab", { tabId, url });
      console.info(`[Kova][Perf] t0_to_t1_ipc_ms=${(performance.now() - t0).toFixed(1)}`, url);
      set((state) => ({
        tabs: state.tabs.map((t) => (t.id === tabId ? updated : t)),
        activeTabId: tabId,
        omniboxDropdownOpen: false,
      }));
    } catch (err) {
      console.error("[Kova][nav] Navigation failed:", { tabId, url, err });
      get().showToast(`Navigation failed: ${String(err)}`, "error");
    }
  },

  navigateActive: async (rawInput) => {
    const trimmed = rawInput.trim();
    if (!trimmed) return;
    const activeId = get().activeTabId;
    if (!activeId || !get().tabs.some((t) => t.id === activeId)) {
      const url = resolveInputToUrl(trimmed, get().searchEngine);
      if (url) await get().createTab(url);
      return;
    }
    await get().navigateTab(activeId, trimmed);
  },

  reloadTab: async (tabId) => {
    const id = tabId ?? get().activeTabId;
    if (id) await invoke("reload_tab", { tabId: id }).catch(() => {});
  },

  stopTab: async (tabId) => {
    const id = tabId ?? get().activeTabId;
    if (id) await invoke("stop_tab", { tabId: id }).catch(() => {});
  },

  goBack: async (tabId) => {
    const id = tabId ?? get().activeTabId;
    if (id) await invoke("go_back", { tabId: id }).catch(() => {});
  },

  goForward: async (tabId) => {
    const id = tabId ?? get().activeTabId;
    if (id) await invoke("go_forward", { tabId: id }).catch(() => {});
  },

  togglePinTab: async (tabId) => {
    const pinned = await invoke<boolean>("pin_tab", { tabId }).catch(() => false);
    const tabs = await invoke<TabRecord[]>("get_tabs").catch(() => get().tabs);
    set({
      tabs: tabs.map((t) => (t.id === tabId ? { ...t, isPinned: pinned } : t)),
    });
  },

  toggleMuteTab: async (tabId) => {
    const muted = await invoke<boolean>("mute_tab", { tabId }).catch(() => false);
    set((state) => ({
      tabs: state.tabs.map((t) => (t.id === tabId ? { ...t, isMuted: muted } : t)),
    }));
  },

  toggleTabMedia: async (tabId) => {
    await invoke("toggle_tab_media", { tabId }).catch(() => {});
  },

  duplicateTab: async (tabId) => {
    const tab = await invoke<TabRecord>("duplicate_tab", { tabId }).catch(() => null);
    if (tab) {
      set((state) => ({
        tabs: [...state.tabs, tab],
        activeTabId: tab.id,
      }));
    }
  },

  sleepTab: async (tabId) => {
    await invoke<boolean>("sleep_tab", { tabId }).catch(() => false);
    get().refreshPerfStats();
  },

  zoomTab: async (tabId, level) => {
    const z = await invoke<number>("zoom_tab", { tabId, zoomLevel: level }).catch(() => level);
    set((state) => ({
      tabs: state.tabs.map((t) => (t.id === tabId ? { ...t, zoomLevel: z } : t)),
    }));
  },

  openDevTools: async (tabId) => {
    const id = tabId ?? get().activeTabId;
    if (id) await invoke("open_devtools", { tabId: id }).catch(() => {});
  },

  toggleReaderMode: async (tabId) => {
    const id = tabId ?? get().activeTabId;
    if (!id) return;
    await invoke("toggle_reader_mode", { tabId: id }).catch((err) => {
      get().showToast(String(err), "error");
    });
  },

  captureScreenshot: async () => {
    try {
      const res = await invoke<ScreenshotResult>("capture_visible_page");
      set({ screenshotPreview: res });
      get().showToast("Screenshot saved to Pictures/Kova Screenshots", "success");
    } catch (err) {
      get().showToast(`Screenshot failed: ${String(err)}`, "error");
    }
  },

  switchWorkspace: async (workspaceId) => {
    try {
      const tabs = await invoke<TabRecord[]>("switch_workspace", { workspaceId });
      set({
        activeWorkspaceId: workspaceId,
        tabs,
        activeTabId: tabs[0]?.id ?? null,
      });
    } catch (err) {
      get().showToast(`Workspace switch failed: ${String(err)}`, "error");
    }
  },

  createWorkspace: async (name, icon, color) => {
    try {
      const ws = await invoke<Workspace>("create_workspace", { name, icon, color });
      set((state) => ({ workspaces: [...state.workspaces, ws] }));
    } catch (err) {
      get().showToast(String(err), "error");
    }
  },

  deleteWorkspace: async (id) => {
    try {
      await invoke("delete_workspace", { id });
      const workspaces = await invoke<Workspace[]>("get_workspaces");
      set({ workspaces });
      if (get().activeWorkspaceId === id && workspaces[0]) {
        await get().switchWorkspace(workspaces[0].id);
      }
    } catch (err) {
      get().showToast(String(err), "error");
    }
  },

  refreshBookmarks: async () => {
    const bookmarks = await invoke<BookmarkItem[]>("get_bookmarks").catch(() => []);
    set({ bookmarks });
  },

  toggleCurrentBookmark: async () => {
    const active = get().tabs.find((t) => t.id === get().activeTabId);
    if (!active || active.url === "kova://start") return;
    const existing = get().bookmarks.find((b) => !b.isFolder && b.url === active.url);
    if (existing) {
      await get().deleteBookmark(existing.id);
      get().showToast("Removed from Bookmarks", "info");
    } else {
      await get().addBookmark(active.title || active.url, active.url);
      get().showToast("Saved to Bookmarks", "success");
    }
  },

  addBookmark: async (title, url, parentId = null) => {
    await invoke("add_bookmark", {
      parentId,
      title,
      url,
      favicon: "",
      isFolder: false,
    }).catch(() => {});
    await get().refreshBookmarks();
  },

  deleteBookmark: async (id) => {
    await invoke("delete_bookmark", { id }).catch(() => {});
    await get().refreshBookmarks();
  },

  refreshHistory: async () => {
    const history = await invoke<HistoryItem[]>("get_history", { limit: 200 }).catch(() => []);
    set({ history });
  },

  clearHistory: async () => {
    await invoke("clear_history").catch(() => {});
    set({ history: [] });
    get().showToast("Browsing history cleared", "info");
  },

  refreshNotes: async () => {
    const notes = await invoke<QuickNote[]>("get_notes").catch(() => []);
    set({ notes });
  },

  saveNote: async (id, title, content) => {
    await invoke("save_note", { id: id || null, title, content }).catch(() => {});
    await get().refreshNotes();
  },

  deleteNote: async (id) => {
    await invoke("delete_note", { id }).catch(() => {});
    await get().refreshNotes();
  },

  refreshShield: async () => {
    const shield = await invoke<ShieldStatus>("get_shield_status").catch(() => get().shield);
    set({ shield, globalBlockedCount: shield.totalBlocked });
  },

  toggleShieldGlobal: async () => {
    const shield = await invoke<ShieldStatus>("toggle_shield_global").catch(() => get().shield);
    set({ shield, globalBlockedCount: shield.totalBlocked });
  },

  toggleShieldDomain: async (domain) => {
    const shield = await invoke<ShieldStatus>("toggle_shield_domain", { domain }).catch(
      () => get().shield
    );
    set({ shield, globalBlockedCount: shield.totalBlocked });
  },

  addShieldRule: async (rule) => {
    const shield = await invoke<ShieldStatus>("add_shield_custom_rule", { rule }).catch(
      () => get().shield
    );
    set({ shield });
  },

  removeShieldRule: async (rule) => {
    const shield = await invoke<ShieldStatus>("remove_shield_custom_rule", { rule }).catch(
      () => get().shield
    );
    set({ shield });
  },

  syncShieldLists: async () => {
    const count = await invoke<number>("sync_shield_community_lists");
    await get().refreshShield();
    return count;
  },

  refreshPerfStats: async () => {
    const perfStats = await invoke<PerformanceStats>("get_performance_stats").catch(() => null);
    if (perfStats) set({ perfStats });
  },

  purgeRamNow: async () => {
    try {
      const perfStats = await invoke<PerformanceStats>("purge_ram_now");
      const tabs = await invoke<TabRecord[]>("get_tabs");
      set({ perfStats, tabs });
      get().showToast(`Memory purged — ${perfStats.sleepingTabs} tabs sleeping`, "success");
    } catch (err) {
      get().showToast(String(err), "error");
    }
  },

  setPerformanceMode: async (mode) => {
    await invoke("set_performance_mode", { mode }).catch(() => {});
    await get().refreshPerfStats();
  },

  setTheme: async (theme) => {
    document.documentElement.setAttribute("data-theme", theme);
    set({ theme });
    await invoke("set_setting", { key: "theme", value: theme }).catch(() => {});
    await invoke("set_window_theme", {
      isDark: theme === "dark",
      surfaceMode: get().surfaceMode,
    }).catch(() => {});
  },

  setSurfaceMode: async (surfaceMode) => {
    document.documentElement.setAttribute("data-surface", surfaceMode);
    set({ surfaceMode });
    await invoke("set_setting", { key: "surfaceMode", value: surfaceMode }).catch(() => {});
    await invoke("set_window_theme", {
      isDark: get().theme === "dark",
      surfaceMode,
    }).catch(() => {});
  },

  setLayoutMode: async (layoutMode) => {
    set({ layoutMode });
    await invoke("set_setting", { key: "layoutMode", value: layoutMode }).catch(() => {});
    await get().syncChromeLayout();
  },

  setSearchEngine: async (searchEngine) => {
    set({ searchEngine });
    await invoke("set_setting", { key: "searchEngine", value: searchEngine }).catch((err) =>
      console.error("[Kova][settings] searchEngine:", err)
    );
  },

  setKovaFinish: async (kovaFinish) => {
    document.documentElement.setAttribute("data-kova-finish", kovaFinish);
    try {
      localStorage.setItem("kova-finish", kovaFinish);
    } catch {}
    set({ kovaFinish });
    await invoke("set_kova_finish", { finish: kovaFinish }).catch((err) =>
      console.error("[Kova][settings] set_kova_finish:", err)
    );
  },

  setGrainEnabled: async (grainEnabled) => {
    document.documentElement.setAttribute("data-kova-grain", grainEnabled ? "on" : "off");
    try {
      localStorage.setItem("kova-grain", grainEnabled ? "on" : "off");
    } catch {}
    set({ grainEnabled });
    await invoke("set_setting", {
      key: "grainEnabled",
      value: grainEnabled ? "true" : "false",
    }).catch((err) => console.error("[Kova][settings] grainEnabled:", err));
  },

  setKovaSearchSkinEnabled: async (kovaSearchSkinEnabled) => {
    set({ kovaSearchSkinEnabled });
    await invoke("set_kova_search_skin", { enabled: kovaSearchSkinEnabled }).catch((err) =>
      console.error("[Kova][settings] set_kova_search_skin:", err)
    );
  },

  setTabSleepMinutes: async (tabSleepMinutes) => {
    set({ tabSleepMinutes });
    await invoke("set_tab_sleep_minutes", { minutes: tabSleepMinutes }).catch((err) =>
      console.error("[Kova][settings] set_tab_sleep_minutes:", err)
    );
  },

  setYtPrefs: async (ytPrefs) => {
    set({ ytPrefs });
    await invoke("set_yt_fast_prefs", { prefs: ytPrefs }).catch((err) =>
      console.error("[Kova][settings] set_yt_fast_prefs:", err)
    );
  },

  loadFavicon: async (url) => {
    try {
      const origin = new URL(url).origin;
      const existing = get().faviconCache[origin];
      if (existing) return existing;
      const dataUri = await invoke<string | null>("get_cached_favicon", { url });
      if (dataUri) {
        set((state) => ({
          faviconCache: { ...state.faviconCache, [origin]: dataUri },
        }));
      }
      return dataUri;
    } catch {
      return null;
    }
  },

  clearFaviconCache: async () => {
    await invoke("clear_favicon_cache").catch((err) =>
      console.error("[Kova][favicon] clear failed:", err)
    );
    set({ faviconCache: {} });
  },

  setSidebarCollapsed: (sidebarCollapsed) => {
    set({ sidebarCollapsed });
    get().syncChromeLayout();
  },

  setBookmarksBarVisible: async (visible) => {
    set({ bookmarksBarVisible: visible });
    await invoke("set_setting", {
      key: "bookmarksBarVisible",
      value: visible ? "true" : "false",
    }).catch(() => {});
  },

  toggleSplitView: async () => {
    const s = get();
    if (s.splitView) {
      await s.closeSplitView();
      return;
    }
    if (!s.activeTabId) return;
    let right = s.tabs.find((t) => t.id !== s.activeTabId);
    if (!right) {
      right = await invoke<TabRecord>("create_tab", {
        url: "kova://start",
        isPrivate: false,
        groupId: null,
        workspaceId: s.activeWorkspaceId,
      });
      set((state) => ({ tabs: [...state.tabs, right!] }));
    }
    const sv = await invoke<SplitViewState>("open_split_view", {
      leftTabId: s.activeTabId,
      rightTabId: right.id,
    }).catch(() => null);
    if (sv) {
      set({ splitView: sv });
      await get().syncChromeLayout();
    }
  },

  closeSplitView: async () => {
    await invoke("close_split_view").catch(() => {});
    set({ splitView: null });
    await get().syncChromeLayout();
  },

  togglePrivacyBlur: async (force) => {
    const next = force ?? !get().privacyBlur;
    const actual = await invoke<boolean>("toggle_privacy_blur", { enabled: next }).catch(() => next);
    set({ privacyBlur: actual });
  },

  setFindBarOpen: (findBarOpen) => {
    set({ findBarOpen, ...(findBarOpen ? {} : { findResult: null }) });
    get().syncChromeLayout();
  },

  findInPage: async (query, forward = true) => {
    set({ findQuery: query });
    const tabId = get().activeTabId;
    if (!tabId) return;
    await invoke("find_in_page", { tabId, query, forward }).catch(() => {});
  },

  triggerOmniboxFocus: () => {
    set((state) => ({ omniboxFocusTrigger: state.omniboxFocusTrigger + 1 }));
  },

  setOmniboxDropdownOpen: (omniboxDropdownOpen) => set({ omniboxDropdownOpen }),

  openSettings: (tab = "general") => {
    set({
      settingsOpen: true,
      settingsTab: tab,
      overflowOpen: false,
      commandPaletteOpen: false,
    });
  },

  closeSettings: () => set({ settingsOpen: false }),

  setCommandPaletteOpen: (commandPaletteOpen) =>
    set({ commandPaletteOpen, overflowOpen: false }),

  setShieldOpen: (shieldOpen) =>
    set({
      shieldOpen,
      downloadsOpen: false,
      notesOpen: false,
      overflowOpen: false,
    }),

  setDownloadsOpen: (downloadsOpen) => {
    if (downloadsOpen) get().refreshDownloads();
    set({
      downloadsOpen,
      shieldOpen: false,
      notesOpen: false,
      overflowOpen: false,
    });
  },

  setNotesOpen: (notesOpen) => {
    if (notesOpen) get().refreshNotes();
    set({
      notesOpen,
      shieldOpen: false,
      downloadsOpen: false,
      overflowOpen: false,
    });
  },

  setMigratorOpen: (migratorOpen) =>
    set({ migratorOpen, overflowOpen: false, settingsOpen: false }),

  setOverflowOpen: (overflowOpen) =>
    set({
      overflowOpen,
      shieldOpen: false,
      downloadsOpen: false,
      notesOpen: false,
    }),

  setBookmarksOpen: (bookmarksOpen) => {
    if (bookmarksOpen) get().refreshBookmarks();
    set({ bookmarksOpen, overflowOpen: false });
  },

  setHistoryOpen: (historyOpen) => {
    if (historyOpen) get().refreshHistory();
    set({ historyOpen, overflowOpen: false });
  },

  setTabContextMenu: (tabContextMenu) => set({ tabContextMenu }),

  closeAllPopovers: () => {
    set({
      settingsOpen: false,
      commandPaletteOpen: false,
      shieldOpen: false,
      downloadsOpen: false,
      notesOpen: false,
      migratorOpen: false,
      overflowOpen: false,
      bookmarksOpen: false,
      historyOpen: false,
      tabContextMenu: null,
      omniboxDropdownOpen: false,
    });
    invoke("set_overlay_visible", { visible: false }).catch(() => {});
  },

  dismissScreenshotPreview: () => set({ screenshotPreview: null }),

  refreshDownloads: async () => {
    const downloads = await invoke<DownloadItem[]>("get_downloads").catch(() => []);
    set({ downloads });
  },

  clearDownloads: async () => {
    await invoke("clear_downloads").catch(() => {});
    set({ downloads: [] });
  },

  refreshUserscripts: async () => {
    const userscripts = await invoke<UserscriptItem[]>("get_userscripts").catch(() => []);
    set({ userscripts });
  },

  refreshExtensions: async () => {
    const extensions = await invoke<ExtensionItem[]>("list_extensions").catch(() => []);
    set({ extensions });
  },

  setAiPanelOpen: (aiPanelOpen) => {
    set({ aiPanelOpen });
    get().syncChromeLayout();
  },

  refreshAiConfig: async () => {
    const aiConfig = await invoke<AiConfig>("get_ai_config").catch(() => get().aiConfig);
    set({ aiConfig });
  },

  setWakeModeEnabled: (wakeModeEnabled) => set({ wakeModeEnabled }),

  sendAiTextTurn: async (prompt) => {
    const trimmed = prompt.trim();
    if (!trimmed) return;
    stopSpeaking();
    const userMsg: AiChatMessage = {
      id: `u-${Date.now()}`,
      role: "user",
      text: trimmed,
      timestamp: Date.now(),
    };
    const historySlice = get()
      .aiMessages.slice(-8)
      .filter((m) => m.role === "user" || m.role === "assistant")
      .map((m) => ({ role: m.role, text: m.text }));

    set((state) => ({
      aiMessages: [...state.aiMessages, userMsg],
      voiceState: "PROCESSING",
      aiError: null,
    }));

    try {
      const res = await invoke<AiTurnResponse>("ai_send_turn", {
        req: {
          text: trimmed,
          audioBase64: null,
          audioMime: null,
          history: historySlice,
        },
      });
      const replyMsg: AiChatMessage = {
        id: `a-${Date.now()}`,
        role: "assistant",
        text: res.reply,
        tools: res.toolsUsed,
        timestamp: Date.now(),
      };
      set((state) => ({
        aiMessages: [...state.aiMessages, replyMsg],
      }));

      const cfg = get().aiConfig;
      const lang = /[\u0600-\u06FF]/.test(res.reply) ? "ar" : "en";
      if (get().pendingAiConfirmation) {
        set({ voiceState: "AWAITING_CONFIRMATION" });
      } else if (cfg.ttsEnabled && res.reply) {
        // Iron Law #9: Anti-echo lock during SPEAKING
        activeRecorder?.cancel();
        activeRecorder = null;
        speakJarvisReply(
          res.reply,
          lang,
          cfg.ttsSpeed,
          cfg.ttsVoice,
          () => set({ voiceState: "SPEAKING" }),
          () => set({ voiceState: "IDLE" })
        );
      } else {
        set({ voiceState: "IDLE" });
      }
    } catch (err) {
      const msg = String(err);
      set((state) => ({
        voiceState: "ERROR",
        aiError: msg,
        aiMessages: [
          ...state.aiMessages,
          { id: `e-${Date.now()}`, role: "system", text: msg, timestamp: Date.now() },
        ],
      }));
    }
  },

  toggleVoiceTurn: async () => {
    const cur = get().voiceState;

    // Instant Barge-in if speaking or awaiting processing
    if (cur === "SPEAKING") {
      stopSpeaking();
      set({ voiceState: "IDLE" });
    }
    if (cur === "LISTENING" && activeRecorder) {
      activeRecorder.stop();
      return;
    }

    if (!get().aiConfig.hasApiKey) {
      set({
        aiPanelOpen: true,
        voiceState: "ERROR",
        aiError: "Add a Gemini API key in Settings -> Kova AI to activate Jarvis.",
      });
      get().syncChromeLayout();
      return;
    }

    stopSpeaking();
    playChime("start");
    set({ aiPanelOpen: true, voiceState: "LISTENING", audioLevel: 0, aiError: null });
    get().syncChromeLayout();

    const session = new VoiceCaptureSession();
    activeRecorder = session;

    try {
      const captured = await session.capture((lvl) => set({ audioLevel: lvl }));
      activeRecorder = null;
      set({ audioLevel: 0 });
      if (!captured) {
        set({ voiceState: "IDLE" });
        return;
      }

      set({ voiceState: "PROCESSING" });
      const historySlice = get()
        .aiMessages.slice(-8)
        .filter((m) => m.role === "user" || m.role === "assistant")
        .map((m) => ({ role: m.role, text: m.text }));

      set((state) => ({
        aiMessages: [
          ...state.aiMessages,
          {
            id: `u-${Date.now()}`,
            role: "user",
            text: "🎙️ [Voice command]",
            timestamp: Date.now(),
          },
        ],
      }));

      const res = await invoke<AiTurnResponse>("ai_send_turn", {
        req: {
          text: null,
          audioBase64: captured.audioBase64,
          audioMime: captured.mimeType,
          history: historySlice,
        },
      });

      set((state) => ({
        aiMessages: [
          ...state.aiMessages,
          {
            id: `a-${Date.now()}`,
            role: "assistant",
            text: res.reply,
            tools: res.toolsUsed,
            timestamp: Date.now(),
          },
        ],
      }));

      const cfg = get().aiConfig;
      const lang = /[\u0600-\u06FF]/.test(res.reply) ? "ar" : "en";
      if (get().pendingAiConfirmation) {
        set({ voiceState: "AWAITING_CONFIRMATION" });
      } else if (cfg.ttsEnabled && res.reply) {
        speakJarvisReply(
          res.reply,
          lang,
          cfg.ttsSpeed,
          cfg.ttsVoice,
          () => set({ voiceState: "SPEAKING" }),
          () => set({ voiceState: "IDLE" })
        );
      } else {
        set({ voiceState: "IDLE" });
      }
    } catch (err) {
      activeRecorder = null;
      set({
        audioLevel: 0,
        voiceState: "ERROR",
        aiError: String(err),
      });
    }
  },

  stopVoiceSession: () => {
    activeRecorder?.cancel();
    activeRecorder = null;
    stopSpeaking();
    set({ voiceState: "IDLE", audioLevel: 0 });
  },

  resolveAiConfirmation: async (actionId, approved) => {
    try {
      await invoke("resolve_ai_confirmation", { actionId, approved });
      set((state) => ({
        pendingAiConfirmation: null,
        voiceState: "IDLE",
        aiMessages: [
          ...state.aiMessages,
          {
            id: `sys-${Date.now()}`,
            role: "system",
            text: approved
              ? "Action confirmed by user and executed."
              : "Action blocked/cancelled by user.",
            timestamp: Date.now(),
          },
        ],
      }));
    } catch (err) {
      set({
        pendingAiConfirmation: null,
        voiceState: "ERROR",
        aiError: String(err),
      });
    }
  },

  organizeTabsWithAi: async () => {
    try {
      const msg = await invoke<string>("organize_tabs_with_ai");
      const [tabs, groups] = await Promise.all([
        invoke<TabRecord[]>("get_tabs"),
        invoke<TabGroup[]>("get_tab_groups"),
      ]);
      set({ tabs, tabGroups: groups });
      get().showToast(msg, "success");
    } catch (err) {
      get().showToast(String(err), "error");
    }
  },
}));
