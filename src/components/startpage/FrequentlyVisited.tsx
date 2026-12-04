import { GlobeIcon } from "../icons/SFSymbols";
import { useBrowserStore } from "../../store/useBrowserStore";
import { extractDisplayHost } from "../../store/useSettingsStore";

export function FrequentlyVisited() {
  const frequentlyVisited = useBrowserStore((s) => s.frequentlyVisited);
  const activeTabId = useBrowserStore((s) => s.activeTabId);
  const navigateTab = useBrowserStore((s) => s.navigateTab);
  const createTab = useBrowserStore((s) => s.createTab);

  if (frequentlyVisited.length === 0) return null;

  const openUrl = (url: string) => {
    if (activeTabId) {
      navigateTab(activeTabId, url);
    } else {
      createTab(url);
    }
  };

  return (
    <section className="space-y-3">
      <h2 className="text-[19px] font-semibold tracking-tight text-[var(--text-primary)]">
        Frequently Visited
      </h2>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
        {frequentlyVisited.slice(0, 8).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => openUrl(item.url)}
            className="flex items-center gap-3 p-3 rounded-[12px] text-left transition-transform duration-150 hover:-translate-y-0.5"
            style={{
              backgroundColor: "var(--bg-card)",
              boxShadow:
                "0 4px 14px rgba(0, 0, 0, 0.08), inset 0 0 0 0.5px var(--border-subtle)",
            }}
          >
            <div
              className="w-9 h-9 rounded-[8px] flex items-center justify-center shrink-0"
              style={{ backgroundColor: "var(--bg-url-bar)" }}
            >
              {item.favicon ? (
                <img
                  src={item.favicon}
                  alt=""
                  className="w-5 h-5 rounded-[4px] object-contain"
                />
              ) : (
                <GlobeIcon size={16} className="text-[var(--text-secondary)]" />
              )}
            </div>

            <div className="min-w-0 flex-1">
              <div className="text-[12.5px] font-semibold truncate text-[var(--text-primary)]">
                {item.title || extractDisplayHost(item.url)}
              </div>
              <div className="text-[11px] truncate text-[var(--text-secondary)]">
                {extractDisplayHost(item.url)}
              </div>
            </div>
          </button>
        ))}
      </div>
    </section>
  );
}
