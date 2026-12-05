import { create } from "zustand";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type {
  ActivePopover,
  AdblockStatus,
  AiChatMessage,
  AiConfirmationPayload,
  BookmarkItem,
  DownloadItem,
  FindInPageResult,
  HistoryItem,
  PerformanceStats,
  PrivacyStat,
  Profile,
  ReadingListItem,
  SearchEngineItem,
  SelectionActionPayload,
  SplitViewState,
  TabGroup,
  TabRecord,
  TabSleepPayload,
  TabUpdatedPayload,
  UserscriptItem,
  VoiceFsmState,
} from "../types/browser";

export type SettingsTabId =
  | "general"
  | "tabs"
  | "privacy"
  | "profiles"
  | "extensions"
  | "userscripts"
  | "bridges"
  | "ai"
  | "appearance";

interface BrowserState {
  tabs: TabRecord[];
  activeTabId: string | null;
  activeGroupId: string | null;
  tabGroups: TabGroup[];
  profiles: Profile[];
  activeProfileId: string;
  bookmarks: BookmarkItem[];
  readingList: ReadingListItem[];
  history: HistoryItem[];
  frequentlyVisited: HistoryItem[];
  privacyStats: PrivacyStat[];
  adblockStatus: AdblockStatus;
  downloads: DownloadItem[];
  userscripts: UserscriptItem[];
  searchEngines: SearchEngineItem[];
  sidebarOpen: boolean;
  tabOverviewOpen: boolean;
  activePopover: ActivePopover;
  urlBarFocused: boolean;
  pendingUrlBarFocus: boolean;
  windowFocused: boolean;
  initialized: boolean;
  findBarOpen: boolean;
  findResult: FindInPageResult | null;
  omniboxOpen: boolean;
  settingsInitialTab: SettingsTabId;

  initialize: () => Promise<void>;
  bindEvents: () => () => void;

  setSidebarOpen: (open: boolean) => void;
  toggleSidebar: () => void;
  setTabOverviewOpen: (open: boolean) => void;
  setActivePopover: (popover: ActivePopover) => void;
  openSettings: (tab?: SettingsTabId) => void;
  setUrlBarFocused: (focused: boolean) => void;
  requestUrlBarFocus: () => void;
  consumeUrlBarFocus: () => void;
  setWindowFocused: (focused: boolean) => void;
  setActiveGroupId: (groupId: string | null) => void;
  setFindBarOpen: (open: boolean) => void;
  toggleFindBar: () => void;
  findInPage: (query: string, forward?: boolean) => Promise<void>;
  setOmniboxOpen: (open: boolean) => void;

  createTab: (
    url?: string,
    isPrivate?: boolean,
    groupId?: string | null,
    focusUrlBar?: boolean
  ) => Promise<TabRecord | null>;
  closeTab: (tabId: string) => Promise<void>;
  reopenClosedTab: () => Promise<void>;
  activateTab: (tabId: string) => Promise<void>;
  navigateTab: (tabId: string, url: string) => Promise<void>;
  reloadTab: (tabId: string) => Promise<void>;
  stopTab: (tabId: string) => Promise<void>;
  goBack: (tabId: string) => Promise<void>;
  goForward: (tabId: string) => Promise<void>;
  pinTab: (tabId: string) => Promise<void>;
  muteTab: (tabId: string) => Promise<void>;
  duplicateTab: (tabId: string) => Promise<void>;
  reorderTabs: (orderedIds: string[]) => Promise<void>;
  zoomTab: (tabId: string, zoomLevel: number) => Promise<void>;
  openDevtools: (tabId: string) => Promise<void>;
  toggleReaderMode: (tabId: string) => Promise<void>;

  createTabGroup: (name: string, color: string) => Promise<void>;
  renameTabGroup: (id: string, name: string) => Promise<void>;
  deleteTabGroup: (id: string) => Promise<void>;
  assignTabToGroup: (tabId: string, groupId: string | null) => Promise<void>;

  createProfile: (name: string, color: string, icon: string) => Promise<void>;
  switchProfile: (profileId: string) => Promise<void>;
  deleteProfile: (id: string) => Promise<void>;

  addBookmark: (
    parentId: string | null,
    title: string,
    url: string | null,
    favicon: string | null,
    isFolder: boolean
  ) => Promise<void>;
  deleteBookmark: (id: string) => Promise<void>;

  addToReadingList: (
    url: string,
    title: string,
    excerpt?: string | null,
    favicon?: string | null
  ) => Promise<void>;
  toggleReadingListRead: (id: string) => Promise<void>;
  deleteReadingListItem: (id: string) => Promise<void>;

