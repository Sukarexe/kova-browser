import type { SearchEngineId } from "../types/kova";

export interface SearchEngineDef {
  id: SearchEngineId;
  label: string;
  subtitle?: string;
  shortLabel: string;
  placeholder: string;
  buildUrl: (query: string) => string;
  // Backward-compatible aliases for existing components
  name: string;
  short: string;
  template: string;
}

export interface ParsedKovaSearch {
  isGoogleSearch: boolean;
  query: string;
  rawUrl: string;
}

const GOOGLE_HOST_RE = /^(www\.)?google\.(com|co\.[a-z]{2}|com\.[a-z]{2}|[a-z]{2,3})$/i;

const KNOWN_TLDS = new Set([
  "com", "net", "org", "io", "to", "dev", "app", "gg", "me", "kw", "sa", "ae",
  "uk", "ai", "co", "tv", "xyz", "ru", "de", "fr", "info", "edu", "gov", "biz",
  "cc", "sh", "cloud", "tech", "online", "site", "store", "pro", "live", "news",
  "wiki", "so", "fm", "ly", "im", "nl", "es", "it", "ca", "au", "jp", "kr", "in",
  "br", "mx", "pl", "tr", "eg", "qa", "bh", "om", "jo", "lb", "rs", "ch", "se",
  "no", "fi", "dk", "be", "at", "pt", "cz", "hu", "ro", "gr", "ua", "id", "my",
  "sg", "ph", "vn", "th", "nz", "za", "us", "eu", "page", "design", "studio",
]);

export const SEARCH_ENGINES: Record<SearchEngineId, SearchEngineDef> = {
  google: {
    id: "google",
    label: "Kova Search",
    subtitle: "via Google",
    shortLabel: "Kova",
    name: "Kova Search",
    short: "Kova",
    template: "https://www.google.com/search?q=",
    placeholder: "Search with Kova or enter a URL…",
    buildUrl: (q) => `https://www.google.com/search?q=${encodeURIComponent(q)}`,
  },
  youtube: {
    id: "youtube",
    label: "YouTube",
    shortLabel: "YT",
    name: "YouTube",
    short: "YT",
    template: "https://www.youtube.com/results?search_query=",
    placeholder: "Search YouTube videos or enter URL…",
    buildUrl: (q) => `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`,
  },
  github: {
    id: "github",
    label: "GitHub",
    shortLabel: "GH",
    name: "GitHub",
    short: "GH",
    template: "https://github.com/search?q=",
    placeholder: "Search GitHub repositories or enter URL…",
    buildUrl: (q) => `https://github.com/search?q=${encodeURIComponent(q)}`,
  },
  duckduckgo: {
    id: "duckduckgo",
    label: "DuckDuckGo",
    shortLabel: "DDG",
    name: "DuckDuckGo",
    short: "DDG",
    template: "https://duckduckgo.com/?q=",
    placeholder: "Search privately with DuckDuckGo…",
    buildUrl: (q) => `https://duckduckgo.com/?q=${encodeURIComponent(q)}`,
  },
};

export function resolveInputToUrl(
  raw: string,
  engineId: SearchEngineId = "google"
): string | null {
  const input = raw.trim();
  if (!input) return null;
  if (input === "kova://start" || input === "about:home") return "kova://start";
  if (/^(https?|file|kova|edge):\/\//i.test(input) || /^about:/i.test(input)) {
    return input;
  }
  if (
    /^localhost(:\d{1,5})?([/?#].*)?$/i.test(input) ||
    /^\d{1,3}(\.\d{1,3}){3}(:\d{1,5})?([/?#].*)?$/.test(input)
  ) {
    return `http://${input}`;
  }

  // Anything containing whitespace is always a search query (e.g. "node.js tutorial")
  if (!/\s/.test(input)) {
    const hostPart = input.split(/[/?#]/, 1)[0].split(":", 1)[0];
    const dotIdx = hostPart.lastIndexOf(".");
    if (dotIdx > 0 && dotIdx < hostPart.length - 1) {
      const tld = hostPart.slice(dotIdx + 1).toLowerCase();
      if (
        /^[a-z]{2,16}$/.test(tld) &&
        KNOWN_TLDS.has(tld) &&
        /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,16}(?::\d{1,5})?(?:[/?#].*)?$/i.test(
          input
        )
      ) {
        return `https://${input}`;
      }
    }
  }

  const engine = SEARCH_ENGINES[engineId] ?? SEARCH_ENGINES.google;
  return engine.buildUrl(input);
}

export function parseKovaSearchQuery(rawUrl: string): ParsedKovaSearch | null {
  if (!rawUrl || (!rawUrl.startsWith("http://") && !rawUrl.startsWith("https://"))) {
    return null;
  }
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return null;
  }
  if (!GOOGLE_HOST_RE.test(parsed.hostname)) return null;
  const p = parsed.pathname || "/";
  if (p.startsWith("/sorry")) return null;
  if (!(p === "/search" || p.startsWith("/search/"))) return null;
  const q = parsed.searchParams.get("q")?.trim() ?? "";
  if (!q) return null;
  return {
    isGoogleSearch: true,
    query: q,
    rawUrl,
  };
}
