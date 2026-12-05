import { useEffect, useRef, useState } from "react";
import {
  BoltIcon,
  BookmarkIcon,
  CheckIcon,
  CodeIcon,
  CopyIcon,
  DownloadsIcon,
  EyeSlashIcon,
  GearIcon,
  GlassesIcon,
  PlusIcon,
  ShareIcon,
  ShieldIcon,
  SidebarLeftIcon,
  SparklesIcon,
  SplitViewIcon,
  TabOverviewIcon,
} from "../icons/SFSymbols";
import { useBrowserStore } from "../../store/useBrowserStore";
import { NavigationControls } from "./NavigationControls";

export function ToolbarLeftControls() {
  const sidebarOpen = useBrowserStore((s) => s.sidebarOpen);
  const toggleSidebar = useBrowserStore((s) => s.toggleSidebar);
  const adblockStatus = useBrowserStore((s) => s.adblockStatus);
  const activeTab = useBrowserStore((s) =>
    s.tabs.find((t) => t.id === s.activeTabId)
  );
  const activePopover = useBrowserStore((s) => s.activePopover);
  const setActivePopover = useBrowserStore((s) => s.setActivePopover);
  const pageBlocked = activeTab?.blockedCount ?? 0;

  return (
    <div className="flex items-center gap-1 shrink-0">
      <button
        type="button"
        title="Show/Hide Sidebar (Ctrl+Shift+L)"
        aria-label="Toggle Sidebar"
        onClick={toggleSidebar}
        className="sequoia-toolbar-btn"
        style={
          sidebarOpen
            ? {
                backgroundColor: "var(--tab-active-bg)",
                color: "var(--text-primary)",
              }
            : undefined
        }
      >
        <SidebarLeftIcon size={16} />
      </button>

      <NavigationControls />

      <button
        type="button"
        title={`Privacy Shield: ${pageBlocked} blocked on this page (${adblockStatus.totalBlocked} total)`}
        aria-label="Privacy Report"
        onClick={() =>
          setActivePopover(activePopover === "privacy" ? "none" : "privacy")
        }
        className="sequoia-toolbar-btn relative"
        style={
          activePopover === "privacy"
            ? { backgroundColor: "var(--tab-active-bg)", color: "var(--accent-blue)" }
            : undefined
        }
      >
        <ShieldIcon size={15} />
        {adblockStatus.globalEnabled && pageBlocked > 0 ? (
          <span
            className="absolute -top-0.5 -right-0.5 min-w-[14px] h-[14px] px-0.5 rounded-full text-[9px] font-bold leading-[14px] text-center text-white"
            style={{ backgroundColor: "var(--accent-blue)" }}
          >
            {pageBlocked > 99 ? "99+" : pageBlocked}
          </span>
        ) : (
          adblockStatus.globalEnabled &&
          adblockStatus.totalBlocked > 0 && (
            <span
              className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full"
              style={{ backgroundColor: "var(--accent-blue)" }}
            />
          )
        )}
      </button>
    </div>
  );
}

