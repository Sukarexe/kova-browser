import React, { useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Bookmark, CornerDownLeft, Globe, Lock, Search, Star } from "lucide-react";
import { useKovaStore } from "../../store/useKovaStore";
import type { OmniboxSuggestion } from "../../types/kova";

function formatDisplayUrl(url: string): string {
  if (!url || url === "kova://start") return "";
  return url;
}

function getHostnameLabel(url: string): string {
  if (!url || url === "kova://start") return "Search or enter website";
  try {
    const u = new URL(url);
    return u.hostname.replace(/^www\./, "") || url;
  } catch {
    return url;
  }
}

export const Omnibox: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const activeTabId = useKovaStore((s) => s.activeTabId);
  const tabs = useKovaStore((s) => s.tabs);
  const bookmarks = useKovaStore((s) => s.bookmarks);
  const omniboxFocusTrigger = useKovaStore((s) => s.omniboxFocusTrigger);
  const navigateActive = useKovaStore((s) => s.navigateActive);
  const toggleCurrentBookmark = useKovaStore((s) => s.toggleCurrentBookmark);
  const setOmniboxDropdownOpen = useKovaStore((s) => s.setOmniboxDropdownOpen);

  const activeTab = useMemo(
    () => tabs.find((t) => t.id === activeTabId) ?? null,
    [tabs, activeTabId]
  );

  const [focused, setFocused] = useState(false);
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

  useEffect(() => {
    if (!focused) {
      setValue(formatDisplayUrl(activeTab?.url ?? ""));
      setSuggestions([]);
      setSelectedIndex(-1);
    }
  }, [activeTab?.url, activeTabId, focused]);

  useEffect(() => {
    if (omniboxFocusTrigger === 0) return;
    if (blurTimerRef.current !== null) {
      clearTimeout(blurTimerRef.current);
      blurTimerRef.current = null;
    }
    setFocused(true);
    setValue(formatDisplayUrl(activeTab?.url ?? ""));
    requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    });
  }, [omniboxFocusTrigger]);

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

  const commitNavigation = (target: string) => {
    const cleaned = target.trim();
    if (!cleaned) return;
    submittingRef.current = true;
    if (blurTimerRef.current !== null) {
      clearTimeout(blurTimerRef.current);
      blurTimerRef.current = null;
    }
    setFocused(false);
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

  return (
    <div
      data-no-drag="true"
      onMouseDown={(e) => e.stopPropagation()}
      className={`relative flex items-center flex-1 min-w-[180px] ${
        compact ? "h-[28px] max-w-[440px]" : "h-[29px] max-w-[660px] mx-auto"
      }`}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submitCurrent();
        }}
        className={`flex items-center w-full h-full rounded-[10px] px-2.5 gap-2 border kova-micro ${
          focused
            ? "bg-[var(--bg-surface)] border-[var(--border-focus)]"
            : "bg-[var(--bg-input)] border-[var(--border-hairline)] hover:border-[var(--border-strong)]"
        }`}
        onClick={() => {
          if (!focused) {
            if (blurTimerRef.current !== null) {
              clearTimeout(blurTimerRef.current);
              blurTimerRef.current = null;
            }
            setFocused(true);
            setValue(formatDisplayUrl(activeTab?.url ?? ""));
            requestAnimationFrame(() => {
              inputRef.current?.focus();
              inputRef.current?.select();
            });
          }
        }}
      >
        <span className="shrink-0 text-[var(--text-secondary)]">
          {isHttps ? (
            <Lock className="w-3.5 h-3.5 text-[var(--text-secondary)]" strokeWidth={1.65} />
          ) : (
            <Search className="w-3.5 h-3.5" strokeWidth={1.65} />
          )}
        </span>

        {focused ? (
          <input
            ref={inputRef}
            type="text"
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
                  setSuggestions([]);
                }
              }, 160);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.stopPropagation();
                setFocused(false);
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
            placeholder="Search or enter website URL"
            className="w-full min-w-0 bg-transparent text-[12.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none font-mono"
            spellCheck={false}
          />
        ) : (
          <span
            className={`w-full truncate text-[12.5px] cursor-text ${
              activeTab?.url && activeTab.url !== "kova://start"
                ? "text-[var(--text-primary)]"
                : "text-[var(--text-muted)]"
            }`}
          >
            {getHostnameLabel(activeTab?.url ?? "")}
          </span>
        )}

        {focused && (
          <button
            type="submit"
            onMouseDown={(e) => e.preventDefault()}
            onClick={(e) => {
              e.stopPropagation();
              submitCurrent();
            }}
            title="Go / Search (Enter)"
            aria-label="Go"
            className="shrink-0 w-5 h-5 rounded-md bg-[var(--bg-hover)] hover:bg-[var(--border-strong)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center justify-center cursor-pointer"
          >
            <CornerDownLeft className="w-3 h-3" strokeWidth={1.8} />
          </button>
        )}

        {!focused && activeTab?.url && activeTab.url !== "kova://start" && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              toggleCurrentBookmark();
            }}
            title={isBookmarked ? "Remove Bookmark (Ctrl+D)" : "Bookmark Page (Ctrl+D)"}
            className="shrink-0 p-0.5 rounded hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            {isBookmarked ? (
              <Bookmark className="w-3.5 h-3.5 text-[var(--text-primary)] fill-[var(--text-primary)]" strokeWidth={1.6} />
            ) : (
              <Star className="w-3.5 h-3.5" strokeWidth={1.6} />
            )}
          </button>
        )}
      </form>

      {dropdownOpen && (
        <div
          style={{ boxShadow: "var(--shadow-popover)" }}
          className="absolute left-0 right-0 top-[35px] z-[999] rounded-xl bg-[var(--bg-popover)] backdrop-blur-md border border-[var(--border-popover)] overflow-hidden py-1"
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
                idx === selectedIndex ? "bg-[var(--bg-hover)]" : "hover:bg-[var(--bg-hover)]/70"
              }`}
            >
              <Globe className="w-3.5 h-3.5 shrink-0 text-[var(--text-secondary)]" strokeWidth={1.6} />
              <div className="min-w-0 flex-1">
                <div className="text-[12.5px] font-medium text-[var(--text-primary)] truncate">
                  {item.title}
                </div>
                <div className="text-[11px] font-mono text-[var(--text-secondary)] truncate">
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