  refreshHistory: () => Promise<void>;
  clearHistory: () => Promise<void>;
  refreshPrivacy: () => Promise<void>;
  toggleAdblockGlobal: () => Promise<void>;
  toggleAdblockDomain: (domain: string) => Promise<void>;
  updateFilterLists: () => Promise<number>;
  refreshDownloads: () => Promise<void>;
  startDownload: (url: string) => Promise<void>;
  openDownloadFile: (filepath: string) => Promise<void>;
  showDownloadInExplorer: (filepath: string) => Promise<void>;
  clearDownloads: () => Promise<void>;
  refreshUserscripts: () => Promise<void>;
  saveUserscript: (
    id: string | null,
    name: string,
    matchPattern: string,
    code: string,
    enabled: boolean
  ) => Promise<UserscriptItem | null>;
  toggleUserscript: (id: string) => Promise<void>;
  deleteUserscript: (id: string) => Promise<void>;

  performanceStats: PerformanceStats | null;
  sleepTab: (tabId: string) => Promise<void>;
  purgeRamNow: () => Promise<void>;
  getPerformanceStats: () => Promise<void>;
  setPerformanceMode: (mode: string) => Promise<void>;

  aiPanelOpen: boolean;
  aiHistory: AiChatMessage[];
  aiVoiceState: VoiceFsmState;
  aiConfirmation: AiConfirmationPayload | null;
  aiPendingPrompt: { id: number; prompt: string } | null;
  jarvisToggleTick: number;
  commandPaletteOpen: boolean;
  splitView: SplitViewState | null;
  privacyBlur: boolean;

  setAiPanelOpen: (open: boolean) => void;
  toggleAiPanel: () => void;
  addAiMessage: (msg: AiChatMessage) => void;
  clearAiHistory: () => void;
  setAiVoiceState: (state: VoiceFsmState) => void;
  resolveAiConfirmation: (actionId: string, approved: boolean) => Promise<void>;
  consumeAiPendingPrompt: () => void;
  triggerJarvisVoice: () => void;
  triggerSelectionAiAction: (payload: SelectionActionPayload) => void;
  setCommandPaletteOpen: (open: boolean) => void;
  toggleCommandPalette: () => void;
  openSplitView: (leftTabId: string, rightTabId: string) => Promise<void>;
  setSplitViewRatio: (ratio: number) => Promise<void>;
  closeSplitView: () => Promise<void>;
  togglePrivacyBlur: (enabled?: boolean) => Promise<void>;
  organizeTabsWithAi: () => Promise<string>;
}

function sortTabs(tabs: TabRecord[]): TabRecord[] {
  return [...tabs].sort((a, b) => {
    if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
    return a.position - b.position;
  });
}

