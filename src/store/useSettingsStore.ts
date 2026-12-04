import { create } from "zustand";
import { invoke } from "@tauri-apps/api/core";
import type {
  ResolvedTheme,
  SearchEngineId,
  SearchEngineItem,
  TabLayoutMode,
  ThemePreference,
  VibrancyMode,
  WallpaperPresetId,
} from "../types/browser";

interface SettingsState {
  theme: ThemePreference;
  resolvedTheme: ResolvedTheme;
  vibrancyMode: VibrancyMode;
  tabLayout: TabLayoutMode;
  searchEngine: SearchEngineId;
  adblockEnabled: boolean;
  doNotTrack: boolean;
  adaptiveToolbarTint: boolean;
  startPageWallpaper: WallpaperPresetId | "custom";
  customWallpaperUrl: string | null;
  showFavorites: boolean;
  showFrequentlyVisited: boolean;
  showPrivacyReport: boolean;
  showReadingList: boolean;
  loaded: boolean;
  loadSettings: () => Promise<() => void>;
  updateSetting: (key: string, value: string) => Promise<void>;
}

function resolveTheme(pref: ThemePreference): ResolvedTheme {
  if (pref === "dark") return "dark";
  if (pref === "light") return "light";
  if (typeof window !== "undefined" && window.matchMedia) {
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }
  return "light";
}

function applyNativeTheme(isDark: boolean, vibrancyMode: VibrancyMode) {
  invoke("set_window_theme", { isDark, vibrancyMode }).catch(() => {});
}

function syncDocumentSurfaceAndTheme(
  resolvedTheme: ResolvedTheme,
  vibrancyMode: VibrancyMode
) {
  if (typeof document !== "undefined") {
    document.documentElement.setAttribute("data-theme", resolvedTheme);
    document.documentElement.setAttribute(
      "data-surface",
      vibrancyMode === "solid" ? "solid" : "glass"
    );
  }
}

export function buildNavigationUrl(
  rawInput: string,
  engine: SearchEngineId,
  customEngines: SearchEngineItem[] = []
): string {
  const input = rawInput.trim();
  if (!input) return "sequoia://start";
  if (input === "sequoia://start") return input;

  if (/^https?:\/\//i.test(input)) {
    return input;
  }

  // Check imported Brave custom search keywords (e.g. "yt lofi" or "!g rust")
  const spaceIdx = input.indexOf(" ");
  if (spaceIdx > 0) {
    const kw = input.slice(0, spaceIdx).trim().toLowerCase();
    const query = input.slice(spaceIdx + 1).trim();
    const matched = customEngines.find((e) => e.keyword.toLowerCase() === kw);
    if (matched && query) {
      return matched.urlTemplate.replace("{searchTerms}", encodeURIComponent(query));
    }
  }

  const looksLikeLocalOrIp =
    /^localhost(:\d+)?(\/.*)?$/i.test(input) ||
    /^\d{1,3}(\.\d{1,3}){3}(:\d+)?(\/.*)?$/.test(input);
  if (looksLikeLocalOrIp) {
    return `http://${input}`;
  }

  const hasDomainShape = !/\s/.test(input) && /^[^\s.]+\.[^\s]{2,}/.test(input);
  if (hasDomainShape) {
    return `https://${input}`;
  }

  const encoded = encodeURIComponent(input);
  switch (engine) {
    case "duckduckgo":
      return `https://duckduckgo.com/?q=${encoded}`;
    case "bing":
      return `https://www.bing.com/search?q=${encoded}`;
    case "ecosia":
      return `https://www.ecosia.org/search?q=${encoded}`;
    case "perplexity":
      return `https://www.perplexity.ai/search?q=${encoded}`;
    case "google":
    default:
      return `https://www.google.com/search?q=${encoded}`;
  }
}

export function extractDisplayHost(url: string): string {
  if (!url || url === "sequoia://start") return "";
  try {
    const parsed = new URL(url);
    return parsed.hostname.replace(/^www\./, "") || url;
  } catch {
    return url;
  }
}

