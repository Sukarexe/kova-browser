import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { AiConfirmationModal } from "./components/ai/AiConfirmationModal";
import { KovaAiPanel } from "./components/ai/KovaAiPanel";
import { BraveMigratorModal } from "./components/overlays/BraveMigratorModal";
import { CommandPalette } from "./components/overlays/CommandPalette";
import { DownloadsPopover } from "./components/overlays/DownloadsPopover";
import { FindInPageBar } from "./components/overlays/FindInPageBar";
import { PerformancePopover } from "./components/overlays/PerformancePopover";
import { PrivacyPopover } from "./components/overlays/PrivacyPopover";
import { UserscriptsPopover } from "./components/overlays/UserscriptsPopover";
import { SettingsModal } from "./components/settings/SettingsModal";
import { Sidebar } from "./components/sidebar/Sidebar";
import { StartPage } from "./components/startpage/StartPage";
import { SeparateTabBar } from "./components/tabs/SeparateTabBar";
import { TabOverview } from "./components/tabs/TabOverview";
import { Toolbar } from "./components/titlebar/Toolbar";
import { useKeyboardShortcuts } from "./hooks/useKeyboardShortcuts";
import { useOverlayGuard } from "./hooks/useOverlayGuard";
import { useBrowserStore } from "./store/useBrowserStore";
import { useSettingsStore } from "./store/useSettingsStore";

