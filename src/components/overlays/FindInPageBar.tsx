import { useEffect, useRef, useState } from "react";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  SearchIcon,
  XMarkIcon,
} from "../icons/SFSymbols";
import { useBrowserStore } from "../../store/useBrowserStore";

export function FindInPageBar() {
  const findBarOpen = useBrowserStore((s) => s.findBarOpen);
  const setFindBarOpen = useBrowserStore((s) => s.setFindBarOpen);
  const findInPage = useBrowserStore((s) => s.findInPage);
  const findResult = useBrowserStore((s) => s.findResult);
  const activeTabId = useBrowserStore((s) => s.activeTabId);

  const [query, setQuery] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (findBarOpen) {
      requestAnimationFrame(() => {
        inputRef.current?.focus();
        inputRef.current?.select();
      });
    } else {
      setQuery("");
    }
  }, [findBarOpen]);

  useEffect(() => {
    if (!findBarOpen) return;
    const handle = window.setTimeout(() => {
      findInPage(query, true);
    }, 90);
    return () => window.clearTimeout(handle);
  }, [query, findBarOpen, activeTabId, findInPage]);

  if (!findBarOpen) return null;

  const total = findResult?.query === query ? findResult.totalMatches : 0;
  const active = findResult?.query === query ? findResult.activeMatch : 0;
  const counterLabel = !query
    ? ""
    : total === 0
    ? "Not found"
    : `${active} of ${total}`;

  return (
    <div
      className="h-[36px] w-full flex items-center justify-end gap-2 px-4 shrink-0 border-b"
      style={{
        backgroundColor: "var(--bg-toolbar)",
        borderColor: "var(--border-subtle)",
      }}
    >
      <div
        className="flex items-center gap-1.5 h-[26px] w-72 px-2.5 rounded-[7px]"
        style={{
          backgroundColor: "var(--bg-url-bar-focus)",
          boxShadow: "0 0 0 1px var(--border-subtle)",
        }}
      >
        <SearchIcon size={13} className="text-[var(--text-secondary)] shrink-0" />
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              findInPage(query, !e.shiftKey);
            } else if (e.key === "Escape") {
              e.preventDefault();
              setFindBarOpen(false);
            }
          }}
          placeholder="Find in page"
          className="flex-1 min-w-0 bg-transparent outline-none border-none text-[12.5px] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]"
        />
        {counterLabel && (
          <span className="text-[11px] text-[var(--text-secondary)] shrink-0">
            {counterLabel}
          </span>
        )}
      </div>

      <div className="flex items-center gap-0.5">
        <button
          type="button"
          title="Previous Match (Shift+Enter)"
          disabled={!query || total === 0}
          onClick={() => findInPage(query, false)}
          className="sequoia-toolbar-btn !w-6 !h-6"
        >
          <ChevronLeftIcon size={14} className="rotate-90" />
        </button>
        <button
          type="button"
          title="Next Match (Enter)"
          disabled={!query || total === 0}
          onClick={() => findInPage(query, true)}
          className="sequoia-toolbar-btn !w-6 !h-6"
        >
          <ChevronRightIcon size={14} className="rotate-90" />
        </button>
      </div>

      <button
        type="button"
        onClick={() => setFindBarOpen(false)}
        className="px-2.5 py-0.5 rounded-[6px] text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--tab-hover-bg)]"
      >
        Done
      </button>

      <button
        type="button"
        aria-label="Close Find Bar"
        onClick={() => setFindBarOpen(false)}
        className="sequoia-toolbar-btn !w-6 !h-6"
      >
        <XMarkIcon size={12} />
      </button>
    </div>
  );
}