export const useSettingsStore = create<SettingsState>((set, get) => ({
  theme: "system",
  resolvedTheme: resolveTheme("system"),
  vibrancyMode: "auto",
  tabLayout: "separate",
  searchEngine: "google",
  adblockEnabled: true,
  doNotTrack: true,
  adaptiveToolbarTint: true,
  startPageWallpaper: "sequoia-sunrise",
  customWallpaperUrl: null,
  showFavorites: true,
  showFrequentlyVisited: true,
  showPrivacyReport: true,
  showReadingList: true,
  loaded: false,

  loadSettings: async () => {
    try {
      const raw = await invoke<Record<string, string>>("get_all_settings");
      const theme = (raw.theme as ThemePreference) || "system";
      const vibrancyMode = (raw.vibrancyMode as VibrancyMode) || "auto";
      const resolved = resolveTheme(theme);

      set({
        theme,
        resolvedTheme: resolved,
        vibrancyMode,
        tabLayout: (raw.tabLayout as TabLayoutMode) || "separate",
        searchEngine: (raw.searchEngine as SearchEngineId) || "google",
        adblockEnabled: raw.adblockEnabled !== "false",
        doNotTrack: raw.doNotTrack !== "false",
        adaptiveToolbarTint: raw.adaptiveToolbarTint !== "false",
        startPageWallpaper:
          (raw.startPageWallpaper as WallpaperPresetId | "custom") || "sequoia-sunrise",
        customWallpaperUrl: raw.customWallpaperUrl || null,
        showFavorites: raw.showFavorites !== "false",
        showFrequentlyVisited: raw.showFrequentlyVisited !== "false",
        showPrivacyReport: raw.showPrivacyReport !== "false",
        showReadingList: raw.showReadingList !== "false",
        loaded: true,
      });

      applyNativeTheme(resolved === "dark", vibrancyMode);
      syncDocumentSurfaceAndTheme(resolved, vibrancyMode);
    } catch {
      const resolved = resolveTheme(get().theme);
      set({ resolvedTheme: resolved, loaded: true });
      syncDocumentSurfaceAndTheme(resolved, get().vibrancyMode);
    }

    if (typeof window !== "undefined" && window.matchMedia) {
      const media = window.matchMedia("(prefers-color-scheme: dark)");
      const onMediaChange = () => {
        const state = get();
        if (state.theme === "system") {
          const nextResolved: ResolvedTheme = media.matches ? "dark" : "light";
          set({ resolvedTheme: nextResolved });
          applyNativeTheme(nextResolved === "dark", state.vibrancyMode);
          syncDocumentSurfaceAndTheme(nextResolved, state.vibrancyMode);
        }
      };
      media.addEventListener("change", onMediaChange);
      return () => media.removeEventListener("change", onMediaChange);
    }

    return () => {};
  },

  updateSetting: async (key: string, value: string) => {
    const state = get();
    const patch: Partial<SettingsState> = {};

    switch (key) {
      case "theme": {
        const nextTheme = value as ThemePreference;
        const resolved = resolveTheme(nextTheme);
        patch.theme = nextTheme;
        patch.resolvedTheme = resolved;
        applyNativeTheme(resolved === "dark", state.vibrancyMode);
        syncDocumentSurfaceAndTheme(resolved, state.vibrancyMode);
        break;
      }
      case "vibrancyMode": {
        const nextMode = value as VibrancyMode;
        patch.vibrancyMode = nextMode;
        applyNativeTheme(state.resolvedTheme === "dark", nextMode);
        syncDocumentSurfaceAndTheme(state.resolvedTheme, nextMode);
        break;
      }
      case "tabLayout":
        patch.tabLayout = value as TabLayoutMode;
        break;
      case "searchEngine":
        patch.searchEngine = value as SearchEngineId;
        break;
      case "adblockEnabled":
        patch.adblockEnabled = value !== "false";
        break;
      case "doNotTrack":
        patch.doNotTrack = value !== "false";
        break;
      case "adaptiveToolbarTint":
        patch.adaptiveToolbarTint = value !== "false";
        break;
      case "startPageWallpaper":
        patch.startPageWallpaper = value as WallpaperPresetId | "custom";
        break;
      case "customWallpaperUrl":
        patch.customWallpaperUrl = value || null;
        break;
      case "showFavorites":
        patch.showFavorites = value !== "false";
        break;
      case "showFrequentlyVisited":
        patch.showFrequentlyVisited = value !== "false";
        break;
      case "showPrivacyReport":
        patch.showPrivacyReport = value !== "false";
        break;
      case "showReadingList":
        patch.showReadingList = value !== "false";
        break;
    }

    set(patch);
    await invoke("set_setting", { key, value }).catch(() => {});
  },
}));
