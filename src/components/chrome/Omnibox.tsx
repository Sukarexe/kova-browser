import React, { useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  Bookmark,
  Check,
  Copy,
  CornerDownLeft,
  Globe,
  Link2,
  Lock,
  Search,
  Star,
} from "lucide-react";
import { useKovaStore } from "../../store/useKovaStore";
import { useT } from "../../i18n/translations";
import { parseKovaSearchQuery } from "../../utils/searchUrl";
import type { OmniboxSuggestion } from "../../types/kova";

function splitDisplayUrl(raw: string): { host: string; path: string } {
  try {
    const u = new URL(raw);
    const host = u.hostname.replace(/^www\./, "");
    const path = `${u.pathname === "/" ? "" : u.pathname}${u.search}`;
    return { host: host || raw, path };
  } catch {
    return { host: raw, path: "" };
  }
}

export const Omnibox: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const activeTabId = useKovaStore((s) => s.activeTabId);
  const tabs = useKovaStore((s) => s.tabs);
  const bookmarks = useKovaStore((s) => s.bookmarks);
  const kovaSearchSkinEnabled = useKovaStore((s) => s.kovaSearchSkinEnabled);
  const omniboxFocusTrigger = useKovaStore((s) => s.omniboxFocusTrigger);
  const navigateActive = useKovaStore((s) => s.navigateActive);
  const toggleCurrentBookmark = useKovaStore((s) => s.toggleCurrentBookmark);
  const zoomTab = useKovaStore((s) => s.zoomTab);
  const setOmniboxDropdownOpen = useKovaStore((s) => s.setOmniboxDropdownOpen);
  const t = useT();

  const activeTab = useMemo(
    () => tabs.find((t) => t.id === activeTabId) ?? null,
    [tabs, activeTabId]
  );

  const parsedSearch = useMemo(
    () => (activeTab?.url ? parseKovaSearchQuery(activeTab.url) : null),
    [activeTab?.url]
  );
  const showKovaSearchChip = Boolean(parsedSearch?.isGoogleSearch && kovaSearchSkinEnabled);

  const [focused, setFocused] = useState(false);
  const [showRawUrl, setShowRawUrl] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [value, setValue] = useState("");
  const [suggestions, setSuggestions] = useState<OmniboxSuggestion[]>([]);
  const [selectedIndex, setSelectedIndex] = useState(-1);

  const inputRef = useRef<HTMLInputElement>(null);
  const blurTimerRef = useRef<number | null>(null);
  const submittingRef = useRef(false);

  const dropdownOpen = focused && suggestions.length > 0;
  useEffect(() => {
    setOmniboxDropdownOpen(dropdownOpen);
    return () => setOmniboxDropdownOpen(false);
  }, [dropdownOpen, setOmniboxDropdownOpen]);

  useEffect(() => {
    return () => {
      if (blurTimerRef.current !== null) clearTimeout(blurTimerRef.current);
    };
  }, []);

  const getEditableValue = () => {
    if (!activeTab?.url || activeTab.url === "kova://start") return "";
    if (showKovaSearchChip && parsedSearch && !showRawUrl) {
      return parsedSearch.query;
    }
    return activeTab.url;
  };

  useEffect(() => {
    if (!focused) {
      setShowRawUrl(false);
      setValue(getEditableValue());
      setSuggestions([]);
      setSelectedIndex(-1);
    }
  }, [activeTab?.url, activeTabId, focused, showKovaSearchChip]);

  useEffect(() => {
    if (omniboxFocusTrigger === 0) return;
    if (blurTimerRef.current !== null) {
      clearTimeout(blurTimerRef.current);
      blurTimerRef.current = null;
    }
    setFocused(true);
    setShowRawUrl(false);
    const nextVal =
      activeTab?.url && activeTab.url !== "kova://start"
        ? showKovaSearchChip && parsedSearch
          ? parsedSearch.query
          : activeTab.url
        : "";
    setValue(nextVal);
    requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    });
  }, [omniboxFocusTrigger]);

  // Ctrl+Shift+C copies raw URL quickly
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "c") {
        if (activeTab?.url && activeTab.url.startsWith("http")) {
          navigator.clipboard?.writeText(activeTab.url).catch(() => {});
          setCopiedUrl(true);
          window.setTimeout(() => setCopiedUrl(false), 1200);
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [activeTab?.url]);

  useEffect(() => {
    if (!focused) return;
    const q = value.trim();
    if (!q || q === "kova://start") {
      setSuggestions([]);
      return;
    }
    const timer = window.setTimeout(() => {
      invoke<OmniboxSuggestion[]>("search_omnibox", { query: q })
        .then((res) => {
          setSuggestions(res);
          setSelectedIndex(-1);
        })
        .catch(() => setSuggestions([]));
    }, 90);
    return () => clearTimeout(timer);
  }, [value, focused]);

  const isBookmarked = useMemo(() => {
    if (!activeTab || activeTab.url === "kova://start") return false;
    return bookmarks.some((b) => !b.isFolder && b.url === activeTab.url);
  }, [bookmarks, activeTab]);

  const isHttps = Boolean(activeTab?.url?.startsWith("https://"));
  const urlParts = useMemo(
    () =>
      activeTab?.url && activeTab.url !== "kova://start"
        ? splitDisplayUrl(activeTab.url)
        : null,
    [activeTab?.url]
  );

  const commitNavigation = (target: string) => {
    const cleaned = target.trim();
    if (!cleaned) return;
    submittingRef.current = true;
    if (blurTimerRef.current !== null) {
      clearTimeout(blurTimerRef.current);
      blurTimerRef.current = null;
    }
    setFocused(false);
    setShowRawUrl(false);
    setSuggestions([]);
    setSelectedIndex(-1);
    setOmniboxDropdownOpen(false);
    inputRef.current?.blur();
    Promise.resolve(navigateActive(cleaned)).finally(() => {
      submittingRef.current = false;
    });
  };

  const submitCurrent = () => {
    if (selectedIndex >= 0 && suggestions[selectedIndex]) {
      commitNavigation(suggestions[selectedIndex].url);
    } else {
      commitNavigation(value);
    }
  };

  const handleCopyRawUrl = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!activeTab?.url) return;
    navigator.clipboard?.writeText(activeTab.url).catch(() => {});
    setCopiedUrl(true);
    window.setTimeout(() => setCopiedUrl(false), 1200);
  };

  return (
    <div
      data-no-drag="true"
      onMouseDown={(e) => e.stopPropagation()}
      className={`group/omni relative flex items-center flex-1 min-w-[180px] ${
        compact ? "h-[28px] max-w-[440px]" : "h-[30px] max-w-[760px] mx-auto"
      }`}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submitCurrent();
        }}
        style={{
          boxShadow: "var(--bevel-well)",
          borderColor: focused ? "var(--accent-border)" : "var(--border-hairline)",
        }}
        className="flex items-center w-full h-full rounded-[10px] px-2.5 gap-2 bg-[var(--bg-well)] border kova-micro"
        onClick={() => {
          if (!focused) {
            if (blurTimerRef.current !== null) {
              clearTimeout(blurTimerRef.current);
              blurTimerRef.current = null;
            }
            setFocused(true);
            setShowRawUrl(false);
            setValue(
              activeTab?.url && activeTab.url !== "kova://start"
                ? showKovaSearchChip && parsedSearch
                  ? parsedSearch.query
                  : activeTab.url
                : ""
            );
            requestAnimationFrame(() => {
              inputRef.current?.focus();
              inputRef.current?.select();
            });
          }
        }}
      >
        {/* Left Indicator */}
        {!focused && showKovaSearchChip ? (
          <span className="h-[20px] px-2 rounded-md bg-[var(--bg-hover)] border border-[var(--border-hairline)] flex items-center gap-1.5 text-[11px] font-medium text-[var(--text-primary)] shrink-0">
            <span
              style={{ backgroundColor: "var(--accent)" }}
              className="w-[6px] h-[6px] rounded-full shrink-0"
            />
            <span>Kova Search</span>
          </span>
        ) : (
          <span className="shrink-0 text-[var(--text-muted)]">
            {isHttps ? (
              <Lock className="w-[13px] h-[13px]" strokeWidth={1.6} />
            ) : (
              <Search className="w-[13px] h-[13px]" strokeWidth={1.6} />
            )}
          </span>
        )}

        {/* Center Input or Clean Display */}
        {focused ? (
          <input
            ref={inputRef}
            type="text"
            dir="auto"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onFocus={() => {
              if (blurTimerRef.current !== null) {
                clearTimeout(blurTimerRef.current);
                blurTimerRef.current = null;
              }
            }}
            onBlur={() => {
              if (submittingRef.current) return;
              blurTimerRef.current = window.setTimeout(() => {
                if (!submittingRef.current) {
                  setFocused(false);
                  setShowRawUrl(false);
                  setSuggestions([]);
                }
              }, 160);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.stopPropagation();
                setFocused(false);
                setShowRawUrl(false);
                setSuggestions([]);
                inputRef.current?.blur();
              } else if (e.key === "ArrowDown") {
                e.preventDefault();
                setSelectedIndex((idx) => Math.min(suggestions.length - 1, idx + 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setSelectedIndex((idx) => Math.max(-1, idx - 1));
              } else if (
                e.key === "Enter" ||
                e.code === "Enter" ||
                e.code === "NumpadEnter"
              ) {
                e.preventDefault();
                submitCurrent();
              }
            }}
            placeholder={t.toolbar.omniboxPlaceholder}
            className="w-full min-w-0 bg-transparent text-[12.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none font-mono"
            spellCheck={false}
          />
        ) : showKovaSearchChip && parsedSearch ? (
          <span
            dir="auto"
            className="w-full truncate text-[12.5px] font-medium text-[var(--text-primary)] cursor-text"
          >
            {parsedSearch.query}
          </span>
        ) : urlParts ? (
          <span dir="ltr" className="w-full truncate text-[12.5px] cursor-text">
            <span className="text-[var(--text-primary)] font-medium">{urlParts.host}</span>
            {urlParts.path && (
              <span className="text-[#787f8d] font-mono text-[11.5px]">{urlParts.path}</span>
            )}
          </span>
        ) : (
          <span
            dir="auto"
            className="w-full truncate text-[12.5px] text-[var(--text-muted)] cursor-text"
          >
            {t.toolbar.omniboxPlaceholder}
          </span>
        )}

        {/* Right Micro-Actions */}
        {focused ? (
          <div className="flex items-center gap-1 shrink-0">
            {showKovaSearchChip && parsedSearch && (
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={(e) => {
                  e.stopPropagation();
                  const nextRaw = !showRawUrl;
                  setShowRawUrl(nextRaw);
                  setValue(nextRaw ? parsedSearch.rawUrl : parsedSearch.query);
                  requestAnimationFrame(() => inputRef.current?.select());
                }}
                title={showRawUrl ? "Show decoded query" : "Inspect raw Google URL"}
                className="h-5 px-1.5 rounded bg-[var(--bg-hover)] text-[10px] font-mono text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center gap-1 cursor-pointer"
              >
                <Link2 className="w-2.5 h-2.5" />
                URL
              </button>
            )}
            <button
              type="submit"
              onMouseDown={(e) => e.preventDefault()}
              onClick={(e) => {
                e.stopPropagation();
                submitCurrent();
              }}
              title="Go / Search (Enter)"
              aria-label="Go"
              style={{ backgroundColor: "var(--accent)", color: "var(--accent-ink)" }}
              className="w-5 h-5 rounded-md flex items-center justify-center cursor-pointer active:scale-95 kova-micro"
            >
              <CornerDownLeft className="w-3 h-3" strokeWidth={1.9} />
            </button>
          </div>
        ) : (
          activeTab?.url &&
          activeTab.url !== "kova://start" && (
            <div className="flex items-center gap-0.5 shrink-0">
              {Math.abs((activeTab.zoomLevel ?? 1) - 1) > 0.02 && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    zoomTab(activeTab.id, 1.0);
                  }}
                  title={t.toolbar.zoomResetTip}
                  className="h-5 px-1.5 mr-0.5 rounded-md bg-[var(--accent-soft)] border border-[var(--accent-border)] text-[10.5px] font-mono font-semibold text-[var(--accent)] kova-num cursor-pointer"
                >
                  {Math.round((activeTab.zoomLevel ?? 1) * 100)}%
                </button>
              )}
              <button
                type="button"
                onClick={handleCopyRawUrl}
                title="Copy URL (Ctrl+Shift+C)"
                className="opacity-0 group-hover/omni:opacity-100 p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] kova-micro cursor-pointer"
              >
                {copiedUrl ? (
                  <Check className="w-3 h-3 text-[var(--status-ok)]" strokeWidth={1.9} />
                ) : (
                  <Copy className="w-3 h-3" strokeWidth={1.6} />
                )}
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  toggleCurrentBookmark();
                }}
                title={isBookmarked ? "Remove Bookmark (Ctrl+D)" : "Bookmark Page (Ctrl+D)"}
                className="p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                {isBookmarked ? (
                  <Bookmark
                    className="w-3.5 h-3.5 text-[var(--text-primary)] fill-[var(--text-primary)]"
                    strokeWidth={1.6}
                  />
                ) : (
                  <Star className="w-3.5 h-3.5" strokeWidth={1.6} />
                )}
              </button>
            </div>
          )
        )}
      </form>

      {dropdownOpen && (
        <div
          style={{ boxShadow: "var(--shadow-popover)" }}
          className="kova-popover-enter absolute left-0 right-0 top-[36px] z-[999] rounded-2xl bg-[var(--bg-popover)] backdrop-blur-[18px] border border-[var(--border-popover)] overflow-hidden py-1.5"
        >
          {suggestions.map((item, idx) => (
            <button
              key={`${item.url}-${idx}`}
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                commitNavigation(item.url);
              }}
              className={`w-full px-3 py-2 flex items-center gap-2.5 text-left kova-micro cursor-pointer ${
                idx === selectedIndex ? "bg-[var(--bg-hover)]" : "hover:bg-white/[0.04]"
              }`}
            >
              <Globe className="w-3.5 h-3.5 shrink-0 text-[var(--text-muted)]" strokeWidth={1.6} />
              <div className="min-w-0 flex-1">
                <div className="text-[12.5px] font-medium text-[var(--text-primary)] truncate">
                  {item.title}
                </div>
                <div className="text-[11px] font-mono text-[var(--text-muted)] truncate">
                  {item.url}
                </div>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
