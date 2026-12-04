import { useSettingsStore } from "../../store/useSettingsStore";

export function TabsSettings() {
  const tabLayout = useSettingsStore((s) => s.tabLayout);
  const adaptiveToolbarTint = useSettingsStore((s) => s.adaptiveToolbarTint);
  const updateSetting = useSettingsStore((s) => s.updateSetting);

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-[14px] font-semibold text-[var(--text-primary)] mb-1">
          Tab Layout
        </h3>
        <p className="text-[12px] text-[var(--text-secondary)] mb-3">
          Switch instantly between classic Kova Separate tabs and unified Compact tabs.
        </p>

        <div className="grid grid-cols-2 gap-3">
          {/* Separate Card */}
          <button
            type="button"
            onClick={() => updateSetting("tabLayout", "separate")}
            className="rounded-[12px] p-3 text-left transition-all"
            style={{
              backgroundColor: "var(--bg-card)",
              boxShadow:
                tabLayout === "separate"
                  ? "0 0 0 2px var(--accent-blue)"
                  : "inset 0 0 0 0.5px var(--border-subtle)",
            }}
          >
            <div className="h-16 rounded-[8px] p-2 flex flex-col gap-1.5 mb-2.5 bg-black/5 dark:bg-white/5">
              <div className="h-4 rounded flex items-center justify-center">
                <div className="w-24 h-2.5 rounded bg-[var(--accent-blue)]/35" />
              </div>
              <div className="grid grid-cols-3 gap-1 h-4">
                <div className="rounded bg-white/80 dark:bg-white/20" />
                <div className="rounded bg-black/10 dark:bg-white/10" />
                <div className="rounded bg-black/10 dark:bg-white/10" />
              </div>
            </div>
            <div className="text-[13px] font-semibold text-[var(--text-primary)]">
              Separate
            </div>
            <div className="text-[11px] text-[var(--text-secondary)]">
              Dedicated tab bar below the toolbar
            </div>
          </button>

          {/* Compact Card */}
          <button
            type="button"
            onClick={() => updateSetting("tabLayout", "compact")}
            className="rounded-[12px] p-3 text-left transition-all"
            style={{
              backgroundColor: "var(--bg-card)",
              boxShadow:
                tabLayout === "compact"
                  ? "0 0 0 2px var(--accent-blue)"
                  : "inset 0 0 0 0.5px var(--border-subtle)",
            }}
          >
            <div className="h-16 rounded-[8px] p-2 flex items-center gap-1 mb-2.5 bg-black/5 dark:bg-white/5">
              <div className="flex-[2] h-5 rounded bg-[var(--accent-blue)]/35" />
              <div className="flex-1 h-5 rounded bg-black/10 dark:bg-white/10" />
              <div className="flex-1 h-5 rounded bg-black/10 dark:bg-white/10" />
            </div>
            <div className="text-[13px] font-semibold text-[var(--text-primary)]">
              Compact
            </div>
            <div className="text-[11px] text-[var(--text-secondary)]">
              Smart Search Field merged into tabs
            </div>
          </button>
        </div>
      </div>

      <div>
        <h3 className="text-[14px] font-semibold text-[var(--text-primary)] mb-2">
          Appearance & Tinting
        </h3>
        <div
          className="rounded-[10px] p-3"
          style={{
            backgroundColor: "var(--bg-card)",
            boxShadow: "inset 0 0 0 0.5px var(--border-subtle)",
          }}
        >
          <label className="flex items-center justify-between cursor-pointer">
            <div>
              <div className="text-[12.5px] font-medium text-[var(--text-primary)]">
                Show color in compact/tab bar
              </div>
              <div className="text-[11px] text-[var(--text-secondary)]">
                Subtly tint the toolbar using each website&apos;s theme color
              </div>
            </div>
            <input
              type="checkbox"
              checked={adaptiveToolbarTint}
              onChange={(e) =>
                updateSetting(
                  "adaptiveToolbarTint",
                  e.target.checked ? "true" : "false"
                )
              }
              className="accent-[var(--accent-blue)] w-3.5 h-3.5"
            />
          </label>
        </div>
      </div>
    </div>
  );
}
