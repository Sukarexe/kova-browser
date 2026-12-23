import React from "react";

interface BrandSpec {
  match: (host: string) => boolean;
  bg: string;
  fg: string;
  svg: React.ReactNode;
}

const BRANDS: BrandSpec[] = [
  {
    match: (h) => h.endsWith("youtube.com") || h === "youtu.be",
    bg: "#ff0033",
    fg: "#ffffff",
    svg: (
      <svg viewBox="0 0 24 24" className="w-7 h-7" fill="currentColor">
        <path d="M21.6 7.2a2.7 2.7 0 0 0-1.9-1.9C18 4.8 12 4.8 12 4.8s-6 0-7.7.5A2.7 2.7 0 0 0 2.4 7.2 28.6 28.6 0 0 0 2 12a28.6 28.6 0 0 0 .4 4.8 2.7 2.7 0 0 0 1.9 1.9c1.7.5 7.7.5 7.7.5s6 0 7.7-.5a2.7 2.7 0 0 0 1.9-1.9A28.6 28.6 0 0 0 22 12a28.6 28.6 0 0 0-.4-4.8ZM10 15.2V8.8L15.4 12 10 15.2Z" />
      </svg>
    ),
  },
  {
    match: (h) => /^google\./.test(h) && !h.startsWith("mail."),
    bg: "#1f2937",
    fg: "#ffffff",
    svg: (
      <svg viewBox="0 0 24 24" className="w-6 h-6">
        <path fill="#4285F4" d="M21.6 12.23c0-.7-.06-1.4-.18-2.05H12v3.88h5.38a4.6 4.6 0 0 1-2 3.02v2.5h3.23c1.9-1.74 2.99-4.3 2.99-7.35Z" />
        <path fill="#34A853" d="M12 22c2.7 0 4.96-.9 6.62-2.42l-3.23-2.5c-.9.6-2.04.96-3.39.96-2.6 0-4.81-1.76-5.6-4.12H3.07v2.58A10 10 0 0 0 12 22Z" />
        <path fill="#FBBC05" d="M6.4 13.92a6 6 0 0 1 0-3.84V7.5H3.07a10 10 0 0 0 0 9l3.33-2.58Z" />
        <path fill="#EA4335" d="M12 5.96c1.47 0 2.79.5 3.83 1.5l2.87-2.87C16.95 2.98 14.7 2 12 2a10 10 0 0 0-8.93 5.5l3.33 2.58c.79-2.36 3-4.12 5.6-4.12Z" />
      </svg>
    ),
  },
  {
    match: (h) => h.endsWith("github.com"),
    bg: "#24292f",
    fg: "#ffffff",
    svg: (
      <svg viewBox="0 0 24 24" className="w-6 h-6" fill="currentColor">
        <path d="M12 2a10 10 0 0 0-3.16 19.49c.5.09.68-.22.68-.48v-1.7c-2.78.6-3.37-1.18-3.37-1.18-.45-1.16-1.11-1.47-1.11-1.47-.91-.62.07-.61.07-.61 1 .07 1.53 1.03 1.53 1.03.9 1.53 2.35 1.09 2.92.83.09-.65.35-1.09.63-1.34-2.22-.25-4.55-1.11-4.55-4.94 0-1.09.39-1.98 1.03-2.68-.1-.25-.45-1.27.1-2.64 0 0 .84-.27 2.75 1.02a9.5 9.5 0 0 1 5 0c1.91-1.29 2.75-1.02 2.75-1.02.55 1.37.2 2.39.1 2.64.64.7 1.03 1.59 1.03 2.68 0 3.84-2.34 4.68-4.57 4.93.36.31.68.92.68 1.85v2.75c0 .27.18.58.69.48A10 10 0 0 0 12 2Z" />
      </svg>
    ),
  },
  {
    match: (h) => h.endsWith("discord.com") || h.endsWith("discord.gg"),
    bg: "#5865F2",
    fg: "#ffffff",
    svg: (
      <svg viewBox="0 0 24 24" className="w-6 h-6" fill="currentColor">
        <path d="M20.32 4.37a19.8 19.8 0 0 0-4.9-1.52.07.07 0 0 0-.08.04 13.7 13.7 0 0 0-.6 1.24 18.2 18.2 0 0 0-5.48 0 12.6 12.6 0 0 0-.61-1.24.08.08 0 0 0-.08-.04c-1.7.29-3.34.81-4.9 1.52a.07.07 0 0 0-.03.03C.53 9.05-.32 13.58.1 18.06a.08.08 0 0 0 .03.05 19.9 19.9 0 0 0 6 3.03.08.08 0 0 0 .08-.03c.46-.63.87-1.3 1.22-2a.08.08 0 0 0-.04-.1 13 13 0 0 1-1.87-.9.08.08 0 0 1-.01-.12c.13-.1.25-.2.37-.3a.07.07 0 0 1 .08-.01c3.93 1.8 8.18 1.8 12.06 0a.07.07 0 0 1 .08.01c.12.1.24.2.37.3a.08.08 0 0 1 0 .12c-.6.35-1.22.65-1.88.9a.08.08 0 0 0-.04.1c.36.7.77 1.36 1.22 2a.08.08 0 0 0 .08.03 19.8 19.8 0 0 0 6-3.03.08.08 0 0 0 .04-.05c.5-5.18-.84-9.68-3.55-13.66a.06.06 0 0 0-.03-.03ZM8.02 15.33c-1.18 0-2.16-1.08-2.16-2.42 0-1.33.96-2.42 2.16-2.42 1.21 0 2.18 1.1 2.16 2.42 0 1.34-.96 2.42-2.16 2.42Zm7.97 0c-1.18 0-2.16-1.08-2.16-2.42 0-1.33.96-2.42 2.16-2.42 1.21 0 2.18 1.1 2.16 2.42 0 1.34-.95 2.42-2.16 2.42Z" />
      </svg>
    ),
  },
  {
    match: (h) => h.endsWith("chatgpt.com") || h.endsWith("openai.com"),
    bg: "#10a37f",
    fg: "#ffffff",
    svg: (
      <svg viewBox="0 0 24 24" className="w-6 h-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 3a4.5 4.5 0 0 0-3.9 6.75L12 12l3.9-2.25A4.5 4.5 0 0 0 12 3Z" />
        <path d="M19.8 7.5a4.5 4.5 0 0 0-6.15-1.65L12 12l3.9 2.25A4.5 4.5 0 0 0 19.8 7.5Z" />
        <path d="M19.8 16.5a4.5 4.5 0 0 0-2.25-6.15L12 12l3.9 2.25a4.5 4.5 0 0 0 3.9 2.25Z" />
        <path d="M12 21a4.5 4.5 0 0 0 3.9-6.75L12 12l-3.9 2.25A4.5 4.5 0 0 0 12 21Z" />
        <path d="M4.2 16.5a4.5 4.5 0 0 0 6.15 1.65L12 12l-3.9-2.25A4.5 4.5 0 0 0 4.2 16.5Z" />
      </svg>
    ),
  },
  {
    match: (h) => h === "gemini.google.com",
    bg: "#1d2a44",
    fg: "#60a5fa",
    svg: (
      <svg viewBox="0 0 24 24" className="w-6 h-6" fill="currentColor">
        <path d="M12 2c.6 5.2 4.8 9.4 10 10-5.2.6-9.4 4.8-10 10-.6-5.2-4.8-9.4-10-10 5.2-.6 9.4-4.8 10-10Z" />
      </svg>
    ),
  },
  {
    match: (h) => h === "x.com" || h.endsWith("twitter.com"),
    bg: "#0a0a0c",
    fg: "#ffffff",
    svg: (
      <svg viewBox="0 0 24 24" className="w-5 h-5" fill="currentColor">
        <path d="M18.24 2.25h3.31l-7.23 8.26 8.5 11.24H16.17l-5.21-6.82-5.97 6.82H1.68l7.73-8.84L1.25 2.25H8.08l4.71 6.23 5.45-6.23Zm-1.16 17.52h1.83L7.08 4.13H5.12l11.96 15.64Z" />
      </svg>
    ),
  },
  {
    match: (h) => h.endsWith("reddit.com"),
    bg: "#ff4500",
    fg: "#ffffff",
    svg: (
      <svg viewBox="0 0 24 24" className="w-6 h-6" fill="currentColor">
        <circle cx="9.2" cy="13.5" r="1.25" fill="#fff" />
        <path d="M22 11.8a2.2 2.2 0 0 0-3.7-1.6 10.6 10.6 0 0 0-5.6-1.7l1-4.6 3.2.7a1.6 1.6 0 1 0 .2-1.1l-3.6-.8a.6.6 0 0 0-.7.5l-1.1 5.3a10.6 10.6 0 0 0-5.7 1.7 2.2 2.2 0 1 0-2.5 3.6 4.4 4.4 0 0 0 0 .6c0 3.2 3.8 5.8 8.5 5.8s8.5-2.6 8.5-5.8a4 4 0 0 0 0-.6A2.2 2.2 0 0 0 22 11.8ZM8 13.5a1.3 1.3 0 1 1 2.6 0 1.3 1.3 0 0 1-2.6 0Zm7.3 3.4a4.7 4.7 0 0 1-6.6 0 .5.5 0 0 1 .7-.7 3.7 3.7 0 0 0 5.2 0 .5.5 0 0 1 .7.7Zm-.6-2.1a1.3 1.3 0 1 1 0-2.6 1.3 1.3 0 0 1 0 2.6Z" />
      </svg>
    ),
  },
  {
    match: (h) => h.endsWith("twitch.tv"),
    bg: "#9146FF",
    fg: "#ffffff",
    svg: (
      <svg viewBox="0 0 24 24" className="w-6 h-6" fill="currentColor">
        <path d="M4.2 2 2 5.4V19h5v3h3l3-3h4l5-5V2H4.2Zm15.8 11-3 3h-5l-3 3v-3H5V4h15v9Zm-4-6h-2v5h2V7Zm-5 0H9v5h2V7Z" />
      </svg>
    ),
  },
  {
    match: (h) => h.endsWith("kick.com"),
    bg: "#0b140d",
    fg: "#53FC18",
    svg: (
      <svg viewBox="0 0 24 24" className="w-5 h-5" fill="currentColor">
        <path d="M4 3h5v6h2V6h2V3h7v6h-2v2h-2v2h2v2h2v6h-7v-3h-2v-3H9v6H4V3Z" />
      </svg>
    ),
  },
  {
    match: (h) => h.endsWith("tiktok.com"),
    bg: "#0a0a0d",
    fg: "#ffffff",
    svg: (
      <svg viewBox="0 0 24 24" className="w-6 h-6" fill="currentColor">
        <path d="M16.6 5.82A4.28 4.28 0 0 1 15.54 3h-3.09v12.4a2.59 2.59 0 1 1-1.82-2.47V9.8a5.69 5.69 0 1 0 4.91 5.63V8.73a7.37 7.37 0 0 0 4.3 1.38V7.02a4.3 4.3 0 0 1-3.24-1.2Z" />
      </svg>
    ),
  },
  {
    match: (h) => h.endsWith("instagram.com"),
    bg: "#E1306C",
    fg: "#ffffff",
    svg: (
      <svg viewBox="0 0 24 24" className="w-6 h-6" fill="none" stroke="currentColor" strokeWidth="2">
        <rect x="3" y="3" width="18" height="18" rx="5" />
        <circle cx="12" cy="12" r="4" />
        <circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none" />
      </svg>
    ),
  },
  {
    match: (h) => h.endsWith("whatsapp.com"),
    bg: "#25D366",
    fg: "#072010",
    svg: (
      <svg viewBox="0 0 24 24" className="w-6 h-6" fill="currentColor">
        <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm5.2 14c-.2.6-1.3 1.2-1.8 1.2s-1.2.2-3.8-.9c-3.1-1.3-5.1-4.5-5.3-4.7-.2-.2-1.3-1.7-1.3-3.2 0-1.6.8-2.3 1.1-2.6.3-.3.6-.4.8-.4h.6c.2 0 .5-.1.7.5l.9 2.3c.1.2.1.4 0 .6l-.5.6c-.2.2-.3.4-.1.7.2.4.9 1.5 2 2.4 1.3 1.2 2.5 1.5 2.8 1.7.3.1.5.1.7-.1l.8-.9c.2-.3.4-.2.7-.1l2.2 1c.3.1.5.2.6.4.1.2.1.9-.1 1.5Z" />
      </svg>
    ),
  },
  {
    match: (h) => h.endsWith("netflix.com"),
    bg: "#141414",
    fg: "#E50914",
    svg: (
      <svg viewBox="0 0 24 24" className="w-6 h-6" fill="currentColor">
        <path d="M6 3h3.5l5 12.2V3H18v18h-3.5l-5-12.2V21H6V3Z" />
      </svg>
    ),
  },
  {
    match: (h) => h.endsWith("spotify.com"),
    bg: "#1DB954",
    fg: "#071f0e",
    svg: (
      <svg viewBox="0 0 24 24" className="w-6 h-6" fill="currentColor">
        <path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm4.58 14.42a.75.75 0 0 1-1.03.25c-2.82-1.72-6.37-2.11-10.55-1.16a.75.75 0 1 1-.33-1.46c4.57-1.04 8.5-.6 11.66 1.34a.75.75 0 0 1 .25 1.03Zm1.22-2.72a.94.94 0 0 1-1.29.3c-3.23-1.99-8.15-2.56-11.97-1.4a.94.94 0 0 1-.54-1.8c4.36-1.32 9.79-.68 13.5 1.6a.94.94 0 0 1 .3 1.3Zm.1-2.83C14.03 8.57 7.64 8.36 3.94 9.48a1.12 1.12 0 1 1-.65-2.15c4.25-1.29 11.31-1.04 15.76 1.6a1.13 1.13 0 0 1-1.15 1.94Z" />
      </svg>
    ),
  },
  {
    match: (h) => h.endsWith("steampowered.com") || h.endsWith("steamcommunity.com"),
    bg: "#171a21",
    fg: "#66c0f4",
    svg: (
      <svg viewBox="0 0 24 24" className="w-6 h-6" fill="currentColor">
        <path d="M12 2a10 10 0 0 0-9.95 9.04l5.36 2.22a2.84 2.84 0 0 1 1.61-.5l2.38-3.45a3.79 3.79 0 1 1 3.79 3.79h-.09l-3.4 2.42a2.85 2.85 0 0 1-5.64.57L2.24 14.5A10 10 0 1 0 12 2Zm3.19 4.5a2.52 2.52 0 1 0 0 5.04 2.52 2.52 0 0 0 0-5.04Z" />
      </svg>
    ),
  },
  {
    match: (h) => h.endsWith("roblox.com"),
    bg: "#1c1f24",
    fg: "#ffffff",
    svg: (
      <svg viewBox="0 0 24 24" className="w-6 h-6" fill="currentColor">
        <path d="M6.4 2.5 21.5 6.4 17.6 21.5 2.5 17.6 6.4 2.5Zm4.1 8.1-1.2 4.1 4.1 1.2 1.2-4.1-4.1-1.2Z" />
      </svg>
    ),
  },
  {
    match: (h) => h.endsWith("wikipedia.org"),
    bg: "#f3f4f6",
    fg: "#111318",
    svg: <span className="font-serif text-[22px] font-bold leading-none">W</span>,
  },
  {
    match: (h) => h.endsWith("linkedin.com"),
    bg: "#0A66C2",
    fg: "#ffffff",
    svg: <span className="text-[19px] font-bold leading-none tracking-tight">in</span>,
  },
  {
    match: (h) => h.endsWith("amazon.com") || h.endsWith("amazon.sa") || h.endsWith("amazon.ae"),
    bg: "#232f3e",
    fg: "#ff9900",
    svg: <span className="text-[22px] font-bold leading-none">a</span>,
  },
  {
    match: (h) => h.endsWith("facebook.com"),
    bg: "#1877F2",
    fg: "#ffffff",
    svg: <span className="text-[22px] font-bold leading-none">f</span>,
  },
  {
    match: (h) => h.endsWith("notion.so"),
    bg: "#f4f4f5",
    fg: "#111318",
    svg: <span className="font-serif text-[21px] font-bold leading-none">N</span>,
  },
  {
    match: (h) => h.endsWith("figma.com"),
    bg: "#1e1e1e",
    fg: "#ffffff",
    svg: (
      <svg viewBox="0 0 24 24" className="w-6 h-6">
        <path fill="#F24E1E" d="M8.5 3H12v6H8.5a3 3 0 0 1 0-6Z" />
        <path fill="#FF7262" d="M12 3h3.5a3 3 0 0 1 0 6H12V3Z" />
        <path fill="#A259FF" d="M8.5 9H12v6H8.5a3 3 0 0 1 0-6Z" />
        <path fill="#1ABCFE" d="M15.5 9a3 3 0 1 1 0 6 3 3 0 0 1 0-6Z" />
        <path fill="#0ACF83" d="M8.5 15H12v3a3 3 0 1 1-3.5-3Z" />
      </svg>
    ),
  },
  {
    match: (h) => h.endsWith("stackoverflow.com"),
    bg: "#f48024",
    fg: "#ffffff",
    svg: (
      <svg viewBox="0 0 24 24" className="w-5 h-5" fill="currentColor">
        <path d="M18.5 20v-5h1.5v6.5h-15V15h1.5v5h12ZM7.5 18h9v-1.6h-9V18Zm.2-3.4 8.8 1.8.3-1.6-8.8-1.8-.3 1.6Zm1.1-3.6 8.1 3.8.7-1.4-8.1-3.8-.7 1.4Zm2.2-3.4 6.9 5.7 1-1.2-6.9-5.7-1 1.2Zm4.4-3.6-1.3 1 5.3 7.2 1.3-1L15.4 4Z" />
      </svg>
    ),
  },
  {
    match: (h) => h === "mail.google.com",
    bg: "#ffffff",
    fg: "#ea4335",
    svg: (
      <svg viewBox="0 0 24 24" className="w-7 h-7" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinejoin="round">
        <rect x="3" y="5" width="18" height="14" rx="2" />
        <path d="m3 7 9 6 9-6" />
      </svg>
    ),
  },
  {
    match: (h) => h.endsWith("apple.com") || h.endsWith("icloud.com"),
    bg: "#16171b",
    fg: "#f5f5f7",
    svg: (
      <svg viewBox="0 0 24 24" className="w-7 h-7" fill="currentColor">
        <path d="M16.36 12.64c-.02-2.1 1.72-3.11 1.8-3.16-.98-1.43-2.5-1.63-3.04-1.65-1.29-.13-2.53.76-3.19.76-.66 0-1.68-.74-2.76-.72-1.42.02-2.73.83-3.46 2.1-1.48 2.57-.38 6.38 1.06 8.46.7 1.02 1.54 2.17 2.64 2.13 1.06-.04 1.46-.68 2.74-.68 1.28 0 1.64.68 2.76.66 1.14-.02 1.86-1.04 2.56-2.06.8-1.18 1.13-2.32 1.15-2.38-.03-.01-2.24-.86-2.26-3.46ZM14.27 6.45c.58-.71.98-1.69.87-2.67-.84.03-1.87.56-2.47 1.27-.54.63-1.02 1.63-.89 2.59.94.07 1.9-.48 2.49-1.19Z" />
      </svg>
    ),
  },
  {
    match: (h) => h.endsWith("microsoft.com") || h.endsWith("live.com") || h.endsWith("outlook.com"),
    bg: "#1f2430",
    fg: "#ffffff",
    svg: (
      <svg viewBox="0 0 24 24" className="w-6 h-6">
        <rect x="3" y="3" width="8.5" height="8.5" fill="#F25022" />
        <rect x="12.5" y="3" width="8.5" height="8.5" fill="#7FBA00" />
        <rect x="3" y="12.5" width="8.5" height="8.5" fill="#00A4EF" />
        <rect x="12.5" y="12.5" width="8.5" height="8.5" fill="#FFB900" />
      </svg>
    ),
  },
  {
    match: (h) => h.endsWith("telegram.org") || h === "t.me",
    bg: "#26A5E4",
    fg: "#ffffff",
    svg: (
      <svg viewBox="0 0 24 24" className="w-7 h-7" fill="currentColor">
        <path d="M21.5 4.2 3.1 11.3c-1.2.5-1.2 1.2-.2 1.5l4.7 1.5 1.8 5.4c.2.6.1.8.8.8.5 0 .8-.2 1.1-.5l2.3-2.2 4.7 3.5c.9.5 1.5.2 1.7-.8l3.1-14.6c.3-1.3-.5-1.9-1.6-1.7ZM8.6 13.7l9.7-6.1c.5-.3.9-.1.5.2l-8.1 7.3-.3 3.2-1.8-4.6Z" />
      </svg>
    ),
  },
  {
    match: (h) => h.endsWith("paypal.com"),
    bg: "#003087",
    fg: "#009cde",
    svg: <span className="text-[24px] font-bold italic leading-none">P</span>,
  },
  {
    match: (h) => h.endsWith("pinterest.com"),
    bg: "#E60023",
    fg: "#ffffff",
    svg: <span className="text-[24px] font-bold leading-none">P</span>,
  },
];

