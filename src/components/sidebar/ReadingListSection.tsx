import { useState } from "react";
import {
  CheckIcon,
  GlassesIcon,
  PlusIcon,
  TrashIcon,
} from "../icons/SFSymbols";
import { useBrowserStore } from "../../store/useBrowserStore";
import { extractDisplayHost } from "../../store/useSettingsStore";

export function ReadingListSection() {
  const readingList = useBrowserStore((s) => s.readingList);
  const activeTabId = useBrowserStore((s) => s.activeTabId);
  const activeTab = useBrowserStore((s) =>
    s.tabs.find((t) => t.id === s.activeTabId)
  );
  const navigateTab = useBrowserStore((s) => s.navigateTab);
  const createTab = useBrowserStore((s) => s.createTab);
  const addToReadingList = useBrowserStore((s) => s.addToReadingList);
  const toggleReadingListRead = useBrowserStore((s) => s.toggleReadingListRead);
  const deleteReadingListItem = useBrowserStore((s) => s.deleteReadingListItem);

  const [unreadOnly, setUnreadOnly] = useState(false);

  const items = unreadOnly
    ? readingList.filter((item) => !item.isRead)
    : readingList;

  const canSave = Boolean(activeTab && activeTab.url !== "sequoia://start");

  return (
    <section className="px-2.5 py-2">
      <div className="flex items-center justify-between px-2 mb-1.5">
        <span className="flex items-center gap-1.5 sequoia-section-header">
          <GlassesIcon size={12} />
          <span>Reading List</span>
        </span>

        {canSave && activeTab && (
          <button
            type="button"
            title="Save Current Page to Reading List"
            onClick={() =>
              addToReadingList(
                activeTab.url,
                activeTab.title || activeTab.url,
                null,
                activeTab.favicon
              )
            }
            className="w-5 h-5 rounded-[5px] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--tab-hover-bg)]"
          >
            <PlusIcon size={12} />
          </button>
        )}
      </div>

      {/* macOS Segmented All / Unread Toggle */}
      <div
        className="grid grid-cols-2 p-0.5 rounded-[7px] mb-2 mx-1"
        style={{ backgroundColor: "var(--bg-url-bar)" }}
      >
        <button
          type="button"
          onClick={() => setUnreadOnly(false)}
          className="py-1 rounded-[5px] text-[11px] font-medium transition-colors"
          style={{
            backgroundColor: !unreadOnly ? "var(--tab-active-bg)" : "transparent",
            color: !unreadOnly ? "var(--text-primary)" : "var(--text-secondary)",
          }}
        >
          All
        </button>
        <button
          type="button"
          onClick={() => setUnreadOnly(true)}
          className="py-1 rounded-[5px] text-[11px] font-medium transition-colors"
          style={{
            backgroundColor: unreadOnly ? "var(--tab-active-bg)" : "transparent",
            color: unreadOnly ? "var(--text-primary)" : "var(--text-secondary)",
          }}
        >
          Unread
        </button>
      </div>

      {items.length === 0 ? (
        <div className="px-2 py-2 text-[11.5px] text-[var(--text-secondary)]">
          {unreadOnly ? "No unread articles." : "Save articles to read later."}
        </div>
      ) : (
        <div className="space-y-1">
          {items.map((item) => (
            <div
              key={item.id}
              className="group flex items-start justify-between gap-1.5 px-2 py-1.5 rounded-[7px] hover:bg-[var(--tab-hover-bg)] transition-colors"
            >
              <button
                type="button"
                onClick={() => {
                  if (activeTabId) {
                    navigateTab(activeTabId, item.url);
                  } else {
                    createTab(item.url);
                  }
                }}
                className="flex items-start gap-2 flex-1 min-w-0 text-left"
              >
                <span
                  className="mt-1.5 w-1.5 h-1.5 rounded-full shrink-0"
                  style={{
                    backgroundColor: item.isRead
                      ? "transparent"
                      : "var(--accent-blue)",
                  }}
                />
                <div className="min-w-0 flex-1">
                  <div className="text-[12px] font-medium truncate text-[var(--text-primary)]">
                    {item.title}
                  </div>
                  <div className="text-[10.5px] truncate text-[var(--text-secondary)]">
                    {extractDisplayHost(item.url)}
                  </div>
                </div>
              </button>

              <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 shrink-0">
                <button
                  type="button"
                  title={item.isRead ? "Mark Unread" : "Mark Read"}
                  onClick={() => toggleReadingListRead(item.id)}
                  className="p-1 rounded hover:bg-[var(--tab-active-bg)] text-[var(--text-secondary)]"
                >
                  <CheckIcon size={11} />
                </button>
                <button
                  type="button"
                  title="Remove"
                  onClick={() => deleteReadingListItem(item.id)}
                  className="p-1 rounded hover:bg-[var(--tab-active-bg)] text-[#FF453A]"
                >
                  <TrashIcon size={11} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
