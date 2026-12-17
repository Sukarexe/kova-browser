import React from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  MoreHorizontal,
  PanelLeft,
  RotateCw,
  Shield,
  Sparkles,
  X,
} from "lucide-react";
import { useKovaStore } from "../../store/useKovaStore";
import { KovaLogo } from "../brand/KovaLogo";
import { Omnibox } from "./Omnibox";
import { TabStrip } from "./TabStrip";
import { MediaPill } from "./MediaPill";
import { WindowControls } from "./WindowControls";

export const Titlebar: React.FC = () => {
  const layoutMode = useKovaStore((s) => s.layoutMode);
  const sidebarCollapsed = useKovaStore((s) => s.sidebarCollapsed);
  const setSidebarCollapsed = useKovaStore((s) => s.setSidebarCollapsed);
  const tabs = useKovaStore((s) => s.tabs);
  const activeTabId = useKovaStore((s) => s.activeTabId);
  const shield = useKovaStore((s) => s.shield);
  const globalBlockedCount = useKovaStore((s) => s.globalBlockedCount);
  const aiPanelOpen = useKovaStore((s) => s.aiPanelOpen);
  const voiceState = useKovaStore((s) => s.voiceState);

  const goBack = useKovaStore((s) => s.goBack);
  const goForward = useKovaStore((s) => s.goForward);
  const reloadTab = useKovaStore((s) => s.reloadTab);
  const stopTab = useKovaStore((s) => s.stopTab);
  const setShieldOpen = useKovaStore((s) => s.setShieldOpen);
  const setAiPanelOpen = useKovaStore((s) => s.setAiPanelOpen);
  const setOverflowOpen = useKovaStore((s) => s.setOverflowOpen);
  const overflowOpen = useKovaStore((s) => s.overflowOpen);
  const shieldOpen = useKovaStore((s) => s.shieldOpen);
  const downloads = useKovaStore((s) => s.downloads);
  const downloadsOpen = useKovaStore((s) => s.downloadsOpen);
  const setDownloadsOpen = useKovaStore((s) => s.setDownloadsOpen);

  const activeDownloads = downloads.filter(
    (d) => d.status === "in_progress" || d.status === "downloading"
  );
  const hasCompletedDownload =
    activeDownloads.length === 0 && downloads.some((d) => d.status === "completed");

  const activeTab = tabs.find((t) => t.id === activeTabId) ?? null;

  const handleDragMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest("button, input, a, [data-no-drag='true']")) return;
    invoke("win_start_drag").catch(() => {});
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("button, input, a, [data-no-drag='true']")) return;
    invoke("win_toggle_maximize").catch(() => {});
  };

  const navBtnCls =
    "w-7 h-7 rounded-lg flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-35 disabled:pointer-events-none transition-colors cursor-pointer shrink-0";

  const rightActionStrip = (
    <div
      data-no-drag="true"
      onMouseDown={(e) => e.stopPropagation()}
      className="flex items-center gap-1.5 shrink-0"
    >
      <MediaPill />

      {/* Kova Shield Pill */}
      <button
        type="button"
        onClick={() => setShieldOpen(!shieldOpen)}
        title="Kova Shield — Custom Rust AdBlocker"
        className={`h-[26px] px-2.5 rounded-full border flex items-center gap-1.5 text-[11.5px] font-medium transition-colors cursor-pointer ${
          shield.globalEnabled
            ? "bg-[var(--bg-elevated)] border-[var(--border-hairline)] text-[var(--text-primary)] hover:border-[var(--border-strong)]"
            : "bg-[var(--bg-hover)] border-[var(--border-hairline)] text-[var(--text-muted)]"
        }`}
      >
        <Shield
          className={`w-3.5 h-3.5 ${
            shield.globalEnabled ? "text-[var(--text-secondary)]" : "text-[var(--text-muted)]"
          }`}
          strokeWidth={1.7}
        />
        <span className="kova-num font-mono text-[11px] text-[var(--text-secondary)]">
          {(activeTab?.blockedCount ?? 0) > 0
            ? activeTab?.blockedCount
            : globalBlockedCount}
        </span>
      </button>

      {/* Kova AI ("Jarvis") */}
      <button
        type="button"
        onClick={() => setAiPanelOpen(!aiPanelOpen)}
        title="Kova AI — Jarvis Assistant (Ctrl+Shift+A · Alt+Space)"
        className={`relative h-[26px] px-2.5 rounded-full border flex items-center gap-1.5 text-[11.5px] font-medium transition-colors cursor-pointer ${
          aiPanelOpen || voiceState !== "IDLE"
            ? "bg-[var(--bg-tab-active)] border-[var(--border-focus)] text-[var(--text-primary)]"
            : "bg-transparent border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
        }`}
      >
        {voiceState === "LISTENING" && (
          <span className="absolute inset-0 rounded-full border border-[var(--border-focus)] kova-orb-pulse pointer-events-none" />
        )}
        <Sparkles className="w-3.5 h-3.5" strokeWidth={1.7} />
        <span className="hidden sm:inline">Jarvis</span>
      </button>

      <button
        type="button"
        onClick={() => setDownloadsOpen(!downloadsOpen)}
        title="Downloads (Ctrl+J)"
        aria-label="Downloads"
        className={`relative w-7 h-7 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
          downloadsOpen
            ? "bg-[var(--bg-hover)] text-[var(--text-primary)]"
            : "text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
        }`}
      >
        <Download
          className={`w-3.5 h-3.5 ${
            activeDownloads.length > 0 ? "text-[var(--accent)] animate-pulse" : ""
          }`}
          strokeWidth={1.7}
        />
        {activeDownloads.length > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-[14px] h-[14px] px-0.5 rounded-full bg-[var(--accent)] text-white text-[9px] font-mono flex items-center justify-center">
            {activeDownloads.length}
          </span>
        )}
        {hasCompletedDownload && (
          <span className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-[var(--shield-green)]" />
        )}
      </button>

      <button
        type="button"
        onClick={() => setOverflowOpen(!overflowOpen)}
        title="More Tools & Settings"
        aria-label="Menu"
        className="w-7 h-7 rounded-lg flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
      >
        <MoreHorizontal className="w-4 h-4" strokeWidth={1.7} />
      </button>
    </div>
  );

  const navControls = (
    <div
      data-no-drag="true"
      onMouseDown={(e) => e.stopPropagation()}
      className="flex items-center gap-0.5 shrink-0"
    >
      {layoutMode === "vertical" && (
        <button
          type="button"
          onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
          title="Toggle Sidebar (Ctrl+B)"
          className={navBtnCls}
        >
          <PanelLeft className="w-3.5 h-3.5" strokeWidth={1.7} />
        </button>
      )}
      <button
        type="button"
        disabled={!activeTab?.canGoBack}
        onClick={() => goBack()}
        title="Back (Alt+Left)"
        className={navBtnCls}
      >
        <ChevronLeft className="w-4 h-4" strokeWidth={1.7} />
      </button>
      <button
        type="button"
        disabled={!activeTab?.canGoForward}
        onClick={() => goForward()}
        title="Forward (Alt+Right)"
        className={navBtnCls}
      >
        <ChevronRight className="w-4 h-4" strokeWidth={1.7} />
      </button>
      <button
        type="button"
        onClick={() => (activeTab?.isLoading ? stopTab() : reloadTab())}
        title={activeTab?.isLoading ? "Stop Loading" : "Reload (Ctrl+R)"}
        className={navBtnCls}
      >
        {activeTab?.isLoading ? (
          <X className="w-3.5 h-3.5" strokeWidth={1.7} />
        ) : (
          <RotateCw className="w-3.5 h-3.5" strokeWidth={1.7} />
        )}
      </button>
    </div>
  );

  if (layoutMode === "separate") {
    return (
      <header
        data-tauri-drag-region
        style={{ backgroundColor: "var(--chrome-bg-effective)" }}
        className="relative z-[900] w-full select-none border-b border-[var(--border-hairline)] shrink-0"
      >
        {/* Row 1: 36px Tab Strip + Window Controls */}
        <div
          data-tauri-drag-region
          onMouseDown={handleDragMouseDown}
          onDoubleClick={handleDoubleClick}
          className="h-[36px] flex items-center pl-2.5 gap-2"
        >
          <div className="flex items-center gap-1.5 shrink-0 pr-1">
            <KovaLogo size={18} />
          </div>
          <TabStrip />
          <WindowControls />
        </div>

        {/* Row 2: 38px Navigation + Centered Omnibox + Shield/AI/Menu */}
        <div
          data-tauri-drag-region
          onMouseDown={handleDragMouseDown}
          onDoubleClick={handleDoubleClick}
          className="h-[38px] flex items-center px-2.5 gap-2.5"
        >
          {navControls}
          <Omnibox />
          {rightActionStrip}
        </div>
      </header>
    );
  }

  if (layoutMode === "vertical") {
    return (
      <header
        data-tauri-drag-region
        onMouseDown={handleDragMouseDown}
        onDoubleClick={handleDoubleClick}
        style={{ backgroundColor: "var(--chrome-bg-effective)" }}
        className="relative z-[900] w-full h-[38px] flex items-center pl-2.5 gap-2 select-none border-b border-[var(--border-hairline)] shrink-0"
      >
        <div className="flex items-center gap-1.5 shrink-0">
          <KovaLogo size={18} />
        </div>
        {navControls}
        <Omnibox />
        {rightActionStrip}
        <WindowControls />
      </header>
    );
  }

  // Compact Unified 38px Bar
  return (
    <header
      data-tauri-drag-region
      onMouseDown={handleDragMouseDown}
      onDoubleClick={handleDoubleClick}
      style={{ backgroundColor: "var(--chrome-bg-effective)" }}
      className="relative z-[900] w-full h-[38px] flex items-center pl-2.5 gap-2 select-none border-b border-[var(--border-hairline)] shrink-0"
    >
      <div className="flex items-center gap-1.5 shrink-0">
        <KovaLogo size={18} />
      </div>
      {navControls}
      <Omnibox compact />
      <TabStrip compact />
      {rightActionStrip}
      <WindowControls />
    </header>
  );
};
