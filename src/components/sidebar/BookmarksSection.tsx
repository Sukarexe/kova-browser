import { useState } from "react";
import {
  BookmarkIcon,
  ChevronDownIcon,
  ChevronRightSmallIcon,
  FolderIcon,
  GlobeIcon,
  PlusIcon,
  TrashIcon,
} from "../icons/SFSymbols";
import { useBrowserStore } from "../../store/useBrowserStore";

export function BookmarksSection() {
  const bookmarks = useBrowserStore((s) => s.bookmarks);
  const activeTabId = useBrowserStore((s) => s.activeTabId);
  const activeTab = useBrowserStore((s) =>
    s.tabs.find((t) => t.id === s.activeTabId)
  );
  const navigateTab = useBrowserStore((s) => s.navigateTab);
  const createTab = useBrowserStore((s) => s.createTab);
  const addBookmark = useBrowserStore((s) => s.addBookmark);
  const deleteBookmark = useBrowserStore((s) => s.deleteBookmark);
  const privacyBlur = useBrowserStore((s) => s.privacyBlur);

  const [sectionOpen, setSectionOpen] = useState(true);
  const [openFolders, setOpenFolders] = useState<Record<string, boolean>>({
    favorites: true,
  });

  const folders = bookmarks.filter((b) => b.isFolder && b.parentId === null);
  const rootLinks = bookmarks.filter((b) => !b.isFolder && b.parentId === null);

  const openUrl = (url: string) => {
    if (activeTabId) {
      navigateTab(activeTabId, url);
    } else {
      createTab(url);
    }
  };

  const canBookmarkCurrent = Boolean(
    activeTab && activeTab.url !== "sequoia://start"
  );

  return (
    <section className="px-2.5 py-2">
      <div className="flex items-center justify-between px-2 mb-1">
        <button
          type="button"
          onClick={() => setSectionOpen((v) => !v)}
          className="flex items-center gap-1 sequoia-section-header"
        >
          {sectionOpen ? (
            <ChevronDownIcon size={11} />
          ) : (
            <ChevronRightSmallIcon size={11} />
          )}
          <span>Bookmarks</span>
        </button>

        {canBookmarkCurrent && activeTab && (
          <button
            type="button"
            title="Bookmark Current Page"
            onClick={() =>
              addBookmark(
                "favorites",
                activeTab.title || activeTab.url,
                activeTab.url,
                activeTab.favicon,
                false
              )
            }
            className="w-5 h-5 rounded-[5px] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--tab-hover-bg)]"
          >
            <PlusIcon size={12} />
          </button>
        )}
      </div>

      {sectionOpen && (
        <div className="space-y-0.5">
          {folders.map((folder) => {
            const isOpen = Boolean(openFolders[folder.id]);
            const children = bookmarks.filter(
              (b) => !b.isFolder && b.parentId === folder.id
            );

            return (
              <div key={folder.id}>
                <button
                  type="button"
                  onClick={() =>
                    setOpenFolders((prev) => ({
                      ...prev,
                      [folder.id]: !isOpen,
                    }))
                  }
                  className="w-full flex items-center justify-between px-2 py-1.5 rounded-[7px] hover:bg-[var(--tab-hover-bg)] transition-colors"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <FolderIcon
                      size={14}
                      className="text-[var(--accent-blue)] shrink-0"
                    />
                    <span className="sequoia-label truncate text-[var(--text-primary)]">
                      {folder.title}
                    </span>
                  </span>
                  <span className="text-[11px] text-[var(--text-secondary)]">
                    {children.length}
                  </span>
                </button>

                {isOpen && (
                  <div className="pl-4 space-y-0.5 mt-0.5">
                    {children.map((item) => (
                      <div
                        key={item.id}
                        className="group flex items-center justify-between px-2 py-1 rounded-[6px] hover:bg-[var(--tab-hover-bg)] transition-colors"
                      >
                        <button
                          type="button"
                          onClick={() => item.url && openUrl(item.url)}
                          className="flex items-center gap-2 flex-1 min-w-0 text-left"
                        >
                          {item.favicon ? (
                            <img
                              src={item.favicon}
                              alt=""
                              className="w-3.5 h-3.5 rounded-[3px] shrink-0 object-contain"
                            />
                          ) : (
                            <GlobeIcon
                              size={12}
                              className="shrink-0 text-[var(--text-secondary)]"
                            />
                          )}
                          <span
                            className={`text-[12px] truncate text-[var(--text-primary)] ${
                              privacyBlur ? "blur-[4px]" : ""
                            }`}
                          >
                            {item.title}
                          </span>
                        </button>

                        <button
                          type="button"
                          title="Remove Bookmark"
                          onClick={() => deleteBookmark(item.id)}
                          className="opacity-0 group-hover:opacity-75 hover:!opacity-100 text-[#FF453A] p-0.5"
                        >
                          <TrashIcon size={11} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}

          {rootLinks.map((item) => (
            <div
              key={item.id}
              className="group flex items-center justify-between px-2 py-1 rounded-[6px] hover:bg-[var(--tab-hover-bg)] transition-colors"
            >
              <button
                type="button"
                onClick={() => item.url && openUrl(item.url)}
                className="flex items-center gap-2 flex-1 min-w-0 text-left"
              >
                <BookmarkIcon
                  size={12}
                  className="shrink-0 text-[var(--text-secondary)]"
                />
                <span
                  className={`text-[12px] truncate text-[var(--text-primary)] ${
                    privacyBlur ? "blur-[4px]" : ""
                  }`}
                >
                  {item.title}
                </span>
              </button>
              <button
                type="button"
                title="Remove Bookmark"
                onClick={() => deleteBookmark(item.id)}
                className="opacity-0 group-hover:opacity-75 hover:!opacity-100 text-[#FF453A] p-0.5"
              >
                <TrashIcon size={11} />
              </button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
