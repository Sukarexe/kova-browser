import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Columns2, Eye, FolderOpen, X } from "lucide-react";
import { useKovaStore } from "./store/useKovaStore";
import { useShortcuts } from "./hooks/useShortcuts";
import { Titlebar } from "./components/chrome/Titlebar";
import { VerticalSidebar } from "./components/chrome/VerticalSidebar";
import { OverflowMenu } from "./components/chrome/OverflowMenu";
import { StartPage } from "./components/startpage/StartPage";
import { KovaAiPanel } from "./components/ai/KovaAiPanel";
import { AiConfirmationModal } from "./components/ai/AiConfirmationModal";
import { FindBar } from "./components/overlays/FindBar";
import { ContextMenu } from "./components/overlays/ContextMenu";

// Code-split heavy overlays so initial Start Page paints with minimal JS
const ShieldPopover = lazy(() =>
  import("./components/overlays/ShieldPopover").then((m) => ({ default: m.ShieldPopover }))
);
const CommandPalette = lazy(() =>
  import("./components/overlays/CommandPalette").then((m) => ({ default: m.CommandPalette }))
);
const DownloadsPopover = lazy(() =>
  import("./components/overlays/DownloadsPopover").then((m) => ({ default: m.DownloadsPopover }))
);
const NotesPopover = lazy(() =>
  import("./components/overlays/NotesPopover").then((m) => ({ default: m.NotesPopover }))
);
const BookmarksHistoryModal = lazy(() =>
  import("./components/overlays/BookmarksHistoryModal").then((m) => ({
    default: m.BookmarksHistoryModal,
  }))
);
const BraveMigratorModal = lazy(() =>
  import("./components/overlays/BraveMigratorModal").then((m) => ({
    default: m.BraveMigratorModal,
  }))
);
const SettingsModal = lazy(() =>
  import("./components/settings/SettingsModal").then((m) => ({ default: m.SettingsModal }))
);

