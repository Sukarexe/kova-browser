import { open } from "@tauri-apps/plugin-dialog";
import { readFile } from "@tauri-apps/plugin-fs";
import { CheckIcon, ImageIcon, XMarkIcon } from "../icons/SFSymbols";
import { useSettingsStore } from "../../store/useSettingsStore";
import type { WallpaperPresetId } from "../../types/browser";

export const SEQUOIA_WALLPAPERS: Array<{
  id: WallpaperPresetId;
  name: string;
  gradientLight: string;
  gradientDark: string;
}> = [
  {
    id: "sequoia-sunrise",
    name: "Kova Sunrise",
    gradientLight:
      "radial-gradient(circle at 18% 20%, rgba(255, 179, 102, 0.55), transparent 52%), radial-gradient(circle at 82% 28%, rgba(46, 139, 120, 0.45), transparent 55%), linear-gradient(145deg, #f3e6d6 0%, #c8dfd9 52%, #9dc4cb 100%)",
    gradientDark:
      "radial-gradient(circle at 18% 20%, rgba(214, 118, 52, 0.36), transparent 52%), radial-gradient(circle at 82% 28%, rgba(30, 108, 92, 0.48), transparent 55%), linear-gradient(145deg, #1b2428 0%, #162e2c 55%, #111b22 100%)",
  },
  {
    id: "sequoia-night",
    name: "Kova Night",
    gradientLight:
      "radial-gradient(circle at 22% 18%, rgba(48, 209, 88, 0.32), transparent 50%), radial-gradient(circle at 80% 75%, rgba(10, 132, 255, 0.38), transparent 55%), linear-gradient(155deg, #d7e4f2 0%, #c6dcd8 55%, #b9c9e4 100%)",
    gradientDark:
      "radial-gradient(circle at 22% 18%, rgba(48, 209, 88, 0.25), transparent 50%), radial-gradient(circle at 80% 75%, rgba(10, 132, 255, 0.28), transparent 55%), linear-gradient(155deg, #0b1220 0%, #0f1f24 55%, #0a0f18 100%)",
  },
  {
    id: "monterey-dawn",
    name: "Monterey Dawn",
    gradientLight:
      "radial-gradient(circle at 24% 25%, rgba(255, 159, 178, 0.55), transparent 52%), radial-gradient(circle at 78% 68%, rgba(120, 165, 255, 0.45), transparent 54%), linear-gradient(145deg, #fbe8ef 0%, #e4dff8 50%, #cde0fa 100%)",
    gradientDark:
      "radial-gradient(circle at 24% 25%, rgba(190, 82, 128, 0.36), transparent 52%), radial-gradient(circle at 78% 68%, rgba(64, 105, 210, 0.38), transparent 54%), linear-gradient(145deg, #241726 0%, #1d1b33 52%, #131c30 100%)",
  },
  {
    id: "ventura-abstract",
    name: "Ventura Abstract",
    gradientLight:
      "radial-gradient(circle at 20% 78%, rgba(255, 204, 72, 0.55), transparent 50%), radial-gradient(circle at 78% 22%, rgba(0, 122, 255, 0.42), transparent 54%), linear-gradient(135deg, #f8f1dc 0%, #dbe9ff 58%, #eef6ff 100%)",
    gradientDark:
      "radial-gradient(circle at 20% 78%, rgba(215, 146, 34, 0.34), transparent 50%), radial-gradient(circle at 78% 22%, rgba(10, 132, 255, 0.38), transparent 54%), linear-gradient(135deg, #1b1d2b 0%, #14223b 58%, #101622 100%)",
  },
  {
    id: "sonoma-horizon",
    name: "Sonoma Horizon",
    gradientLight:
      "radial-gradient(circle at 74% 20%, rgba(255, 214, 102, 0.48), transparent 48%), radial-gradient(circle at 24% 72%, rgba(88, 178, 132, 0.42), transparent 54%), linear-gradient(160deg, #dfeedc 0%, #d8eceb 55%, #cbe0f5 100%)",
    gradientDark:
      "radial-gradient(circle at 74% 20%, rgba(196, 148, 52, 0.28), transparent 48%), radial-gradient(circle at 24% 72%, rgba(44, 128, 92, 0.36), transparent 54%), linear-gradient(160deg, #13221d 0%, #152528 55%, #121c2a 100%)",
  },
  {
    id: "minimal-frost",
    name: "Minimal Frost",
    gradientLight:
      "linear-gradient(165deg, rgba(248, 249, 251, 0.85) 0%, rgba(235, 238, 243, 0.88) 100%)",
    gradientDark:
      "linear-gradient(165deg, rgba(28, 28, 30, 0.86) 0%, rgba(20, 20, 22, 0.92) 100%)",
  },
];

