import React, { useState } from "react";
import { Plus, Search, Trash2, X } from "lucide-react";
import { SEARCH_ENGINES, useKovaStore } from "../../store/useKovaStore";
import type { SearchEngineId } from "../../types/kova";
import { KovaLogo } from "../brand/KovaLogo";

const ENGINE_ORDER: SearchEngineId[] = ["google", "youtube", "github", "duckduckgo"];

function getDomainInitial(url: string, title: string): string {
  const cleanTitle = title.trim();
  if (cleanTitle) return cleanTitle[0].toUpperCase();
  try {
    return new URL(url).hostname.replace(/^www\./, "")[0]?.toUpperCase() || "K";
  } catch {
    return "K";
  }
}

export const StartPage: React.FC = () => {
  const appVersion = useKovaStore((s) => s.appVersion);
  const activeTabId = useKovaStore((s) => s.activeTabId);
  const searchEngine = useKovaStore((s) => s.searchEngine);
  const setSearchEngine = useKovaStore((s) => s.setSearchEngine);
  const navigateTab = useKovaStore((s) => s.navigateTab);
  const bookmarks = useKovaStore((s) => s.bookmarks);
  const addBookmark = useKovaStore((s) => s.addBookmark);
  const deleteBookmark = useKovaStore((s) => s.deleteBookmark);
  const globalBlockedCount = useKovaStore((s) => s.globalBlockedCount);

  const [query, setQuery] = useState("");
  const [addingSite, setAddingSite] = useState(false);
  const [newSiteTitle, setNewSiteTitle] = useState("");
  const [newSiteUrl, setNewSiteUrl] = useState("");

  const speedDial = bookmarks.filter((b) => !b.isFolder && Boolean(b.url)).slice(0, 11);

  const cycleEngine = () => {
    const idx = ENGINE_ORDER.indexOf(searchEngine);
    const next = ENGINE_ORDER[(idx + 1) % ENGINE_ORDER.length];
    setSearchEngine(next);
  };

  const handleSubmitSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTabId || !query.trim()) return;
    navigateTab(activeTabId, query);
    setQuery("");
  };

  const handleAddFavorite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSiteUrl.trim()) return;
    const normalized = /^https?:\/\//i.test(newSiteUrl.trim())
      ? newSiteUrl.trim()
      : `https://${newSiteUrl.trim()}`;
    const label = newSiteTitle.trim() || normalized.replace(/^https?:\/\/(www\.)?/i, "");
    await addBookmark(label, normalized);
    setNewSiteTitle("");
    setNewSiteUrl("");
    setAddingSite(false);
  };

  return (
    <div className="kova-start-aura w-full h-full overflow-y-auto flex flex-col items-center justify-between px-6 pt-12 pb-5">
      <div className="w-full max-w-[640px] mx-auto flex flex-col items-center my-auto pb-8">
        {/* Quiet Craft Header */}
        <div className="flex flex-col items-center gap-3.5 mb-8">
          <KovaLogo size={46} />
          <div className="flex items-center gap-2.5">
            <h1 className="kova-display text-[24px] font-semibold text-[var(--text-primary)] tracking-tight">
              Kova
            </h1>
            <span className="font-mono text-[11px] px-2 py-0.5 rounded-full text-[var(--text-secondary)] bg-[var(--text-primary)]/[0.05] border border-[var(--text-primary)]/[0.08]">
              v{appVersion}
            </span>
          </div>
        </div>

        {/* Raycast/Arc Search Pill */}
        <form onSubmit={handleSubmitSearch} className="w-full max-w-[580px] mb-9">
          <div className="flex items-center gap-2.5 h-12 px-2.5 rounded-[14px] bg-[var(--bg-surface)] border border-[var(--border-hairline)] focus-within:border-[var(--border-focus)] transition-colors">
            <button
              type="button"
              onClick={cycleEngine}
              title={`Search engine: ${SEARCH_ENGINES[searchEngine].name} (click to switch)`}
              className="h-7 px-2.5 rounded-[9px] bg-[var(--bg-hover)]/70 hover:bg-[var(--bg-hover)] border border-[var(--border-hairline)] text-[11.5px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer"
            >
              <Search className="w-3.5 h-3.5 shrink-0" strokeWidth={1.7} />
              <span>{SEARCH_ENGINES[searchEngine].name}</span>
            </button>

            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={SEARCH_ENGINES[searchEngine].placeholder}
              className="flex-1 min-w-0 bg-transparent text-[14px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
              autoFocus
            />

            <kbd className="font-mono text-[11px] px-1.5 py-0.5 rounded-md border border-[var(--border-hairline)] text-[var(--text-muted)] shrink-0">
              ↵
            </kbd>
          </div>
        </form>

        {/* Inline Add Favorite Composer */}
        {addingSite && (
          <form
            onSubmit={handleAddFavorite}
            className="w-full max-w-[520px] mb-7 p-2.5 rounded-[14px] bg-[var(--bg-surface)] border border-[var(--border-hairline)] flex flex-col sm:flex-row gap-2"
          >
            <input
              type="text"
              value={newSiteTitle}
              onChange={(e) => setNewSiteTitle(e.target.value)}
              placeholder="Name"
              className="sm:w-36 h-8 px-2.5 rounded-lg bg-[var(--bg-input)] border border-[var(--border-hairline)] focus:border-[var(--border-focus)] text-[12.5px] text-[var(--text-primary)] outline-none"
            />
            <input
              type="text"
              value={newSiteUrl}
              onChange={(e) => setNewSiteUrl(e.target.value)}
              placeholder="https://example.com"
              className="flex-1 h-8 px-2.5 rounded-lg bg-[var(--bg-input)] border border-[var(--border-hairline)] focus:border-[var(--border-focus)] text-[12.5px] font-mono text-[var(--text-primary)] outline-none"
              required
            />
            <div className="flex items-center gap-1.5">
              <button
                type="submit"
                className="h-8 px-3 rounded-lg bg-[var(--text-primary)] text-[var(--bg-chrome)] text-[12px] font-medium hover:opacity-90 cursor-pointer"
              >
                Add
              </button>
              <button
                type="button"
                onClick={() => setAddingSite(false)}
                className="h-8 w-8 rounded-lg flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </form>
        )}

        {/* Airy Single-Layer Favorites Grid */}
        <div className="flex flex-wrap items-start justify-center gap-x-6 gap-y-5 max-w-[560px]">
          {speedDial.map((item) => (
            <div
              key={item.id}
              onClick={() => activeTabId && item.url && navigateTab(activeTabId, item.url)}
              className="group relative w-[68px] flex flex-col items-center gap-2 cursor-pointer"
            >
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  deleteBookmark(item.id);
                }}
                title="Remove shortcut"
                className="opacity-0 group-hover:opacity-100 absolute -top-1.5 right-0.5 z-10 w-5 h-5 rounded-full bg-[var(--bg-popover)] border border-[var(--border-popover)] flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--danger)] transition-opacity cursor-pointer"
              >
                <Trash2 className="w-2.5 h-2.5" />
              </button>

              <div className="w-[52px] h-[52px] rounded-[14px] bg-[var(--bg-tile)] group-hover:bg-[var(--bg-tile-hover)] border border-[var(--border-hairline)] flex items-center justify-center text-[15px] font-medium text-[var(--text-primary)] transition-transform duration-150 group-hover:-translate-y-0.5">
                {item.favicon ? (
                  <img src={item.favicon} alt="" className="w-6 h-6 rounded-md object-contain" />
                ) : (
                  getDomainInitial(item.url ?? "", item.title)
                )}
              </div>

              <span className="text-[12px] text-[var(--text-tile-label)] group-hover:text-[var(--text-primary)] truncate w-full text-center transition-colors">
                {item.title}
              </span>
            </div>
          ))}

          {/* Add Favorite Tile */}
          <button
            type="button"
            onClick={() => setAddingSite(!addingSite)}
            className="group w-[68px] flex flex-col items-center gap-2 cursor-pointer"
          >
            <div className="w-[52px] h-[52px] rounded-[14px] border border-dashed border-[var(--border-strong)] group-hover:border-[var(--border-focus)] flex items-center justify-center text-[var(--text-muted)] group-hover:text-[var(--text-primary)] transition-all duration-150 group-hover:-translate-y-0.5">
              <Plus className="w-4 h-4" strokeWidth={1.7} />
            </div>
            <span className="text-[12px] text-[var(--text-muted)] group-hover:text-[var(--text-secondary)] transition-colors">
              Add
            </span>
          </button>
        </div>
      </div>

      {/* Whisper-Quiet Footer Strip */}
      <footer className="text-[11px] font-mono text-[var(--text-muted)] tracking-tight text-center">
        Kova Shield · {globalBlockedCount.toLocaleString()} blocked · v{appVersion}
      </footer>
    </div>
  );
};
