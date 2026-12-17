import React, { useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronUp, Search, X } from "lucide-react";
import { useKovaStore } from "../../store/useKovaStore";

export const FindBar: React.FC = () => {
  const open = useKovaStore((s) => s.findBarOpen);
  const setOpen = useKovaStore((s) => s.setFindBarOpen);
  const findResult = useKovaStore((s) => s.findResult);
  const findInPage = useKovaStore((s) => s.findInPage);
  const activeTabId = useKovaStore((s) => s.activeTabId);

  const [query, setQuery] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      requestAnimationFrame(() => {
        inputRef.current?.focus();
        inputRef.current?.select();
      });
    } else {
      setQuery("");
      findInPage("", true);
    }
  }, [open]);

  if (!open) return null;

  const activeMatches =
    findResult && findResult.tabId === activeTabId
      ? `${findResult.activeMatch}/${findResult.totalMatches}`
      : "";

  return (
    <div
      style={{ backgroundColor: "var(--chrome-bg-effective)" }}
      className="h-[36px] px-3 flex items-center justify-between border-b border-[var(--border-hairline)] shrink-0"
    >
      <div className="flex items-center gap-2 flex-1 max-w-[420px]">
        <Search className="w-3.5 h-3.5 text-[var(--text-secondary)] shrink-0" />
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            findInPage(e.target.value, true);
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.stopPropagation();
              setOpen(false);
            } else if (e.key === "Enter") {
              e.preventDefault();
              findInPage(query, !e.shiftKey);
            }
          }}
          placeholder="Find in page..."
          className="flex-1 h-7 px-2 rounded-md bg-[var(--bg-input)] border border-[var(--border-hairline)] text-[12px] text-[var(--text-primary)] outline-none"
        />
        {activeMatches && (
          <span className="text-[11px] font-mono text-[var(--text-secondary)] kova-num">
            {activeMatches}
          </span>
        )}
        <button
          type="button"
          onClick={() => findInPage(query, false)}
          title="Previous Match"
          className="p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] cursor-pointer"
        >
          <ChevronUp className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => findInPage(query, true)}
          title="Next Match"
          className="p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] cursor-pointer"
        >
          <ChevronDown className="w-3.5 h-3.5" />
        </button>
      </div>

      <button
        type="button"
        onClick={() => setOpen(false)}
        title="Close Find Bar (Esc)"
        className="p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] cursor-pointer"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};