interface CustomizeStartPopoverProps {
  onClose: () => void;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export function CustomizeStartPopover({ onClose }: CustomizeStartPopoverProps) {
  const resolvedTheme = useSettingsStore((s) => s.resolvedTheme);
  const startPageWallpaper = useSettingsStore((s) => s.startPageWallpaper);
  const showFavorites = useSettingsStore((s) => s.showFavorites);
  const showFrequentlyVisited = useSettingsStore((s) => s.showFrequentlyVisited);
  const showPrivacyReport = useSettingsStore((s) => s.showPrivacyReport);
  const showReadingList = useSettingsStore((s) => s.showReadingList);
  const updateSetting = useSettingsStore((s) => s.updateSetting);

  const handlePickCustomImage = async () => {
    try {
      const selected = await open({
        multiple: false,
        filters: [
          {
            name: "Images",
            extensions: ["png", "jpg", "jpeg", "webp"],
          },
        ],
      });
      if (!selected || Array.isArray(selected)) return;
      const bytes = await readFile(selected);
      const ext = selected.split(".").pop()?.toLowerCase() || "png";
      const mime = ext === "jpg" || ext === "jpeg" ? "image/jpeg" : ext === "webp" ? "image/webp" : "image/png";
      const dataUrl = `data:${mime};base64,${bytesToBase64(bytes)}`;
      await updateSetting("customWallpaperUrl", dataUrl);
      await updateSetting("startPageWallpaper", "custom");
    } catch {
      // ignore cancelled/failed pick
    }
  };

  const toggles: Array<{ label: string; key: string; value: boolean }> = [
    { label: "Favorites", key: "showFavorites", value: showFavorites },
    { label: "Frequently Visited", key: "showFrequentlyVisited", value: showFrequentlyVisited },
    { label: "Privacy Report", key: "showPrivacyReport", value: showPrivacyReport },
    { label: "Reading List", key: "showReadingList", value: showReadingList },
  ];

  return (
    <div
      className="sequoia-popover-enter absolute bottom-14 right-6 z-30 w-80 rounded-[14px] p-4 backdrop-blur-3xl space-y-4"
      style={{
        backgroundColor: "var(--bg-popover)",
        boxShadow: "var(--shadow-popover)",
      }}
    >
      <div className="flex items-center justify-between">
        <span className="text-[13px] font-semibold text-[var(--text-primary)]">
          Customize Start Page
        </span>
        <button
          type="button"
          onClick={onClose}
          className="w-6 h-6 rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--tab-hover-bg)]"
        >
          <XMarkIcon size={12} />
        </button>
      </div>

      {/* Section toggles */}
      <div className="space-y-1.5">
        {toggles.map((item) => (
          <label
            key={item.key}
            className="flex items-center justify-between px-2 py-1 rounded-[7px] hover:bg-[var(--tab-hover-bg)] cursor-pointer"
          >
            <span className="text-[12.5px] text-[var(--text-primary)]">
              {item.label}
            </span>
            <input
              type="checkbox"
              checked={item.value}
              onChange={(e) =>
                updateSetting(item.key, e.target.checked ? "true" : "false")
              }
              className="accent-[var(--accent-blue)] w-3.5 h-3.5"
            />
          </label>
        ))}
      </div>

      {/* Background Wallpapers */}
      <div className="space-y-2">
        <span className="sequoia-section-header">Background Image</span>
        <div className="grid grid-cols-4 gap-2">
          {SEQUOIA_WALLPAPERS.map((wp) => {
            const active = startPageWallpaper === wp.id;
            return (
              <button
                key={wp.id}
                type="button"
                title={wp.name}
                onClick={() => updateSetting("startPageWallpaper", wp.id)}
                className="relative h-11 rounded-[8px] overflow-hidden transition-transform hover:scale-105"
                style={{
                  background:
                    resolvedTheme === "dark" ? wp.gradientDark : wp.gradientLight,
                  boxShadow: active
                    ? "0 0 0 2px var(--accent-blue)"
                    : "inset 0 0 0 0.5px var(--border-subtle)",
                }}
              >
                {active && (
                  <span className="absolute bottom-1 right-1 w-4 h-4 rounded-full bg-[var(--accent-blue)] text-white flex items-center justify-center">
                    <CheckIcon size={10} />
                  </span>
                )}
              </button>
            );
          })}

          <button
            type="button"
            title="Choose Custom Image"
            onClick={handlePickCustomImage}
            className="h-11 rounded-[8px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            style={{
              backgroundColor: "var(--bg-url-bar)",
              boxShadow:
                startPageWallpaper === "custom"
                  ? "0 0 0 2px var(--accent-blue)"
                  : "inset 0 0 0 0.5px var(--border-subtle)",
            }}
          >
            <ImageIcon size={14} />
            <span>Custom</span>
          </button>
        </div>
      </div>
    </div>
  );
}
