# Changelog

## v2.1.1 — OAuth Popups, Native Paste & Ask Gemini, Downloads Fix, Universal 128×128 Icon Upscaler, YouTube Fullscreen Fix & Bigger UI

### Critical Fixes
- **Google/OAuth Sign-In Popups:** Updated `add_NewWindowRequested` to preserve `window.opener` / `postMessage` for Google GSI (`/gsi/transform`, `/gsi/select`), OAuth2, Microsoft, Apple, Discord, GitHub, and sized popup windows (fixes TikTok "Continue with Google" blank tabs) while continuing to filter ad pop-unders via Kova Shield.
- **Working Right-Click Paste / Cut / Copy / Select All:** Added native Win32 Unicode clipboard IPC + `document_start` editable element/selection tracker (`KOVA_EDIT_TRACKER_JS`) + `MoveFocus` restoration with native prototype value setters so right-click `Paste` (`لصق`) works reliably in React, YouTube, Discord, and TikTok fields.
- **Smart "Ask Gemini about this page":** Copies page/selection prompt to clipboard and injects a one-time composer auto-fill into the newly opened Gemini tab (plus URL-encoded context for ChatGPT).
- **Downloads Cancel & Open Fix:** Cleans up stale `in_progress` rows on boot, cancels live or orphaned downloads immediately (deleting partial `.crdownload` files), adds per-item Remove (`×`) + Clear list buttons, persists canonical `ResultFilePath()` on completion (stripping `\\?\`), and validates file existence before `ShellExecuteW` (eliminating raw `wcode 0x2` errors).
- **YouTube & HTML5 Fullscreen Bounds Fix:** Uses exact physical `GetClientRect` bounds (`top: 0, left: 0`) with maximized-state restoration, 120ms transition re-sync, and `MoveFocus` so YouTube's bottom-right Exit Fullscreen button always stays visible and clickable (no `Esc` required).

### Universal Icon Upscaler, Bigger Start Page & Browser Essentials
- **Real `Lanczos3` Universal Icon Upscaler:** Added `image = 0.25` in Rust (`favicon_cache.rs`, cache `v2`) to decode PNG/ICO/JPEG/WebP (picking the largest ICO frame), upscale to crisp `128×128` PNG with subtle sharpening, and filter out junk URLs (`127.0.0.1`, `localhost`, OAuth callbacks).
- **Real Search Engines Only:** Kept `Kova Search`, `DuckDuckGo`, `Bing`, and `Brave Search` (removed YouTube/GitHub and auto-migrated stored prefs to `Kova Search`).
- **Bigger Commanding Start Page & Full Arabic/English Polish:** Enlarged brand lockup (`42px`), search bar (`60px`), and shortcut tiles (`76×76` with `44×44` icons), added a Start Page **Customize** popover (4 backdrops + custom local image + clock/shortcut toggles), localized `Start Page` (`صفحة البداية`), date readout, Omnibox, Find Bar, Downloads, and tab context menus, and pinned Windows caption buttons to top-right.
- **Everyday Browser Essentials:** Added middle-click tab close, **Reopen Closed Tab (`Ctrl+Shift+T`)** + **Close Other Tabs** menu items, Sky Blue **Find in Page (`Ctrl+F`)**, and live-synced **Page Zoom (`Ctrl + +` / `-` / `0` / `Ctrl + MouseWheel`)** with a clickable Omnibox zoom pill.

## v2.1.0 — Stealth YouTube Ad-Blocker, Multi-Browser Importer, Brave Context Menu & Beginner-Friendly UI

### Stealth YouTube & Web Ad-Blocker
- Replaced hard `403`/aborted errors on YouTube ad-detection bait endpoints with clean **`200 OK`** surrogate responses (`application/javascript`, `application/json`, and 1×1 transparent GIF with CORS headers) inside `add_WebResourceRequested`.
- Added strict allowlist protection for `/youtubei/v1/player`, `/youtubei/v1/next`, `/s/player/`, `/embed/`, `googlevideo.com/videoplayback`, `jnn-pa.googleapis.com`, `i.ytimg.com`, `yt3.ggpht.com`, `accounts.google.com`, `www.gstatic.com`, and `ssl.gstatic.com`.
- Upgraded `youtube_fast.js` with pre-player property traps and anti-enforcement modal defusing while removing rapid `video.currentTime` seeking loops.
- Added updatable community filter list caching (`%LOCALAPPDATA%\Kova\shield\filters.txt`) with silent weekly refresh and an **Update Ad-Block Filters** button in Settings.

### First-Run Welcome Wizard & Safe Multi-Browser Importer
- Added a skippable 3-step Welcome Wizard (Language -> Import Bookmarks & History -> Accent Finish & Default Browser) shown only on first run and re-openable anytime from **Settings -> Import Data**.
- Added a read-only Chrome, Edge, Brave, and Firefox importer (`importer.rs`) that safely copies **Bookmarks & History only** (never reading passwords, cookies, or DPAPI keys).

### Crisp Start Page Icons, Bookmarks Bar & Right-Click Menu
- Upgraded the favicon cache to prefer high-resolution icons (`sz=128` / `apple-touch-icon`), added 25 built-in brand SVGs, removed muted desaturation filters, and blended user bookmarks with top visited sites.
- Added a toggleable **Bookmarks Bar** (`Ctrl+Shift+B`).
- Added a native Brave-style right-click context menu (`ICoreWebView2_11::add_ContextMenuRequested`) with obsidian + Sky Blue (`#38BDF8`) styling, QR code generation (100% local), Translate, ChatGPT/Gemini web links, Save As, View Source, and Inspect.

### Beginner-Friendly Bilingual UI & Cleanup
- Completely removed Jarvis voice/AI panels, overlays, shortcuts, and legacy DPAPI migrator code.
- Added full English (LTR) and Arabic (RTL) localization across navigation chrome, menus, dialogs, and Settings while keeping plain beginner-friendly labels.
- Preserved Sky Blue (`#38BDF8`) accent, fast `--disable-quic` search, declarative overlay visibility, Downloads pipeline, and Windows PE/AV hygiene (`strip = "none"`).

## v2.0.6 — Sky Blue (#38BDF8), Search Speed Fixes & Faster Builds

### Sky Blue Default Accent & One-Time Migration
- Switched the default accent palette everywhere across the desktop app, injected Kova Search skin, selection pill/error card, and `docs/` landing page from orange to **Sky Blue** (`#38BDF8` / hover `#5CC8FF` / ink `#08131A`), keeping optional `Titanium` and `Sage` finishes.
- Added a one-time migration (`kova_accent_migrated_v206`) in both SQLite (`state.rs`) and `localStorage` (`main.tsx`) so existing installs seamlessly switch to `"sky"` while preserving future user finish choices.

### Search Responsiveness & Paint Speed
- Removed expensive `:has(...)` selectors and sticky `backdrop-filter: blur(...)` rules from `kova_search_skin.js` and shortened its `MutationObserver` lifetime so Google Search paints immediately.
- Scoped YouTube-specific `:has(...)` cosmetic rules in `webview_manager.rs` strictly to `youtube.com`, fast-allowed `*.gstatic.com` in `kova_shield.rs`, and deferred replacement pre-warmed WebView2 spawning to `2500ms`.
- Added `[Kova][Perf]` navigation timing logs (`t0->t1`, `t2->t3`, `t2->t4`, `t2->t5`) and switched WebView2 startup flags based on live QUIC testing.

### Build Speed
- Tuned `[profile.release]` to `lto = "thin"` and `codegen-units = 16` while preserving `strip = "none"` and default `panic = "unwind"` for Windows PE/AV hygiene.
- Updated GitHub Actions `swatinem/rust-cache@v2` workspace configuration to `src-tauri -> target`.

## v2.0.5 — Kova Search Skin, YouTube Fast-Start, O(1) Shield, Tab Sleep & Machined Obsidian UI

### Speed Layer & Faster YouTube Startup ($0 Local Only)
- Standardized persistent WebView2 cache directory (`%LOCALAPPDATA%\Kova\WebView2`), `#101114` `DefaultBackgroundColor` on child controllers, 1-slot pre-warmed tab pool, and 500 ms throttled Shield telemetry emissions.
- Hardened `Kova Shield` (`kova_shield.rs`) with scheme guards (`http`/`https` only), expanded critical Google/font/YouTube media allowlists, expanded direct download extensions, and protection for YouTube player/videoplayback streams.
- Added `src-tauri/src/scripts/youtube_fast.js`: hardware-friendly AV1->VP9/H.264 codec priority shim, hover-preview & ambient-mode suppression CSS, safe `#movie_player` residual ad skip handler with full mute/rate restoration, early preconnects, and conservative debounced watch-URL document prefetching (live-configurable in Settings).
- Upgraded idle tab hibernation to native `ICoreWebView2_3::TrySuspend` / `Resume()` with `ICoreWebView2_8::IsDocumentPlayingAudio` checks and `suspend_in_flight` race guards.
- Added persistent local disk favicon cache (`favicon_cache.rs` + SQLite `favicon_cache` table, 14-day TTL, 256 KB cap, magic-byte validation) and `React.lazy` code splitting for heavy UI overlays.

### In-Place "Kova Search" Over Real Google
- Added `src-tauri/src/scripts/kova_search_skin.js` skinning real `google.*/search` pages (including country TLDs like `google.com.kw`) in warm obsidian + active hardware finish swatch with logical RTL/LTR CSS, semantic result cards, branded `Kova Search · via Google` header swap, CAPTCHA auto-bailout, and live `Kova | Classic` toggle chip persisted via origin-validated `WebMessageReceived`.
- Added pure, unit-tested `src/utils/searchUrl.ts` (`resolveInputToUrl`, `parseKovaSearchQuery`) powering the dual-state Smart Omnibox (`[● Kova Search] <query>` pill unfocused, editable decoded query + raw `URL` toggle focused).

### Signature "Machined Obsidian + Signal Ember" UI
- Rebuilt tokens (`src/styles/tokens.css`), static dot-grid + overhead diffuser + toggleable micro-grain Start Page surface, live minute-aligned `ClockReadout`, bespoke geometric `K` mark, `78px` seamless bridged tab/toolbar chrome with `scaleX` loading rail and circular SVG download ring, color-bloom favorites tiles, and live Hardware Finish swatches (`Signal Ember`, `Titanium`, `Alpine Sage`).

## v2.0.4 — Universal Search/Enter Fix, AV Hygiene & Flagship UI Polish

### Universal Search & Navigation Fixes
- Fixed fresh-install empty-tab state where `db.rs` seeded 0 tabs and `activeTabId` started as `null`, causing `StartPage` and `Omnibox` submissions to return silently on new PCs. `AppState::new()`, `bootstrap()`, and `closeTab()` now guarantee a live `Start Page` tab always exists, and `navigateActive` creates a tab automatically if none is active.
- Hardened `StartPage` and `Omnibox` with `<form onSubmit>`, `Enter` / `NumpadEnter` key handling, blur-race suppression, clickable `↵` submit buttons, and visible error logging/toasts instead of silent `.catch(() => {})`.
- Replaced `buildNavigationUrl` with `resolveInputToUrl` supporting direct URLs, IPv4/`localhost`, English queries, and Arabic/Unicode queries across all search engines.
- Hardened `spawn_or_claim_tab_webview` to recreate stale WebView2 handles if `navigate` fails and force `SetIsVisible(true)` + `NotifyParentWindowPositionChanged()` immediately after initial navigation.

### Versioning & VirusTotal False-Positive Reduction
- Bumped version to `2.0.4` across `package.json`, `src-tauri/tauri.conf.json`, and `src-tauri/Cargo.toml`, and added explicit Actions log verification in `.github/workflows/release.yml`.
- Populated complete Windows publisher/copyright/description/category metadata and `downloadBootstrapper` WebView2 mode in `src-tauri/tauri.conf.json`.
- Updated `[profile.release]` in `src-tauri/Cargo.toml` to `lto = "thin"`, `strip = "none"`, and default unwind tables to reduce unsigned AV heuristic false positives.

### Flagship UI Polish
- Elevated palette (`#0d0e11` canvas, `#14151a` chrome, `#191b22` elevated surfaces), `38px` tab bar with active top hairline highlight and visible close button, `16px` monochrome toolbar icons, Start Page search-engine dropdown pill with clickable `↵` button, `56×56` borderless favorites tiles, and translucent `#14151a/95` popovers.

## v2.0.3 — Black-Screen Fix, Auto-Versioning & Handcrafted UI

### Stability & WebView2 Rendering
- Replaced manual reference-counted overlay push/pop guards with a single declarative `set_overlay_visible(bool)` IPC state synchronized from active React overlays and cleared on navigation/tab activation.
- Fixed WebView2 black-screen failures when activating pre-warmed tabs or dismissing overlays by ensuring `webview.show()` accompanies `CoreWebView2Controller::SetIsVisible(true)`, triggering `NotifyParentWindowPositionChanged()` + Win32 `InvalidateRect`/`RedrawWindow` repaints, ignoring minimized `0x0` resize events, and clamping fallback bounds to non-zero window dimensions.
- Removed generic cosmetic CSS selectors from `kova-shield-css` so legitimate site containers never get hidden accidentally.

### Versioning & Release Automation
- Fetched and rendered dynamic exact app version via Tauri `getVersion()` across Start Page and Settings (`v2.0.3`).
- Added automatic Git tag version sync in `.github/workflows/release.yml` so tagged releases automatically update `package.json`, `src-tauri/tauri.conf.json`, and `src-tauri/Cargo.toml` before bundling installers.

### UI Craft
- Redesigned Chrome, Start Page, Omnibox, Tab Strip, and popovers with a restrained warm graphite palette (`#0e0f12` / `#16171b`), monochrome neutral focus rings, compact search engine switcher pill, clean single-layer Favorites tiles, and subtle footer telemetry.

## v2.0.0 — Clean-Slate Rebuild: Kova Shield, Rocket Engine & Flagship UI

### Architecture & Reliability
- Rebuilt `src/` and `src-tauri/src/` cleanly with strict Win32/WebView2 safety: reference-counted `overlay_ids` airspace guard, DPI-safe `LogicalPosition`/`LogicalSize` bounds clamping, zero `SetWindowSubclass` mouse-swallowing hacks, single-instance CLI URL routing, SQLite WAL with idempotent legacy schema column migrations, and Solid opaque Obsidian (`#0b0c0f`) / Porcelain (`#f2f3f6`) default with zero drag lag.
- Fixed false `chromewebdata (network error 0)` error pages by ignoring `WebErrorStatus::UNKNOWN (0)`, `OPERATION_CANCELED (14)`, and `COREWEBVIEW2_WEB_RESOURCE_CONTEXT_DOCUMENT` in interception hooks.

### Kova Shield (Built-from-Scratch Pure-Rust AdBlocker)
- Replaced external adblock crate with custom Reverse-Domain Trie (`kova_shield.rs` + `shield_rules.rs`) shipping **993 built-in rules** (~996 ns/check lookup across 10,000 checks) plus optional community filter list syncing.
- Hooked child WebView2 `WebResourceRequested` (`204 No Content`) with batched 500 ms stats emission, per-tab blocked domain ring buffer, zero-JS-CPU cosmetic CSS hiding, and YouTube root ad-stripper (`adPlacements` / `playerAds` / `adSlots`).

### Performance, Flagship UI & Power Suite
- Added 0 ms pre-warmed WebView2 tab pool, Chromium hardware/QUIC startup flags, **Ultra-Low RAM (2 GB)** / **Balanced** / **Max Speed** profiles, True Tab Hibernation + 1-click **Purge RAM Now**.
- Bundled local **Plus Jakarta Sans**, **IBM Plex Sans Arabic**, and **JetBrains Mono** fonts alongside a brand-new geometric Kova icon across `compact` (38 px), `separate` (72 px), and `vertical` (240 px Arc-style sidebar) modes.
- Delivered Workspaces, Split-Screen Dual View (`Ctrl+Shift+S`), Spotlight Command Palette (`Ctrl+K`), Kova AI ("Jarvis" voice + docked panel + YouTube Co-Pilot + deterministic Rust Safety Shield), Quick Notes, PNG Screenshot capture, Privacy Blur (`Ctrl+Shift+B`), Brave Migrator, Unpacked Extensions/Userscripts, HKCU Default Browser setup, and Localhost CDP/MCP Agent Bridges.