export function App() {
  useShortcuts();

  const bootstrap = useKovaStore((s) => s.bootstrap);
  const setupListeners = useKovaStore((s) => s.setupListeners);
  const initialized = useKovaStore((s) => s.initialized);
  const tabs = useKovaStore((s) => s.tabs);
  const activeTabId = useKovaStore((s) => s.activeTabId);
  const isHtmlFullscreen = useKovaStore((s) => s.isHtmlFullscreen);
  const splitView = useKovaStore((s) => s.splitView);
  const closeSplitView = useKovaStore((s) => s.closeSplitView);
  const privacyBlur = useKovaStore((s) => s.privacyBlur);
  const togglePrivacyBlur = useKovaStore((s) => s.togglePrivacyBlur);
  const layoutMode = useKovaStore((s) => s.layoutMode);
  const sidebarCollapsed = useKovaStore((s) => s.sidebarCollapsed);
  const aiPanelOpen = useKovaStore((s) => s.aiPanelOpen);
  const findBarOpen = useKovaStore((s) => s.findBarOpen);
  const toastMessage = useKovaStore((s) => s.toastMessage);
  const screenshotPreview = useKovaStore((s) => s.screenshotPreview);
  const dismissScreenshotPreview = useKovaStore((s) => s.dismissScreenshotPreview);

  const settingsOpen = useKovaStore((s) => s.settingsOpen);
  const downloadsOpen = useKovaStore((s) => s.downloadsOpen);
  const shieldOpen = useKovaStore((s) => s.shieldOpen);
  const notesOpen = useKovaStore((s) => s.notesOpen);
  const overflowOpen = useKovaStore((s) => s.overflowOpen);
  const commandPaletteOpen = useKovaStore((s) => s.commandPaletteOpen);
  const migratorOpen = useKovaStore((s) => s.migratorOpen);
  const bookmarksOpen = useKovaStore((s) => s.bookmarksOpen);
  const historyOpen = useKovaStore((s) => s.historyOpen);
  const tabContextMenu = useKovaStore((s) => s.tabContextMenu);
  const pendingAiConfirmation = useKovaStore((s) => s.pendingAiConfirmation);
  const omniboxDropdownOpen = useKovaStore((s) => s.omniboxDropdownOpen);

  const viewportRef = useRef<HTMLDivElement>(null);
  const [draggingSplit, setDraggingSplit] = useState(false);

  const anyOverlayOpen =
    settingsOpen ||
    downloadsOpen ||
    shieldOpen ||
    notesOpen ||
    overflowOpen ||
    commandPaletteOpen ||
    migratorOpen ||
    bookmarksOpen ||
    historyOpen ||
    Boolean(tabContextMenu) ||
    Boolean(pendingAiConfirmation) ||
    omniboxDropdownOpen ||
    draggingSplit;

  // Declarative single-source visibility sync (prevents stuck hidden child WebViews)
  useEffect(() => {
    invoke("set_overlay_visible", { visible: anyOverlayOpen }).catch(() => {});
  }, [anyOverlayOpen]);

  useEffect(() => {
    let cleanup: (() => void) | undefined;
    setupListeners().then((fn) => {
      cleanup = fn;
    });
    bootstrap();
    return () => {
      cleanup?.();
    };
  }, [bootstrap, setupListeners]);

  const activeTab = useMemo(
    () => tabs.find((t) => t.id === activeTabId) ?? null,
    [tabs, activeTabId]
  );

  const isStartPage = !activeTab || activeTab.url === "kova://start";

  // Iron Law #4: RequestAnimationFrame-throttled ResizeObserver syncing strict Logical bounds
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    let raf = 0;

    const pushBounds = () => {
      if (raf) cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const rect = el.getBoundingClientRect();
        if (rect.width < 50 || rect.height < 50) return;
        const shouldShowNative = !isStartPage && !privacyBlur;
        invoke("sync_viewport_bounds", {
          x: rect.left,
          y: rect.top,
          width: rect.width,
          height: rect.height,
          visible: shouldShowNative,
        }).catch(() => {});
      });
    };

    pushBounds();
    const ro = new ResizeObserver(pushBounds);
    ro.observe(el);
    window.addEventListener("resize", pushBounds);
    return () => {
      if (raf) cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener("resize", pushBounds);
    };
  }, [
    initialized,
    isStartPage,
    isHtmlFullscreen,
    privacyBlur,
    layoutMode,
    sidebarCollapsed,
    aiPanelOpen,
    findBarOpen,
    splitView,
  ]);

  // Split-Screen drag handler (declarative draggingSplit drives set_overlay_visible)
  const handleStartSplitDrag = (e: React.MouseEvent) => {
    e.preventDefault();
    setDraggingSplit(true);

    const onMove = (ev: MouseEvent) => {
      const rect = viewportRef.current?.getBoundingClientRect();
      if (!rect || rect.width < 200) return;
      const ratio = Math.max(0.25, Math.min(0.75, (ev.clientX - rect.left) / rect.width));
      invoke("set_split_view_ratio", { ratio }).catch(() => {});
    };

    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
      window.removeEventListener("blur", onUp);
      setDraggingSplit(false);
    };

    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    window.addEventListener("blur", onUp);
  };

  if (!initialized) {
    return (
      <div className="w-full h-full bg-[var(--bg-chrome)] flex items-center justify-center text-[13px] text-[var(--text-secondary)]">
        Starting Kova...
      </div>
    );
  }

  const leftSplitTab = splitView ? tabs.find((t) => t.id === splitView.leftTabId) : null;
  const rightSplitTab = splitView ? tabs.find((t) => t.id === splitView.rightTabId) : null;

  return (
    <div className="relative w-full h-full flex flex-col overflow-hidden bg-[var(--bg-chrome)] text-[var(--text-primary)]">
      {/* Top Chrome (Hidden only during HTML5 video/game Fullscreen) */}
      {!isHtmlFullscreen && (
        <>
          <Titlebar />
          <FindBar />
          {splitView && (
            <div className="h-[28px] px-3 flex items-center justify-between bg-[var(--bg-chrome)] border-b border-[var(--border-hairline)] text-[11.5px] shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <Columns2 className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                <span className="text-[var(--text-secondary)] truncate">
                  Split View: <strong className="text-[var(--text-primary)]">{leftSplitTab?.title || "Left"}</strong>{" "}
                  | <strong className="text-[var(--text-primary)]">{rightSplitTab?.title || "Right"}</strong>
                </span>
              </div>
              <button
                type="button"
                onClick={closeSplitView}
                className="h-5 px-2 rounded bg-[var(--bg-hover)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)] text-[11px] flex items-center gap-1 cursor-pointer"
              >
                <X className="w-3 h-3" />
                Exit Split
              </button>
            </div>
          )}
        </>
      )}

      {/* Main Middle Container */}
      <div className="relative flex-1 min-h-0 flex overflow-hidden">
        {!isHtmlFullscreen && <VerticalSidebar />}

        {/* Webpage Viewport Host */}
        <div
          ref={viewportRef}
          id="viewport-host"
          onMouseDown={() => {
            const s = useKovaStore.getState();
            if (
              !s.settingsOpen &&
              !s.commandPaletteOpen &&
              !s.migratorOpen &&
              !s.bookmarksOpen &&
              !s.historyOpen &&
              !s.pendingAiConfirmation
            ) {
              s.closeAllPopovers();
            }
          }}
          className="relative flex-1 min-w-0 h-full overflow-hidden"
        >
          {isStartPage && !privacyBlur && <StartPage />}

          {splitView && !isStartPage && !privacyBlur && (
            <div
              onMouseDown={handleStartSplitDrag}
              style={{ left: `calc(${(splitView.ratio * 100).toFixed(2)}% - 3px)` }}
              title="Drag to resize Split Screen"
              className="absolute top-0 bottom-0 w-1.5 z-30 cursor-col-resize bg-[var(--border-hairline)] hover:bg-[var(--accent)] transition-colors"
            />
          )}

          {draggingSplit && <div className="fixed inset-0 z-[1200] cursor-col-resize" />}

          {/* Privacy Blur Curtain */}
          {privacyBlur && (
            <div className="absolute inset-0 z-[800] bg-[var(--bg-chrome)]/95 flex flex-col items-center justify-center gap-3 p-6 text-center">
              <div className="w-12 h-12 rounded-2xl bg-[var(--accent-soft)] flex items-center justify-center">
                <Eye className="w-6 h-6 text-[var(--accent)]" />
              </div>
              <h2 className="text-[16px] font-semibold text-[var(--text-primary)]">
                Privacy Screen Active
              </h2>
              <p className="text-[12.5px] text-[var(--text-secondary)] max-w-xs">
                Open webpages are concealed. Press Ctrl+Shift+B or click below to resume viewing.
              </p>
              <button
                type="button"
                onClick={() => togglePrivacyBlur(false)}
                className="h-9 px-4 rounded-xl bg-[var(--accent)] text-white text-[12.5px] font-medium cursor-pointer"
              >
                Reveal Webpages
              </button>
            </div>
          )}
        </div>

        {!isHtmlFullscreen && <KovaAiPanel />}
      </div>

      {/* Anchored Popovers & Lazy-Loaded Global Modals */}
      <OverflowMenu />
      <Suspense fallback={null}>
        {shieldOpen && <ShieldPopover />}
        {downloadsOpen && <DownloadsPopover />}
        {notesOpen && <NotesPopover />}
        {commandPaletteOpen && <CommandPalette />}
        {(bookmarksOpen || historyOpen) && <BookmarksHistoryModal />}
        {migratorOpen && <BraveMigratorModal />}
        {settingsOpen && <SettingsModal />}
      </Suspense>
      <ContextMenu />
      <AiConfirmationModal />

      {/* Screenshot Preview Toast */}
      {screenshotPreview && (
        <div
          style={{ boxShadow: "var(--shadow-popover)" }}
          className="fixed bottom-4 right-4 z-[1800] w-[260px] rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-strong)] p-2.5"
        >
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-[11.5px] font-semibold text-[var(--text-primary)]">
              Screenshot Saved
            </span>
            <button
              type="button"
              onClick={dismissScreenshotPreview}
              className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <img
            src={screenshotPreview.dataUrl}
            alt="Screenshot preview"
            className="w-full h-28 object-cover rounded-lg border border-[var(--border-hairline)] mb-2"
          />
          <button
            type="button"
            onClick={() =>
              invoke("show_in_explorer", { filepath: screenshotPreview.path }).catch(() => {})
            }
            className="w-full h-7 rounded-lg bg-[var(--bg-input)] hover:bg-[var(--bg-hover)] text-[11.5px] text-[var(--text-primary)] flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <FolderOpen className="w-3.5 h-3.5" />
            Show in Folder
          </button>
        </div>
      )}

      {/* Toast Notification */}
      {toastMessage && (
        <div
          style={{ boxShadow: "var(--shadow-popover)" }}
          className={`fixed bottom-4 left-1/2 -translate-x-1/2 z-[1900] px-4 py-2 rounded-xl border text-[12.5px] font-medium ${
            toastMessage.kind === "error"
              ? "bg-[var(--bg-surface)] border-[var(--danger)] text-[var(--danger)]"
              : toastMessage.kind === "success"
              ? "bg-[var(--bg-surface)] border-[var(--shield-green)] text-[var(--shield-green)]"
              : "bg-[var(--bg-surface)] border-[var(--border-strong)] text-[var(--text-primary)]"
          }`}
        >
          {toastMessage.text}
        </div>
      )}
    </div>
  );
}

export default App;
