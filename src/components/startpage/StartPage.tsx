import { useState } from "react";
import { GlassesIcon, SlidersIcon, XMarkIcon } from "../icons/SFSymbols";
import { useBrowserStore } from "../../store/useBrowserStore";
import {
  extractDisplayHost,
  useSettingsStore,
} from "../../store/useSettingsStore";
import {
  CustomizeStartPopover,
  SEQUOIA_WALLPAPERS,
} from "./CustomizeStartPopover";
import { FavoritesGrid } from "./FavoritesGrid";
import { FrequentlyVisited } from "./FrequentlyVisited";
import { PrivacyReportCard } from "./PrivacyReportCard";

export function StartPage() {
  const readingList = useBrowserStore((s) => s.readingList);
  const activeTabId = useBrowserStore((s) => s.activeTabId);
  const navigateTab = useBrowserStore((s) => s.navigateTab);
  const createTab = useBrowserStore((s) => s.createTab);
  const setActivePopover = useBrowserStore((s) => s.setActivePopover);

  const resolvedTheme = useSettingsStore((s) => s.resolvedTheme);
  const startPageWallpaper = useSettingsStore((s) => s.startPageWallpaper);
  const customWallpaperUrl = useSettingsStore((s) => s.customWallpaperUrl);
  const showFavorites = useSettingsStore((s) => s.showFavorites);
  const showFrequentlyVisited = useSettingsStore((s) => s.showFrequentlyVisited);
  const showPrivacyReport = useSettingsStore((s) => s.showPrivacyReport);
  const showReadingList = useSettingsStore((s) => s.showReadingList);

  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [bannerDismissed, setBannerDismissed] = useState(false);

  const preset =
    SEQUOIA_WALLPAPERS.find((w) => w.id === startPageWallpaper) ||
    SEQUOIA_WALLPAPERS[0];

  const backgroundStyle =
    startPageWallpaper === "custom" && customWallpaperUrl
      ? {
          backgroundImage: `url(${customWallpaperUrl})`,
          backgroundSize: "cover",
          backgroundPosition: "center",
        }
      : {
          background:
            resolvedTheme === "dark" ? preset.gradientDark : preset.gradientLight,
        };

  return (
    <div
      className="relative h-full w-full overflow-hidden transition-all duration-300"
      style={backgroundStyle}
    >
      <div className="h-full w-full overflow-y-auto sequoia-scroll">
        <div className="max-w-[820px] mx-auto px-8 py-12 space-y-10 pb-24">
        {!bannerDismissed && (
          <div
            className="rounded-[12px] px-4 py-2.5 flex items-center justify-between gap-3"
            style={{
              backgroundColor: "var(--bg-card)",
              boxShadow: "inset 0 0 0 0.5px var(--border-subtle)",
            }}
          >
            <span className="text-[12.5px] text-[var(--text-primary)]">
              Coming from Brave? Copy your bookmarks, history, favicons, open tabs, search engines, site data &amp; passwords in one click.
            </span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setActivePopover("brave-migrator")}
                className="px-3 py-1 rounded-[7px] text-[11.5px] font-semibold text-white"
                style={{ backgroundColor: "var(--accent-blue)" }}
              >
                Import from Brave
              </button>
              <button
                type="button"
                aria-label="Dismiss"
                onClick={() => setBannerDismissed(true)}
                className="w-6 h-6 rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--tab-hover-bg)]"
              >
                <XMarkIcon size={11} />
              </button>
            </div>
          </div>
        )}

        {showFavorites && <FavoritesGrid />}

        {showFrequentlyVisited && <FrequentlyVisited />}

        {showPrivacyReport && <PrivacyReportCard />}

        {showReadingList && readingList.length > 0 && (
          <section className="space-y-3">
            <h2 className="text-[19px] font-semibold tracking-tight text-[var(--text-primary)]">
              Reading List
            </h2>
            <div className="flex gap-3 overflow-x-auto sequoia-scroll pb-2">
              {readingList.slice(0, 8).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    if (activeTabId) {
                      navigateTab(activeTabId, item.url);
                    } else {
                      createTab(item.url);
                    }
                  }}
                  className="w-56 shrink-0 rounded-[12px] p-3.5 text-left backdrop-blur-xl transition-transform duration-150 hover:-translate-y-0.5"
                  style={{
                    backgroundColor: "var(--bg-card)",
                    boxShadow:
                      "0 6px 18px rgba(0, 0, 0, 0.08), inset 0 0 0 0.5px var(--border-subtle)",
                  }}
                >
                  <div className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--text-secondary)] mb-1.5">
                    <GlassesIcon size={12} />
                    <span className="truncate">
                      {extractDisplayHost(item.url)}
                    </span>
                  </div>
                  <div className="text-[13px] font-semibold line-clamp-2 text-[var(--text-primary)]">
                    {item.title}
                  </div>
                </button>
              ))}
            </div>
          </section>
        )}
        </div>
      </div>

      {/* Bottom-right Customize button */}
      <button
        type="button"
        onClick={() => setCustomizeOpen((v) => !v)}
        className="absolute bottom-5 right-6 z-20 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[8px] text-[12px] font-medium backdrop-blur-2xl transition-transform hover:scale-[1.02]"
        style={{
          backgroundColor: "var(--bg-card)",
          color: "var(--text-primary)",
          boxShadow:
            "0 6px 18px rgba(0, 0, 0, 0.14), inset 0 0 0 0.5px var(--border-subtle)",
        }}
      >
        <SlidersIcon size={13} />
        <span>Customize</span>
      </button>

      {customizeOpen && (
        <CustomizeStartPopover onClose={() => setCustomizeOpen(false)} />
      )}
    </div>
  );
}
