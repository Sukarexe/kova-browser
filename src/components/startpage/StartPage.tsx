import React, { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, CornerDownLeft, Edit2, ExternalLink, Plus, Trash2, X } from "lucide-react";
import { useKovaStore } from "../../store/useKovaStore";
import { useT } from "../../i18n/translations";
import { SEARCH_ENGINES } from "../../utils/searchUrl";
import { SiteIcon, cleanSiteTitle, getBuiltInBrand } from "../../utils/siteIcons";
import type { BookmarkItem, SearchEngineId } from "../../types/kova";
import { KovaLogo } from "../brand/KovaLogo";
import { ClockReadout } from "../ClockReadout";

const ENGINE_ORDER: SearchEngineId[] = ["google", "youtube", "github", "duckduckgo"];

interface ShortcutTile {
  id: string;
  title: string;
  url: string;
  favicon: string | null;
  bookmark?: BookmarkItem;
}

export const StartPage: React.FC = () => {
  const appVersion = useKovaStore((s) => s.appVersion);
  const searchEngine = useKovaStore((s) => s.searchEngine);
  const setSearchEngine = useKovaStore((s) => s.setSearchEngine);
  const navigateActive = useKovaStore((s) => s.navigateActive);
  const createTab = useKovaStore((s) => s.createTab);
  const bookmarks = useKovaStore((s) => s.bookmarks);
  const topSites = useKovaStore((s) => s.topSites);
  const addBookmark = useKovaStore((s) => s.addBookmark);
  const deleteBookmark = useKovaStore((s) => s.deleteBookmark);
  const shield = useKovaStore((s) => s.shield);
  const globalBlockedCount = useKovaStore((s) => s.globalBlockedCount);
  const setShieldOpen = useKovaStore((s) => s.setShieldOpen);
  const faviconCache = useKovaStore((s) => s.faviconCache);
  const loadFavicon = useKovaStore((s) => s.loadFavicon);
  const t = useT();

  const [query, setQuery] = useState("");
  const [engineMenuOpen, setEngineMenuOpen] = useState(false);
  const [addingSite, setAddingSite] = useState(false);
  const [editingItem, setEditingItem] = useState<BookmarkItem | null>(null);
  const [newSiteTitle, setNewSiteTitle] = useState("");
  const [newSiteUrl, setNewSiteUrl] = useState("");
  const [tileMenu, setTileMenu] = useState<{ tile: ShortcutTile; x: number; y: number } | null>(
    null
  );
  const engineWrapRef = useRef<HTMLDivElement>(null);

  // Blend pinned bookmarks + imported/visited top sites without duplicates
  const speedDial = useMemo<ShortcutTile[]>(() => {
    const seen = new Set<string>();
    const list: ShortcutTile[] = [];
    const normHostPath = (u: string) => {
      try {
        const parsed = new URL(u);
        return `${parsed.hostname.replace(/^www\./, "").toLowerCase()}${parsed.pathname === "/" ? "" : parsed.pathname}`;
      } catch {
        return u.toLowerCase();
      }
    };

    for (const b of bookmarks) {
      if (b.isFolder || !b.url) continue;
      const key = normHostPath(b.url);
      if (seen.has(key)) continue;
      seen.add(key);
      list.push({
        id: b.id,
        title: cleanSiteTitle(b.title, b.url),
        url: b.url,
        favicon: b.favicon,
        bookmark: b,
      });
      if (list.length >= 11) return list;
    }

    for (const h of topSites) {
      if (!h.url || !(h.url.startsWith("http://") || h.url.startsWith("https://"))) continue;
      const key = normHostPath(h.url);
      if (seen.has(key)) continue;
      seen.add(key);
      list.push({
        id: `top-${h.id}`,
        title: cleanSiteTitle(h.title, h.url),
        url: h.url,
        favicon: h.favicon,
      });
      if (list.length >= 11) return list;
    }

    return list;
  }, [bookmarks, topSites]);

  // Fetch high-res cached web icons only for sites without a built-in Tier 1 vector SVG
  useEffect(() => {
    for (const item of speedDial) {
      if (!getBuiltInBrand(item.url) && !item.favicon) {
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

  const getTileFavicon = (item: ShortcutTile): string | null => {
    if (item.favicon) return item.favicon;
    try {
      return faviconCache[new URL(item.url).origin] ?? null;
    } catch {
      return null;
    }
  };

  const placeholderText =
    searchEngine === "youtube"
      ? t.start.placeholderYoutube
      : searchEngine === "github"
      ? t.start.placeholderGithub
      : searchEngine === "duckduckgo"
      ? t.start.placeholderDdg
      : t.start.placeholderGoogle;

  const adBlockerPillText = shield.globalEnabled
    ? t.start.adBlockerActive.replace("{n}", globalBlockedCount.toLocaleString())
    : t.start.adBlockerPaused;

  return (
    <div className="kova-start-surface w-full h-full overflow-y-auto">
      <div className="kova-dot-matrix" />
      <div className="kova-grain-layer" />

      <div className="relative z-10 min-h-full grid grid-rows-[auto_1fr]">
        {/* Top Row: Friendly Ad Blocker Pill + Clock */}
        <div className="px-7 py-5 flex items-center justify-between">
          <button
            type="button"
            onClick={() => setShieldOpen(true)}
            title={t.toolbar.adBlockerTip}
            className="h-7 px-3 rounded-full bg-[var(--bg-surface)] border border-[var(--border-hairline)] hover:border-[var(--border-strong)] text-[11.5px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center gap-2 kova-micro cursor-pointer"
          >
            <span
              style={{
                backgroundColor: shield.globalEnabled ? "var(--status-ok)" : "var(--text-dim)",
              }}
              className="w-1.5 h-1.5 rounded-full shrink-0"
            />
            <span className="kova-num">{adBlockerPillText}</span>
          </button>

          <ClockReadout />
        </div>

        {/* Center Stack */}
        <div className="w-full max-w-[660px] mx-auto px-6 flex flex-col items-center justify-center pb-[10vh]">
          {/* Brand Lockup */}
          <div className="flex flex-col items-center gap-3.5 mb-8">
            <div
              style={{ boxShadow: "var(--bevel-top), var(--shadow-raised)" }}
              className="w-[46px] h-[46px] rounded-[13px] bg-[var(--bg-surface)] border border-[var(--border-hairline)] flex items-center justify-center"
            >
              <KovaLogo size={32} />
            </div>
            <div className="flex items-center gap-2.5">
              <h1 className="kova-display text-[28px] font-semibold text-[var(--text-primary)] tracking-[-0.03em]">
                Kova
              </h1>
              <span
                dir="ltr"
                className="font-mono text-[10.5px] tracking-[0.04em] px-2 py-0.5 rounded-full text-[var(--text-secondary)] bg-white/[0.04] border border-[var(--border-hairline)]"
              >
                v{appVersion}
              </span>
            </div>
          </div>

          {/* Command Search Pill */}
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
              <div ref={engineWrapRef} className="relative shrink-0">
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => setEngineMenuOpen((prev) => !prev)}
                  title={t.start.engineTip}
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
                    className="kova-popover-enter absolute start-0 top-[42px] z-40 w-52 rounded-2xl bg-[var(--bg-popover)] backdrop-blur-[18px] border border-[var(--border-popover)] p-1.5"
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
                          className={`w-full px-2.5 py-2 rounded-xl flex items-center justify-between text-start kova-micro cursor-pointer ${
                            active
                              ? "bg-[var(--bg-hover)] text-[var(--text-primary)]"
                              : "text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-white/[0.04]"
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="text-[12.5px] font-medium">{def.label}</div>
                            {def.subtitle && (
                              <div className="text-[10px] text-[var(--text-muted)]">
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
                placeholder={placeholderText}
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
                title={t.start.submitTip}
                aria-label={t.start.submitTip}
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

          {/* Add / Edit Shortcut */}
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
                placeholder={t.start.nameLabel}
                className="sm:w-36 h-8 px-2.5 rounded-lg bg-[var(--bg-well)] border border-[var(--border-hairline)] focus:border-[var(--accent-border)] text-[12.5px] text-[var(--text-primary)] outline-none"
              />
              <input
                type="text"
                dir="ltr"
                value={newSiteUrl}
                onChange={(e) => setNewSiteUrl(e.target.value)}
                placeholder={t.start.urlLabel}
                className="flex-1 h-8 px-2.5 rounded-lg bg-[var(--bg-well)] border border-[var(--border-hairline)] focus:border-[var(--accent-border)] text-[12.5px] font-mono text-[var(--text-primary)] outline-none"
                required
              />
              <div className="flex items-center gap-1.5">
                <button
                  type="submit"
                  style={{ backgroundColor: "var(--accent)", color: "var(--accent-ink)" }}
                  className="h-8 px-3 rounded-lg text-[12px] font-semibold cursor-pointer"
                >
                  {editingItem ? t.start.updateBtn : t.start.saveBtn}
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

          {/* Crisp Full-Color Favorites & Top Sites Grid (88px column spacing) */}
          <div className="w-full mt-9 grid grid-cols-3 sm:grid-cols-6 gap-x-3 gap-y-5 justify-items-center">
            {speedDial.map((item) => {
              const icon = getTileFavicon(item);
              return (
                <div
                  key={item.id}
                  onClick={() => navigateActive(item.url)}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setTileMenu({ tile: item, x: e.clientX, y: e.clientY });
                  }}
                  title={item.url}
                  className="group relative w-[88px] flex flex-col items-center gap-2 cursor-pointer"
                >
                  <div
                    style={{ boxShadow: "var(--bevel-top), var(--shadow-tile)" }}
                    className="relative w-[60px] h-[60px] rounded-[16px] bg-[var(--bg-tile)] group-hover:bg-[var(--bg-tile-hover)] border border-[var(--border-hairline)] flex items-center justify-center overflow-hidden kova-micro group-hover:-translate-y-[2px]"
                  >
                    <div className="kova-tile-favicon w-full h-full flex items-center justify-center">
                      <SiteIcon url={item.url} title={item.title} cachedFavicon={icon} size="tile" />
                    </div>
                  </div>
                  <span className="text-[12px] text-[var(--text-tile-label)] group-hover:text-[var(--text-primary)] truncate w-full text-center kova-micro">
                    {item.title}
                  </span>
                </div>
              );
            })}

            <button
              type="button"
              onClick={() => {
                setEditingItem(null);
                setNewSiteTitle("");
                setNewSiteUrl("");
                setAddingSite((prev) => !prev);
              }}
              className="group w-[88px] flex flex-col items-center gap-2 cursor-pointer"
            >
              <div className="w-[60px] h-[60px] rounded-[16px] border border-dashed border-white/[0.12] group-hover:border-[var(--border-strong)] flex items-center justify-center text-[var(--text-muted)] group-hover:text-[var(--text-primary)] kova-micro group-hover:-translate-y-[2px]">
                <Plus className="w-4 h-4" strokeWidth={1.6} />
              </div>
              <span className="text-[12px] text-[var(--text-muted)] group-hover:text-[var(--text-secondary)] kova-micro">
                {t.start.addShortcut}
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Tile Context Menu */}
      {tileMenu && (
        <div
          style={{
            left: Math.min(tileMenu.x, window.innerWidth - 190),
            top: Math.min(tileMenu.y, window.innerHeight - 135),
            boxShadow: "var(--shadow-popover)",
          }}
          onMouseDown={(e) => e.stopPropagation()}
          className="kova-popover-enter fixed z-[1400] w-44 rounded-xl bg-[var(--bg-popover)] backdrop-blur-[18px] border border-[var(--border-popover)] p-1"
        >
          <button
            type="button"
            onClick={() => {
              createTab(tileMenu.tile.url);
              setTileMenu(null);
            }}
            className="w-full px-2.5 py-1.5 rounded-lg flex items-center gap-2 text-[12px] text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer"
          >
            <ExternalLink className="w-3.5 h-3.5 text-[var(--text-muted)]" />
            {t.common.openInNewTab}
          </button>
          {tileMenu.tile.bookmark && (
            <>
              <button
                type="button"
                onClick={() => {
                  const bm = tileMenu.tile.bookmark!;
                  setEditingItem(bm);
                  setNewSiteTitle(bm.title);
                  setNewSiteUrl(bm.url ?? "");
                  setAddingSite(true);
                  setTileMenu(null);
                }}
                className="w-full px-2.5 py-1.5 rounded-lg flex items-center gap-2 text-[12px] text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer"
              >
                <Edit2 className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                {t.common.edit}
              </button>
              <button
                type="button"
                onClick={() => {
                  deleteBookmark(tileMenu.tile.bookmark!.id);
                  setTileMenu(null);
                }}
                className="w-full px-2.5 py-1.5 rounded-lg flex items-center gap-2 text-[12px] text-[var(--danger)] hover:bg-[var(--danger-soft)] cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {t.common.remove}
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
};