export function extractCleanHost(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return "";
  }
}

export function getBuiltInBrand(url: string): BrandSpec | null {
  const host = extractCleanHost(url);
  if (!host) return null;
  return BRANDS.find((b) => b.match(host)) ?? null;
}

export function cleanSiteTitle(title: string, url: string): string {
  const t = (title || "").trim();
  const host = extractCleanHost(url);
  const fallbackName = (() => {
    const base = host.split(".")[0] || "Site";
    return base.charAt(0).toUpperCase() + base.slice(1);
  })();
  if (!t || t === url || /^https?:\/\//i.test(t) || t.startsWith("...") || t.startsWith("…")) {
    return fallbackName;
  }
  const short = t.split(/\s+[-|—·:]\s+/)[0].trim();
  if (short.length < 2 || short.startsWith("...") || short.startsWith("…")) {
    return fallbackName;
  }
  if (short.length <= 24) return short;
  return short.slice(0, 22).trim();
}

export const SiteIcon: React.FC<{
  url: string;
  title: string;
  cachedFavicon?: string | null;
  size?: "tile" | "sm";
}> = ({ url, title, cachedFavicon, size = "tile" }) => {
  const brand = getBuiltInBrand(url);
  if (brand) {
    return (
      <span
        style={{ backgroundColor: brand.bg, color: brand.fg }}
        className={
          size === "sm"
            ? "w-4 h-4 rounded-[4px] inline-flex items-center justify-center shrink-0 overflow-hidden [&>svg]:w-3 [&>svg]:h-3 [&>span]:text-[10px]"
            : "w-full h-full rounded-[19px] inline-flex items-center justify-center [&>svg]:w-9 [&>svg]:h-9 [&>span]:text-[28px]"
        }
      >
        {brand.svg}
      </span>
    );
  }
  if (cachedFavicon) {
    return (
      <img
        src={cachedFavicon}
        alt=""
        className={
          size === "sm"
            ? "w-4 h-4 rounded-[4px] object-contain shrink-0"
            : "w-11 h-11 rounded-xl object-contain"
        }
      />
    );
  }
  const initial = (cleanSiteTitle(title, url)[0] || "K").toUpperCase();
  return (
    <span
      className={
        size === "sm"
          ? "w-4 h-4 rounded-[4px] bg-[var(--accent-soft)] text-[var(--accent)] text-[10px] font-semibold inline-flex items-center justify-center shrink-0"
          : "text-[26px] font-semibold text-[var(--text-primary)]"
      }
    >
      {initial}
    </span>
  );
};
