import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { ChevronLeftIcon, ChevronRightIcon, GlobeIcon } from "../icons/SFSymbols";
import { useBrowserStore } from "../../store/useBrowserStore";
import type { TabHistoryEntry } from "../../types/browser";

export function NavigationControls() {
  const activeTabId = useBrowserStore((s) => s.activeTabId);
  const activeTab = useBrowserStore((s) =>
    s.tabs.find((t) => t.id === s.activeTabId)
  );
  const goBack = useBrowserStore((s) => s.goBack);
  const goForward = useBrowserStore((s) => s.goForward);
  const navigateTab = useBrowserStore((s) => s.navigateTab);
  const setActivePopover = useBrowserStore((s) => s.setActivePopover);

  const [historyMenu, setHistoryMenu] = useState<TabHistoryEntry[] | null>(null);
  const pressTimer = useRef<number | null>(null);
  const longPressed = useRef(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!historyMenu) return;
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setHistoryMenu(null);
        setActivePopover("none");
      }
    };
    window.addEventListener("mousedown", onDown);
    return () => window.removeEventListener("mousedown", onDown);
  }, [historyMenu, setActivePopover]);

  const openHistoryMenu = async () => {
    if (!activeTabId) return;
    try {
      const entries = await invoke<TabHistoryEntry[]>("get_tab_history", {
        tabId: activeTabId,
      });
      if (entries.length > 0) {
        setHistoryMenu([...entries].reverse());
        setActivePopover("nav-history");
      }
    } catch {
      // ignore
    }
  };

  const startPress = () => {
    longPressed.current = false;
    if (pressTimer.current) window.clearTimeout(pressTimer.current);
    pressTimer.current = window.setTimeout(() => {
      longPressed.current = true;
      openHistoryMenu();
    }, 380);
  };

  const clearPress = () => {
    if (pressTimer.current) {
      window.clearTimeout(pressTimer.current);
      pressTimer.current = null;
    }
  };

  const canGoBack = Boolean(activeTab?.canGoBack);
  const canGoForward = Boolean(activeTab?.canGoForward);

  return (
    <div ref={menuRef} className="relative flex items-center gap-0.5 shrink-0">
      <button
        type="button"
        title="Back"
        aria-label="Back"
        disabled={!canGoBack}
        onMouseDown={startPress}
        onMouseUp={clearPress}
        onMouseLeave={clearPress}
        onContextMenu={(e) => {
          e.preventDefault();
          openHistoryMenu();
        }}
        onClick={() => {
          if (longPressed.current || !activeTabId) return;
          goBack(activeTabId);
        }}
        className="sequoia-toolbar-btn"
      >
        <ChevronLeftIcon size={16} />
      </button>

      <button
        type="button"
        title="Forward"
        aria-label="Forward"
        disabled={!canGoForward}
        onMouseDown={startPress}
        onMouseUp={clearPress}
        onMouseLeave={clearPress}
        onContextMenu={(e) => {
          e.preventDefault();
          openHistoryMenu();
        }}
        onClick={() => {
          if (longPressed.current || !activeTabId) return;
          goForward(activeTabId);
        }}
        className="sequoia-toolbar-btn"
      >
        <ChevronRightIcon size={16} />
      </button>

      {historyMenu && (
        <div
          className="sequoia-popover-enter absolute left-0 top-[34px] z-50 w-64 max-h-72 overflow-y-auto sequoia-scroll rounded-[10px] p-1.5 backdrop-blur-2xl"
          style={{
            backgroundColor: "var(--bg-popover)",
            boxShadow: "var(--shadow-popover)",
          }}
        >
          <div className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
            Tab History
          </div>
          {historyMenu.map((entry, idx) => (
            <button
              key={`${entry.url}-${idx}`}
              type="button"
              onClick={() => {
                if (activeTabId) {
                  navigateTab(activeTabId, entry.url);
                }
                setHistoryMenu(null);
                setActivePopover("none");
              }}
              className="w-full flex items-center gap-2 px-2 py-1.5 rounded-[6px] text-left text-[12px] text-[var(--text-primary)] hover:bg-[var(--accent-blue)] hover:text-white transition-colors"
            >
              <GlobeIcon size={13} className="shrink-0 opacity-75" />
              <span className="truncate">{entry.title || entry.url}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
