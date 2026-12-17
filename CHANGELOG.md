# Changelog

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
