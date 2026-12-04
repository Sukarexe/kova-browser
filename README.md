# Kova Browser v3.0

A native Windows desktop browser built with **Rust**, **Tauri v2**, **Win32/WebView2**, and **React + TypeScript** — combining macOS Sequoia-inspired aesthetics with a built-in multimodal AI assistant (**Jarvis**), local agent bridges (**CDP + MCP**), split-screen tabs, and hardware-accelerated performance.

## Key Features

- **Kova AI ("Jarvis") Multimodal Assistant (`Ctrl+Shift+A` / `Alt+Space`)**
  - Direct Google Gemini integration (`gemini-2.5-flash` / `gemini-2.5-pro` / custom model).
  - Real microphone voice capture via WebAudio RMS/VAD auto-stop (`MediaRecorder`) + Arabic & English `speechSynthesis` with anti-echo pause and instant barge-in.
  - **Windows DPAPI Encrypted Secret Vault** (`CryptProtectData` — your API key is encrypted at rest and never exposed back in plaintext).
  - **Ironclad Rust Safety Shield**: blocks AI interaction on banking/wallet/password fields, redacts secrets/cards/emails before prompt logging, wraps untrusted webpage content, and enforces physical-click confirmation for sensitive actions.
  - **YouTube Co-Pilot** (timestamped video summary & clickable chapter seeking) and **AI Tab Organizer** (smart color-coded tab grouping).
  - **Floating Selection Pill**: highlight text on any webpage to **Explain**, **Summarize**, or **Translate AR ↔ EN**.
- **Localhost Coding Agent Bridges (`Settings → Bridges`)**
  - WebView2 CDP endpoint bound strictly to `127.0.0.1` (default port `9222`).
  - Authenticated localhost MCP / JSON-RPC HTTP server (`127.0.0.1:9333..9340`) backed by per-launch Bearer token written to `%LOCALAPPDATA%\Kova\agent-bridge.json`.
  - 1-click auto-linkers for Codex and Antigravity configurations.
- **Native Windows Default Browser Integration (`Settings → General`)**
  - Clean `HKCU` ProgID/protocol/association registration (`http`, `https`, `.html`, `.htm`) plus `tauri-plugin-single-instance` CLI URL forwarding.
- **Productivity & Privacy**
  - **Split-Screen Dual Tab View (`Ctrl+Shift+S`)** with draggable divider and per-tab bounds sync.
  - **Spotlight Quick Command Palette (`Ctrl+K`)** across commands, open tabs, bookmarks, history, and Kova AI.
  - **Streamer Privacy Blur (`Ctrl+Shift+B`)** blurring page inputs, emails, tab titles, and sidebar bookmarks.
  - **Surface Modes**: **Solid (No Glass)** opaque Sequoia chrome or translucent Windows DWM glass, **Brave Profile Migrator**, **RAM Saver / Sleeping Tabs**, **Cosmetic & Network Ad-Blocker**, **Reader Mode (`Ctrl+Shift+R`)**, and **Userscripts / Extensions Loader**.

## Keyboard Shortcuts

| Shortcut | Action |
| --- | --- |
| `Alt+Space` | Push-to-Talk / Barge-In Jarvis Voice AI |
| `Ctrl+Shift+A` | Toggle Kova AI Side Panel |
| `Ctrl+K` | Open Spotlight Command Palette |
| `Ctrl+Shift+S` | Toggle Split-Screen Dual Tab View |
| `Ctrl+Shift+B` | Toggle Streamer Privacy Blur |
| `Ctrl+T` / `Ctrl+W` | New Tab / Close Tab |
| `Ctrl+Shift+T` | Reopen Closed Tab |
| `Ctrl+L` / `Alt+D` | Focus Address / Smart Search Bar |
| `Ctrl+F` | Find in Page |
| `Ctrl+Shift+R` | Toggle Reader Mode |
| `Ctrl+Tab` / `Ctrl+1..9` | Cycle / Jump Tabs |
| `Alt+Left` / `Alt+Right` | Navigate Back / Forward |
| `F11` | Toggle Fullscreen |

## Development & Building (Windows)

### Prerequisites
- Windows 10/11 with Microsoft Edge WebView2 Runtime
- Node.js 20+ & npm
- Rust toolchain + Visual Studio C++ Build Tools

### Commands

```bash
# Install frontend dependencies
npm install

# Run Rust tests & checks
cd src-tauri
cargo test
cargo check
cd ..

# Build frontend bundle
npm run build

# Run in development mode
npm run tauri dev

# Build production Windows installer (.exe / .msi)
npm run tauri build
```

## License

[MIT](LICENSE)
