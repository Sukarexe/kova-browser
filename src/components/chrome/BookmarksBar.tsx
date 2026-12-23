import React from "react";
import { useKovaStore } from "../../store/useKovaStore";
import { SiteIcon, cleanSiteTitle } from "../../utils/siteIcons";

export const BookmarksBar: React.FC = () => {
  const visible = useKovaStore((s) => s.bookmarksBarVisible);
  const bookmarks = useKovaStore((s) => s.bookmarks);
  const faviconCache = useKovaStore((s) => s.faviconCache);
  const navigateActive = useKovaStore((s) => s.navigateActive);

  if (!visible) return null;

  const items = bookmarks.filter((b) => !b.isFolder && Boolean(b.url)).slice(0, 18);
  if (items.length === 0) return null;

  return (
    <div
      data-no-drag="true"
      className="h-[30px] px-2.5 flex items-center gap-1 overflow-x-auto no-scrollbar bg-[var(--bg-surface)] border-b border-[var(--border-hairline)] shrink-0"
    >
      {items.map((item) => {
        const url = item.url ?? "";
        let origin = "";
        try {
          origin = new URL(url).origin;
        } catch {}
        const cached = item.favicon || faviconCache[origin] || null;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => navigateActive(url)}
            title={url}
            className="h-[22px] px-2 rounded-md flex items-center gap-1.5 text-[11.5px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] whitespace-nowrap cursor-pointer shrink-0 transition-colors"
          >
            <SiteIcon url={url} title={item.title} cachedFavicon={cached} size="sm" />
            <span className="max-w-[130px] truncate">{cleanSiteTitle(item.title, url)}</span>
          </button>
        );
      })}
    </div>
  );
};
