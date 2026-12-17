import React, { useEffect, useState } from "react";
import {
  Activity,
  Cpu,
  Globe,
  Import,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { SEARCH_ENGINES, useKovaStore } from "../../store/useKovaStore";
import type { SearchEngineId } from "../../types/kova";
import { KovaLogo } from "../brand/KovaLogo";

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
  const activeTabId = useKovaStore((s) => s.activeTabId);
  const searchEngine = useKovaStore((s) => s.searchEngine);
  const setSearchEngine = useKovaStore((s) => s.setSearchEngine);
  const navigateTab = useKovaStore((s) => s.navigateTab);
  const bookmarks = useKovaStore((s) => s.bookmarks);
  const addBookmark = useKovaStore((s) => s.addBookmark);
  const deleteBookmark = useKovaStore((s) => s.deleteBookmark);
  const shield = useKovaStore((s) => s.shield);
  const globalBlockedCount = useKovaStore((s) => s.globalBlockedCount);
  const perfStats = useKovaStore((s) => s.perfStats);
  const refreshPerfStats = useKovaStore((s) => s.refreshPerfStats);
  const openSettings = useKovaStore((s) => s.openSettings);
  const setMigratorOpen = useKovaStore((s) => s.setMigratorOpen);
  const setAiPanelOpen = useKovaStore((s) => s.setAiPanelOpen);

  const [query, setQuery] = useState("");
  const [addingSite, setAddingSite] = useState(false);
  const [newSiteTitle, setNewSiteTitle] = useState("");
  const [newSiteUrl, setNewSiteUrl] = useState("");

  useEffect(() => {
    refreshPerfStats();
  }, [refreshPerfStats]);

  const speedDial = bookmarks.filter((b) => !b.isFolder && Boolean(b.url)).slice(0, 12);
  const bandwidthSavedMb = (globalBlockedCount * 0.085).toFixed(1);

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
    <div className="kova-start-aura w-full h-full overflow-y-auto flex flex-col items-center justify-between px-6 py-10">
      <div className="w-full max-w-[780px] mx-auto flex flex-col items-center mt-4 sm:mt-8">
        {/* Brand Header */}
        <div className="flex flex-col items-center gap-3 mb-7">
          <KovaLogo size={54} className="drop-shadow-lg" />
          <div className="flex items-center gap-2">
            <h1 className="kova-display text-[26px] font-semibold text-[var(--text-primary)] tracking-tight">
              Kova
            </h1>
            <span className="text-[10.5px] font-mono uppercase tracking-widest px-2 py-0.5 rounded-full bg-[var(--accent-soft)] text-[var(--accent)] border border-[var(--border-hairline)]">
              v2.0
            </span>
          </div>
        </div>

        {/* Spotlight Search Pill */}
        <form onSubmit={handleSubmitSearch} className="w-full max-w-[640px] mb-5">
          <div
            style={{ boxShadow: "var(--shadow-popover)" }}
            className="flex items-center gap-2.5 h-[50px] px-4 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-strong)] focus-within:border-[var(--accent)] transition-colors"
          >
            <Search className="w-4 h-4 text-[var(--text-secondary)] shrink-0" strokeWidth={1.8} />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={SEARCH_ENGINES[searchEngine].placeholder}
              className="flex-1 bg-transparent text-[14.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
              autoFocus
            />

            {/* Engine Selector Pills */}
            <div className="hidden sm:flex items-center gap-1 shrink-0">
              {(Object.keys(SEARCH_ENGINES) as SearchEngineId[]).map((id) => {
                const active = id === searchEngine;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setSearchEngine(id)}
                    className={`h-6 px-2 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                      active
                        ? "bg-[var(--accent)] text-white"
                        : "bg-[var(--bg-input)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    {SEARCH_ENGINES[id].name}
                  </button>
                );
              })}
            </div>
          </div>
        </form>

        {/* Quick Actions Strip */}
        <div className="flex flex-wrap items-center justify-center gap-2 mb-8">
          <button
            type="button"
            onClick={() => setAiPanelOpen(true)}
            className="h-8 px-3 rounded-lg bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] border border-[var(--border-hairline)] text-[12px] text-[var(--text-primary)] flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5 text-[var(--accent)]" strokeWidth={1.7} />
            <span>Ask Jarvis AI</span>
            <span className="font-mono text-[10.5px] text-[var(--text-muted)]">Alt+Space</span>
          </button>

          <button
            type="button"
            onClick={() => setMigratorOpen(true)}
            className="h-8 px-3 rounded-lg bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] border border-[var(--border-hairline)] text-[12px] text-[var(--text-primary)] flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Import className="w-3.5 h-3.5 text-[#f97316]" strokeWidth={1.7} />
            <span>Import from Brave</span>
          </button>

          <button
            type="button"
            onClick={() => openSettings("shield")}
            className="h-8 px-3 rounded-lg bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] border border-[var(--border-hairline)] text-[12px] text-[var(--text-primary)] flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <ShieldCheck className="w-3.5 h-3.5 text-[var(--shield-green)]" strokeWidth={1.7} />
            <span>Shield Rules ({shield.ruleCount})</span>
          </button>
        </div>

        {/* Speed Dial Favorites */}
        <div className="w-full max-w-[660px]">
          <div className="flex items-center justify-between mb-3 px-1">
            <span className="text-[11.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Speed Dial
            </span>
            <button
              type="button"
              onClick={() => setAddingSite(!addingSite)}
              className="text-[12px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center gap-1 cursor-pointer"
            >
              {addingSite ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
              <span>{addingSite ? "Cancel" : "Add Shortcut"}</span>
            </button>
          </div>

          {addingSite && (
            <form
              onSubmit={handleAddFavorite}
              className="mb-4 p-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] flex flex-col sm:flex-row gap-2"
            >
              <input
                type="text"
                value={newSiteTitle}
                onChange={(e) => setNewSiteTitle(e.target.value)}
                placeholder="Name (e.g. GitHub)"
                className="sm:w-40 h-8 px-2.5 rounded-lg bg-[var(--bg-input)] border border-[var(--border-hairline)] text-[12.5px] text-[var(--text-primary)] outline-none"
              />
              <input
                type="text"
                value={newSiteUrl}
                onChange={(e) => setNewSiteUrl(e.target.value)}
                placeholder="URL (e.g. github.com)"
                className="flex-1 h-8 px-2.5 rounded-lg bg-[var(--bg-input)] border border-[var(--border-hairline)] text-[12.5px] font-mono text-[var(--text-primary)] outline-none"
                required
              />
              <button
                type="submit"
                className="h-8 px-3.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-[12.5px] font-medium cursor-pointer"
              >
                Save
              </button>
            </form>
          )}

          <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5">
            {speedDial.map((item) => (
              <div
                key={item.id}
                onClick={() => activeTabId && item.url && navigateTab(activeTabId, item.url)}
                className="group relative flex flex-col items-center justify-center p-3 rounded-xl bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] border border-[var(--border-hairline)] hover:border-[var(--border-strong)] transition-colors cursor-pointer"
              >
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    deleteBookmark(item.id);
                  }}
                  title="Remove shortcut"
                  className="opacity-0 group-hover:opacity-100 absolute top-1.5 right-1.5 p-1 rounded hover:bg-[var(--danger-soft)] text-[var(--text-muted)] hover:text-[var(--danger)] transition-opacity cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
                <div className="w-9 h-9 rounded-xl bg-[var(--bg-input)] border border-[var(--border-hairline)] flex items-center justify-center text-[14px] font-semibold text-[var(--accent)] mb-2">
                  {item.favicon ? (
                    <img src={item.favicon} alt="" className="w-5 h-5 rounded-sm" />
                  ) : (
                    getDomainInitial(item.url ?? "", item.title)
                  )}
                </div>
                <span className="text-[12px] font-medium text-[var(--text-primary)] truncate w-full text-center">
                  {item.title}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Live Kova Telemetry Strip */}
      <div className="w-full max-w-[740px] mx-auto mt-8 grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="px-3.5 py-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] flex items-center gap-2.5">
          <ShieldCheck className="w-4 h-4 text-[var(--shield-green)] shrink-0" />
          <div>
            <div className="kova-num text-[15px] font-semibold text-[var(--text-primary)]">
              {globalBlockedCount.toLocaleString()}
            </div>
            <div className="text-[11px] text-[var(--text-secondary)]">Ads &amp; Trackers Blocked</div>
          </div>
        </div>

        <div className="px-3.5 py-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] flex items-center gap-2.5">
          <Activity className="w-4 h-4 text-[var(--accent)] shrink-0" />
          <div>
            <div className="kova-num text-[15px] font-semibold text-[var(--text-primary)]">
              {bandwidthSavedMb} MB
            </div>
            <div className="text-[11px] text-[var(--text-secondary)]">Est. Bandwidth Saved</div>
          </div>
        </div>

        <div className="px-3.5 py-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] flex items-center gap-2.5">
          <Cpu className="w-4 h-4 text-[#a855f7] shrink-0" />
          <div>
            <div className="kova-num text-[15px] font-semibold text-[var(--text-primary)]">
              {perfStats ? `${perfStats.ramMb.toFixed(0)} MB` : "--"}
            </div>
            <div className="text-[11px] text-[var(--text-secondary)]">
              {perfStats ? `${perfStats.sleepingTabs} Sleeping Tabs` : "Memory Usage"}
            </div>
          </div>
        </div>

        <div className="px-3.5 py-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] flex items-center gap-2.5">
          <Globe className="w-4 h-4 text-[var(--shield-green)] shrink-0" />
          <div>
            <div className="text-[13px] font-semibold text-[var(--text-primary)]">
              {shield.globalEnabled ? "SHIELD ACTIVE" : "SHIELD PAUSED"}
            </div>
            <div className="text-[11px] font-mono text-[var(--text-secondary)]">
              {shield.ruleCount} Rust Rules
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
