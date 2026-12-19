import React, { useEffect, useRef, useState } from "react";
import { ChevronDown, CornerDownLeft, Plus, Search, Trash2, X } from "lucide-react";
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
  const searchEngine = useKovaStore((s) => s.searchEngine);
  const setSearchEngine = useKovaStore((s) => s.setSearchEngine);
  const navigateActive = useKovaStore((s) => s.navigateActive);
  const bookmarks = useKovaStore((s) => s.bookmarks);
  const addBookmark = useKovaStore((s) => s.addBookmark);
  const deleteBookmark = useKovaStore((s) => s.deleteBookmark);
  const globalBlockedCount = useKovaStore((s) => s.globalBlockedCount);

  const [query, setQuery] = useState("");
  const [engineMenuOpen, setEngineMenuOpen] = useState(false);
  const [addingSite, setAddingSite] = useState(false);
  const [newSiteTitle, setNewSiteTitle] = useState("");
  const [newSiteUrl, setNewSiteUrl] = useState("");
  const engineWrapRef = useRef<HTMLDivElement>(null);

  const speedDial = bookmarks.filter((b) => !b.isFolder && Boolean(b.url)).slice(0, 11);

  useEffect(() => {
    if (!engineMenuOpen) return;
    const onDocDown = (e: MouseEvent) => {
      if (engineWrapRef.current && !engineWrapRef.current.contains(e.target as Node)) {
        setEngineMenuOpen(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setEngineMenuOpen(false);
    };
    document.addEventListener("mousedown", onDocDown);
    document.addEventListener("keydown", onEsc);
    return () => {
      document.removeEventListener("mousedown", onDocDown);
      document.removeEventListener("keydown", onEsc);
    };
  }, [engineMenuOpen]);

  const submitSearch = () => {
    const cleaned = query.trim();
    if (!cleaned) return;
    setEngineMenuOpen(false);
    setQuery("");
    navigateActive(cleaned);
  };

  const handleSubmitSearch = (e: React.FormEvent) => {
    e.preventDefault();
    submitSearch();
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
    <div className="kova-start-aura w-full h-full overflow-y-auto flex flex-col items-center justify-between px-6 pt-12 pb-6">
      <div className="w-full max-w-[660px] mx-auto flex flex-col items-center my-auto pb-8">
        {/* Minimal Brand Header */}
        <div className="flex flex-col items-center gap-3.5 mb-9">
          <KovaLogo size={48} />
          <div className="flex items-center gap-2.5">
            <h1 className="kova-display text-[25px] font-semibold text-[var(--text-primary)] tracking-tight">
              Kova
            </h1>
            <span className="font-mono text-[11px] px-2 py-0.5 rounded-full text-[var(--text-secondary)] bg-[var(--text-primary)]/[0.05] border border-[var(--text-primary)]/[0.08]">
              v{appVersion}
            </span>
          </div>
        </div>

        {/* Sculpted Search Pill */}
        <form onSubmit={handleSubmitSearch} className="w-full max-w-[600px] mb-10">
          <div className="relative flex items-center gap-2.5 h-12 px-2.5 rounded-[14px] bg-[var(--bg-surface)] border border-[var(--border-hairline)] focus-within:border-[var(--border-focus)] kova-micro">
            {/* Search Engine Selector Dropdown */}
            <div ref={engineWrapRef} className="relative shrink-0">
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => setEngineMenuOpen((prev) => !prev)}
                title={`Search engine: ${SEARCH_ENGINES[searchEngine].name}`}
                aria-label="Choose search engine"
                className="h-7 px-2.5 rounded-[9px] bg-[var(--bg-hover)]/75 hover:bg-[var(--bg-hover)] border border-[var(--border-hairline)] text-[11.5px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center gap-1.5 kova-micro cursor-pointer"
              >
                <Search className="w-3.5 h-3.5 shrink-0" strokeWidth={1.65} />
                <span>{SEARCH_ENGINES[searchEngine].name}</span>
                <ChevronDown className="w-3 h-3 opacity-70" strokeWidth={1.7} />
              </button>

              {engineMenuOpen && (
                <div
                  style={{ boxShadow: "var(--shadow-popover)" }}
                  className="absolute left-0 top-[36px] z-30 w-40 rounded-xl bg-[var(--bg-popover)] backdrop-blur-md border border-[var(--border-popover)] p-1"
                >
                  {ENGINE_ORDER.map((id) => {
                    const active = id === searchEngine;
                    return (
                      <button
                        key={id}
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => {
                          setSearchEngine(id);
                          setEngineMenuOpen(false);
                        }}
                        className={`w-full px-2.5 py-1.5 rounded-lg flex items-center justify-between text-[12px] kova-micro cursor-pointer ${
                          active
                            ? "bg-[var(--bg-hover)] text-[var(--text-primary)] font-medium"
                            : "text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]/65"
                        }`}
                      >
                        <span>{SEARCH_ENGINES[id].name}</span>
                        <span className="font-mono text-[10px] text-[var(--text-muted)]">
                          {SEARCH_ENGINES[id].short}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (
                  e.key === "Enter" ||
                  e.code === "Enter" ||
                  e.code === "NumpadEnter"
                ) {
                  e.preventDefault();
                  submitSearch();
                }
              }}
              placeholder={SEARCH_ENGINES[searchEngine].placeholder}
              className="flex-1 min-w-0 bg-transparent text-[14px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
              autoFocus
            />

            <button
              type="submit"
              onMouseDown={(e) => e.preventDefault()}
              title="Search or open URL (Enter)"
              aria-label="Submit search"
              className="h-8 w-8 rounded-[9px] bg-[var(--bg-hover)]/70 hover:bg-[var(--bg-hover)] border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center justify-center shrink-0 kova-micro cursor-pointer"
            >
              <CornerDownLeft className="w-3.5 h-3.5" strokeWidth={1.75} />
            </button>
          </div>
        </form>

        {/* Inline Add Favorite Composer */}
        {addingSite && (
          <form
            onSubmit={handleAddFavorite}
            className="w-full max-w-[520px] mb-8 p-2.5 rounded-[14px] bg-[var(--bg-surface)] border border-[var(--border-hairline)] flex flex-col sm:flex-row gap-2"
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

        {/* Borderless Safari-Style Favorites Grid */}
        <div className="flex flex-wrap items-start justify-center gap-x-6 gap-y-5 max-w-[580px]">
          {speedDial.map((item) => (
            <div
              key={item.id}
              onClick={() => item.url && navigateActive(item.url)}
              className="group relative w-[72px] flex flex-col items-center gap-2 cursor-pointer"
            >
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  deleteBookmark(item.id);
                }}
                title="Remove shortcut"
                className="opacity-0 group-hover:opacity-100 absolute -top-1.5 right-0.5 z-10 w-5 h-5 rounded-full bg-[var(--bg-popover)] backdrop-blur-md border border-[var(--border-popover)] flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--danger)] kova-micro cursor-pointer"
              >
                <Trash2 className="w-2.5 h-2.5" />
              </button>

              <div className="w-14 h-14 rounded-2xl bg-[var(--bg-tile)] group-hover:bg-[var(--bg-tile-hover)] border border-[var(--border-hairline)] flex items-center justify-center text-[16px] font-medium text-[var(--text-primary)] kova-micro group-hover:-translate-y-0.5">
                {item.favicon ? (
                  <img src={item.favicon} alt="" className="w-6 h-6 rounded-md object-contain" />
                ) : (
                  getDomainInitial(item.url ?? "", item.title)
                )}
              </div>

              <span className="text-[12px] text-[var(--text-tile-label)] group-hover:text-[var(--text-primary)] truncate w-full text-center kova-micro">
                {item.title}
              </span>
            </div>
          ))}

          {/* Quiet Add Tile */}
          <button
            type="button"
            onClick={() => setAddingSite(!addingSite)}
            className="group w-[72px] flex flex-col items-center gap-2 cursor-pointer"
          >
            <div className="w-14 h-14 rounded-2xl border border-dashed border-[var(--border-strong)] group-hover:border-[var(--border-focus)] flex items-center justify-center text-[var(--text-muted)] group-hover:text-[var(--text-primary)] kova-micro group-hover:-translate-y-0.5">
              <Plus className="w-4 h-4" strokeWidth={1.65} />
            </div>
            <span className="text-[12px] text-[var(--text-muted)] group-hover:text-[var(--text-secondary)] kova-micro">
              Add
            </span>
          </button>
        </div>
      </div>

      {/* Minimal Single-Line Footer */}
      <footer className="text-[11px] font-mono text-[var(--text-muted)] tracking-tight text-center">
        Kova Shield · {globalBlockedCount.toLocaleString()} blocked · v{appVersion}
      </footer>
    </div>
  );
};
