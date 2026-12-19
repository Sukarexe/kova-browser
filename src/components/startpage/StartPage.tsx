import React, { useEffect, useRef, useState } from "react";
import { ChevronDown, CornerDownLeft, Edit2, ExternalLink, Plus, Trash2, X } from "lucide-react";
import { useKovaStore } from "../../store/useKovaStore";
import { SEARCH_ENGINES } from "../../utils/searchUrl";
import type { BookmarkItem, SearchEngineId } from "../../types/kova";
import { KovaLogo } from "../brand/KovaLogo";
import { ClockReadout } from "../ClockReadout";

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
  const createTab = useKovaStore((s) => s.createTab);
  const bookmarks = useKovaStore((s) => s.bookmarks);
  const addBookmark = useKovaStore((s) => s.addBookmark);
  const deleteBookmark = useKovaStore((s) => s.deleteBookmark);
  const globalBlockedCount = useKovaStore((s) => s.globalBlockedCount);
  const setShieldOpen = useKovaStore((s) => s.setShieldOpen);
  const openSettings = useKovaStore((s) => s.openSettings);
  const kovaSearchSkinEnabled = useKovaStore((s) => s.kovaSearchSkinEnabled);
  const ytPrefs = useKovaStore((s) => s.ytPrefs);
  const faviconCache = useKovaStore((s) => s.faviconCache);
  const loadFavicon = useKovaStore((s) => s.loadFavicon);

  const [query, setQuery] = useState("");
  const [engineMenuOpen, setEngineMenuOpen] = useState(false);
  const [addingSite, setAddingSite] = useState(false);
  const [editingItem, setEditingItem] = useState<BookmarkItem | null>(null);
  const [newSiteTitle, setNewSiteTitle] = useState("");
  const [newSiteUrl, setNewSiteUrl] = useState("");
  const [tileMenu, setTileMenu] = useState<{ item: BookmarkItem; x: number; y: number } | null>(
    null
  );
  const engineWrapRef = useRef<HTMLDivElement>(null);

  const speedDial = bookmarks.filter((b) => !b.isFolder && Boolean(b.url)).slice(0, 11);

  // Warm disk-cached favicons cleanly for Start Page tiles
  useEffect(() => {
    for (const item of speedDial) {
      if (item.url && !item.favicon) {
        loadFavicon(item.url);
      }
    }
  }, [speedDial.length]);

  useEffect(() => {
    if (!engineMenuOpen && !tileMenu) return;
    const onDocDown = (e: MouseEvent) => {
      if (engineMenuOpen && engineWrapRef.current && !engineWrapRef.current.contains(e.target as Node)) {
        setEngineMenuOpen(false);
      }
      if (tileMenu) {
        setTileMenu(null);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setEngineMenuOpen(false);
        setTileMenu(null);
      }
    };
    document.addEventListener("mousedown", onDocDown);
    document.addEventListener("keydown", onEsc);
    return () => {
      document.removeEventListener("mousedown", onDocDown);
      document.removeEventListener("keydown", onEsc);
    };
  }, [engineMenuOpen, tileMenu]);

  const cycleEngine = () => {
    const idx = ENGINE_ORDER.indexOf(searchEngine);
    setSearchEngine(ENGINE_ORDER[(idx + 1) % ENGINE_ORDER.length]);
  };

  const submitSearch = () => {
    const cleaned = query.trim();
    if (!cleaned) return;
    setEngineMenuOpen(false);
    setQuery("");
    navigateActive(cleaned);
  };

  const handleSaveShortcut = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSiteUrl.trim()) return;
    const normalized = /^https?:\/\//i.test(newSiteUrl.trim())
      ? newSiteUrl.trim()
      : `https://${newSiteUrl.trim()}`;
    const label = newSiteTitle.trim() || normalized.replace(/^https?:\/\/(www\.)?/i, "");
    if (editingItem) {
      await deleteBookmark(editingItem.id);
    }
    await addBookmark(label, normalized);
    setEditingItem(null);
    setNewSiteTitle("");
    setNewSiteUrl("");
    setAddingSite(false);
  };

  const getTileFavicon = (item: BookmarkItem): string | null => {
    if (item.favicon) return item.favicon;
    if (!item.url) return null;
    try {
      return faviconCache[new URL(item.url).origin] ?? null;
    } catch {
      return null;
    }
  };

  return (
    <div className="kova-start-surface w-full h-full overflow-y-auto">
      <div className="kova-dot-matrix" />
      <div className="kova-grain-layer" />

      <div className="relative z-10 min-h-full grid grid-rows-[auto_1fr_auto]">
        {/* Top Instrument Row */}
        <div className="px-7 py-5 flex items-center justify-between">
          <button
            type="button"
            onClick={() => setShieldOpen(true)}
            className="h-7 px-3 rounded-full bg-[var(--bg-surface)] border border-[var(--border-hairline)] hover:border-[var(--border-strong)] font-mono text-[11px] tracking-[0.06em] uppercase text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center gap-2 kova-micro cursor-pointer"
          >
            <span
              style={{ backgroundColor: "var(--status-ok)" }}
              className="w-1.5 h-1.5 rounded-full shrink-0"
            />
            <span className="kova-num">SHIELD · {globalBlockedCount.toLocaleString()} BLOCKED</span>
          </button>

          <ClockReadout />
        </div>

        {/* Center Optical Stack */}
        <div className="w-full max-w-[640px] mx-auto px-6 flex flex-col items-center justify-center pb-[6vh]">
          {/* Brand Lockup */}
          <div className="flex flex-col items-center gap-3.5 mb-8">
            <div
              style={{ boxShadow: "var(--bevel-top), var(--shadow-raised)" }}
              className="w-[44px] h-[44px] rounded-[13px] bg-[var(--bg-surface)] border border-[var(--border-hairline)] flex items-center justify-center"
            >
              <KovaLogo size={30} />
            </div>
            <div className="flex items-center gap-2.5">
              <h1 className="kova-display text-[28px] font-semibold text-[var(--text-primary)] tracking-[-0.03em]">
                Kova
              </h1>
              <span className="font-mono text-[10.5px] tracking-[0.04em] px-2 py-0.5 rounded-full text-[var(--text-secondary)] bg-white/[0.04] border border-[var(--border-hairline)]">
                v{appVersion}
              </span>
            </div>
          </div>

          {/* Machined Command Search Pill */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              submitSearch();
            }}
            className="w-full"
          >
            <div
              style={{ boxShadow: "var(--bevel-top), var(--shadow-raised)" }}
              className="relative flex items-center gap-2.5 h-[54px] px-2.5 rounded-[16px] bg-[var(--bg-surface)] border border-[var(--border-hairline)] focus-within:border-[var(--accent-border)] kova-micro"
            >
              {/* Engine Switcher Pill */}
              <div ref={engineWrapRef} className="relative shrink-0">
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => setEngineMenuOpen((prev) => !prev)}
                  title="Choose search engine (or press Tab in input)"
                  className="h-8 px-2.5 rounded-[10px] bg-[var(--bg-surface-elevated)] hover:bg-[var(--bg-hover)] border border-[var(--border-hairline)] text-[12px] font-medium text-[var(--text-primary)] flex items-center gap-1.5 kova-micro cursor-pointer"
                >
                  <span
                    style={{ backgroundColor: "var(--accent)" }}
                    className="w-1.5 h-1.5 rounded-full shrink-0"
                  />
                  <span>{SEARCH_ENGINES[searchEngine].shortLabel}</span>
                  <ChevronDown className="w-3 h-3 text-[var(--text-muted)]" strokeWidth={1.7} />
                </button>

                {engineMenuOpen && (
                  <div
                    style={{ boxShadow: "var(--shadow-popover)" }}
                    className="kova-popover-enter absolute left-0 top-[42px] z-40 w-52 rounded-2xl bg-[var(--bg-popover)] backdrop-blur-[18px] border border-[var(--border-popover)] p-1.5"
                  >
                    {ENGINE_ORDER.map((id) => {
                      const def = SEARCH_ENGINES[id];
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
                          className={`w-full px-2.5 py-2 rounded-xl flex items-center justify-between text-left kova-micro cursor-pointer ${
                            active
                              ? "bg-[var(--bg-hover)] text-[var(--text-primary)]"
                              : "text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-white/[0.04]"
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="text-[12.5px] font-medium">{def.label}</div>
                            {def.subtitle && (
                              <div className="text-[10px] font-mono text-[var(--text-muted)]">
                                {def.subtitle}
                              </div>
                            )}
                          </div>
                          <span className="font-mono text-[10px] text-[var(--text-muted)]">
                            {def.shortLabel}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <input
                type="text"
                dir="auto"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Tab" && !e.shiftKey && !e.ctrlKey && !e.altKey) {
                    e.preventDefault();
                    cycleEngine();
                  } else if (
                    e.key === "Enter" ||
                    e.code === "Enter" ||
                    e.code === "NumpadEnter"
                  ) {
                    e.preventDefault();
                    submitSearch();
                  }
                }}
                placeholder={SEARCH_ENGINES[searchEngine].placeholder}
                className="flex-1 min-w-0 bg-transparent text-[15px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
                autoFocus
              />

              {!query && (
                <kbd className="hidden sm:inline font-mono text-[10.5px] px-1.5 py-0.5 rounded-md border border-[var(--border-hairline)] text-[var(--text-muted)] shrink-0">
                  Tab
                </kbd>
              )}

              <button
                type="submit"
                onMouseDown={(e) => e.preventDefault()}
                title="Search or open URL (Enter)"
                aria-label="Submit search"
                style={{
                  backgroundColor: "var(--accent)",
                  color: "var(--accent-ink)",
                  boxShadow: "inset 0 1px 0 rgba(255,255,255,0.22)",
                }}
                className="w-9 h-9 rounded-[11px] flex items-center justify-center shrink-0 hover:opacity-95 active:scale-95 kova-micro cursor-pointer"
              >
                <CornerDownLeft className="w-4 h-4" strokeWidth={1.9} />
              </button>
            </div>
          </form>

          {/* Add / Edit Shortcut Compact Sheet */}
          {addingSite && (
            <form
              onSubmit={handleSaveShortcut}
              style={{ boxShadow: "var(--shadow-popover)" }}
              className="kova-popover-enter w-full max-w-[540px] mt-6 p-3 rounded-2xl bg-[var(--bg-popover)] backdrop-blur-[18px] border border-[var(--border-popover)] flex flex-col sm:flex-row gap-2"
            >
              <input
                type="text"
                value={newSiteTitle}
                onChange={(e) => setNewSiteTitle(e.target.value)}
                placeholder="Name"
                className="sm:w-36 h-8 px-2.5 rounded-lg bg-[var(--bg-well)] border border-[var(--border-hairline)] focus:border-[var(--accent-border)] text-[12.5px] text-[var(--text-primary)] outline-none"
              />
              <input
                type="text"
                value={newSiteUrl}
                onChange={(e) => setNewSiteUrl(e.target.value)}
                placeholder="https://example.com"
                className="flex-1 h-8 px-2.5 rounded-lg bg-[var(--bg-well)] border border-[var(--border-hairline)] focus:border-[var(--accent-border)] text-[12.5px] font-mono text-[var(--text-primary)] outline-none"
                required
              />
              <div className="flex items-center gap-1.5">
                <button
                  type="submit"
                  style={{ backgroundColor: "var(--accent)", color: "var(--accent-ink)" }}
                  className="h-8 px-3 rounded-lg text-[12px] font-medium cursor-pointer"
                >
                  {editingItem ? "Update" : "Save"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAddingSite(false);
                    setEditingItem(null);
                  }}
                  className="h-8 w-8 rounded-lg flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </form>
          )}

          {/* Gallery-Grade Borderless Favorites Grid */}
          <div className="w-full mt-9 grid grid-cols-4 sm:grid-cols-6 gap-5 justify-items-center">
            {speedDial.map((item) => {
              const icon = getTileFavicon(item);
              return (
                <div
                  key={item.id}
                  onClick={() => item.url && navigateActive(item.url)}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setTileMenu({ item, x: e.clientX, y: e.clientY });
                  }}
                  className="group relative w-[72px] flex flex-col items-center gap-2 cursor-pointer"
                >
                  <div
                    style={{ boxShadow: "var(--bevel-top), var(--shadow-tile)" }}
                    className="relative w-[60px] h-[60px] rounded-[16px] bg-[var(--bg-tile)] group-hover:bg-[var(--bg-tile-hover)] border border-[var(--border-hairline)] flex items-center justify-center text-[17px] font-medium text-[var(--text-primary)] kova-micro group-hover:-translate-y-[2px]"
                  >
                    {icon ? (
                      <img
                        src={icon}
                        alt=""
                        className="kova-tile-favicon w-6 h-6 rounded-md object-contain"
                      />
                    ) : (
                      <span className="kova-tile-favicon">
                        {getDomainInitial(item.url ?? "", item.title)}
                      </span>
                    )}
                    <span
                      style={{ backgroundColor: "var(--accent)" }}
                      className="opacity-0 group-hover:opacity-100 absolute bottom-0 left-1/2 -translate-x-1/2 w-[16px] h-[2px] rounded-t-[2px] kova-micro"
                    />
                  </div>
                  <span className="text-[12px] text-[var(--text-tile-label)] group-hover:text-[var(--text-primary)] truncate w-full text-center kova-micro">
                    {item.title}
                  </span>
                </div>
              );
            })}

            {/* Dashed Add Tile */}
            <button
              type="button"
              onClick={() => {
                setEditingItem(null);
                setNewSiteTitle("");
                setNewSiteUrl("");
                setAddingSite((prev) => !prev);
              }}
              className="group w-[72px] flex flex-col items-center gap-2 cursor-pointer"
            >
              <div className="w-[60px] h-[60px] rounded-[16px] border border-dashed border-white/[0.12] group-hover:border-[var(--border-strong)] flex items-center justify-center text-[var(--text-muted)] group-hover:text-[var(--text-primary)] kova-micro group-hover:-translate-y-[2px]">
                <Plus className="w-4 h-4" strokeWidth={1.6} />
              </div>
              <span className="text-[12px] text-[var(--text-muted)] group-hover:text-[var(--text-secondary)] kova-micro">
                Add
              </span>
            </button>
          </div>
        </div>

        {/* Bottom Quiet Spec Footer */}
        <div className="px-7 py-4 flex items-center justify-center">
          <button
            type="button"
            onClick={() => openSettings("general")}
            className="font-mono text-[10.5px] tracking-[0.05em] uppercase text-[#5c6270] hover:text-[var(--text-secondary)] kova-micro cursor-pointer"
          >
            KOVA SEARCH · {kovaSearchSkinEnabled ? "ACTIVE" : "CLASSIC"} · FAST YOUTUBE ·{" "}
            {ytPrefs.enabled ? "ON" : "OFF"} · {ytPrefs.preferFastCodec ? "VP9/H.264" : "AUTO"} · V
            {appVersion}
          </button>
        </div>
      </div>

      {/* Favorite Tile Context Menu */}
      {tileMenu && (
        <div
          style={{
            left: Math.min(tileMenu.x, window.innerWidth - 180),
            top: Math.min(tileMenu.y, window.innerHeight - 130),
            boxShadow: "var(--shadow-popover)",
          }}
          onMouseDown={(e) => e.stopPropagation()}
          className="kova-popover-enter fixed z-[1400] w-44 rounded-xl bg-[var(--bg-popover)] backdrop-blur-[18px] border border-[var(--border-popover)] p-1"
        >
          <button
            type="button"
            onClick={() => {
              if (tileMenu.item.url) createTab(tileMenu.item.url);
              setTileMenu(null);
            }}
            className="w-full px-2.5 py-1.5 rounded-lg flex items-center gap-2 text-[12px] text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer"
          >
            <ExternalLink className="w-3.5 h-3.5 text-[var(--text-muted)]" />
            Open in New Tab
          </button>
          <button
            type="button"
            onClick={() => {
              setEditingItem(tileMenu.item);
              setNewSiteTitle(tileMenu.item.title);
              setNewSiteUrl(tileMenu.item.url ?? "");
              setAddingSite(true);
              setTileMenu(null);
            }}
            className="w-full px-2.5 py-1.5 rounded-lg flex items-center gap-2 text-[12px] text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer"
          >
            <Edit2 className="w-3.5 h-3.5 text-[var(--text-muted)]" />
            Edit
          </button>
          <button
            type="button"
            onClick={() => {
              deleteBookmark(tileMenu.item.id);
              setTileMenu(null);
            }}
            className="w-full px-2.5 py-1.5 rounded-lg flex items-center gap-2 text-[12px] text-[var(--danger)] hover:bg-[var(--danger-soft)] cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Remove
          </button>
        </div>
      )}
    </div>
  );
};
