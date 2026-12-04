import { useState } from "react";
import { PlusIcon, XMarkIcon } from "../icons/SFSymbols";
import { useBrowserStore } from "../../store/useBrowserStore";
import { useSettingsStore } from "../../store/useSettingsStore";

const TILE_COLORS = [
  "#007AFF",
  "#5856D6",
  "#FF2D55",
  "#FF9500",
  "#34C759",
  "#32ADE6",
];

function colorForTitle(title: string): string {
  let hash = 0;
  for (let i = 0; i < title.length; i++) {
    hash = (hash * 31 + title.charCodeAt(i)) | 0;
  }
  return TILE_COLORS[Math.abs(hash) % TILE_COLORS.length];
}

export function FavoritesGrid() {
  const bookmarks = useBrowserStore((s) => s.bookmarks);
  const activeTabId = useBrowserStore((s) => s.activeTabId);
  const navigateTab = useBrowserStore((s) => s.navigateTab);
  const createTab = useBrowserStore((s) => s.createTab);
  const addBookmark = useBrowserStore((s) => s.addBookmark);
  const deleteBookmark = useBrowserStore((s) => s.deleteBookmark);
  const searchEngine = useSettingsStore((s) => s.searchEngine);

  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState("");
  const [url, setUrl] = useState("");

  const favorites = bookmarks.filter(
    (b) => !b.isFolder && b.parentId === "favorites"
  );

  const openUrl = (target: string) => {
    if (activeTabId) {
      navigateTab(activeTabId, target);
    } else {
      createTab(target);
    }
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const t = title.trim();
    const u = url.trim();
    if (!t || !u) return;
    const normalized = /^https?:\/\//i.test(u)
      ? u
      : u.includes(".")
      ? `https://${u}`
      : `https://www.google.com/search?q=${encodeURIComponent(u)}`;
    await addBookmark("favorites", t, normalized, null, false);
    setTitle("");
    setUrl("");
    setAdding(false);
    void searchEngine;
  };

  return (
    <section className="space-y-3">
      <h2 className="text-[19px] font-semibold tracking-tight text-[var(--text-primary)]">
        Favorites
      </h2>

      <div className="grid grid-cols-3 sm:grid-cols-6 gap-x-5 gap-y-5">
        {favorites.map((item) => {
          const initial = (item.title || "?").slice(0, 1).toUpperCase();
          const bg = colorForTitle(item.title || item.url || "S");

          return (
            <div
              key={item.id}
              className="group relative flex flex-col items-center gap-2"
            >
              <button
                type="button"
                onClick={() => item.url && openUrl(item.url)}
                className="relative w-16 h-16 rounded-[14px] flex items-center justify-center transition-transform duration-150 group-hover:-translate-y-0.5 group-hover:scale-[1.03]"
                style={{
                  backgroundColor: "var(--bg-card)",
                  boxShadow:
                    "0 8px 20px rgba(0, 0, 0, 0.12), inset 0 0 0 0.5px var(--border-subtle)",
                }}
              >
                {item.favicon ? (
                  <img
                    src={item.favicon}
                    alt=""
                    className="w-8 h-8 rounded-[7px] object-contain"
                  />
                ) : (
                  <span
                    className="w-9 h-9 rounded-[9px] flex items-center justify-center text-white text-[17px] font-bold shadow-sm"
                    style={{ backgroundColor: bg }}
                  >
                    {initial}
                  </span>
                )}
              </button>

              <button
                type="button"
                title="Remove Favorite"
                onClick={() => deleteBookmark(item.id)}
                className="absolute -top-1.5 right-2 w-5 h-5 rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity shadow-sm"
                style={{
                  backgroundColor: "var(--bg-popover)",
                  color: "var(--text-secondary)",
                }}
              >
                <XMarkIcon size={10} />
              </button>

              <span className="text-[11.5px] font-medium text-center truncate max-w-[84px] text-[var(--text-primary)]">
                {item.title}
              </span>
            </div>
          );
        })}

        {/* Add Favorite Tile */}
        <div className="flex flex-col items-center gap-2">
          <button
            type="button"
            onClick={() => setAdding((v) => !v)}
            className="w-16 h-16 rounded-[14px] flex items-center justify-center backdrop-blur-xl transition-all duration-150 hover:-translate-y-0.5"
            style={{
              backgroundColor: "var(--bg-card)",
              color: "var(--text-secondary)",
              boxShadow:
                "0 4px 12px rgba(0, 0, 0, 0.06), inset 0 0 0 0.5px var(--border-subtle)",
            }}
          >
            <PlusIcon size={20} />
          </button>
          <span className="text-[11.5px] font-medium text-[var(--text-secondary)]">
            Add
          </span>
        </div>
      </div>

      {adding && (
        <form
          onSubmit={handleAdd}
          className="sequoia-popover-enter mt-3 p-3 rounded-[12px] backdrop-blur-2xl flex flex-wrap items-center gap-2"
          style={{
            backgroundColor: "var(--bg-card)",
            boxShadow: "var(--shadow-popover)",
          }}
        >
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Title (e.g. Apple)"
            autoFocus
            className="flex-1 min-w-[140px] h-8 px-2.5 rounded-[7px] text-[12.5px] outline-none text-[var(--text-primary)]"
            style={{
              backgroundColor: "var(--bg-url-bar)",
              boxShadow: "inset 0 0 0 0.5px var(--border-subtle)",
            }}
          />
          <input
            type="text"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://apple.com"
            className="flex-[2] min-w-[180px] h-8 px-2.5 rounded-[7px] text-[12.5px] outline-none text-[var(--text-primary)]"
            style={{
              backgroundColor: "var(--bg-url-bar)",
              boxShadow: "inset 0 0 0 0.5px var(--border-subtle)",
            }}
          />
          <button
            type="submit"
            className="h-8 px-3 rounded-[7px] text-[12px] font-medium text-white"
            style={{ backgroundColor: "var(--accent-blue)" }}
          >
            Add Favorite
          </button>
          <button
            type="button"
            onClick={() => setAdding(false)}
            className="h-8 px-2.5 rounded-[7px] text-[12px] text-[var(--text-secondary)] hover:bg-[var(--tab-hover-bg)]"
          >
            Cancel
          </button>
        </form>
      )}
    </section>
  );
}
