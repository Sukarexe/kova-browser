import { useEffect, useRef, useState } from "react";
import { BoltIcon, MoonIcon, ShieldIcon, XMarkIcon } from "../icons/SFSymbols";
import { useBrowserStore } from "../../store/useBrowserStore";

export function PerformancePopover() {
  const activePopover = useBrowserStore((s) => s.activePopover);
  const setActivePopover = useBrowserStore((s) => s.setActivePopover);
  const performanceStats = useBrowserStore((s) => s.performanceStats);
  const getPerformanceStats = useBrowserStore((s) => s.getPerformanceStats);
  const purgeRamNow = useBrowserStore((s) => s.purgeRamNow);
  const setPerformanceMode = useBrowserStore((s) => s.setPerformanceMode);

  const [purging, setPurging] = useState(false);
  const popRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (activePopover !== "performance") return;
    getPerformanceStats();
    const onDown = (e: MouseEvent) => {
      if (popRef.current && !popRef.current.contains(e.target as Node)) {
        setActivePopover("none");
      }
    };
    window.addEventListener("mousedown", onDown);
    return () => window.removeEventListener("mousedown", onDown);
  }, [activePopover, getPerformanceStats, setActivePopover]);

  if (activePopover !== "performance") return null;

  const stats = performanceStats;
  const modes = [
    {
      id: "ultra_low_ram",
      label: "2GB Ultra-Low RAM",
      desc: "Max 2 live tabs · 60s auto-sleep · 50MB cache",
    },
    {
      id: "balanced",
      label: "Balanced",
      desc: "Max 5 live tabs · 5m auto-sleep · 150MB cache",
    },
    {
      id: "max_speed",
      label: "Max Speed",
      desc: "Max 12 live tabs · 20m auto-sleep · 300MB cache",
    },
  ];

  const handlePurge = async () => {
    setPurging(true);
    try {
      await purgeRamNow();
    } finally {
      setPurging(false);
    }
  };

  return (
    <div
      ref={popRef}
      className="sequoia-popover-enter fixed top-[58px] right-28 z-50 w-80 rounded-[12px] p-3.5 space-y-3"
      style={{
        backgroundColor: "var(--bg-popover)",
        boxShadow: "var(--shadow-popover)",
      }}
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <BoltIcon size={15} className="text-[var(--accent-blue)]" />
          <span className="text-[13px] font-semibold text-[var(--text-primary)]">
            Performance &amp; RAM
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

      {/* Live Metrics */}
      <div
        className="rounded-[9px] p-3 grid grid-cols-3 gap-2 text-center"
        style={{
          backgroundColor: "var(--bg-card)",
          boxShadow: "inset 0 0 0 0.5px var(--border-subtle)",
        }}
      >
        <div>
          <div className="text-[16px] font-bold text-[var(--text-primary)]">
            {stats ? `${Math.round(stats.ramMb)} MB` : "—"}
          </div>
          <div className="text-[10.5px] text-[var(--text-secondary)]">
            Kova RAM
          </div>
        </div>

        <div>
          <div className="text-[16px] font-bold text-[var(--text-primary)] flex items-center justify-center gap-1">
            <span>{stats?.activeWebviews ?? 0}</span>
            <span className="text-[11px] font-normal text-[var(--text-secondary)]">
              / {stats?.sleepingTabs ?? 0}
            </span>
            <MoonIcon size={11} className="text-[var(--accent-blue)]" />
          </div>
          <div className="text-[10.5px] text-[var(--text-secondary)]">
            Live / Sleeping
          </div>
        </div>

        <div>
          <div className="text-[16px] font-bold text-[var(--text-primary)] flex items-center justify-center gap-1">
            <ShieldIcon size={12} className="text-[#30D158]" />
            <span>{stats?.totalBlocked ?? 0}</span>
          </div>
          <div className="text-[10.5px] text-[var(--text-secondary)]">
            Blocked
          </div>
        </div>
      </div>

      {/* Mode Switcher */}
      <div className="space-y-1.5">
        <span className="sequoia-section-header">Memory Engine Mode</span>
        {modes.map((m) => {
          const selected = stats?.performanceMode === m.id;
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => setPerformanceMode(m.id)}
              className="w-full text-left px-2.5 py-2 rounded-[8px] transition-colors"
              style={{
                backgroundColor: selected ? "var(--tab-active-bg)" : "transparent",
                boxShadow: selected
                  ? "0 0 0 1.5px var(--accent-blue)"
                  : "inset 0 0 0 0.5px var(--border-subtle)",
              }}
            >
              <div className="text-[12px] font-semibold text-[var(--text-primary)]">
                {m.label}
              </div>
              <div className="text-[10.5px] text-[var(--text-secondary)]">
                {m.desc}
              </div>
            </button>
          );
        })}
        <div className="text-[10px] text-[var(--text-secondary)] px-0.5">
          System RAM: {stats ? `${Math.round(stats.totalSystemRamMb / 1024)} GB` : "—"} · Win Build {stats?.windowsBuild || "—"} (startup flags apply on relaunch)
        </div>
      </div>

      <button
        type="button"
        disabled={purging}
        onClick={handlePurge}
        className="w-full py-1.5 rounded-[8px] text-[12px] font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
        style={{ backgroundColor: "var(--accent-blue)" }}
      >
        {purging ? "Sleeping Tabs & Trimming RAM..." : "Purge RAM Now (Sleep Inactive Tabs)"}
      </button>
    </div>
  );
}
