import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  IncognitoIcon,
  LockFillIcon,
  ReaderIcon,
  ReloadIcon,
  SearchIcon,
  XMarkIcon,
} from "../icons/SFSymbols";
import { OmniboxSuggestions } from "../overlays/OmniboxSuggestions";
import { useBrowserStore } from "../../store/useBrowserStore";
import {
  buildNavigationUrl,
  extractDisplayHost,
  useSettingsStore,
} from "../../store/useSettingsStore";
import type { OmniboxSuggestion } from "../../types/browser";

interface SmartSearchFieldProps {
  compact?: boolean;
}

export function SmartSearchField({ compact = false }: SmartSearchFieldProps) {
  const activeTabId = useBrowserStore((s) => s.activeTabId);
  const activeTab = useBrowserStore((s) =>
    s.tabs.find((t) => t.id === s.activeTabId)
  );
  const urlBarFocused = useBrowserStore((s) => s.urlBarFocused);
  const pendingUrlBarFocus = useBrowserStore((s) => s.pendingUrlBarFocus);
  const setUrlBarFocused = useBrowserStore((s) => s.setUrlBarFocused);
  const consumeUrlBarFocus = useBrowserStore((s) => s.consumeUrlBarFocus);
  const setOmniboxOpen = useBrowserStore((s) => s.setOmniboxOpen);
  const navigateTab = useBrowserStore((s) => s.navigateTab);
  const reloadTab = useBrowserStore((s) => s.reloadTab);
  const stopTab = useBrowserStore((s) => s.stopTab);
  const toggleReaderMode = useBrowserStore((s) => s.toggleReaderMode);
  const searchEngines = useBrowserStore((s) => s.searchEngines);
  const searchEngine = useSettingsStore((s) => s.searchEngine);

  const inputRef = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState("");
  const [hovered, setHovered] = useState(false);
  const [suggestions, setSuggestions] = useState<OmniboxSuggestion[]>([]);
  const [selectedIndex, setSelectedIndex] = useState(-1);

  const currentUrl = activeTab?.url ?? "sequoia://start";
  const isStartPage = currentUrl === "sequoia://start";
  const isExternal = currentUrl.startsWith("http://") || currentUrl.startsWith("https://");
  const displayHost = extractDisplayHost(currentUrl);

  useEffect(() => {
    if (!urlBarFocused) {
      setDraft(isStartPage ? "" : currentUrl);
      setSuggestions([]);
      setSelectedIndex(-1);
      setOmniboxOpen(false);
    }
  }, [currentUrl, isStartPage, urlBarFocused, setOmniboxOpen]);

  useEffect(() => {
    const st = useBrowserStore.getState();
    if (st.pendingUrlBarFocus) return;
    const tab = st.tabs.find((t) => t.id === activeTabId);
    const tabUrl = tab?.url ?? "sequoia://start";
    inputRef.current?.blur();
    setDraft(tabUrl === "sequoia://start" ? "" : tabUrl);
    setSuggestions([]);
    setSelectedIndex(-1);
    setUrlBarFocused(false);
    setOmniboxOpen(false);
  }, [activeTabId, setUrlBarFocused, setOmniboxOpen]);

  useEffect(() => {
    if (!pendingUrlBarFocus) return;
    consumeUrlBarFocus();
    setDraft(isStartPage ? "" : currentUrl);
    requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    });
  }, [pendingUrlBarFocus, consumeUrlBarFocus, isStartPage, currentUrl]);

  useEffect(() => {
    if (!urlBarFocused) return;
    const trimmed = draft.trim();
    if (!trimmed) {
      setSuggestions([]);
      setSelectedIndex(-1);
      setOmniboxOpen(false);
      return;
    }

    setOmniboxOpen(true);
    const timer = window.setTimeout(async () => {
      try {
        const res = await invoke<OmniboxSuggestion[]>("search_omnibox", {
          query: trimmed,
        });
        setSuggestions(res);
        setSelectedIndex(-1);
      } catch {
        setSuggestions([]);
      }
    }, 75);

    return () => window.clearTimeout(timer);
  }, [draft, urlBarFocused, setOmniboxOpen]);

  const navigateTo = (url: string) => {
    if (!activeTabId) return;
    navigateTab(activeTabId, url);
    setOmniboxOpen(false);
    inputRef.current?.blur();
  };

  const handleFocus = () => {
    setUrlBarFocused(true);
    setDraft(isStartPage ? "" : currentUrl);
    requestAnimationFrame(() => {
      inputRef.current?.select();
    });
  };

  const handleBlur = () => {
    setUrlBarFocused(false);
    setOmniboxOpen(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    const totalRows = suggestions.length + (draft.trim() ? 1 : 0);

    if (e.key === "ArrowDown" && totalRows > 0) {
      e.preventDefault();
      setSelectedIndex((prev) => (prev + 1) % totalRows);
      return;
    }
    if (e.key === "ArrowUp" && totalRows > 0) {
      e.preventDefault();
      setSelectedIndex((prev) => (prev <= 0 ? totalRows - 1 : prev - 1));
      return;
    }
    if (e.key === "Enter" && activeTabId) {
      e.preventDefault();
      if (selectedIndex >= 0 && selectedIndex < suggestions.length) {
        navigateTo(suggestions[selectedIndex].url);
      } else {
        navigateTo(buildNavigationUrl(draft, searchEngine, searchEngines));
      }
      return;
    }
    if (e.key === "Escape") {
      e.preventDefault();
      setDraft(isStartPage ? "" : currentUrl);
      setSuggestions([]);
      setSelectedIndex(-1);
      setUrlBarFocused(false);
      setOmniboxOpen(false);
      inputRef.current?.blur();
    }
  };

  return (
    <>
      <div
        data-no-drag="true"
        onMouseDown={(e) => {
          e.stopPropagation();
          e.nativeEvent.stopPropagation();
        }}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        onClick={() => {
          if (!urlBarFocused) {
            inputRef.current?.focus();
          }
        }}
        className={`relative flex items-center h-[28px] rounded-[7px] px-2.5 overflow-hidden transition-all duration-150 ${
          compact ? "flex-1 min-w-[200px]" : "w-full max-w-[560px]"
        }`}
        style={{
          backgroundColor: urlBarFocused ? "var(--bg-url-bar-focus)" : "var(--bg-url-bar)",
          boxShadow: urlBarFocused
            ? "0 0 0 3px var(--border-focus), 0 1px 2px rgba(0, 0, 0, 0.08)"
            : "inset 0 0 0 0.5px var(--border-subtle)",
        }}
      >
        <div className="flex items-center gap-1.5 shrink-0 mr-1.5">
          {activeTab?.isPrivate && (
            <span
              title="Private Browsing"
              className="inline-flex items-center gap-1 px-1.5 py-[1px] rounded-[4px] text-[10px] font-semibold"
              style={{
                backgroundColor: "rgba(191, 90, 242, 0.22)",
                color: "var(--private-accent)",
              }}
            >
              <IncognitoIcon size={11} />
              Private
            </span>
          )}

          {isExternal && (
            <button
              type="button"
              title="Toggle Reader Mode (Ctrl+Shift+R)"
              onClick={(e) => {
                e.stopPropagation();
                if (activeTabId) toggleReaderMode(activeTabId);
              }}
              className={`w-5 h-5 rounded-[4px] flex items-center justify-center transition-opacity ${
                hovered || urlBarFocused ? "opacity-80 hover:opacity-100" : "opacity-55"
              }`}
              style={{ color: "var(--text-secondary)" }}
            >
              <ReaderIcon size={13} />
            </button>
          )}
        </div>

        <div className="relative flex-1 flex items-center min-w-0">
          {!urlBarFocused ? (
            <div className="w-full flex items-center justify-center gap-1.5 min-w-0 pointer-events-none">
              {isStartPage ? (
                <>
                  <SearchIcon size={13} className="shrink-0 opacity-50" />
                  <span className="sequoia-label truncate text-[var(--text-secondary)]">
                    Search or enter website name
                  </span>
                </>
              ) : (
                <>
                  {activeTab?.isSecure && (
                    <LockFillIcon
                      size={12}
                      className="shrink-0 text-[var(--text-secondary)]"
                    />
                  )}
                  <span className="sequoia-label truncate text-[var(--text-primary)]">
                    {displayHost}
                  </span>
                </>
              )}
            </div>
          ) : null}

          <input
            ref={inputRef}
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onFocus={handleFocus}
            onBlur={handleBlur}
            onKeyDown={handleKeyDown}
            placeholder="Search or enter website name"
            spellCheck={false}
            autoComplete="off"
            aria-label="Smart Search Field"
            className={`w-full bg-transparent outline-none border-none sequoia-label text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] ${
              urlBarFocused
                ? "opacity-100 relative text-left"
                : "opacity-0 absolute inset-0 cursor-text"
            }`}
          />
        </div>

        {!isStartPage && (
          <div className="flex items-center shrink-0 ml-1.5">
            <button
              type="button"
              title={activeTab?.isLoading ? "Stop loading" : "Reload page"}
              onClick={(e) => {
                e.stopPropagation();
                if (!activeTabId) return;
                if (activeTab?.isLoading) {
                  stopTab(activeTabId);
                } else {
                  reloadTab(activeTabId);
                }
              }}
              className="w-5 h-5 rounded-[4px] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--tab-hover-bg)] transition-colors"
            >
              {activeTab?.isLoading ? <XMarkIcon size={12} /> : <ReloadIcon size={13} />}
            </button>
          </div>
        )}

        {activeTab?.isLoading && (
          <div className="pointer-events-none absolute left-0 right-0 bottom-0 h-[2px] overflow-hidden">
            <div
              className="h-full w-full sequoia-loading-bar"
              style={{ backgroundColor: "var(--accent-blue)" }}
            />
          </div>
        )}
      </div>

      {urlBarFocused && (
        <OmniboxSuggestions
          query={draft}
          suggestions={suggestions}
          selectedIndex={selectedIndex}
          searchEngine={searchEngine}
          onSelectSuggestion={navigateTo}
          onSearchQuery={() =>
            navigateTo(buildNavigationUrl(draft, searchEngine, searchEngines))
          }
        />
      )}
    </>
  );
}
