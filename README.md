# Kova Browser

**Kova Browser** is a high-speed, low-RAM desktop browser built with **Rust**, **Tauri v2**, **Win32**, and **Microsoft Edge WebView2**. Designed around a clean obsidian/porcelain interface, Kova removes Chromium bloat while pairing a custom pure-Rust ad/tracker blocker (**Kova Shield**) with a local-first AI copilot (**Jarvis**), Workspaces, Split-Screen Dual View, and first-class agent automation bridges (**CDP + MCP**).

---

## Key Capabilities

- **Kova Shield (Custom Pure-Rust Ad & Tracker Blocker):**
  - Reverse-domain Trie engine compiled directly into Rust with **993 curated offline rules** (`~996 ns/check` average lookup benchmark across 10,000 checks) plus optional community list sync.
  - Native COM `WebResourceRequested` subresource interception before TCP/TLS connections, batched UI stats (500 ms interval), per-tab recently blocked domain log, per-site pause toggle, custom block rules, zero-JS-CPU cosmetic CSS sheet, and YouTube root ad-stripper (`adPlacements` / `playerAds` / `adSlots`).
- **Rocket Performance Engine & 2 GB RAM Mode:**
  - Single shared WebView2 environment across non-private tabs, Chromium GPU/QUIC acceleration flags, **0 ms pre-warmed tab pool**, and **True Tab Hibernation** (unloads background WebViews to reclaim RAM while keeping tabs one click away).
  - Switchable **Ultra-Low RAM (2 GB)**, **Balanced**, and **Max Speed** profiles + live RAM monitor and 1-click **Purge RAM Now**.
- **3 Chrome Layouts & Solid Opaque Mode:**
  - Instant switching between **Compact (`38px`)**, **Separate (`72px`)**, and **Arc-Style Vertical Sidebar (`240px`)** layouts.
  - **Solid (No Glass)** default (`#0b0c0f` Obsidian Dark / `#f2f3f6` Porcelain Light) eliminates Windows 10 DWM acrylic drag lag and desktop bleed-through; optional **Subtle Glass** uses native Win11 Mica / Win10 Blur.
- **Flagship Power Suite:**
  - **Workspaces & Smart Tab Organizer** (`Main`, `Dev`, `Study`, `Gaming`, plus custom workspaces).
  - **Split-Screen Dual Tab View** (`Ctrl+Shift+S`) with draggable split ratio.
  - **Spotlight Quick Command Palette** (`Ctrl+K`) across tabs, workspaces, bookmarks, actions, and Jarvis prompts.
  - **Reader Mode** (`Ctrl+Shift+R`), **Privacy Blur Mode** (`Ctrl+Shift+B`), **PNG Page Screenshot**, **Quick Notes**, **Downloads Manager** (`Ctrl+J`), **Find in Page** (`Ctrl+F`), **HTML5 Fullscreen** (`F11`), and **Global Media Pill**.
- **Kova AI ("Jarvis") + Deterministic Rust Safety Shield:**
  - DPAPI-encrypted Gemini API key storage, WebView2-native microphone capture (`Alt+Space` Push-to-Talk & docked panel `Ctrl+Shift+A`), bilingual Arabic/English voice synthesis, **YouTube AI Co-Pilot** chapter navigation, and a deterministic **Rust Safety Shield** blocking sensitive inputs (cards, CVV, passwords, OTPs, IBANs) and requiring physical approval before high-risk actions.
- **Deep Brave Migrator, Extensions, Default Browser & Agent Bridges:**
  - Import Brave bookmarks, history, Passwords CSV, and Cookies JSON/TXT; load unpacked Chrome extensions or built-in userscripts; 1-click HKCU Windows Default Browser registration; localhost-only **CDP (`127.0.0.1:9222`)** + authenticated **MCP/JSON-RPC (`127.0.0.1:9333`)** with 1-click Auto-Link for **Codex** and **Antigravity**.

---

## Essential Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `Ctrl+T` / `Ctrl+Shift+N` | New Tab / New Private Tab |
| `Ctrl+W` / `Ctrl+Shift+T` | Close Tab / Reopen Closed Tab |
| `Ctrl+L` | Focus Omnibox |
| `Ctrl+K` | Spotlight Command Palette |
| `Ctrl+Shift+A` / `Alt+Space` | Toggle Kova AI Panel / Talk to Jarvis |
| `Ctrl+Shift+S` | Toggle Split-Screen Dual View |
| `Ctrl+Shift+R` | Toggle Reader Mode |
| `Ctrl+Shift+B` | Toggle Privacy Blur |
| `Ctrl+F` / `Ctrl+D` / `Ctrl+J` / `Ctrl+H` | Find / Bookmark / Downloads / History |
| `Alt+Left` / `Alt+Right` / `F5` / `F11` / `F12` | Back / Forward / Reload / Fullscreen / DevTools |

---

## Building from Source (Windows)

**Prerequisites:** Rust stable toolchain, Node.js 22+, Visual Studio C++ Build Tools, and WebView2 Runtime.

```bash
npm install
cargo test --manifest-path src-tauri/Cargo.toml
npm run build
npm run tauri build
```