export const useBrowserStore = create<BrowserState>((set, get) => ({
  tabs: [],
  activeTabId: null,
  activeGroupId: null,
  tabGroups: [],
  profiles: [],
  activeProfileId: "default",
  bookmarks: [],
  readingList: [],
  history: [],
  frequentlyVisited: [],
  privacyStats: [],
  adblockStatus: {
    globalEnabled: true,
    whitelistedDomains: [],
    totalBlocked: 0,
  },
  downloads: [],
  userscripts: [],
  searchEngines: [],
  sidebarOpen: false,
  tabOverviewOpen: false,
  activePopover: "none",
  urlBarFocused: false,
  pendingUrlBarFocus: false,
  windowFocused: true,
  initialized: false,
  findBarOpen: false,
  findResult: null,
  omniboxOpen: false,
  settingsInitialTab: "general",
  performanceStats: null,
  aiPanelOpen: false,
  aiHistory: [],
  aiVoiceState: "IDLE",
  aiConfirmation: null,
  aiPendingPrompt: null,
  jarvisToggleTick: 0,
  commandPaletteOpen: false,
  splitView: null,
  privacyBlur: false,

  initialize: async () => {
    try {
      const [
        tabs,
        tabGroups,
        profiles,
        bookmarks,
        readingList,
        history,
        frequentlyVisited,
        privacyStats,
        adblockStatus,
        downloads,
        userscripts,
        searchEngines,
      ] = await Promise.all([
        invoke<TabRecord[]>("get_tabs"),
        invoke<TabGroup[]>("get_tab_groups"),
        invoke<Profile[]>("get_profiles"),
        invoke<BookmarkItem[]>("get_bookmarks"),
        invoke<ReadingListItem[]>("get_reading_list"),
        invoke<HistoryItem[]>("get_history", { limit: 100 }),
        invoke<HistoryItem[]>("get_frequently_visited", { limit: 12 }),
        invoke<PrivacyStat[]>("get_privacy_stats"),
        invoke<AdblockStatus>("get_adblock_status"),
        invoke<DownloadItem[]>("get_downloads"),
        invoke<UserscriptItem[]>("get_userscripts"),
        invoke<SearchEngineItem[]>("get_search_engines"),
      ]);

      const defaultProfile = profiles.find((p) => p.isDefault) || profiles[0];
      set({
        tabs: sortTabs(tabs),
        tabGroups,
        profiles,
        activeProfileId: defaultProfile?.id ?? "default",
        bookmarks,
        readingList,
        history,
        frequentlyVisited,
        privacyStats,
        adblockStatus,
        downloads,
        userscripts,
        searchEngines,
        initialized: true,
      });

      if (tabs.length === 0) {
        await get().createTab("sequoia://start", false, null, false);
      } else {
        const mostRecent = [...tabs].sort((a, b) => b.lastAccessed - a.lastAccessed)[0];
        if (mostRecent) {
          await get().activateTab(mostRecent.id);
        }
      }

      const launchUrls = await invoke<string[]>("take_pending_launch_urls").catch(
        () => [] as string[]
      );
      for (const launchUrl of launchUrls) {
        await get().createTab(launchUrl, false, null, false);
      }
    } catch {
      set({ initialized: true });
    }
  },

  bindEvents: () => {
    let disposed = false;
    const unlisteners: Array<() => void> = [];

    const setup = async () => {
      const u1 = await listen<TabUpdatedPayload>("tab-updated", (event) => {
        const p = event.payload;
        set((state) => ({
          tabs: state.tabs.map((t) =>
            t.id === p.tabId
              ? {
                  ...t,
                  url: p.url,
                  title: p.title || t.title,
                  favicon: p.favicon ?? t.favicon,
                  isLoading: p.isLoading,
                  canGoBack: p.canGoBack,
                  canGoForward: p.canGoForward,
                  isSecure: p.isSecure,
                  themeColor: p.themeColor,
                  isSleeping: p.isSleeping,
                  isPlayingAudio: p.isPlayingAudio,
                  blockedCount: p.blockedCount,
                }
              : t
          ),
        }));
        if (!p.isLoading) {
          get().refreshHistory();
        }
      });
      if (disposed) u1();
      else unlisteners.push(u1);

      const u2 = await listen<string>("open-url-in-new-tab", (event) => {
        if (event.payload) {
          get().createTab(event.payload);
        }
      });
      if (disposed) u2();
      else unlisteners.push(u2);

      const u3 = await listen<string>("privacy-stats-updated", () => {
        get().refreshPrivacy();
      });
      if (disposed) u3();
      else unlisteners.push(u3);

      const u4 = await listen<DownloadItem>("download-updated", (event) => {
        const item = event.payload;
        set((state) => {
          const exists = state.downloads.some((d) => d.id === item.id);
          const downloads = exists
            ? state.downloads.map((d) => (d.id === item.id ? item : d))
            : [item, ...state.downloads];
          return { downloads };
        });
      });
      if (disposed) u4();
      else unlisteners.push(u4);

      const u5 = await listen<FindInPageResult>("find-in-page-result", (event) => {
        set({ findResult: event.payload });
      });
      if (disposed) u5();
      else unlisteners.push(u5);

      const u6 = await listen<TabSleepPayload>("tab-sleep-changed", (event) => {
        const { tabId, isSleeping } = event.payload;
        set((state) => ({
          tabs: state.tabs.map((t) =>
            t.id === tabId ? { ...t, isSleeping, isLoading: false } : t
          ),
        }));
      });
      if (disposed) u6();
      else unlisteners.push(u6);

      const u7 = await listen<string>("native-shortcut", (event) => {
        const action = event.payload;
        const st = get();
        const activeTab = st.tabs.find((t) => t.id === st.activeTabId);
        const visible = st.activeGroupId
          ? st.tabs.filter((t) => t.groupId === st.activeGroupId)
          : st.tabs;

        switch (action) {
          case "new-tab":
            st.createTab("sequoia://start");
            break;
          case "new-private-tab":
            st.createTab("sequoia://start", true);
            break;
          case "close-tab":
            if (st.activeTabId) st.closeTab(st.activeTabId);
            break;
          case "reopen-closed-tab":
            st.reopenClosedTab();
            break;
          case "focus-omnibox":
            st.requestUrlBarFocus();
            break;
          case "reload-tab":
            if (st.activeTabId) st.reloadTab(st.activeTabId);
            break;
          case "go-back":
            if (st.activeTabId) st.goBack(st.activeTabId);
            break;
          case "go-forward":
            if (st.activeTabId) st.goForward(st.activeTabId);
            break;
          case "toggle-find":
            st.toggleFindBar();
            break;
          case "toggle-sidebar":
            st.toggleSidebar();
            break;
          case "toggle-reader":
            if (st.activeTabId && activeTab?.url !== "sequoia://start") {
              st.toggleReaderMode(st.activeTabId);
            }
            break;
          case "bookmark-page":
            if (activeTab && activeTab.url !== "sequoia://start") {
              st.addBookmark(
                "favorites",
                activeTab.title || activeTab.url,
                activeTab.url,
                activeTab.favicon,
                false
              );
            }
            break;
          case "toggle-downloads":
            st.setActivePopover(
              st.activePopover === "downloads" ? "none" : "downloads"
            );
            break;
          case "open-settings":
            st.openSettings("general");
            break;
          case "open-devtools":
            if (st.activeTabId && activeTab?.url !== "sequoia://start") {
              st.openDevtools(st.activeTabId);
            }
            break;
          case "toggle-fullscreen":
            invoke("win_toggle_fullscreen").catch(() => {});
            break;
          case "zoom-in":
            if (st.activeTabId && activeTab) {
              st.zoomTab(st.activeTabId, activeTab.zoomLevel + 0.1);
            }
            break;
          case "zoom-out":
            if (st.activeTabId && activeTab) {
              st.zoomTab(st.activeTabId, activeTab.zoomLevel - 0.1);
            }
            break;
          case "zoom-reset":
            if (st.activeTabId) {
              st.zoomTab(st.activeTabId, 1.0);
            }
            break;
          case "next-tab":
          case "prev-tab":
            if (visible.length > 1 && st.activeTabId) {
              const idx = visible.findIndex((t) => t.id === st.activeTabId);
              const nextIdx =
                action === "prev-tab"
                  ? (idx - 1 + visible.length) % visible.length
                  : (idx + 1) % visible.length;
              st.activateTab(visible[nextIdx].id);
            }
            break;
          case "toggle-jarvis":
            st.triggerJarvisVoice();
            break;
          case "open-command-palette":
            st.toggleCommandPalette();
            break;
          case "toggle-ai-panel":
            st.toggleAiPanel();
            break;
          case "toggle-split-view":
            if (st.splitView) {
              st.closeSplitView();
            } else if (st.activeTabId) {
              const partner = st.tabs.find(
                (t) => t.id !== st.activeTabId && t.url !== "sequoia://start"
              );
              if (partner) {
                st.openSplitView(st.activeTabId, partner.id);
              }
            }
            break;
          case "toggle-privacy-blur":
            st.togglePrivacyBlur();
            break;
          default:
            if (action.startsWith("tab-") && visible.length > 0) {
              const num = Number(action.slice(4));
              const target =
                num === 9 ? visible[visible.length - 1] : visible[num - 1];
              if (target) st.activateTab(target.id);
            }
        }
      });
      if (disposed) u7();
      else unlisteners.push(u7);

      const u8 = await listen<AiConfirmationPayload>(
        "ai-confirmation-required",
        (event) => {
          set({
            aiConfirmation: event.payload,
            aiVoiceState: "AWAITING_CONFIRMATION",
            aiPanelOpen: true,
          });
        }
      );
      if (disposed) u8();
      else unlisteners.push(u8);

      const u9 = await listen<SplitViewState | null>(
        "split-view-changed",
        (event) => {
          set({ splitView: event.payload });
        }
      );
      if (disposed) u9();
      else unlisteners.push(u9);

      const u10 = await listen<boolean>("privacy-blur-changed", (event) => {
        set({ privacyBlur: event.payload });
      });
      if (disposed) u10();
      else unlisteners.push(u10);

      const u11 = await listen<boolean>("tabs-reorganized", async () => {
        try {
          const [tabs, tabGroups] = await Promise.all([
            invoke<TabRecord[]>("get_tabs"),
            invoke<TabGroup[]>("get_tab_groups"),
          ]);
          set({ tabs: sortTabs(tabs), tabGroups });
        } catch {
          // ignore
        }
      });
      if (disposed) u11();
      else unlisteners.push(u11);

      const u12 = await listen<SelectionActionPayload>(
        "kova-selection-action",
        (event) => {
          get().triggerSelectionAiAction(event.payload);
        }
      );
      if (disposed) u12();
      else unlisteners.push(u12);

      const u13 = await listen<string>("ai-action-close-tab", (event) => {
        if (event.payload) get().closeTab(event.payload);
      });
      if (disposed) u13();
      else unlisteners.push(u13);

      const u14 = await listen<string>("ai-action-switch-tab", (event) => {
        if (event.payload) get().activateTab(event.payload);
      });
      if (disposed) u14();
      else unlisteners.push(u14);

      const u15 = await listen<{ tabId: string; url: string }>(
        "ai-action-navigate-tab",
        (event) => {
          if (event.payload?.tabId && event.payload?.url) {
            get().navigateTab(event.payload.tabId, event.payload.url);
          }
        }
      );
      if (disposed) u15();
      else unlisteners.push(u15);
    };

    setup().catch(() => {});

    return () => {
      disposed = true;
      for (const unlisten of unlisteners) {
        unlisten();
      }
    };
  },

  setSidebarOpen: (open) => set({ sidebarOpen: open }),
  toggleSidebar: () => set((s) => ({ sidebarOpen: !s.sidebarOpen })),
  setTabOverviewOpen: (open) => set({ tabOverviewOpen: open, activePopover: "none" }),
  setActivePopover: (popover) => set({ activePopover: popover }),
  openSettings: (tab = "general") =>
    set({
      settingsInitialTab: tab,
      activePopover: "settings",
      tabOverviewOpen: false,
    }),
  setUrlBarFocused: (focused) => set({ urlBarFocused: focused }),
  requestUrlBarFocus: () =>
    set({ urlBarFocused: true, pendingUrlBarFocus: true }),
  consumeUrlBarFocus: () => set({ pendingUrlBarFocus: false }),
  setWindowFocused: (focused) => set({ windowFocused: focused }),
  setActiveGroupId: (groupId) => set({ activeGroupId: groupId }),
  setFindBarOpen: (open) => {
    if (!open) {
      const tabId = get().activeTabId;
      if (tabId) {
        invoke("find_in_page", { tabId, query: "", forward: true }).catch(() => {});
      }
      set({ findBarOpen: false, findResult: null });
    } else {
      set({ findBarOpen: true });
    }
  },
  toggleFindBar: () => {
    const next = !get().findBarOpen;
    get().setFindBarOpen(next);
  },
  findInPage: async (query, forward = true) => {
    const tabId = get().activeTabId;
    if (!tabId) return;
    await invoke("find_in_page", { tabId, query, forward }).catch(() => {});
  },
  setOmniboxOpen: (open) => set({ omniboxOpen: open }),

  createTab: async (
    url = "sequoia://start",
    isPrivate = false,
    groupId,
    focusUrlBar
  ) => {
    const resolvedGroup = groupId !== undefined ? groupId : get().activeGroupId;
    const shouldFocus = focusUrlBar ?? url === "sequoia://start";
    try {
      const tab = await invoke<TabRecord>("create_tab", {
        url,
        isPrivate,
        groupId: resolvedGroup,
      });
      set((state) => ({
        tabs: sortTabs([...state.tabs, tab]),
        activeTabId: tab.id,
        tabOverviewOpen: false,
        urlBarFocused: shouldFocus,
        pendingUrlBarFocus: shouldFocus,
        omniboxOpen: false,
      }));
      return tab;
    } catch {
      return null;
    }
  },

  closeTab: async (tabId) => {
    const { tabs } = get();
    if (tabs.length <= 1) {
      await invoke("win_close").catch(() => {});
      return;
    }
    try {
      const nextActiveId = await invoke<string | null>("close_tab", { tabId });
      set((state) => ({
        tabs: state.tabs.filter((t) => t.id !== tabId),
        activeTabId: nextActiveId,
        urlBarFocused: false,
        omniboxOpen: false,
        pendingUrlBarFocus: false,
      }));
      if (nextActiveId) {
        await get().activateTab(nextActiveId);
      }
    } catch {
      // ignore
    }
  },

  reopenClosedTab: async () => {
    try {
      const reopened = await invoke<TabRecord | null>("reopen_closed_tab");
      if (reopened) {
        set((state) => ({
          tabs: sortTabs([...state.tabs, reopened]),
          activeTabId: reopened.id,
          urlBarFocused: false,
          omniboxOpen: false,
          pendingUrlBarFocus: false,
        }));
      }
    } catch {
      // ignore
    }
  },

  activateTab: async (tabId) => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    set({
      activeTabId: tabId,
      tabOverviewOpen: false,
      urlBarFocused: false,
      omniboxOpen: false,
      pendingUrlBarFocus: false,
    });
    await invoke("activate_tab", { tabId }).catch(() => {});
  },

  navigateTab: async (tabId, url) => {
    try {
      const updated = await invoke<TabRecord>("navigate_tab", { tabId, url });
      set((state) => ({
        tabs: state.tabs.map((t) => (t.id === tabId ? updated : t)),
      }));
      if (url === "sequoia://start") {
        get().refreshHistory();
      }
    } catch {
      // ignore
    }
  },

  reloadTab: async (tabId) => {
    await invoke("reload_tab", { tabId }).catch(() => {});
  },

  stopTab: async (tabId) => {
    await invoke("stop_tab", { tabId }).catch(() => {});
    set((state) => ({
      tabs: state.tabs.map((t) => (t.id === tabId ? { ...t, isLoading: false } : t)),
    }));
  },

  goBack: async (tabId) => {
    await invoke("go_back", { tabId }).catch(() => {});
  },

  goForward: async (tabId) => {
    await invoke("go_forward", { tabId }).catch(() => {});
  },

  pinTab: async (tabId) => {
    try {
      const isPinned = await invoke<boolean>("pin_tab", { tabId });
      set((state) => ({
        tabs: sortTabs(
          state.tabs.map((t) => (t.id === tabId ? { ...t, isPinned } : t))
        ),
      }));
    } catch {
      // ignore
    }
  },

  muteTab: async (tabId) => {
    try {
      const isMuted = await invoke<boolean>("mute_tab", { tabId });
      set((state) => ({
        tabs: state.tabs.map((t) => (t.id === tabId ? { ...t, isMuted } : t)),
      }));
    } catch {
      // ignore
    }
  },

  duplicateTab: async (tabId) => {
    try {
      const dup = await invoke<TabRecord>("duplicate_tab", { tabId });
      set((state) => ({
        tabs: sortTabs([...state.tabs, dup]),
        activeTabId: dup.id,
      }));
    } catch {
      // ignore
    }
  },

  reorderTabs: async (orderedIds) => {
    set((state) => {
      const posMap = new Map(orderedIds.map((id, i) => [id, i]));
      return {
        tabs: sortTabs(
          state.tabs.map((t) =>
            posMap.has(t.id) ? { ...t, position: posMap.get(t.id)! } : t
          )
        ),
      };
    });
    await invoke("reorder_tabs", { orderedIds }).catch(() => {});
  },

  zoomTab: async (tabId, zoomLevel) => {
    try {
      const applied = await invoke<number>("zoom_tab", { tabId, zoomLevel });
      set((state) => ({
        tabs: state.tabs.map((t) =>
          t.id === tabId ? { ...t, zoomLevel: applied } : t
        ),
      }));
    } catch {
      // ignore
    }
  },

  openDevtools: async (tabId) => {
    await invoke("open_devtools", { tabId }).catch(() => {});
  },

  toggleReaderMode: async (tabId) => {
    await invoke("toggle_reader_mode", {
      tabId,
      theme: null,
      fontFamily: null,
      fontSize: null,
    }).catch(() => {});
  },

  createTabGroup: async (name, color) => {
    try {
      const group = await invoke<TabGroup>("create_tab_group", { name, color });
      set((state) => ({
        tabGroups: [...state.tabGroups, group],
        activeGroupId: group.id,
      }));
    } catch {
      // ignore
    }
  },

  renameTabGroup: async (id, name) => {
    await invoke("rename_tab_group", { id, name }).catch(() => {});
    set((state) => ({
      tabGroups: state.tabGroups.map((g) => (g.id === id ? { ...g, name } : g)),
    }));
  },

  deleteTabGroup: async (id) => {
    await invoke("delete_tab_group", { id }).catch(() => {});
    set((state) => ({
      tabGroups: state.tabGroups.filter((g) => g.id !== id),
      activeGroupId: state.activeGroupId === id ? null : state.activeGroupId,
      tabs: state.tabs.map((t) => (t.groupId === id ? { ...t, groupId: null } : t)),
    }));
  },

  assignTabToGroup: async (tabId, groupId) => {
    await invoke("assign_tab_to_group", { tabId, groupId }).catch(() => {});
    set((state) => ({
      tabs: state.tabs.map((t) => (t.id === tabId ? { ...t, groupId } : t)),
    }));
  },

  createProfile: async (name, color, icon) => {
    try {
      const profile = await invoke<Profile>("create_profile", { name, color, icon });
      set((state) => ({ profiles: [...state.profiles, profile] }));
    } catch {
      // ignore
    }
  },

  switchProfile: async (profileId) => {
    try {
      const loadedTabs = await invoke<TabRecord[]>("switch_profile", { profileId });
      const [tabGroups, history, frequentlyVisited] = await Promise.all([
        invoke<TabGroup[]>("get_tab_groups"),
        invoke<HistoryItem[]>("get_history", { limit: 100 }),
        invoke<HistoryItem[]>("get_frequently_visited", { limit: 12 }),
      ]);

      set({
        activeProfileId: profileId,
        activeGroupId: null,
        tabs: sortTabs(loadedTabs),
        tabGroups,
        history,
        frequentlyVisited,
      });

      if (loadedTabs.length === 0) {
        await get().createTab("sequoia://start", false, null, false);
      } else {
        const mostRecent = [...loadedTabs].sort(
          (a, b) => b.lastAccessed - a.lastAccessed
        )[0];
        if (mostRecent) {
          await get().activateTab(mostRecent.id);
        }
      }
    } catch {
      // ignore
    }
  },

  deleteProfile: async (id) => {
    await invoke("delete_profile", { id }).catch(() => {});
    set((state) => ({
      profiles: state.profiles.filter((p) => p.id !== id),
    }));
  },

  addBookmark: async (parentId, title, url, favicon, isFolder) => {
    try {
      const item = await invoke<BookmarkItem>("add_bookmark", {
        parentId,
        title,
        url,
        favicon,
        isFolder,
      });
      set((state) => ({ bookmarks: [...state.bookmarks, item] }));
    } catch {
      // ignore
    }
  },

  deleteBookmark: async (id) => {
    await invoke("delete_bookmark", { id }).catch(() => {});
    set((state) => ({
      bookmarks: state.bookmarks.filter((b) => b.id !== id && b.parentId !== id),
    }));
  },

  addToReadingList: async (url, title, excerpt = null, favicon = null) => {
    try {
      const item = await invoke<ReadingListItem>("add_to_reading_list", {
        url,
        title,
        excerpt,
        favicon,
      });
      set((state) => ({ readingList: [item, ...state.readingList] }));
    } catch {
      // ignore
    }
  },

  toggleReadingListRead: async (id) => {
    try {
      const isRead = await invoke<boolean>("toggle_reading_list_read", { id });
      set((state) => ({
        readingList: state.readingList.map((item) =>
          item.id === id ? { ...item, isRead } : item
        ),
      }));
    } catch {
      // ignore
    }
  },

  deleteReadingListItem: async (id) => {
    await invoke("delete_reading_list_item", { id }).catch(() => {});
    set((state) => ({
      readingList: state.readingList.filter((item) => item.id !== id),
    }));
  },

  refreshHistory: async () => {
    try {
      const [history, frequentlyVisited] = await Promise.all([
        invoke<HistoryItem[]>("get_history", { limit: 100 }),
        invoke<HistoryItem[]>("get_frequently_visited", { limit: 12 }),
      ]);
      set({ history, frequentlyVisited });
    } catch {
      // ignore
    }
  },

  clearHistory: async () => {
    await invoke("clear_history").catch(() => {});
    set({ history: [], frequentlyVisited: [] });
  },

  refreshPrivacy: async () => {
    try {
      const [privacyStats, adblockStatus] = await Promise.all([
        invoke<PrivacyStat[]>("get_privacy_stats"),
        invoke<AdblockStatus>("get_adblock_status"),
      ]);
      set({ privacyStats, adblockStatus });
    } catch {
      // ignore
    }
  },

  toggleAdblockGlobal: async () => {
    try {
      const globalEnabled = await invoke<boolean>("toggle_adblock_global");
      set((state) => ({
        adblockStatus: { ...state.adblockStatus, globalEnabled },
      }));
    } catch {
      // ignore
    }
  },

  toggleAdblockDomain: async (domain) => {
    try {
      await invoke<boolean>("toggle_adblock_domain", { domain });
      await get().refreshPrivacy();
    } catch {
      // ignore
    }
  },

  updateFilterLists: async () => {
    const count = await invoke<number>("update_filter_lists");
    await get().refreshPrivacy();
    return count;
  },

  refreshDownloads: async () => {
    try {
      const downloads = await invoke<DownloadItem[]>("get_downloads");
      set({ downloads });
    } catch {
      // ignore
    }
  },

  startDownload: async (url) => {
    await invoke<DownloadItem>("start_download", { url });
    await get().refreshDownloads();
  },

  openDownloadFile: async (filepath) => {
    await invoke("open_download_file", { filepath }).catch(() => {});
  },

  showDownloadInExplorer: async (filepath) => {
    await invoke("show_in_explorer", { filepath }).catch(() => {});
  },

  clearDownloads: async () => {
    await invoke("clear_downloads").catch(() => {});
    set({ downloads: [] });
  },

  refreshUserscripts: async () => {
    try {
      const userscripts = await invoke<UserscriptItem[]>("get_userscripts");
      set({ userscripts });
    } catch {
      // ignore
    }
  },

  saveUserscript: async (id, name, matchPattern, code, enabled) => {
    try {
      const saved = await invoke<UserscriptItem>("save_userscript", {
        id,
        name,
        matchPattern,
        code,
        enabled,
      });
      await get().refreshUserscripts();
      return saved;
    } catch {
      return null;
    }
  },

  toggleUserscript: async (id) => {
    await invoke<boolean>("toggle_userscript", { id }).catch(() => {});
    await get().refreshUserscripts();
  },

  deleteUserscript: async (id) => {
    await invoke("delete_userscript", { id }).catch(() => {});
    await get().refreshUserscripts();
  },

  sleepTab: async (tabId) => {
    try {
      await invoke<boolean>("sleep_tab", { tabId });
    } catch {
      // ignore
    }
  },

  purgeRamNow: async () => {
    try {
      const performanceStats = await invoke<PerformanceStats>("purge_ram_now");
      set({ performanceStats });
    } catch {
      // ignore
    }
  },

  getPerformanceStats: async () => {
    try {
      const performanceStats = await invoke<PerformanceStats>("get_performance_stats");
      set({ performanceStats });
    } catch {
      // ignore
    }
  },

  setPerformanceMode: async (mode) => {
    await invoke("set_performance_mode", { mode }).catch(() => {});
    await get().getPerformanceStats();
  },

  setAiPanelOpen: (open) => set({ aiPanelOpen: open }),

  toggleAiPanel: () => set((s) => ({ aiPanelOpen: !s.aiPanelOpen })),

  addAiMessage: (msg) =>
    set((s) => ({ aiHistory: [...s.aiHistory.slice(-49), msg] })),

  clearAiHistory: () => set({ aiHistory: [] }),

  setAiVoiceState: (aiVoiceState) => set({ aiVoiceState }),

  resolveAiConfirmation: async (actionId, approved) => {
    set({ aiConfirmation: null });
    await invoke("resolve_ai_confirmation", { actionId, approved }).catch(
      () => {}
    );
  },

  consumeAiPendingPrompt: () => set({ aiPendingPrompt: null }),

  triggerJarvisVoice: () =>
    set((s) => ({
      aiPanelOpen: true,
      jarvisToggleTick: s.jarvisToggleTick + 1,
    })),

  triggerSelectionAiAction: (payload) => {
    const snippet = payload.text.trim();
    if (!snippet) return;
    const prefix =
      payload.action === "summarize"
        ? "Summarize the following selected text clearly:"
        : payload.action === "translate"
          ? "Translate this text between Arabic and English naturally (auto-detect source language):"
          : "Explain the following selected text concisely:";
    set({
      aiPanelOpen: true,
      aiPendingPrompt: {
        id: Date.now(),
        prompt: `${prefix}\n\n"${snippet}"`,
      },
    });
  },

  setCommandPaletteOpen: (open) => set({ commandPaletteOpen: open }),

  toggleCommandPalette: () =>
    set((s) => ({ commandPaletteOpen: !s.commandPaletteOpen })),

  openSplitView: async (leftTabId, rightTabId) => {
    try {
      const splitView = await invoke<SplitViewState>("open_split_view", {
        leftTabId,
        rightTabId,
      });
      set({ splitView });
    } catch {
      // ignore
    }
  },

  setSplitViewRatio: async (ratio) => {
    try {
      const splitView = await invoke<SplitViewState | null>(
        "set_split_view_ratio",
        { ratio }
      );
      set({ splitView });
    } catch {
      // ignore
    }
  },

  closeSplitView: async () => {
    await invoke("close_split_view").catch(() => {});
    set({ splitView: null });
  },

  togglePrivacyBlur: async (enabled) => {
    try {
      const next = enabled ?? !get().privacyBlur;
      const actual = await invoke<boolean>("toggle_privacy_blur", {
        enabled: next,
      });
      set({ privacyBlur: actual });
    } catch {
      // ignore
    }
  },

  organizeTabsWithAi: async () => {
    const summary = await invoke<string>("organize_tabs_with_ai");
    try {
      const [tabs, tabGroups] = await Promise.all([
        invoke<TabRecord[]>("get_tabs"),
        invoke<TabGroup[]>("get_tab_groups"),
      ]);
      set({ tabs: sortTabs(tabs), tabGroups });
    } catch {
      // ignore
    }
    return summary;
  },
}));
