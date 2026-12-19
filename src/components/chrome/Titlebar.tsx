import React, { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Mic,
  MoreHorizontal,
  PanelLeft,
  RotateCw,
  Shield,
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

  const activeTab = tabs.find((t) => t.id === activeTabId) ?? null;

  // Loading progress rail (scaleX GPU-composited)
  const [railVisible, setRailVisible] = useState(false);
  const [railScale, setRailScale] = useState(0);

  useEffect(() => {
    if (activeTab?.isLoading) {
      setRailVisible(true);
      setRailScale(0.32);
      const t1 = window.setTimeout(() => setRailScale(0.76), 180);
      return () => clearTimeout(t1);
    }
    if (railVisible) {
      setRailScale(1);
      const t2 = window.setTimeout(() => {
        setRailVisible(false);
        setRailScale(0);
      }, 180);
      return () => clearTimeout(t2);
    }
  }, [activeTab?.isLoading, railVisible]);

  const activeDownloads = downloads.filter(
    (d) => d.status === "in_progress" || d.status === "downloading"
  );
  const hasCompletedDownload =
    activeDownloads.length === 0 && downloads.some((d) => d.status === "completed");
  const dlProgress =
    activeDownloads.length > 0 && activeDownloads[0].totalBytes > 0
      ? Math.min(1, activeDownloads[0].receivedBytes / activeDownloads[0].totalBytes)
      : activeDownloads.length > 0
      ? 0.45
      : 0;
  const ringCircumference = 2 * Math.PI * 10;

  let currentHost = "";
  try {
    if (activeTab?.url?.startsWith("http")) {
      currentHost = new URL(activeTab.url).hostname.replace(/^www\./, "");
    }
  } catch {}
  const shieldActiveOnHost =
    shield.globalEnabled && !(currentHost && shield.whitelistedDomains.includes(currentHost));
  const shieldCount = activeTab?.blockedCount ?? 0;

  const handleDragMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest("button, input, a, [data-no-drag='true']")) return;
    invoke("win_start_drag").catch((err) => console.error("[Kova][win] drag:", err));
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("button, input, a, [data-no-drag='true']")) return;
    invoke("win_toggle_maximize").catch((err) => console.error("[Kova][win] max:", err));
  };

  const navBtnCls =
    "w-7 h-7 rounded-lg flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-30 disabled:pointer-events-none kova-micro cursor-pointer shrink-0";

  const rightActionStrip = (
    <div
      data-no-drag="true"
      onMouseDown={(e) => e.stopPropagation()}
      className="flex items-center gap-1 pr-[2px] shrink-0"
    >
      <MediaPill />

      {/* Shield Instrument Pill */}
      <button
        type="button"
        onClick={() => setShieldOpen(!shieldOpen)}
        title="Kova Shield — Network & Cosmetic Protection"
        className="h-[26px] px-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] hover:bg-[var(--bg-hover)] flex items-center gap-1.5 text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] kova-micro cursor-pointer"
      >
        <span
          style={{
            backgroundColor: shieldActiveOnHost ? "var(--status-ok)" : "var(--text-dim)",
          }}
          className="w-1.5 h-1.5 rounded-full shrink-0"
        />
        <Shield className="w-[14px] h-[14px]" strokeWidth={1.6} />
        {shieldCount > 0 && (
          <span className="kova-num font-mono text-[10.5px] text-[var(--text-primary)]">
            {shieldCount}
          </span>
        )}
      </button>

      {/* Downloads Button with SVG Circular Progress Ring */}
      <button
        type="button"
        onClick={() => setDownloadsOpen(!downloadsOpen)}
        title="Downloads (Ctrl+J)"
        aria-label="Downloads"
        className={`relative w-7 h-7 rounded-lg flex items-center justify-center kova-micro cursor-pointer ${
          downloadsOpen
            ? "bg-[var(--bg-hover)] text-[var(--text-primary)]"
            : "text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
        }`}
      >
        {activeDownloads.length > 0 && (
          <svg
            width="24"
            height="24"
            viewBox="0 0 24 24"
            className="absolute inset-0 m-auto -rotate-90 pointer-events-none"
          >
            <circle
              cx="12"
              cy="12"
              r="10"
              fill="none"
              stroke="rgba(255,255,255,0.08)"
              strokeWidth="1.5"
            />
            <circle
              cx="12"
              cy="12"
              r="10"
              fill="none"
              style={{ stroke: "var(--accent)" }}
              strokeWidth="1.5"
              strokeDasharray={ringCircumference}
              strokeDashoffset={ringCircumference * (1 - dlProgress)}
              strokeLinecap="round"
            />
          </svg>
        )}
        <Download className="w-[15px] h-[15px]" strokeWidth={1.6} />
        {hasCompletedDownload && (
          <span
            style={{ backgroundColor: "var(--status-ok)" }}
            className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full"
          />
        )}
      </button>

      {/* Minimal Monochrome Jarvis Keycap */}
      <button
        type="button"
        onClick={() => setAiPanelOpen(!aiPanelOpen)}
        title="Jarvis Assistant (Alt+Space)"
        className={`h-[26px] px-2.5 rounded-lg border flex items-center gap-1.5 text-[11.5px] font-medium kova-micro cursor-pointer ${
          aiPanelOpen || voiceState !== "IDLE"
            ? "bg-[var(--bg-hover)] border-[var(--border-strong)] text-[var(--text-primary)]"
            : "bg-[var(--bg-surface-elevated)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
        }`}
      >
        {voiceState === "LISTENING" ? (
          <span
            style={{ backgroundColor: "var(--accent)" }}
            className="w-1.5 h-1.5 rounded-full kova-orb-pulse"
          />
        ) : (
          <Mic className="w-[13px] h-[13px]" strokeWidth={1.65} />
        )}
        <span className="hidden sm:inline">Jarvis</span>
      </button>

      <button
        type="button"
        onClick={() => setOverflowOpen(!overflowOpen)}
        title="More Tools & Settings"
        aria-label="Menu"
        className={`w-7 h-7 rounded-lg flex items-center justify-center kova-micro cursor-pointer ${
          overflowOpen
            ? "bg-[var(--bg-hover)] text-[var(--text-primary)]"
            : "text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
        }`}
      >
        <MoreHorizontal className="w-[15px] h-[15px]" strokeWidth={1.65} />
      </button>
    </div>
  );

  const navControls = (
    <div
      data-no-drag="true"
      onMouseDown={(e) => e.stopPropagation()}
      className="flex items-center gap-0.5 pl-2 shrink-0"
    >
      {layoutMode === "vertical" && (
        <button
          type="button"
          onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
          title="Toggle Sidebar (Ctrl+B)"
          className={navBtnCls}
        >
          <PanelLeft className="w-[15px] h-[15px]" strokeWidth={1.6} />
        </button>
      )}
      <button
        type="button"
        disabled={!activeTab?.canGoBack}
        onClick={() => goBack()}
        title="Back (Alt+Left)"
        className={navBtnCls}
      >
        <ChevronLeft className="w-[15px] h-[15px]" strokeWidth={1.6} />
      </button>
      <button
        type="button"
        disabled={!activeTab?.canGoForward}
        onClick={() => goForward()}
        title="Forward (Alt+Right)"
        className={navBtnCls}
      >
        <ChevronRight className="w-[15px] h-[15px]" strokeWidth={1.6} />
      </button>
      <button
        type="button"
        onClick={() => (activeTab?.isLoading ? stopTab() : reloadTab())}
        title={activeTab?.isLoading ? "Stop Loading" : "Reload (Ctrl+R)"}
        className={navBtnCls}
      >
        {activeTab?.isLoading ? (
          <X className="w-[15px] h-[15px]" strokeWidth={1.6} />
        ) : (
          <RotateCw className="w-[14px] h-[14px]" strokeWidth={1.6} />
        )}
      </button>
    </div>
  );

  const loadingRail = (
    <div
      style={{
        backgroundColor: "var(--accent)",
        transform: `scaleX(${railScale})`,
        opacity: railVisible ? 1 : 0,
        transformOrigin: "left",
        transition: "transform 180ms cubic-bezier(0.22, 1, 0.36, 1), opacity 180ms ease",
      }}
      className="absolute bottom-0 left-0 right-0 h-[1.5px] pointer-events-none"
    />
  );

  if (layoutMode === "separate") {
    return (
      <header
        data-tauri-drag-region
        className="relative z-[900] w-full select-none shrink-0"
      >
        {/* Row 1: 38px Tab Strip */}
        <div
          data-tauri-drag-region
          onMouseDown={handleDragMouseDown}
          onDoubleClick={handleDoubleClick}
          style={{ backgroundColor: "var(--bg-deck)" }}
          className="h-[38px] flex items-center"
        >
          <div className="flex items-center shrink-0 ml-[12px] mr-[8px]">
            <KovaLogo size={20} />
          </div>
          <TabStrip />
          <WindowControls />
        </div>

        {/* Row 2: 40px Navigation & Command Toolbar (Total = 78px exact!) */}
        <div
          data-tauri-drag-region
          onMouseDown={handleDragMouseDown}
          onDoubleClick={handleDoubleClick}
          style={{ backgroundColor: "var(--bg-surface)" }}
          className="relative h-[40px] flex items-center pr-[10px] gap-2 border-b border-[var(--border-hairline)]"
        >
          {navControls}
          <Omnibox />
          {rightActionStrip}
          {loadingRail}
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
        style={{ backgroundColor: "var(--bg-surface)" }}
        className="relative z-[900] w-full h-[38px] flex items-center gap-2 select-none border-b border-[var(--border-hairline)] shrink-0"
      >
        <div className="flex items-center shrink-0 ml-[12px]">
          <KovaLogo size={20} />
        </div>
        {navControls}
        <Omnibox />
        {rightActionStrip}
        <WindowControls />
        {loadingRail}
      </header>
    );
  }

  // Compact Unified 38px Bar
  return (
    <header
      data-tauri-drag-region
      onMouseDown={handleDragMouseDown}
      onDoubleClick={handleDoubleClick}
      style={{ backgroundColor: "var(--bg-surface)" }}
      className="relative z-[900] w-full h-[38px] flex items-center gap-2 select-none border-b border-[var(--border-hairline)] shrink-0"
    >
      <div className="flex items-center shrink-0 ml-[12px]">
        <KovaLogo size={20} />
      </div>
      {navControls}
      <Omnibox compact />
      <TabStrip compact />
      {rightActionStrip}
      <WindowControls />
      {loadingRail}
    </header>
  );
};
