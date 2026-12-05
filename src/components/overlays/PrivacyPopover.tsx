import { useEffect, useRef } from "react";
import { GearIcon, ShieldIcon, XMarkIcon } from "../icons/SFSymbols";
import { useBrowserStore } from "../../store/useBrowserStore";
import { extractDisplayHost } from "../../store/useSettingsStore";

export function PrivacyPopover() {
  const activePopover = useBrowserStore((s) => s.activePopover);
  const setActivePopover = useBrowserStore((s) => s.setActivePopover);
  const openSettings = useBrowserStore((s) => s.openSettings);
  const activeTab = useBrowserStore((s) =>
    s.tabs.find((t) => t.id === s.activeTabId)
  );
  const adblockStatus = useBrowserStore((s) => s.adblockStatus);
  const privacyStats = useBrowserStore((s) => s.privacyStats);
  const toggleAdblockGlobal = useBrowserStore((s) => s.toggleAdblockGlobal);
  const toggleAdblockDomain = useBrowserStore((s) => s.toggleAdblockDomain);

  const popRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (activePopover !== "privacy") return;
    const onDown = (e: MouseEvent) => {
      if (popRef.current && !popRef.current.contains(e.target as Node)) {
        setActivePopover("none");
      }
    };
    window.addEventListener("mousedown", onDown);
    return () => window.removeEventListener("mousedown", onDown);
  }, [activePopover, setActivePopover]);

  if (activePopover !== "privacy") return null;

  const isExternal = Boolean(
    activeTab &&
      (activeTab.url.startsWith("http://") || activeTab.url.startsWith("https://"))
  );
  const currentDomain = isExternal && activeTab ? extractDisplayHost(activeTab.url) : null;
  const domainLower = currentDomain?.toLowerCase() ?? "";
  const domainEnabled = currentDomain
    ? adblockStatus.globalEnabled &&
      !adblockStatus.whitelistedDomains.some(
        (w) => domainLower === w || domainLower.endsWith(`.${w}`)
      )
    : adblockStatus.globalEnabled;
  const pageBlocked = activeTab?.blockedCount ?? 0;

  return (
    <div
      ref={popRef}
      className="sequoia-popover-enter fixed top-[58px] left-24 z-50 w-80 rounded-[12px] p-3.5 backdrop-blur-3xl space-y-3"
      style={{
        backgroundColor: "var(--bg-popover)",
        boxShadow: "var(--shadow-popover)",
      }}
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <ShieldIcon size={15} className="text-[var(--accent-blue)]" />
          <span className="text-[13px] font-semibold text-[var(--text-primary)]">
            Privacy Report
          </span>
        </div>
        <button
          type="button"
          onClick={() => setActivePopover("none")}
          className="w-6 h-6 rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--tab-hover-bg)]"
        >
          <XMarkIcon size={12} />
        </button>
      </div>

      {/* Summary card */}
      <div
        className="rounded-[9px] p-3 space-y-2"
        style={{
          backgroundColor: "var(--bg-card)",
          boxShadow: "inset 0 0 0 0.5px var(--border-subtle)",
        }}
      >
        <div className="flex items-center justify-between">
          <div>
            <div className="text-[20px] font-bold leading-none text-[var(--text-primary)]">
              {isExternal ? pageBlocked : adblockStatus.totalBlocked}
            </div>
            <div className="text-[11px] text-[var(--text-secondary)] mt-1">
              {isExternal
                ? `Blocked on this page · ${adblockStatus.totalBlocked} total`
                : "Trackers & ads blocked total"}
            </div>
          </div>
          <button
            type="button"
            onClick={toggleAdblockGlobal}
            className="px-2.5 py-1 rounded-[7px] text-[11.5px] font-medium text-white"
            style={{
              backgroundColor: adblockStatus.globalEnabled
                ? "var(--accent-blue)"
                : "#8E8E93",
            }}
          >
            {adblockStatus.globalEnabled ? "Global On" : "Global Off"}
          </button>
        </div>

        {currentDomain && (
          <div
            className="pt-2 border-t flex items-center justify-between gap-2"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            <div className="min-w-0">
              <div className="text-[12px] font-medium truncate text-[var(--text-primary)]">
                {currentDomain}
              </div>
              <div className="text-[10.5px] text-[var(--text-secondary)]">
                {domainEnabled ? "Protection active on this site" : "Whitelisted"}
              </div>
            </div>
            <button
              type="button"
              onClick={() => toggleAdblockDomain(currentDomain)}
              className="px-2 py-1 rounded-[6px] text-[11px] font-medium shrink-0"
              style={{
                backgroundColor: "var(--bg-url-bar)",
                color: "var(--text-primary)",
              }}
            >
              {domainEnabled ? "Pause Site" : "Enable Site"}
            </button>
          </div>
        )}
      </div>

      {/* Top blocked domains */}
      <div className="space-y-1.5">
        <span className="sequoia-section-header">Top Blocked Trackers</span>
        {privacyStats.length === 0 ? (
          <div className="text-[11.5px] text-[var(--text-secondary)] py-2">
            No blocked tracker requests recorded yet.
          </div>
        ) : (
          <div className="max-h-40 overflow-y-auto sequoia-scroll space-y-1">
            {privacyStats.slice(0, 8).map((stat) => (
              <div
                key={stat.domain}
                className="flex items-center justify-between px-2 py-1 rounded-[6px] text-[12px]"
                style={{ backgroundColor: "var(--tab-hover-bg)" }}
              >
                <span className="truncate text-[var(--text-primary)]">
                  {stat.domain}
                </span>
                <span className="font-semibold text-[var(--text-secondary)] shrink-0">
                  {stat.blockedCount}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      <button
        type="button"
        onClick={() => openSettings("privacy")}
        className="w-full flex items-center justify-center gap-1.5 py-1.5 rounded-[7px] text-[12px] font-medium text-[var(--accent-blue)] hover:bg-[var(--tab-hover-bg)]"
      >
        <GearIcon size={13} />
        <span>Privacy & Filter List Settings...</span>
      </button>
    </div>
  );
}
