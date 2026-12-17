import React, { useMemo, useState } from "react";
import { Bookmark, ExternalLink, History, Search, Trash2, X } from "lucide-react";
import { useKovaStore } from "../../store/useKovaStore";
import { useOverlayGuard } from "../../hooks/useOverlayGuard";

export const BookmarksHistoryModal: React.FC = () => {
  const bookmarksOpen = useKovaStore((s) => s.bookmarksOpen);
  const historyOpen = useKovaStore((s) => s.historyOpen);
  const setBookmarksOpen = useKovaStore((s) => s.setBookmarksOpen);
  const setHistoryOpen = useKovaStore((s) => s.setHistoryOpen);
  const bookmarks = useKovaStore((s) => s.bookmarks);
  const history = useKovaStore((s) => s.history);
  const deleteBookmark = useKovaStore((s) => s.deleteBookmark);
  const clearHistory = useKovaStore((s) => s.clearHistory);
  const createTab = useKovaStore((s) => s.createTab);

  const [query, setQuery] = useState("");
  const isOpen = bookmarksOpen || historyOpen;
  useOverlayGuard("bookmarks-history-modal", isOpen);

  const activeMode = historyOpen ? "history" : "bookmarks";

  const filteredBookmarks = useMemo(() => {
    const q = query.trim().toLowerCase();
    return bookmarks.filter(
      (b) =>
        !b.isFolder &&
        Boolean(b.url) &&
        (!q ||
          b.title.toLowerCase().includes(q) ||
          (b.url ?? "").toLowerCase().includes(q))
    );
  }, [bookmarks, query]);

  const filteredHistory = useMemo(() => {
    const q = query.trim().toLowerCase();
    return history.filter(
      (h) => !q || h.title.toLowerCase().includes(q) || h.url.toLowerCase().includes(q)
    );
  }, [history, query]);

  if (!isOpen) return null;

  const closeAll = () => {
    setBookmarksOpen(false);
    setHistoryOpen(false);
  };

  return (
    <div
      className="fixed inset-0 z-[1500] bg-black/60 flex items-center justify-center p-4"
      onClick={closeAll}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{ boxShadow: "var(--shadow-popover)" }}
        className="w-full max-w-[680px] h-[72vh] rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-strong)] flex flex-col overflow-hidden"
      >
        <div className="px-4 h-12 flex items-center justify-between border-b border-[var(--border-hairline)] shrink-0">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setHistoryOpen(false);
                setBookmarksOpen(true);
              }}
              className={`h-8 px-3 rounded-lg text-[12.5px] font-medium flex items-center gap-1.5 cursor-pointer ${
                activeMode === "bookmarks"
                  ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                  : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
              }`}
            >
              <Bookmark className="w-3.5 h-3.5" />
              <span>Bookmarks ({bookmarks.filter((b) => !b.isFolder).length})</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setBookmarksOpen(false);
                setHistoryOpen(true);
              }}
              className={`h-8 px-3 rounded-lg text-[12.5px] font-medium flex items-center gap-1.5 cursor-pointer ${
                activeMode === "history"
                  ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                  : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
              }`}
            >
              <History className="w-3.5 h-3.5" />
              <span>History ({history.length})</span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            {activeMode === "history" && history.length > 0 && (
              <button
                type="button"
                onClick={clearHistory}
                className="h-7 px-2.5 rounded-lg bg-[var(--danger-soft)] text-[var(--danger)] text-[11.5px] font-medium cursor-pointer"
              >
                Clear All
              </button>
            )}
            <button
              type="button"
              onClick={closeAll}
              className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-3 border-b border-[var(--border-hairline)]">
          <div className="h-9 px-3 rounded-xl bg-[var(--bg-input)] border border-[var(--border-hairline)] flex items-center gap-2">
            <Search className="w-3.5 h-3.5 text-[var(--text-muted)]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`Search ${activeMode}...`}
              autoFocus
              className="flex-1 bg-transparent text-[12.5px] text-[var(--text-primary)] outline-none"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-1.5">
          {activeMode === "bookmarks"
            ? filteredBookmarks.map((b) => (
                <div
                  key={b.id}
                  onClick={() => {
                    closeAll();
                    if (b.url) createTab(b.url);
                  }}
                  className="px-3 py-2 rounded-xl bg-[var(--bg-input)] hover:bg-[var(--bg-hover)] border border-[var(--border-hairline)] flex items-center justify-between gap-3 cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="text-[12.5px] font-medium text-[var(--text-primary)] truncate">
                      {b.title}
                    </div>
                    <div className="text-[11px] font-mono text-[var(--text-secondary)] truncate">
                      {b.url}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <ExternalLink className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        deleteBookmark(b.id);
                      }}
                      className="p-1 rounded hover:bg-[var(--danger-soft)] text-[var(--text-muted)] hover:text-[var(--danger)] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            : filteredHistory.map((h) => (
                <div
                  key={h.id}
                  onClick={() => {
                    closeAll();
                    createTab(h.url);
                  }}
                  className="px-3 py-2 rounded-xl bg-[var(--bg-input)] hover:bg-[var(--bg-hover)] border border-[var(--border-hairline)] flex items-center justify-between gap-3 cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="text-[12.5px] font-medium text-[var(--text-primary)] truncate">
                      {h.title || h.url}
                    </div>
                    <div className="text-[11px] font-mono text-[var(--text-secondary)] truncate">
                      {h.url}
                    </div>
                  </div>
                  <span className="text-[11px] font-mono text-[var(--text-muted)] shrink-0">
                    {h.visitCount}x
                  </span>
                </div>
              ))}
        </div>
      </div>
    </div>
  );
};
