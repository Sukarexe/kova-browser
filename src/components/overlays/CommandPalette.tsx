import { useEffect, useMemo, useRef, useState } from "react";
import { useOverlayGuard } from "../../hooks/useOverlayGuard";
import { useBrowserStore } from "../../store/useBrowserStore";
import { useSettingsStore } from "../../store/useSettingsStore";
import {
  BookmarkIcon,
  CommandIcon,
  EyeSlashIcon,
  GearIcon,
  GlobeIcon,
  SparklesIcon,
  SplitViewIcon,
} from "../icons/SFSymbols";

interface PaletteItem {
  id: string;
  title: string;
  subtitle: string;
  kind: "command" | "tab" | "bookmark" | "history" | "ai";
  run: () => void;
}

export function CommandPalette() {
  const open = useBrowserStore((s) => s.commandPaletteOpen);
  const setOpen = useBrowserStore((s) => s.setCommandPaletteOpen);
  const tabs = useBrowserStore((s) => s.tabs);
  const activeTabId = useBrowserStore((s) => s.activeTabId);
  const bookmarks = useBrowserStore((s) => s.bookmarks);
  const history = useBrowserStore((s) => s.history);
  const activateTab = useBrowserStore((s) => s.activateTab);
  const createTab = useBrowserStore((s) => s.createTab);
  const navigateTab = useBrowserStore((s) => s.navigateTab);
  const openSplitView = useBrowserStore((s) => s.openSplitView);
  const closeSplitView = useBrowserStore((s) => s.closeSplitView);
  const splitView = useBrowserStore((s) => s.splitView);
  const togglePrivacyBlur = useBrowserStore((s) => s.togglePrivacyBlur);
  const privacyBlur = useBrowserStore((s) => s.privacyBlur);
  const purgeRamNow = useBrowserStore((s) => s.purgeRamNow);
  const organizeTabsWithAi = useBrowserStore((s) => s.organizeTabsWithAi);
  const openSettings = useBrowserStore((s) => s.openSettings);
  const triggerSelectionAiAction = useBrowserStore(
    (s) => s.triggerSelectionAiAction
  );

  const vibrancyMode = useSettingsStore((s) => s.vibrancyMode);
  const updateSetting = useSettingsStore((s) => s.updateSetting);

  useOverlayGuard("command-palette", open);

  const [query, setQuery] = useState("");
  const [selectedIdx, setSelectedIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQuery("");
      setSelectedIdx(0);
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  const items = useMemo<PaletteItem[]>(() => {
    const q = query.trim().toLowerCase();
    const list: PaletteItem[] = [];

    if (query.trim().length > 0) {
      list.push({
        id: "ask-kova-ai",
        title: `Ask Kova AI: "${query.trim()}"`,
        subtitle: "Send prompt to Jarvis AI assistant",
        kind: "ai",
        run: () => {
          triggerSelectionAiAction({
            tabId: activeTabId || "",
            action: "explain",
            text: query.trim(),
          });
          setOpen(false);
        },
      });
    }

    // Built-in quick actions
    const partnerTab = tabs.find(
      (t) => t.id !== activeTabId && t.url !== "sequoia://start"
    );

    const commands: PaletteItem[] = [
      {
        id: "cmd-surface",
        title:
          vibrancyMode === "solid"
            ? "Switch Chrome Surface to Translucent Glass"
            : "Switch Chrome Surface to Solid (No Glass)",
        subtitle: "Appearance mode toggle",
        kind: "command",
        run: () => {
          updateSetting(
            "vibrancyMode",
            vibrancyMode === "solid" ? "auto" : "solid"
          );
          setOpen(false);
        },
      },
      {
        id: "cmd-privacy-blur",
        title: privacyBlur
          ? "Disable Streamer Privacy Blur"
          : "Enable Streamer Privacy Blur (Ctrl+Shift+B)",
        subtitle: "Blur sensitive page inputs, emails & tab titles",
        kind: "command",
        run: () => {
          togglePrivacyBlur();
          setOpen(false);
        },
      },
      {
        id: "cmd-split",
        title: splitView
          ? "Exit Split-Screen Dual Tab View"
          : partnerTab
            ? `Split View Active Tab with "${partnerTab.title || partnerTab.url}"`
            : "Open Split View (requires 2 web tabs)",
        subtitle: "Ctrl+Shift+S",
        kind: "command",
        run: () => {
          if (splitView) closeSplitView();
          else if (activeTabId && partnerTab) openSplitView(activeTabId, partnerTab.id);
          setOpen(false);
        },
      },
      {
        id: "cmd-organize",
        title: "AI Organize Open Tabs into Color Groups",
        subtitle: "Ask Gemini to categorize all open tabs",
        kind: "ai",
        run: () => {
          organizeTabsWithAi().catch(() => {});
          setOpen(false);
        },
      },
      {
        id: "cmd-purge-ram",
        title: "Purge Inactive Tabs RAM Now",
        subtitle: "Sleep background tabs immediately",
        kind: "command",
        run: () => {
          purgeRamNow();
          setOpen(false);
        },
      },
      {
        id: "cmd-ai-settings",
        title: "Open Kova AI (Jarvis) Settings",
        subtitle: "Gemini API key, model, wake word & voice speed",
        kind: "command",
        run: () => {
          setOpen(false);
          openSettings("ai");
        },
      },
      {
        id: "cmd-bridge-settings",
        title: "Open Agent Bridges (Codex / Antigravity MCP & CDP)",
        subtitle: "Inspect localhost ports & auto-link external coding agents",
        kind: "command",
        run: () => {
          setOpen(false);
          openSettings("bridges");
        },
      },
    ];

    list.push(...commands);

    for (const tab of tabs) {
      list.push({
        id: `tab-${tab.id}`,
        title: tab.title || tab.url,
        subtitle: `Open Tab · ${tab.url}`,
        kind: "tab",
        run: () => {
          activateTab(tab.id);
          setOpen(false);
        },
      });
    }

    for (const bm of bookmarks.filter((b) => !b.isFolder && b.url).slice(0, 25)) {
      list.push({
        id: `bm-${bm.id}`,
        title: bm.title,
        subtitle: `Bookmark · ${bm.url}`,
        kind: "bookmark",
        run: () => {
          if (bm.url) {
            if (activeTabId) navigateTab(activeTabId, bm.url);
            else createTab(bm.url);
          }
          setOpen(false);
        },
      });
    }

    for (const h of history.slice(0, 25)) {
      list.push({
        id: `hist-${h.id}`,
        title: h.title || h.url,
        subtitle: `History · ${h.url}`,
        kind: "history",
        run: () => {
          if (activeTabId) navigateTab(activeTabId, h.url);
          else createTab(h.url);
          setOpen(false);
        },
      });
    }

    if (!q) return list.slice(0, 14);
    return list
      .filter(
        (item) =>
          item.id === "ask-kova-ai" ||
          item.title.toLowerCase().includes(q) ||
          item.subtitle.toLowerCase().includes(q)
      )
      .slice(0, 16);
  }, [
    query,
    tabs,
    activeTabId,
    bookmarks,
    history,
    vibrancyMode,
    privacyBlur,
    splitView,
    activateTab,
    createTab,
    navigateTab,
    openSplitView,
    closeSplitView,
    togglePrivacyBlur,
    purgeRamNow,
    organizeTabsWithAi,
    openSettings,
    triggerSelectionAiAction,
    updateSetting,
    setOpen,
  ]);

  useEffect(() => {
    setSelectedIdx(0);
  }, [query]);

  if (!open) return null;

  const iconFor = (item: PaletteItem) => {
    if (item.kind === "ai") return <SparklesIcon size={14} className="text-[var(--accent-blue)]" />;
    if (item.id === "cmd-privacy-blur") return <EyeSlashIcon size={14} />;
    if (item.id === "cmd-split") return <SplitViewIcon size={14} />;
    if (item.kind === "bookmark") return <BookmarkIcon size={14} />;
    if (item.kind === "tab" || item.kind === "history") return <GlobeIcon size={14} />;
    if (item.id.includes("settings")) return <GearIcon size={14} />;
    return <CommandIcon size={14} />;
  };

  return (
    <div
      className="sequoia-fade-enter fixed inset-0 z-[10000] flex items-start justify-center pt-[12vh] bg-black/30 backdrop-blur-sm p-4"
      onClick={() => setOpen(false)}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-[580px] max-w-[92vw] rounded-[14px] overflow-hidden border"
        style={{
          backgroundColor: "var(--bg-popover)",
          borderColor: "var(--border-subtle)",
          boxShadow: "var(--shadow-popover)",
        }}
      >
        <div
          className="flex items-center gap-2.5 px-3.5 py-3 border-b"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          <CommandIcon size={16} className="text-[var(--accent-blue)] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setSelectedIdx((i) => Math.min(items.length - 1, i + 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setSelectedIdx((i) => Math.max(0, i - 1));
              } else if (e.key === "Enter" && items[selectedIdx]) {
                e.preventDefault();
                items[selectedIdx].run();
              } else if (e.key === "Escape") {
                e.preventDefault();
                setOpen(false);
              }
            }}
            placeholder="Type a command, jump to tab, bookmark, or ask Kova AI…"
            className="flex-1 bg-transparent text-[13.5px] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] outline-none"
          />
          <kbd className="text-[10.5px] px-1.5 py-0.5 rounded bg-[var(--tab-active-bg)] text-[var(--text-secondary)]">
            ESC
          </kbd>
        </div>

        <div className="max-h-[340px] overflow-y-auto sequoia-scroll p-1.5 space-y-0.5">
          {items.map((item, idx) => {
            const active = idx === selectedIdx;
            return (
              <button
                key={item.id}
                type="button"
                onMouseEnter={() => setSelectedIdx(idx)}
                onClick={item.run}
                className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-[8px] text-left transition-colors ${
                  active
                    ? "bg-[var(--accent-blue)] text-white"
                    : "text-[var(--text-primary)] hover:bg-[var(--tab-hover-bg)]"
                }`}
              >
                <span className="shrink-0 opacity-85">{iconFor(item)}</span>
                <div className="flex-1 min-w-0">
                  <div className="text-[12.5px] font-medium truncate">
                    {item.title}
                  </div>
                  <div
                    className={`text-[11px] truncate ${
                      active ? "text-white/80" : "text-[var(--text-secondary)]"
                    }`}
                  >
                    {item.subtitle}
                  </div>
                </div>
              </button>
            );
          })}
          {items.length === 0 && (
            <div className="py-6 text-center text-[12px] text-[var(--text-secondary)]">
              No matching commands, tabs, or bookmarks.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