export default function App() {
  useKeyboardShortcuts();

  const loadSettings = useSettingsStore((s) => s.loadSettings);
  const resolvedTheme = useSettingsStore((s) => s.resolvedTheme);
  const vibrancyMode = useSettingsStore((s) => s.vibrancyMode);
  const tabLayout = useSettingsStore((s) => s.tabLayout);

  const initialize = useBrowserStore((s) => s.initialize);
  const bindEvents = useBrowserStore((s) => s.bindEvents);
  const setWindowFocused = useBrowserStore((s) => s.setWindowFocused);
  const sidebarOpen = useBrowserStore((s) => s.sidebarOpen);
  const tabOverviewOpen = useBrowserStore((s) => s.tabOverviewOpen);
  const activePopover = useBrowserStore((s) => s.activePopover);
  const omniboxOpen = useBrowserStore((s) => s.omniboxOpen);
  const findBarOpen = useBrowserStore((s) => s.findBarOpen);
  const activeTabId = useBrowserStore((s) => s.activeTabId);
  const aiPanelOpen = useBrowserStore((s) => s.aiPanelOpen);
  const splitView = useBrowserStore((s) => s.splitView);
  const setSplitViewRatio = useBrowserStore((s) => s.setSplitViewRatio);
  const closeSplitView = useBrowserStore((s) => s.closeSplitView);
  const activeTab = useBrowserStore((s) =>
    s.tabs.find((t) => t.id === s.activeTabId)
  );

  const viewportRef = useRef<HTMLDivElement>(null);
  const [htmlFullscreen, setHtmlFullscreen] = useState(false);

  useEffect(() => {
    let cleanupTheme = () => {};
    loadSettings().then((fn) => {
      cleanupTheme = fn;
    });
    initialize();
    const unbind = bindEvents();

    let disposed = false;
    let unlistenFs = () => {};
    listen<boolean>("html-fullscreen-changed", (ev) => {
      if (!disposed) setHtmlFullscreen(Boolean(ev.payload));
    })
      .then((fn) => {
        if (disposed) fn();
        else unlistenFs = fn;
      })
      .catch(() => {});

    const onFocus = () => setWindowFocused(true);
    const onBlur = () => setWindowFocused(false);
    window.addEventListener("focus", onFocus);
    window.addEventListener("blur", onBlur);

    return () => {
      disposed = true;
      unlistenFs();
      cleanupTheme();
      unbind();
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("blur", onBlur);
    };
  }, [loadSettings, initialize, bindEvents, setWindowFocused]);

  // Sync chrome layout metrics to Rust so synchronous WM_SIZE resizes always know insets
  useEffect(() => {
    invoke("set_chrome_layout", {
      tabLayout,
      sidebarOpen,
      findBarOpen,
      aiPanelOpen,
    }).catch(() => {});
  }, [tabLayout, sidebarOpen, findBarOpen, aiPanelOpen]);

  // Win32 Airspace protection: reference-counted overlay guard prevents leaked/clipped UI
  useOverlayGuard("tab-overview", tabOverviewOpen);
  useOverlayGuard("active-popover", activePopover !== "none");
  useOverlayGuard("omnibox", omniboxOpen);

  // Strict logical viewport synchronization (zero CSS lag)
  useEffect(() => {
    const syncBounds = () => {
      const el = viewportRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const isExternalPage = Boolean(
        (splitView && (splitView.leftTabId || splitView.rightTabId)) ||
          (activeTab && activeTab.url !== "sequoia://start" && !activeTab.isSleeping)
      );
      const visible =
        isExternalPage &&
        !tabOverviewOpen &&
        activePopover === "none" &&
        !omniboxOpen;

      invoke("sync_viewport_bounds", {
        x: Math.round(rect.left),
        y: Math.round(rect.top),
        width: Math.max(1, Math.round(rect.width)),
        height: Math.max(1, Math.round(rect.height)),
        visible,
      }).catch(() => {});
    };

    syncBounds();
    const observer = new ResizeObserver(syncBounds);
    if (viewportRef.current) {
      observer.observe(viewportRef.current);
    }
    window.addEventListener("resize", syncBounds);

    return () => {
      observer.disconnect();
      window.removeEventListener("resize", syncBounds);
    };
  }, [
    sidebarOpen,
    aiPanelOpen,
    splitView,
    tabLayout,
    tabOverviewOpen,
    activePopover,
    omniboxOpen,
    findBarOpen,
    activeTabId,
    activeTab?.url,
    activeTab?.isSleeping,
  ]);

  const isStartPage = !splitView && (!activeTab || activeTab.url === "sequoia://start");

  const startSplitDrag = (e: React.MouseEvent) => {
    e.preventDefault();
    const host = viewportRef.current;
    if (!host || !splitView) return;
    invoke("push_overlay", { id: "split-drag" }).catch(() => {});

    const onMove = (ev: MouseEvent) => {
      const rect = host.getBoundingClientRect();
      if (rect.width <= 0) return;
      const ratio = Math.min(0.75, Math.max(0.25, (ev.clientX - rect.left) / rect.width));
      setSplitViewRatio(ratio);
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
      window.removeEventListener("blur", onUp);
      invoke("pop_overlay", { id: "split-drag" }).catch(() => {});
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    window.addEventListener("blur", onUp);
  };

  return (
    <div
      data-theme={resolvedTheme}
      data-surface={vibrancyMode === "solid" ? "solid" : "glass"}
      data-private={activeTab?.isPrivate ? "true" : "false"}
      className="h-full w-full flex overflow-hidden"
    >
      {!htmlFullscreen && <Sidebar />}

      <div className="flex-1 flex flex-col min-w-0 h-full">
        {!htmlFullscreen && (
          <div className="relative z-[9999] shrink-0 pointer-events-auto select-none">
            <Toolbar />
            {tabLayout === "separate" && <SeparateTabBar />}
            <FindInPageBar />
            {splitView && (
              <div
                className="h-[26px] px-3 flex items-center justify-between text-[11px] border-b"
                style={{
                  backgroundColor: "var(--bg-toolbar)",
                  borderColor: "var(--border-subtle)",
                  color: "var(--text-secondary)",
                }}
              >
                <span>
                  Split View Active ({Math.round(splitView.ratio * 100)}% /{" "}
                  {100 - Math.round(splitView.ratio * 100)}%) — drag center divider to resize
                </span>
                <button
                  type="button"
                  onClick={() => closeSplitView()}
                  className="px-2 py-0.5 rounded bg-[var(--tab-active-bg)] text-[var(--text-primary)] hover:opacity-85 font-medium"
                >
                  Exit Split View
                </button>
              </div>
            )}
          </div>
        )}

        <main
          id="viewport-host"
          ref={viewportRef}
          className="relative flex-1 min-h-0 w-full overflow-hidden"
        >
          {isStartPage && <StartPage />}
          {splitView && (
            <div
              role="separator"
              aria-orientation="vertical"
              title="Drag to resize split tabs"
              onMouseDown={startSplitDrag}
              className="absolute top-0 bottom-0 z-20 w-[6px] cursor-col-resize bg-[var(--border-subtle)] hover:bg-[var(--accent-blue)] transition-colors"
              style={{ left: `calc(${splitView.ratio * 100}% - 3px)` }}
            />
          )}
        </main>
      </div>

      {!htmlFullscreen && <KovaAiPanel />}

      <DownloadsPopover />
      <PrivacyPopover />
      <UserscriptsPopover />
      <PerformancePopover />
      <BraveMigratorModal />
      <SettingsModal />
      <TabOverview />
      <CommandPalette />
      <AiConfirmationModal />
    </div>
  );
}
