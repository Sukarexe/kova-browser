import { useRef, useState } from "react";
import { SparklesIcon } from "../icons/SFSymbols";
import { useBrowserStore } from "../../store/useBrowserStore";
import { TabItem } from "./TabItem";

export function SeparateTabBar() {
  const tabs = useBrowserStore((s) => s.tabs);
  const activeTabId = useBrowserStore((s) => s.activeTabId);
  const activeGroupId = useBrowserStore((s) => s.activeGroupId);
  const reorderTabs = useBrowserStore((s) => s.reorderTabs);
  const createTab = useBrowserStore((s) => s.createTab);
  const organizeTabsWithAi = useBrowserStore((s) => s.organizeTabsWithAi);
  const [organizing, setOrganizing] = useState(false);
  const draggingId = useRef<string | null>(null);

  const visibleTabs = activeGroupId
    ? tabs.filter((t) => t.groupId === activeGroupId)
    : tabs;

  const handleDropOnTab = (targetId: string) => {
    const sourceId = draggingId.current;
    draggingId.current = null;
    if (!sourceId || sourceId === targetId) return;

    const ids = tabs.map((t) => t.id);
    const fromIdx = ids.indexOf(sourceId);
    const toIdx = ids.indexOf(targetId);
    if (fromIdx === -1 || toIdx === -1) return;

    const next = [...ids];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    reorderTabs(next);
  };

  return (
    <div
      onDoubleClick={(e) => {
        if (e.target === e.currentTarget) {
          createTab("sequoia://start");
        }
      }}
      onWheel={(e) => {
        if (Math.abs(e.deltaY) > 0) {
          e.currentTarget.scrollLeft += e.deltaY;
        }
      }}
      className="h-[32px] w-full flex items-center gap-1 px-2 shrink-0 overflow-x-auto sequoia-scroll"
      style={{
        backgroundColor: "var(--bg-toolbar)",
        borderBottom: "1px solid var(--border-subtle)",
      }}
    >
      {visibleTabs.map((tab, idx) => {
        const isActive = tab.id === activeTabId;
        const prevIsActive = idx > 0 && visibleTabs[idx - 1].id === activeTabId;
        return (
          <TabItem
            key={tab.id}
            tab={tab}
            isActive={isActive}
            showDivider={idx > 0 && !prevIsActive}
            onDragStartTab={(id) => {
              draggingId.current = id;
            }}
            onDropOnTab={handleDropOnTab}
          />
        );
      })}
      {tabs.length >= 2 && (
        <button
          type="button"
          disabled={organizing}
          title="AI Organize Tabs into Color Groups"
          onClick={() => {
            setOrganizing(true);
            organizeTabsWithAi()
              .catch(() => {})
              .finally(() => setOrganizing(false));
          }}
          className="h-[24px] px-2 rounded-[6px] shrink-0 flex items-center gap-1 text-[11px] font-medium text-[var(--accent-blue)] hover:bg-[var(--tab-hover-bg)] disabled:opacity-45"
        >
          <SparklesIcon size={12} />
          <span>{organizing ? "Grouping…" : "Organize"}</span>
        </button>
      )}
    </div>
  );
}