export function ToolbarRightControls() {
  const activeTab = useBrowserStore((s) =>
    s.tabs.find((t) => t.id === s.activeTabId)
  );
  const downloads = useBrowserStore((s) => s.downloads);
  const activePopover = useBrowserStore((s) => s.activePopover);
  const setActivePopover = useBrowserStore((s) => s.setActivePopover);
  const openSettings = useBrowserStore((s) => s.openSettings);
  const createTab = useBrowserStore((s) => s.createTab);
  const tabOverviewOpen = useBrowserStore((s) => s.tabOverviewOpen);
  const setTabOverviewOpen = useBrowserStore((s) => s.setTabOverviewOpen);
  const addBookmark = useBrowserStore((s) => s.addBookmark);
  const addToReadingList = useBrowserStore((s) => s.addToReadingList);
  const aiPanelOpen = useBrowserStore((s) => s.aiPanelOpen);
  const toggleAiPanel = useBrowserStore((s) => s.toggleAiPanel);
  const privacyBlur = useBrowserStore((s) => s.privacyBlur);
  const togglePrivacyBlur = useBrowserStore((s) => s.togglePrivacyBlur);
  const splitView = useBrowserStore((s) => s.splitView);
  const openSplitView = useBrowserStore((s) => s.openSplitView);
  const closeSplitView = useBrowserStore((s) => s.closeSplitView);
  const tabs = useBrowserStore((s) => s.tabs);
  const activeTabId = useBrowserStore((s) => s.activeTabId);

  const [copied, setCopied] = useState(false);
  const shareRef = useRef<HTMLDivElement>(null);

  const hasActiveDownload = downloads.some((d) => d.status === "downloading");
  const canShare = Boolean(activeTab && activeTab.url !== "sequoia://start");
  const partnerTab = tabs.find(
    (t) => t.id !== activeTabId && t.url !== "sequoia://start"
  );

  useEffect(() => {
    if (activePopover !== "share") return;
    const onDown = (e: MouseEvent) => {
      if (shareRef.current && !shareRef.current.contains(e.target as Node)) {
        setActivePopover("none");
      }
    };
    window.addEventListener("mousedown", onDown);
    return () => window.removeEventListener("mousedown", onDown);
  }, [activePopover, setActivePopover]);

  const handleCopyUrl = async () => {
    if (!activeTab) return;
    try {
      await navigator.clipboard.writeText(activeTab.url);
      setCopied(true);
      setTimeout(() => {
        setCopied(false);
        setActivePopover("none");
      }, 700);
    } catch {
      setActivePopover("none");
    }
  };

  return (
    <div className="flex items-center gap-1 pr-3 shrink-0">
      <button
        type="button"
        title={aiPanelOpen ? "Close Kova AI (Ctrl+Shift+A)" : "Kova AI · Jarvis (Ctrl+Shift+A / Alt+Space)"}
        aria-label="Kova AI"
        onClick={toggleAiPanel}
        className="sequoia-toolbar-btn"
        style={
          aiPanelOpen
            ? { backgroundColor: "var(--tab-active-bg)", color: "var(--accent-blue)" }
            : undefined
        }
      >
        <SparklesIcon size={15} />
      </button>

      <button
        type="button"
        title={splitView ? "Exit Split View (Ctrl+Shift+S)" : "Split Screen View (Ctrl+Shift+S)"}
        aria-label="Split View"
        disabled={!splitView && (!activeTabId || !partnerTab)}
        onClick={() => {
          if (splitView) closeSplitView();
          else if (activeTabId && partnerTab) openSplitView(activeTabId, partnerTab.id);
        }}
        className="sequoia-toolbar-btn disabled:opacity-35"
        style={
          splitView
            ? { backgroundColor: "var(--tab-active-bg)", color: "var(--accent-blue)" }
            : undefined
        }
      >
        <SplitViewIcon size={15} />
      </button>

      <button
        type="button"
        title={privacyBlur ? "Disable Privacy Blur (Ctrl+Shift+B)" : "Streamer Privacy Blur (Ctrl+Shift+B)"}
        aria-label="Privacy Blur"
        onClick={() => togglePrivacyBlur()}
        className="sequoia-toolbar-btn"
        style={
          privacyBlur
            ? { backgroundColor: "rgba(255, 69, 58, 0.16)", color: "#ff453a" }
            : undefined
        }
      >
        <EyeSlashIcon size={15} />
      </button>

      <button
        type="button"
        title="Downloads (Ctrl+J)"
        aria-label="Downloads"
        onClick={() =>
          setActivePopover(activePopover === "downloads" ? "none" : "downloads")
        }
        className="sequoia-toolbar-btn relative"
        style={
          activePopover === "downloads"
            ? { backgroundColor: "var(--tab-active-bg)", color: "var(--accent-blue)" }
            : undefined
        }
      >
        <DownloadsIcon size={16} />
        {hasActiveDownload && (
          <span
            className="absolute bottom-1 right-1 w-1.5 h-1.5 rounded-full animate-pulse"
            style={{ backgroundColor: "var(--accent-blue)" }}
          />
        )}
      </button>

      <button
        type="button"
        title="Performance & RAM Monitor"
        aria-label="Performance"
        onClick={() =>
          setActivePopover(activePopover === "performance" ? "none" : "performance")
        }
        className="sequoia-toolbar-btn"
        style={
          activePopover === "performance"
            ? { backgroundColor: "var(--tab-active-bg)", color: "var(--accent-blue)" }
            : undefined
        }
      >
        <BoltIcon size={15} />
      </button>

      <button
        type="button"
        title="Userscripts"
        aria-label="Userscripts"
        onClick={() =>
          setActivePopover(activePopover === "userscripts" ? "none" : "userscripts")
        }
        className="sequoia-toolbar-btn"
        style={
          activePopover === "userscripts"
            ? { backgroundColor: "var(--tab-active-bg)", color: "var(--accent-blue)" }
            : undefined
        }
      >
        <CodeIcon size={15} />
      </button>

      <div ref={shareRef} className="relative">
        <button
          type="button"
          title="Share & Save"
          aria-label="Share"
          disabled={!canShare}
          onClick={() =>
            setActivePopover(activePopover === "share" ? "none" : "share")
          }
          className="sequoia-toolbar-btn"
          style={
            activePopover === "share"
              ? { backgroundColor: "var(--tab-active-bg)", color: "var(--text-primary)" }
              : undefined
          }
        >
          <ShareIcon size={15} />
        </button>

        {activePopover === "share" && activeTab && (
          <div
            className="sequoia-popover-enter absolute right-0 top-[34px] z-50 w-52 rounded-[10px] p-1.5 backdrop-blur-2xl"
            style={{
              backgroundColor: "var(--bg-popover)",
              boxShadow: "var(--shadow-popover)",
            }}
          >
            <button
              type="button"
              onClick={handleCopyUrl}
              className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-[6px] text-[12.5px] text-[var(--text-primary)] hover:bg-[var(--accent-blue)] hover:text-white transition-colors"
            >
              {copied ? <CheckIcon size={14} /> : <CopyIcon size={14} />}
              <span>{copied ? "Copied Link" : "Copy Link"}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                addBookmark(
                  "favorites",
                  activeTab.title || activeTab.url,
                  activeTab.url,
                  activeTab.favicon,
                  false
                );
                setActivePopover("none");
              }}
              className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-[6px] text-[12.5px] text-[var(--text-primary)] hover:bg-[var(--accent-blue)] hover:text-white transition-colors"
            >
              <BookmarkIcon size={14} />
              <span>Add to Favorites</span>
            </button>

            <button
              type="button"
              onClick={() => {
                addToReadingList(
                  activeTab.url,
                  activeTab.title || activeTab.url,
                  null,
                  activeTab.favicon
                );
                setActivePopover("none");
              }}
              className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-[6px] text-[12.5px] text-[var(--text-primary)] hover:bg-[var(--accent-blue)] hover:text-white transition-colors"
            >
              <GlassesIcon size={14} />
              <span>Add to Reading List</span>
            </button>
          </div>
        )}
      </div>

      <button
        type="button"
        title="New Tab (Ctrl+T)"
        aria-label="New Tab"
        onClick={() => createTab("sequoia://start")}
        className="sequoia-toolbar-btn"
      >
        <PlusIcon size={16} />
      </button>

      <button
        type="button"
        title="Show Tab Overview"
        aria-label="Tab Overview"
        onClick={() => setTabOverviewOpen(!tabOverviewOpen)}
        className="sequoia-toolbar-btn"
        style={
          tabOverviewOpen
            ? { backgroundColor: "var(--tab-active-bg)", color: "var(--text-primary)" }
            : undefined
        }
      >
        <TabOverviewIcon size={15} />
      </button>

      <button
        type="button"
        title="Settings (Ctrl+,)"
        aria-label="Settings"
        onClick={() =>
          activePopover === "settings"
            ? setActivePopover("none")
            : openSettings("general")
        }
        className="sequoia-toolbar-btn"
        style={
          activePopover === "settings"
            ? { backgroundColor: "var(--tab-active-bg)", color: "var(--accent-blue)" }
            : undefined
        }
      >
        <GearIcon size={15} />
      </button>
    </div>
  );
}
