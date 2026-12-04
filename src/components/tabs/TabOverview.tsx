import { useState } from "react";
import {
  GlobeIcon,
  IncognitoIcon,
  PlusIcon,
  SearchIcon,
  XMarkIcon,
} from "../icons/SFSymbols";
import { useBrowserStore } from "../../store/useBrowserStore";
import { extractDisplayHost } from "../../store/useSettingsStore";

export function TabOverview() {
  const tabOverviewOpen = useBrowserStore((s) => s.tabOverviewOpen);
  const setTabOverviewOpen = useBrowserStore((s) => s.setTabOverviewOpen);
  const tabs = useBrowserStore((s) => s.tabs);
  const activeTabId = useBrowserStore((s) => s.activeTabId);
  const activeGroupId = useBrowserStore((s) => s.activeGroupId);
  const activateTab = useBrowserStore((s) => s.activateTab);
  const closeTab = useBrowserStore((s) => s.closeTab);
  const createTab = useBrowserStore((s) => s.createTab);

  const [filter, setFilter] = useState("");

  if (!tabOverviewOpen) return null;

  const filteredTabs = tabs.filter((tab) => {
    if (activeGroupId && tab.groupId !== activeGroupId) return false;
    if (!filter.trim()) return true;
    const q = filter.toLowerCase();
    return (
      tab.title.toLowerCase().includes(q) || tab.url.toLowerCase().includes(q)
    );
  });

  return (
    <div
      className="sequoia-fade-enter fixed inset-0 z-50 flex flex-col backdrop-blur-3xl"
      style={{
        backgroundColor: "var(--bg-toolbar)",
      }}
      onClick={() => setTabOverviewOpen(false)}
    >
      {/* Header Bar */}
      <div
        className="h-[56px] flex items-center justify-between px-6 border-b shrink-0"
        style={{ borderColor: "var(--border-subtle)" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2">
          <span className="text-[14px] font-semibold tracking-tight text-[var(--text-primary)]">
            Tab Overview
          </span>
          <span className="text-[12px] text-[var(--text-secondary)]">
            {filteredTabs.length} {filteredTabs.length === 1 ? "tab" : "tabs"}
          </span>
        </div>

        {/* Search Tabs */}
        <div
          className="flex items-center gap-2 w-72 h-7 px-2.5 rounded-[7px]"
          style={{
            backgroundColor: "var(--bg-url-bar)",
            boxShadow: "inset 0 0 0 0.5px var(--border-subtle)",
          }}
        >
          <SearchIcon size={13} className="text-[var(--text-secondary)] shrink-0" />
          <input
            type="text"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Search Tabs"
            autoFocus
            className="w-full bg-transparent outline-none border-none text-[12.5px] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]"
          />
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => createTab("sequoia://start", true)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[6px] text-[12px] font-medium transition-colors"
            style={{
              backgroundColor: "var(--bg-card)",
              color: "var(--private-accent)",
              boxShadow: "inset 0 0 0 0.5px var(--border-subtle)",
            }}
          >
            <IncognitoIcon size={13} />
            Private Tab
          </button>

          <button
            type="button"
            onClick={() => createTab("sequoia://start")}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[6px] text-[12px] font-medium text-white transition-opacity hover:opacity-90"
            style={{ backgroundColor: "var(--accent-blue)" }}
          >
            <PlusIcon size={13} />
            New Tab
          </button>

          <button
            type="button"
            onClick={() => setTabOverviewOpen(false)}
            className="px-2.5 py-1 rounded-[6px] text-[12px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--tab-hover-bg)]"
          >
            Done
          </button>
        </div>
      </div>

      {/* Responsive Grid */}
      <div
        className="flex-1 overflow-y-auto sequoia-scroll p-8"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="max-w-6xl mx-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
          {filteredTabs.map((tab) => {
            const isActive = tab.id === activeTabId;
            const host =
              tab.url === "sequoia://start"
                ? "Start Page"
                : extractDisplayHost(tab.url);

            return (
              <div
                key={tab.id}
                onClick={() => activateTab(tab.id)}
                className="group relative flex flex-col rounded-[12px] overflow-hidden cursor-default transition-all duration-150 hover:-translate-y-0.5"
                style={{
                  backgroundColor: "var(--bg-card)",
                  boxShadow: isActive
                    ? "0 0 0 2.5px var(--accent-blue), 0 12px 28px rgba(0,0,0,0.18)"
                    : "0 6px 20px rgba(0, 0, 0, 0.12), inset 0 0 0 0.5px var(--border-subtle)",
                }}
              >
                {/* Card Header */}
                <div
                  className="h-9 flex items-center justify-between gap-2 px-3 border-b"
                  style={{ borderColor: "var(--border-subtle)" }}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {tab.favicon ? (
                      <img
                        src={tab.favicon}
                        alt=""
                        className="w-3.5 h-3.5 rounded-[3px] shrink-0 object-contain"
                      />
                    ) : tab.isPrivate ? (
                      <IncognitoIcon
                        size={13}
                        className="shrink-0"
                        style={{ color: "var(--private-accent)" }}
                      />
                    ) : (
                      <GlobeIcon size={13} className="shrink-0 opacity-60" />
                    )}
                    <span className="text-[12px] font-medium truncate text-[var(--text-primary)]">
                      {tab.title || host}
                    </span>
                  </div>

                  <button
                    type="button"
                    aria-label="Close Tab"
                    onClick={(e) => {
                      e.stopPropagation();
                      closeTab(tab.id);
                    }}
                    className="w-5 h-5 rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 hover:bg-black/10 dark:hover:bg-white/15 text-[var(--text-secondary)] transition-opacity"
                  >
                    <XMarkIcon size={11} />
                  </button>
                </div>

                {/* Visual Preview Body */}
                <div
                  className="h-36 flex flex-col items-center justify-center p-4 text-center relative"
                  style={{
                    background: tab.themeColor
                      ? `linear-gradient(155deg, color-mix(in srgb, ${tab.themeColor} 28%, transparent), transparent)`
                      : tab.url === "sequoia://start"
                      ? "linear-gradient(135deg, rgba(0,122,255,0.18), rgba(48,209,88,0.14))"
                      : undefined,
                  }}
                >
                  <span className="text-[13px] font-semibold text-[var(--text-primary)] line-clamp-2">
                    {tab.title || "Start Page"}
                  </span>
                  <span className="text-[11px] text-[var(--text-secondary)] mt-1 truncate max-w-full">
                    {host}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
