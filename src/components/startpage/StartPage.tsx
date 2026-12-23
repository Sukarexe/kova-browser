import React, { useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import {
  ChevronDown,
  CornerDownLeft,
  Edit2,
  ExternalLink,
  Image as ImageIcon,
  Plus,
  SlidersHorizontal,
  Trash2,
  X,
} from "lucide-react";
import { useKovaStore } from "../../store/useKovaStore";
import { useT } from "../../i18n/translations";
import { SEARCH_ENGINES, SEARCH_ENGINE_ORDER } from "../../utils/searchUrl";
import { SiteIcon, cleanSiteTitle, getBuiltInBrand } from "../../utils/siteIcons";
import type { BookmarkItem, SearchEngineId, StartBackdrop } from "../../types/kova";
import { KovaLogo } from "../brand/KovaLogo";
import { ClockReadout } from "../ClockReadout";

interface ShortcutTile {
  id: string;
  title: string;
  url: string;
  favicon: string | null;
  bookmark?: BookmarkItem;
}

function isJunkShortcutUrl(raw: string): boolean {
  const lower = (raw || "").trim().toLowerCase();
  if (!lower || !(lower.startsWith("http://") || lower.startsWith("https://"))) return true;
  if (
    lower.includes("accounts.google.com/gsi/") ||
    lower.includes("/oauth") ||
    lower.includes("/login/oauth") ||
    lower.includes("/signin")
  ) {
    return true;
  }
  try {
    const u = new URL(raw);
    const h = u.hostname.toLowerCase();
    if (
      h === "localhost" ||
      h === "127.0.0.1" ||
      h === "0.0.0.0" ||
      h.endsWith(".local") ||
      /^\d{1,3}(\.\d{1,3}){3}$/.test(h) ||
      h.startsWith("[")
    ) {
      return true;
    }
    return false;
  } catch {
    return true;
  }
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
  const startBackdrop = useKovaStore((s) => s.startBackdrop);
  const startCustomBg = useKovaStore((s) => s.startCustomBg);
  const startShowClock = useKovaStore((s) => s.startShowClock);
  const startShowShortcuts = useKovaStore((s) => s.startShowShortcuts);
  const setStartBackdrop = useKovaStore((s) => s.setStartBackdrop);
  const setStartCustomBg = useKovaStore((s) => s.setStartCustomBg);
  const setStartShowClock = useKovaStore((s) => s.setStartShowClock);
  const setStartShowShortcuts = useKovaStore((s) => s.setStartShowShortcuts);
  const showToast = useKovaStore((s) => s.showToast);
  const t = useT();

  const [query, setQuery] = useState("");
  const [engineMenuOpen, setEngineMenuOpen] = useState(false);
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [addingSite, setAddingSite] = useState(false);
  const [editingItem, setEditingItem] = useState<BookmarkItem | null>(null);
  const [newSiteTitle, setNewSiteTitle] = useState("");
  const [newSiteUrl, setNewSiteUrl] = useState("");
  const [tileMenu, setTileMenu] = useState<{ tile: ShortcutTile; x: number; y: number } | null>(
    null
  );
  const engineWrapRef = useRef<HTMLDivElement>(null);
  const customizeWrapRef = useRef<HTMLDivElement>(null);

  const safeEngineId: SearchEngineId =
    searchEngine in SEARCH_ENGINES ? searchEngine : "google";

  const speedDial = useMemo<ShortcutTile[]>(() => {
    const seen = new Set<string>();
    const list: ShortcutTile[] = [];
    const normHostPath = (u: string) => {
      try {
        const parsed = new URL(u);
        return `${parsed.hostname.replace(/^www\./, "").toLowerCase()}${
          parsed.pathname === "/" ? "" : parsed.pathname
        }`;
      } catch {
        return u.toLowerCase();
      }
    };

    for (const b of bookmarks) {
      if (b.isFolder || !b.url || isJunkShortcutUrl(b.url)) continue;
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
      if (!h.url || isJunkShortcutUrl(h.url)) continue;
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

  // Fetch universal Lanczos3 128×128 cached icons for every non-built-in site
  useEffect(() => {
    for (const item of speedDial) {
      if (!getBuiltInBrand(item.url)) {
        loadFavicon(item.url);
      }
    }
  }, [speedDial.length]);

  useEffect(() => {
    if (!engineMenuOpen && !tileMenu && !customizeOpen) return;
    const onDocDown = (e: MouseEvent) => {
      if (
        engineMenuOpen &&
        engineWrapRef.current &&
        !engineWrapRef.current.contains(e.target as Node)
      ) {
        setEngineMenuOpen(false);
      }
      if (
        customizeOpen &&
        customizeWrapRef.current &&
        !customizeWrapRef.current.contains(e.target as Node)
      ) {
        setCustomizeOpen(false);
      }
      if (tileMenu) {
        setTileMenu(null);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setEngineMenuOpen(false);
        setCustomizeOpen(false);
        setTileMenu(null);
      }
    };
    document.addEventListener("mousedown", onDocDown);
    document.addEventListener("keydown", onEsc);
    return () => {
      document.removeEventListener("mousedown", onDocDown);
      document.removeEventListener("keydown", onEsc);
    };
  }, [engineMenuOpen, tileMenu, customizeOpen]);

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
    const label = newSiteTitle.trim() || cleanSiteTitle("", normalized);
    if (editingItem) {
      await deleteBookmark(editingItem.id);
    }
    await addBookmark(label, normalized);
    setEditingItem(null);
    setNewSiteTitle("");
    setNewSiteUrl("");
    setAddingSite(false);
  };

  const handlePickCustomImage = async () => {
    try {
      const picked = await openDialog({
        multiple: false,
        filters: [{ name: "Images", extensions: ["png", "jpg", "jpeg", "webp"] }],
      });
      if (typeof picked !== "string" || !picked) return;
      const dataUrl = await invoke<string>("read_image_data_url", { path: picked });
      await setStartCustomBg(dataUrl);
      await setStartBackdrop("custom");
    } catch (err) {
      showToast(String(err), "error");
    }
  };

  const getTileFavicon = (item: ShortcutTile): string | null => {
    try {
      const upscaled = faviconCache[new URL(item.url).origin];
      if (upscaled) return upscaled;
    } catch {}
    return item.favicon;
  };

  const placeholderText =
    safeEngineId === "duckduckgo"
      ? t.start.placeholderDdg
      : safeEngineId === "bing"
      ? t.start.placeholderBing
      : safeEngineId === "brave"
      ? t.start.placeholderBrave
      : t.start.placeholderGoogle;

  const adBlockerPillText = shield.globalEnabled
    ? t.start.adBlockerActive.replace("{n}", globalBlockedCount.toLocaleString())
    : t.start.adBlockerPaused;

  const customBgStyle: React.CSSProperties | undefined =
    startBackdrop === "custom" && startCustomBg
      ? {
          backgroundImage: `linear-gradient(to bottom, rgba(16,17,20,0.45), rgba(16,17,20,0.68)), url(${startCustomBg})`,
          backgroundSize: "cover",
          backgroundPosition: "center",
        }
      : undefined;

  return (
    <div
      data-backdrop={startBackdrop}
      style={customBgStyle}
      className="kova-start-surface w-full h-full overflow-y-auto"
    >
      {startBackdrop !== "deep-graphite" && startBackdrop !== "custom" && (
        <div className="kova-dot-matrix" />
      )}
      <div className="kova-grain-layer" />

      <div className="relative z-10 min-h-full grid grid-rows-[auto_1fr_auto]">
        {/* Top Row: Ad Blocker Pill + Clock */}
        <div className="px-8 py-5 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => setShieldOpen(true)}
            title={t.toolbar.adBlockerTip}
            className="h-8 px-3.5 rounded-full bg-[var(--bg-surface)]/90 border border-[var(--border-hairline)] hover:border-[var(--border-strong)] text-[12px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center gap-2 kova-micro cursor-pointer"
          >
            <span
              style={{
                backgroundColor: shield.globalEnabled ? "var(--status-ok)" : "var(--text-dim)",
              }}
              className="w-2 h-2 rounded-full shrink-0"
            />
            <span className="kova-num">{adBlockerPillText}</span>
          </button>

          {startShowClock && <ClockReadout />}
        </div>

        {/* Commanding Center Stack */}
        <div className="w-full max-w-[820px] mx-auto px-8 flex flex-col items-center justify-center pb-[8vh]">
          {/* Hero Brand Lockup */}
          <div className="flex flex-col items-center gap-4 mb-9">
            <div
              style={{ boxShadow: "var(--bevel-top), var(--shadow-raised)" }}
              className="w-[60px] h-[60px] rounded-[18px] bg-[var(--bg-surface)] border border-[var(--border-hairline)] flex items-center justify-center"
            >
              <KovaLogo size={40} />
            </div>
            <div className="flex items-center gap-3">
              <h1 className="kova-display text-[42px] leading-none font-semibold text-[var(--text-primary)] tracking-[-0.035em]">
                Kova
              </h1>
              <span
                dir="ltr"
                className="font-mono text-[11.5px] font-medium tracking-[0.04em] px-2.5 py-0.5 rounded-full text-[var(--text-secondary)] bg-white/[0.05] border border-[var(--border-hairline)]"
              >
                v{appVersion}
              </span>
            </div>
          </div>

          {/* Bigger Command Search Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              submitSearch();
            }}
            className="w-full max-w-[740px]"
          >
            <div
              style={{ boxShadow: "var(--bevel-top), var(--shadow-raised)" }}
              className="relative flex items-center gap-3 h-[60px] px-2.5 rounded-[18px] bg-[var(--bg-surface)] border border-[var(--border-hairline)] focus-within:border-[var(--accent-border)] kova-micro"
            >
              <div ref={engineWrapRef} className="relative shrink-0">
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => setEngineMenuOpen((prev) => !prev)}
                  title={t.start.engineTip}
                  className="h-10 px-3 rounded-[12px] bg-[var(--bg-surface-elevated)] hover:bg-[var(--bg-hover)] border border-[var(--border-hairline)] text-[13px] font-medium text-[var(--text-primary)] flex items-center gap-2 kova-micro cursor-pointer"
                >
                  <span
                    style={{ backgroundColor: "var(--accent)" }}
                    className="w-2 h-2 rounded-full shrink-0"
                  />
                  <span>{SEARCH_ENGINES[safeEngineId].shortLabel}</span>
                  <ChevronDown className="w-3.5 h-3.5 text-[var(--text-muted)]" strokeWidth={1.7} />
                </button>

                {engineMenuOpen && (
                  <div
                    style={{ boxShadow: "var(--shadow-popover)" }}
                    className="kova-popover-enter absolute start-0 top-[48px] z-40 w-56 rounded-2xl bg-[var(--bg-popover)] backdrop-blur-[18px] border border-[var(--border-popover)] p-1.5"
                  >
                    {SEARCH_ENGINE_ORDER.map((id) => {
                      const def = SEARCH_ENGINES[id];
                      const active = id === safeEngineId;
                      return (
                        <button
                          key={id}
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => {
                            setSearchEngine(id);
                            setEngineMenuOpen(false);
                          }}
                          className={`w-full px-3 py-2.5 rounded-xl flex items-center justify-between text-start kova-micro cursor-pointer ${
                            active
                              ? "bg-[var(--accent-soft)] text-[var(--text-primary)]"
                              : "text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-white/[0.04]"
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="text-[13px] font-medium">{def.label}</div>
                            {def.subtitle && (
                              <div className="text-[10.5px] text-[var(--text-muted)]">
                                {def.subtitle}
                              </div>
                            )}
                          </div>
                          <span className="font-mono text-[10.5px] text-[var(--text-muted)]">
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
                  if (
                    e.key === "Enter" ||
                    e.code === "Enter" ||
                    e.code === "NumpadEnter"
                  ) {
                    e.preventDefault();
                    submitSearch();
                  }
                }}
                placeholder={placeholderText}
                className="flex-1 min-w-0 bg-transparent text-[16.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none px-1"
                autoFocus
              />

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
                className="w-[42px] h-[42px] rounded-[13px] flex items-center justify-center shrink-0 hover:opacity-95 active:scale-95 kova-micro cursor-pointer"
              >
                <CornerDownLeft className="w-[18px] h-[18px]" strokeWidth={2} />
              </button>
            </div>
          </form>

          {/* Add / Edit Shortcut Form */}
          {addingSite && (
            <form
              onSubmit={handleSaveShortcut}
              style={{ boxShadow: "var(--shadow-popover)" }}
              className="kova-popover-enter w-full max-w-[580px] mt-6 p-3 rounded-2xl bg-[var(--bg-popover)] backdrop-blur-[18px] border border-[var(--border-popover)] flex flex-col sm:flex-row gap-2"
            >
              <input
                type="text"
                dir="auto"
                value={newSiteTitle}
                onChange={(e) => setNewSiteTitle(e.target.value)}
                placeholder={t.start.nameLabel}
                className="sm:w-40 h-9 px-3 rounded-lg bg-[var(--bg-well)] border border-[var(--border-hairline)] focus:border-[var(--accent-border)] text-[13px] text-[var(--text-primary)] outline-none"
              />
              <input
                type="text"
                dir="ltr"
                value={newSiteUrl}
                onChange={(e) => setNewSiteUrl(e.target.value)}
                placeholder={t.start.urlLabel}
                className="flex-1 h-9 px-3 rounded-lg bg-[var(--bg-well)] border border-[var(--border-hairline)] focus:border-[var(--accent-border)] text-[13px] font-mono text-[var(--text-primary)] outline-none"
                required
              />
              <div className="flex items-center gap-1.5">
                <button
                  type="submit"
                  style={{ backgroundColor: "var(--accent)", color: "var(--accent-ink)" }}
                  className="h-9 px-4 rounded-lg text-[12.5px] font-semibold cursor-pointer"
                >
                  {editingItem ? t.start.updateBtn : t.start.saveBtn}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAddingSite(false);
                    setEditingItem(null);
                  }}
                  className="h-9 w-9 rounded-lg flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </form>
          )}

          {/* Larger, Crisp Full-Color Shortcut Tiles */}
          {startShowShortcuts && (
            <div className="w-full mt-11 grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-6 gap-x-5 gap-y-6 justify-items-center">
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
                    className="group relative w-[108px] flex flex-col items-center gap-2.5 cursor-pointer"
                  >
                    <div
                      style={{ boxShadow: "var(--bevel-top), var(--shadow-tile)" }}
                      className="relative w-[76px] h-[76px] rounded-[20px] bg-[var(--bg-tile)] group-hover:bg-[var(--bg-tile-hover)] border border-[var(--border-hairline)] flex items-center justify-center overflow-hidden kova-micro group-hover:-translate-y-[3px]"
                    >
                      <div className="kova-tile-favicon w-full h-full flex items-center justify-center">
                        <SiteIcon
                          url={item.url}
                          title={item.title}
                          cachedFavicon={icon}
                          size="tile"
                        />
                      </div>
                    </div>
                    <span
                      dir="auto"
                      className="text-[13px] leading-tight text-[var(--text-tile-label)] group-hover:text-[var(--text-primary)] line-clamp-2 w-full text-center kova-micro"
                    >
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
                className="group w-[108px] flex flex-col items-center gap-2.5 cursor-pointer"
              >
                <div className="w-[76px] h-[76px] rounded-[20px] border border-dashed border-white/[0.15] group-hover:border-[var(--accent-border)] flex items-center justify-center text-[var(--text-muted)] group-hover:text-[var(--accent)] kova-micro group-hover:-translate-y-[3px]">
                  <Plus className="w-5 h-5" strokeWidth={1.7} />
                </div>
                <span className="text-[13px] text-[var(--text-muted)] group-hover:text-[var(--text-secondary)] kova-micro">
                  {t.start.addShortcut}
                </span>
              </button>
            </div>
          )}
        </div>

        {/* Bottom Corner Customize Control */}
        <div className="px-7 py-4 flex items-center justify-end">
          <div ref={customizeWrapRef} className="relative">
            <button
              type="button"
              onClick={() => setCustomizeOpen((prev) => !prev)}
              className="h-8 px-3 rounded-full bg-[var(--bg-surface)]/90 border border-[var(--border-hairline)] hover:border-[var(--border-strong)] text-[12px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center gap-1.5 kova-micro cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>{t.start.customize}</span>
            </button>

            {customizeOpen && (
              <div
                style={{ boxShadow: "var(--shadow-popover)" }}
                className="kova-popover-enter absolute end-0 bottom-[42px] z-40 w-[264px] rounded-2xl bg-[var(--bg-popover)] backdrop-blur-[18px] border border-[var(--border-popover)] p-3.5 space-y-3"
              >
                <div className="text-[12.5px] font-semibold text-[var(--text-primary)]">
                  {t.start.customizeTitle}
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  {(
                    [
                      { id: "obsidian-sky", label: t.start.backdropObsidian },
                      { id: "midnight-grid", label: t.start.backdropGrid },
                      { id: "deep-graphite", label: t.start.backdropGraphite },
                      { id: "custom", label: t.start.backdropCustom },
                    ] as { id: StartBackdrop; label: string }[]
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        if (opt.id === "custom" && !startCustomBg) {
                          handlePickCustomImage();
                        } else {
                          setStartBackdrop(opt.id);
                        }
                      }}
                      className={`h-8 px-2 rounded-lg border text-[11.5px] font-medium truncate cursor-pointer ${
                        startBackdrop === opt.id
                          ? "bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--text-primary)]"
                          : "bg-[var(--bg-surface)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={handlePickCustomImage}
                  className="w-full h-8 px-2.5 rounded-lg bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] border border-[var(--border-hairline)] text-[12px] text-[var(--text-primary)] flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <ImageIcon className="w-3.5 h-3.5 text-[var(--accent)]" />
                  <span>{t.start.chooseImage}</span>
                </button>

                <div className="space-y-1.5 pt-1 border-t border-[var(--border-hairline)] text-[12px]">
                  <label className="flex items-center justify-between cursor-pointer">
                    <span className="text-[var(--text-secondary)]">{t.start.showClock}</span>
                    <input
                      type="checkbox"
                      checked={startShowClock}
                      onChange={(e) => setStartShowClock(e.target.checked)}
                      className="accent-[var(--accent)] cursor-pointer"
                    />
                  </label>
                  <label className="flex items-center justify-between cursor-pointer">
                    <span className="text-[var(--text-secondary)]">{t.start.showShortcuts}</span>
                    <input
                      type="checkbox"
                      checked={startShowShortcuts}
                      onChange={(e) => setStartShowShortcuts(e.target.checked)}
                      className="accent-[var(--accent)] cursor-pointer"
                    />
                  </label>
                </div>
              </div>
            )}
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
