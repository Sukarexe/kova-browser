import { useRef } from "react";
import { useBrowserStore } from "../../store/useBrowserStore";
import { SmartSearchField } from "../titlebar/SmartSearchField";
import { TabItem } from "./TabItem";

export function CompactTabBar() {
  const tabs = useBrowserStore((s) => s.tabs);
  const activeTabId = useBrowserStore((s) => s.activeTabId);
  const activeGroupId = useBrowserStore((s) => s.activeGroupId);
  const reorderTabs = useBrowserStore((s) => s.reorderTabs);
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
      onWheel={(e) => {
        if (Math.abs(e.deltaY) > 0) {
          e.currentTarget.scrollLeft += e.deltaY;
        }
      }}
      className="flex items-center gap-1.5 w-full min-w-0 overflow-x-auto sequoia-scroll"
    >
      {visibleTabs.map((tab, idx) => {
        if (tab.id === activeTabId) {
          return (
            <div key={tab.id} className="flex-1 min-w-[220px] max-w-[460px]">
              <SmartSearchField compact />
            </div>
          );
        }
        const prevIsActive = idx > 0 && visibleTabs[idx - 1].id === activeTabId;
        return (
          <TabItem
            key={tab.id}
            tab={tab}
            isActive={false}
            compact
            showDivider={idx > 0 && !prevIsActive}
            onDragStartTab={(id) => {
              draggingId.current = id;
            }}
            onDropOnTab={handleDropOnTab}
          />
        );
      })}
    </div>
  );
}
