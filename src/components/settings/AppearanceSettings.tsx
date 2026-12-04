import { useSettingsStore } from "../../store/useSettingsStore";
import type { ThemePreference, VibrancyMode } from "../../types/browser";
import { SEQUOIA_WALLPAPERS } from "../startpage/CustomizeStartPopover";

export function AppearanceSettings() {
  const theme = useSettingsStore((s) => s.theme);
  const resolvedTheme = useSettingsStore((s) => s.resolvedTheme);
  const vibrancyMode = useSettingsStore((s) => s.vibrancyMode);
  const startPageWallpaper = useSettingsStore((s) => s.startPageWallpaper);
  const updateSetting = useSettingsStore((s) => s.updateSetting);

  const themes: Array<{ id: ThemePreference; label: string }> = [
    { id: "light", label: "Light" },
    { id: "dark", label: "Dark" },
    { id: "system", label: "System" },
  ];

  const vibrancies: Array<{ id: VibrancyMode; label: string; desc: string }> = [
    {
      id: "auto",
      label: "Kova Zero-Lag (Recommended)",
      desc: "Win11 native Mica / Win10 hardware BlurBehind — 1:1 instant drag",
    },
    {
      id: "mica",
      label: "Windows 11 Mica",
      desc: "Desktop-sampled translucent backdrop (BlurBehind on Win10)",
    },
    {
      id: "strong_acrylic",
      label: "Strong Acrylic (Win11)",
      desc: "Deep frosted blur on Win11 (zero-lag BlurBehind on Win10)",
    },
    {
      id: "solid",
      label: "Solid (No Glass)",
      desc: "100% opaque Kova chrome — zero transparency or bleed-through",
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-[14px] font-semibold text-[var(--text-primary)] mb-2">
          Appearance Theme
        </h3>
        <div className="grid grid-cols-3 gap-2.5">
          {themes.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => updateSetting("theme", t.id)}
              className="py-2.5 px-3 rounded-[10px] text-[12.5px] font-medium transition-all"
              style={{
                backgroundColor: "var(--bg-card)",
                color: "var(--text-primary)",
                boxShadow:
                  theme === t.id
                    ? "0 0 0 2px var(--accent-blue)"
                    : "inset 0 0 0 0.5px var(--border-subtle)",
              }}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <div>
        <h3 className="text-[14px] font-semibold text-[var(--text-primary)] mb-2">
          Native Windows Backdrop
        </h3>
        <div className="grid grid-cols-2 gap-2.5">
          {vibrancies.map((v) => (
            <button
              key={v.id}
              type="button"
              onClick={() => updateSetting("vibrancyMode", v.id)}
              className="p-3 rounded-[10px] text-left transition-all"
              style={{
                backgroundColor: "var(--bg-card)",
                boxShadow:
                  vibrancyMode === v.id
                    ? "0 0 0 2px var(--accent-blue)"
                    : "inset 0 0 0 0.5px var(--border-subtle)",
              }}
            >
              <div className="text-[12.5px] font-semibold text-[var(--text-primary)]">
                {v.label}
              </div>
              <div className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                {v.desc}
              </div>
            </button>
          ))}
        </div>
      </div>

      <div>
        <h3 className="text-[14px] font-semibold text-[var(--text-primary)] mb-2">
          Start Page Wallpaper
        </h3>
        <div className="grid grid-cols-3 gap-2.5">
          {SEQUOIA_WALLPAPERS.map((wp) => (
            <button
              key={wp.id}
              type="button"
              onClick={() => updateSetting("startPageWallpaper", wp.id)}
              className="rounded-[10px] overflow-hidden text-left transition-transform hover:scale-[1.02]"
              style={{
                boxShadow:
                  startPageWallpaper === wp.id
                    ? "0 0 0 2px var(--accent-blue)"
                    : "inset 0 0 0 0.5px var(--border-subtle)",
              }}
            >
              <div
                className="h-14 w-full"
                style={{
                  background:
                    resolvedTheme === "dark" ? wp.gradientDark : wp.gradientLight,
                }}
              />
              <div
                className="px-2.5 py-1.5 text-[11.5px] font-medium text-[var(--text-primary)]"
                style={{ backgroundColor: "var(--bg-card)" }}
              >
                {wp.name}
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
