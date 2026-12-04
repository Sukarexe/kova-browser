import {
  BookmarkIcon,
  ClockIcon,
  GlobeIcon,
  SearchIcon,
} from "../icons/SFSymbols";
import type { OmniboxSuggestion, SearchEngineId } from "../../types/browser";

interface OmniboxSuggestionsProps {
  query: string;
  suggestions: OmniboxSuggestion[];
  selectedIndex: number;
  searchEngine: SearchEngineId;
  onSelectSuggestion: (url: string) => void;
  onSearchQuery: () => void;
}

const ENGINE_LABELS: Record<SearchEngineId, string> = {
  google: "Google",
  duckduckgo: "DuckDuckGo",
  bing: "Bing",
  ecosia: "Ecosia",
  perplexity: "Perplexity",
};

export function OmniboxSuggestions({
  query,
  suggestions,
  selectedIndex,
  searchEngine,
  onSelectSuggestion,
  onSearchQuery,
}: OmniboxSuggestionsProps) {
  const trimmed = query.trim();
  if (!trimmed) return null;

  return (
    <div
      onMouseDown={(e) => e.preventDefault()}
      className="sequoia-popover-enter fixed left-1/2 -translate-x-1/2 top-[50px] z-50 w-[560px] max-w-[92vw] rounded-[11px] p-1.5 backdrop-blur-3xl"
      style={{
        backgroundColor: "var(--bg-popover)",
        boxShadow: "var(--shadow-popover)",
      }}
    >
      {suggestions.map((item, idx) => {
        const isSelected = idx === selectedIndex;
        return (
          <button
            key={`${item.kind}-${item.url}`}
            type="button"
            onClick={() => onSelectSuggestion(item.url)}
            className="w-full flex items-center justify-between gap-3 px-2.5 py-1.5 rounded-[7px] text-left transition-colors"
            style={{
              backgroundColor: isSelected ? "var(--accent-blue)" : "transparent",
              color: isSelected ? "#FFFFFF" : "var(--text-primary)",
            }}
          >
            <span className="flex items-center gap-2.5 min-w-0 flex-1">
              {item.favicon ? (
                <img
                  src={item.favicon}
                  alt=""
                  className="w-3.5 h-3.5 rounded-[3px] shrink-0 object-contain"
                />
              ) : item.kind === "bookmark" ? (
                <BookmarkIcon size={13} className="shrink-0 opacity-80" />
              ) : item.kind === "history" ? (
                <ClockIcon size={13} className="shrink-0 opacity-80" />
              ) : (
                <GlobeIcon size={13} className="shrink-0 opacity-80" />
              )}
              <span className="text-[12.5px] font-medium truncate">
                {item.title || item.url}
              </span>
            </span>

            <span
              className="text-[11px] truncate max-w-[200px] shrink-0"
              style={{
                opacity: isSelected ? 0.88 : 0.6,
              }}
            >
              {item.url}
            </span>
          </button>
        );
      })}

      {/* Fallback Search Engine Row */}
      <button
        type="button"
        onClick={onSearchQuery}
        className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-[7px] text-left transition-colors"
        style={{
          backgroundColor:
            selectedIndex === suggestions.length
              ? "var(--accent-blue)"
              : "transparent",
          color:
            selectedIndex === suggestions.length
              ? "#FFFFFF"
              : "var(--text-primary)",
        }}
      >
        <SearchIcon size={13} className="shrink-0 opacity-80" />
        <span className="text-[12.5px] truncate">
          Search {ENGINE_LABELS[searchEngine]} for{" "}
          <strong className="font-semibold">&ldquo;{trimmed}&rdquo;</strong>
        </span>
      </button>
    </div>
  );
}
