import React, { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import {
  Bot,
  Cable,
  CheckCircle2,
  Code2,
  Copy,
  Cpu,
  Globe,
  Import,
  Layout,
  Palette,
  Plus,
  Puzzle,
  RefreshCw,
  Shield,
  Trash2,
  X,
  Zap,
} from "lucide-react";
import { SEARCH_ENGINES, useKovaStore, type SettingsTabId } from "../../store/useKovaStore";
import { useT } from "../../i18n/translations";
import type {
  AgentBridgeStatus,
  AgentBridgeTestResult,
  BrowserImportResult,
  DefaultBrowserStatus,
  DetectedBrowserProfile,
  KovaFinish,
  LayoutMode,
  SearchEngineId,
  SurfaceMode,
  ThemeMode,
} from "../../types/kova";

const TABS: { id: SettingsTabId; label: string; icon: React.ReactNode }[] = [
  { id: "general", label: "General", icon: <Globe className="w-4 h-4" /> },
  { id: "appearance", label: "Look & Language", icon: <Palette className="w-4 h-4" /> },
  { id: "shield", label: "Ad Blocker", icon: <Shield className="w-4 h-4" /> },
  { id: "extensions", label: "Extensions", icon: <Puzzle className="w-4 h-4" /> },
  { id: "import", label: "Import Data", icon: <Import className="w-4 h-4" /> },
  { id: "bridges", label: "Developer Tools", icon: <Cable className="w-4 h-4" /> },
];

export const SettingsModal: React.FC = () => {
  const appVersion = useKovaStore((s) => s.appVersion);
  const open = useKovaStore((s) => s.settingsOpen);
  const close = useKovaStore((s) => s.closeSettings);
  const activeTab = useKovaStore((s) => s.settingsTab);
  const openSettings = useKovaStore((s) => s.openSettings);

  const theme = useKovaStore((s) => s.theme);
  const surfaceMode = useKovaStore((s) => s.surfaceMode);
  const layoutMode = useKovaStore((s) => s.layoutMode);
  const searchEngine = useKovaStore((s) => s.searchEngine);
  const setTheme = useKovaStore((s) => s.setTheme);
  const setSurfaceMode = useKovaStore((s) => s.setSurfaceMode);
  const setLayoutMode = useKovaStore((s) => s.setLayoutMode);
  const setSearchEngine = useKovaStore((s) => s.setSearchEngine);
  const kovaFinish = useKovaStore((s) => s.kovaFinish);
  const setKovaFinish = useKovaStore((s) => s.setKovaFinish);
  const grainEnabled = useKovaStore((s) => s.grainEnabled);
  const setGrainEnabled = useKovaStore((s) => s.setGrainEnabled);
  const kovaSearchSkinEnabled = useKovaStore((s) => s.kovaSearchSkinEnabled);
  const setKovaSearchSkinEnabled = useKovaStore((s) => s.setKovaSearchSkinEnabled);
  const tabSleepMinutes = useKovaStore((s) => s.tabSleepMinutes);
  const setTabSleepMinutes = useKovaStore((s) => s.setTabSleepMinutes);
  const ytPrefs = useKovaStore((s) => s.ytPrefs);
  const setYtPrefs = useKovaStore((s) => s.setYtPrefs);
  const clearFaviconCache = useKovaStore((s) => s.clearFaviconCache);
  const uiLanguage = useKovaStore((s) => s.uiLanguage);
  const setUiLanguage = useKovaStore((s) => s.setUiLanguage);
  const setOnboardingOpen = useKovaStore((s) => s.setOnboardingOpen);
  const refreshBookmarks = useKovaStore((s) => s.refreshBookmarks);
  const refreshTopSites = useKovaStore((s) => s.refreshTopSites);
  const setBookmarksBarVisible = useKovaStore((s) => s.setBookmarksBarVisible);
  const t = useT();

  const perfStats = useKovaStore((s) => s.perfStats);
  const refreshPerfStats = useKovaStore((s) => s.refreshPerfStats);
  const purgeRamNow = useKovaStore((s) => s.purgeRamNow);
  const setPerformanceMode = useKovaStore((s) => s.setPerformanceMode);

  const shield = useKovaStore((s) => s.shield);
  const toggleShieldGlobal = useKovaStore((s) => s.toggleShieldGlobal);
  const toggleShieldDomain = useKovaStore((s) => s.toggleShieldDomain);
  const addShieldRule = useKovaStore((s) => s.addShieldRule);
  const removeShieldRule = useKovaStore((s) => s.removeShieldRule);
  const syncShieldLists = useKovaStore((s) => s.syncShieldLists);

  const extensions = useKovaStore((s) => s.extensions);
  const userscripts = useKovaStore((s) => s.userscripts);
  const refreshExtensions = useKovaStore((s) => s.refreshExtensions);
  const refreshUserscripts = useKovaStore((s) => s.refreshUserscripts);
  const showToast = useKovaStore((s) => s.showToast);
  const checkForUpdates = useKovaStore((s) => s.checkForUpdates);
  const checkingUpdate = useKovaStore((s) => s.checkingUpdate);
  const [updateMsg, setUpdateMsg] = useState<string | null>(null);

  // Local sub-tab states
  const [defaultBrowser, setDefaultBrowser] = useState<DefaultBrowserStatus | null>(null);
  const [newRule, setNewRule] = useState("");
  const [syncingShield, setSyncingShield] = useState(false);

  // Multi-browser safe importer state
  const [detectedBrowsers, setDetectedBrowsers] = useState<DetectedBrowserProfile[]>([]);
  const [importBm, setImportBm] = useState(true);
  const [importHist, setImportHist] = useState(true);
  const [importing, setImporting] = useState(false);
  const [importResults, setImportResults] = useState<string[]>([]);

  // Userscript editor
  const [usName, setUsName] = useState("");
  const [usPattern, setUsPattern] = useState("*://*/*");
  const [usCode, setUsCode] = useState("");

  // Agent bridge states
  const [bridgeStatus, setBridgeStatus] = useState<AgentBridgeStatus | null>(null);
  const [cdpPort, setCdpPort] = useState(9222);
  const [mcpPort, setMcpPort] = useState(9333);
  const [bridgeTest, setBridgeTest] = useState<AgentBridgeTestResult | null>(null);

  useEffect(() => {
    if (!open) return;
    refreshPerfStats();
    refreshExtensions();
    refreshUserscripts();
    invoke<DetectedBrowserProfile[]>("discover_installed_browsers")
      .then(setDetectedBrowsers)
      .catch(() => setDetectedBrowsers([]));
    invoke<DefaultBrowserStatus>("check_default_browser")
      .then(setDefaultBrowser)
      .catch(() => {});
    invoke<AgentBridgeStatus>("get_agent_bridge_status")
      .then((b) => {
        setBridgeStatus(b);
        setCdpPort(b.cdpPort);
        setMcpPort(b.mcpPort);
      })
      .catch(() => {});
  }, [open]);

  if (!open) return null;

  return (
    <aside
      data-no-drag="true"
      className="w-[min(740px,68vw)] h-full shrink-0 bg-[var(--bg-surface)] border-s border-[var(--border-strong)] flex overflow-hidden"
    >
        {/* Left Nav Rail */}
        <div className="w-[210px] shrink-0 bg-[var(--bg-chrome)] border-r border-[var(--border-hairline)] p-3 flex flex-col">
          <div className="px-2.5 py-2 mb-2">
            <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">Kova Settings</h2>
            <p className="text-[11px] font-mono text-[var(--text-muted)]">v{appVersion}</p>
          </div>

          <div className="space-y-1 flex-1">
            {TABS.map((t) => {
              const active = t.id === activeTab;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => openSettings(t.id)}
                  className={`w-full h-9 px-3 rounded-xl flex items-center gap-2.5 text-[12.5px] font-medium transition-colors cursor-pointer ${
                    active
                      ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                      : "text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                  }`}
                >
                  {t.icon}
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right Panel Content */}
        <div className="flex-1 flex flex-col min-w-0">
          <div className="h-12 px-5 flex items-center justify-between border-b border-[var(--border-hairline)] shrink-0">
            <span className="text-[13.5px] font-semibold text-[var(--text-primary)] capitalize">
              {TABS.find((t) => t.id === activeTab)?.label}
            </span>
            <button
              type="button"
              onClick={close}
              className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-5 space-y-6">
            {/* GENERAL TAB */}
            {activeTab === "general" && (
              <>
                <section className="p-4 rounded-xl bg-[var(--bg-input)] border border-[var(--border-hairline)] space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h3 className="text-[13.5px] font-semibold text-[var(--text-primary)]">
                        Default Windows Browser
                      </h3>
                      <p className="text-[12px] text-[var(--text-secondary)]">
                        Register Kova under HKCU and set it as default for http/https/html links
                      </p>
                    </div>
                    <span
                      className={`px-2.5 py-1 rounded-full text-[11px] font-medium ${
                        defaultBrowser?.isDefault
                          ? "bg-[var(--shield-soft)] text-[var(--shield-green)]"
                          : "bg-[var(--bg-hover)] text-[var(--text-secondary)]"
                      }`}
                    >
                      {defaultBrowser?.isDefault ? "Default Browser" : "Not Default"}
                    </span>
                  </div>

                  {defaultBrowser?.isDebugBuild && (
                    <p className="text-[11px] font-mono text-[var(--warning)]">
                      Running debug executable: {defaultBrowser.exePath}
                    </p>
                  )}

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          const status = await invoke<DefaultBrowserStatus>("set_default_browser");
                          setDefaultBrowser(status);
                          showToast("Kova registered — confirm in Windows Default Apps", "success");
                        } catch (err) {
                          showToast(String(err), "error");
                        }
                      }}
                      className="h-8 px-3.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] text-[12px] font-semibold cursor-pointer"
                    >
                      Make Kova Default Browser
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        invoke<DefaultBrowserStatus>("check_default_browser")
                          .then(setDefaultBrowser)
                          .catch(() => {})
                      }
                      className="h-8 px-3 rounded-lg bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] border border-[var(--border-hairline)] text-[12px] text-[var(--text-primary)] cursor-pointer"
                    >
                      Recheck Status
                    </button>
                  </div>
                </section>

                <section className="p-4 rounded-xl bg-[var(--bg-input)] border border-[var(--border-hairline)] space-y-2.5">
                  <h3 className="text-[13.5px] font-semibold text-[var(--text-primary)]">
                    Search Engine
                  </h3>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {(Object.keys(SEARCH_ENGINES) as SearchEngineId[]).map((id) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setSearchEngine(id)}
                        className={`h-9 rounded-lg border text-[12.5px] font-medium cursor-pointer ${
                          searchEngine === id
                            ? "bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--text-primary)]"
                            : "bg-[var(--bg-surface)] border-[var(--border-hairline)] text-[var(--text-secondary)]"
                        }`}
                      >
                        {SEARCH_ENGINES[id].name}
                      </button>
                    ))}
                  </div>
                </section>

                <section className="p-4 rounded-xl bg-[var(--bg-input)] border border-[var(--border-hairline)] space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Cpu className="w-4 h-4 text-[var(--accent)]" />
                      <h3 className="text-[13.5px] font-semibold text-[var(--text-primary)]">
                        RAM Turbo &amp; Tab Hibernation
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={purgeRamNow}
                      className="h-8 px-3 rounded-lg bg-[var(--shield-soft)] text-[var(--shield-green)] hover:opacity-90 text-[12px] font-medium flex items-center gap-1.5 cursor-pointer"
                    >
                      <Zap className="w-3.5 h-3.5" />
                      Purge RAM Now
                    </button>
                  </div>

                  {perfStats && (
                    <div className="grid grid-cols-3 gap-2 text-[12px]">
                      <div className="p-2.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)]">
                        <div className="kova-num text-[16px] font-semibold text-[var(--text-primary)]">
                          {perfStats.ramMb.toFixed(0)} MB
                        </div>
                        <div className="text-[11px] text-[var(--text-secondary)]">Process Working Set</div>
                      </div>
                      <div className="p-2.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)]">
                        <div className="kova-num text-[16px] font-semibold text-[var(--text-primary)]">
                          {perfStats.activeWebviews}
                        </div>
                        <div className="text-[11px] text-[var(--text-secondary)]">Live WebViews</div>
                      </div>
                      <div className="p-2.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)]">
                        <div className="kova-num text-[16px] font-semibold text-[var(--shield-green)]">
                          {perfStats.sleepingTabs}
                        </div>
                        <div className="text-[11px] text-[var(--text-secondary)]">Sleeping Tabs</div>
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { id: "ultra_low_ram", label: "Ultra-Low RAM (2GB)" },
                      { id: "balanced", label: "Balanced (Default)" },
                      { id: "max_speed", label: "Max Speed" },
                    ].map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setPerformanceMode(m.id)}
                        className={`h-9 px-2 rounded-lg border text-[12px] font-medium cursor-pointer ${
                          perfStats?.performanceMode === m.id
                            ? "bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--text-primary)]"
                            : "bg-[var(--bg-surface)] border-[var(--border-hairline)] text-[var(--text-secondary)]"
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </section>

                <section className="p-4 rounded-xl bg-[var(--bg-input)] border border-[var(--border-hairline)] space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-[13.5px] font-semibold text-[var(--text-primary)]">
                      YouTube Fast-Start &amp; Auto-Sleep
                    </h3>
                    <button
                      type="button"
                      onClick={() => setYtPrefs({ ...ytPrefs, enabled: !ytPrefs.enabled })}
                      className={`h-7 px-3 rounded-lg text-[11.5px] font-medium cursor-pointer ${
                        ytPrefs.enabled
                          ? "bg-[var(--accent)] text-[var(--accent-ink)]"
                          : "bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[var(--text-secondary)]"
                      }`}
                    >
                      {ytPrefs.enabled ? "Fast-Start ON" : "Fast-Start OFF"}
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[12px]">
                    {(
                      [
                        ["preferFastCodec", "Prefer VP9/H.264 Codec"],
                        ["disableHoverPreviews", "Disable Hover Previews"],
                        ["disableAmbientMode", "Disable Ambient Mode"],
                        ["autoSkipAds", "Safe Residual Ad Skip"],
                        ["hoverPrefetch", "Hover Watch Prefetch"],
                      ] as const
                    ).map(([key, label]) => (
                      <label
                        key={key}
                        className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)] cursor-pointer"
                      >
                        <span className="text-[var(--text-primary)]">{label}</span>
                        <input
                          type="checkbox"
                          checked={ytPrefs[key]}
                          onChange={(e) => setYtPrefs({ ...ytPrefs, [key]: e.target.checked })}
                          className="accent-[var(--accent)] cursor-pointer"
                        />
                      </label>
                    ))}
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <span className="text-[12px] text-[var(--text-secondary)]">
                      Auto-Sleep Inactive Tabs
                    </span>
                    <div className="flex items-center gap-1">
                      {[0, 2, 5, 10, 15].map((mins) => (
                        <button
                          key={mins}
                          type="button"
                          onClick={() => setTabSleepMinutes(mins)}
                          className={`h-7 px-2.5 rounded-lg border text-[11.5px] font-mono cursor-pointer ${
                            tabSleepMinutes === mins
                              ? "bg-[var(--bg-hover)] border-[var(--accent-border)] text-[var(--text-primary)]"
                              : "bg-[var(--bg-surface)] border-[var(--border-hairline)] text-[var(--text-secondary)]"
                          }`}
                        >
                          {mins === 0 ? "Off" : `${mins}m`}
                        </button>
                      ))}
                    </div>
                  </div>
                </section>

                {/* About & Updates */}
                <section className="p-4 rounded-xl bg-[var(--bg-input)] border border-[var(--border-hairline)] space-y-2.5">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h3 className="text-[13.5px] font-semibold text-[var(--text-primary)]">
                        {t.settings.aboutTitle}
                      </h3>
                      <p dir="ltr" className="text-[11.5px] font-mono text-[var(--text-secondary)]">
                        Kova Browser v{appVersion}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={checkingUpdate}
                      onClick={async () => {
                        setUpdateMsg(null);
                        const info = await checkForUpdates(true);
                        if (!info) {
                          setUpdateMsg(t.settings.updateCheckError);
                        } else if (!info.hasUpdate) {
                          setUpdateMsg(`${t.settings.upToDate} (v${appVersion})`);
                        } else {
                          setUpdateMsg(`${t.updater.title}: v${info.latestVersion}`);
                        }
                      }}
                      style={{ backgroundColor: "var(--accent)", color: "var(--accent-ink)" }}
                      className="h-8 px-3 rounded-lg text-[12px] font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${checkingUpdate ? "animate-spin" : ""}`} />
                      <span>
                        {checkingUpdate ? t.settings.checkingUpdates : t.settings.checkUpdates}
                      </span>
                    </button>
                  </div>
                  {updateMsg && (
                    <p className="text-[12px] text-[var(--text-secondary)]">{updateMsg}</p>
                  )}
                </section>
              </>
            )}

            {/* APPEARANCE TAB */}
            {activeTab === "appearance" && (
              <>
                <section className="p-4 rounded-xl bg-[var(--bg-input)] border border-[var(--border-hairline)] space-y-3">
                  <h3 className="text-[13.5px] font-semibold text-[var(--text-primary)]">
                    {t.settings.language}
                  </h3>
                  <div className="grid grid-cols-2 gap-2.5">
                    {(
                      [
                        { id: "en", title: "English", desc: "Left to Right (LTR)" },
                        { id: "ar", title: "العربية", desc: "من اليمين لليسار (RTL)" },
                      ] as const
                    ).map((l) => (
                      <button
                        key={l.id}
                        type="button"
                        onClick={() => setUiLanguage(l.id)}
                        className={`p-3 rounded-xl border text-start cursor-pointer ${
                          uiLanguage === l.id
                            ? "bg-[var(--accent-soft)] border-[var(--accent)]"
                            : "bg-[var(--bg-surface)] border-[var(--border-hairline)]"
                        }`}
                      >
                        <div className="text-[13px] font-semibold text-[var(--text-primary)]">
                          {l.title}
                        </div>
                        <div className="text-[11px] text-[var(--text-secondary)]">{l.desc}</div>
                      </button>
                    ))}
                  </div>
                </section>

                <section className="p-4 rounded-xl bg-[var(--bg-input)] border border-[var(--border-hairline)] space-y-3">
                  <h3 className="text-[13.5px] font-semibold text-[var(--text-primary)]">
                    Hardware Finish
                  </h3>
                  <div className="grid grid-cols-3 gap-2.5">
                    {(
                      [
                        { id: "sky", label: "Sky Blue", color: "#38bdf8" },
                        { id: "titanium", label: "Titanium", color: "#d4d8e1" },
                        { id: "sage", label: "Alpine Sage", color: "#5fa37d" },
                      ] as { id: KovaFinish; label: string; color: string }[]
                    ).map((sw) => (
                      <button
                        key={sw.id}
                        type="button"
                        onClick={() => setKovaFinish(sw.id)}
                        className={`p-3 rounded-xl border flex items-center gap-2.5 cursor-pointer ${
                          kovaFinish === sw.id
                            ? "bg-[var(--bg-hover)] border-[var(--accent-border)]"
                            : "bg-[var(--bg-surface)] border-[var(--border-hairline)]"
                        }`}
                      >
                        <span
                          style={{ backgroundColor: sw.color }}
                          className="w-4 h-4 rounded-full border border-white/20 shrink-0"
                        />
                        <span className="text-[12.5px] font-medium text-[var(--text-primary)]">
                          {sw.label}
                        </span>
                      </button>
                    ))}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 text-[12px]">
                    <label className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)] cursor-pointer">
                      <span className="text-[var(--text-primary)]">Kova Search Skin over Google</span>
                      <input
                        type="checkbox"
                        checked={kovaSearchSkinEnabled}
                        onChange={(e) => setKovaSearchSkinEnabled(e.target.checked)}
                        className="accent-[var(--accent)] cursor-pointer"
                      />
                    </label>
                    <label className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)] cursor-pointer">
                      <span className="text-[var(--text-primary)]">Subtle Surface Grain</span>
                      <input
                        type="checkbox"
                        checked={grainEnabled}
                        onChange={(e) => setGrainEnabled(e.target.checked)}
                        className="accent-[var(--accent)] cursor-pointer"
                      />
                    </label>
                  </div>
                </section>

                <section className="p-4 rounded-xl bg-[var(--bg-input)] border border-[var(--border-hairline)] space-y-3">
                  <h3 className="text-[13.5px] font-semibold text-[var(--text-primary)]">
                    Color Theme
                  </h3>
                  <div className="grid grid-cols-2 gap-2.5">
                    {(["dark", "light"] as ThemeMode[]).map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setTheme(t)}
                        className={`p-3 rounded-xl border text-left cursor-pointer ${
                          theme === t
                            ? "bg-[var(--accent-soft)] border-[var(--accent)]"
                            : "bg-[var(--bg-surface)] border-[var(--border-hairline)]"
                        }`}
                      >
                        <div className="text-[13px] font-semibold text-[var(--text-primary)] capitalize">
                          {t === "dark" ? "Machined Obsidian" : "Porcelain Light"}
                        </div>
                        <div className="text-[11px] text-[var(--text-secondary)]">
                          {t === "dark" ? "#101114 anodized warm dark" : "#f5f6f8 clean light"}
                        </div>
                      </button>
                    ))}
                  </div>
                </section>

                <section className="p-4 rounded-xl bg-[var(--bg-input)] border border-[var(--border-hairline)] space-y-3">
                  <h3 className="text-[13.5px] font-semibold text-[var(--text-primary)]">
                    Window Surface
                  </h3>
                  <div className="grid grid-cols-2 gap-2.5">
                    {(
                      [
                        {
                          id: "solid",
                          title: "Solid (No Glass)",
                          desc: "100% opaque zero bleed-through & zero drag lag",
                        },
                        {
                          id: "glass",
                          title: "Subtle Glass",
                          desc: "Hardware Mica / Blur vibrancy backdrop",
                        },
                      ] as { id: SurfaceMode; title: string; desc: string }[]
                    ).map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => setSurfaceMode(s.id)}
                        className={`p-3 rounded-xl border text-left cursor-pointer ${
                          surfaceMode === s.id
                            ? "bg-[var(--accent-soft)] border-[var(--accent)]"
                            : "bg-[var(--bg-surface)] border-[var(--border-hairline)]"
                        }`}
                      >
                        <div className="text-[13px] font-semibold text-[var(--text-primary)]">
                          {s.title}
                        </div>
                        <div className="text-[11px] text-[var(--text-secondary)]">{s.desc}</div>
                      </button>
                    ))}
                  </div>
                </section>

                <section className="p-4 rounded-xl bg-[var(--bg-input)] border border-[var(--border-hairline)] space-y-3">
                  <div className="flex items-center gap-2">
                    <Layout className="w-4 h-4 text-[var(--accent)]" />
                    <h3 className="text-[13.5px] font-semibold text-[var(--text-primary)]">
                      Navigation Layout
                    </h3>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        { id: "compact", title: "Compact (38px)" },
                        { id: "separate", title: "Separate (78px)" },
                        { id: "vertical", title: "Vertical Sidebar" },
                      ] as { id: LayoutMode; title: string }[]
                    ).map((l) => (
                      <button
                        key={l.id}
                        type="button"
                        onClick={() => setLayoutMode(l.id)}
                        className={`h-10 rounded-xl border text-[12.5px] font-medium cursor-pointer ${
                          layoutMode === l.id
                            ? "bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--text-primary)]"
                            : "bg-[var(--bg-surface)] border-[var(--border-hairline)] text-[var(--text-secondary)]"
                        }`}
                      >
                        {l.title}
                      </button>
                    ))}
                  </div>
                </section>
              </>
            )}

            {/* KOVA SHIELD TAB */}
            {activeTab === "shield" && (
              <div className="space-y-4">
                <div className="p-4 rounded-xl bg-[var(--bg-input)] border border-[var(--border-hairline)] flex items-center justify-between">
                  <div>
                    <div className="text-[13.5px] font-semibold text-[var(--text-primary)]">
                      Ad Blocker ({shield.ruleCount} rules active)
                    </div>
                    <div className="text-[12px] text-[var(--text-secondary)]">
                      Total blocked: {shield.totalBlocked.toLocaleString()} · Blocks ads, trackers &amp; YouTube ad prompts automatically
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={syncingShield}
                      onClick={async () => {
                        setSyncingShield(true);
                        try {
                          const cnt = await syncShieldLists();
                          showToast(`Synced filter lists (${cnt} rules)`, "success");
                        } catch (err) {
                          showToast(String(err), "error");
                        } finally {
                          setSyncingShield(false);
                        }
                      }}
                      className="h-8 px-3 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[12px] text-[var(--text-primary)] flex items-center gap-1.5 cursor-pointer"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${syncingShield ? "animate-spin" : ""}`} />
                      {syncingShield ? t.adblock.updating : t.settings.updateFilters}
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await clearFaviconCache();
                        showToast("Cleared cached favicons", "success");
                      }}
                      className="h-8 px-3 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[12px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      Clear Favicons
                    </button>
                    <button
                      type="button"
                      onClick={toggleShieldGlobal}
                      className={`h-8 px-3 rounded-lg text-[12px] font-medium cursor-pointer ${
                        shield.globalEnabled
                          ? "bg-[var(--shield-green)] text-white"
                          : "bg-[var(--bg-hover)] text-[var(--text-secondary)]"
                      }`}
                    >
                      {shield.globalEnabled ? "Enabled" : "Disabled"}
                    </button>
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-[var(--bg-input)] border border-[var(--border-hairline)] space-y-3">
                  <h4 className="text-[13px] font-semibold text-[var(--text-primary)]">
                    Custom Block Rules (Domain or ||domain^)
                  </h4>
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (!newRule.trim()) return;
                      await addShieldRule(newRule.trim());
                      setNewRule("");
                    }}
                    className="flex gap-2"
                  >
                    <input
                      type="text"
                      value={newRule}
                      onChange={(e) => setNewRule(e.target.value)}
                      placeholder="e.g. ads.example.com"
                      className="flex-1 h-8 px-3 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[12px] font-mono text-[var(--text-primary)] outline-none"
                    />
                    <button
                      type="submit"
                      className="h-8 px-3.5 rounded-lg bg-[var(--accent)] text-[var(--accent-ink)] text-[12px] font-semibold cursor-pointer"
                    >
                      Add Rule
                    </button>
                  </form>
                  <div className="flex flex-wrap gap-1.5">
                    {shield.customRules.map((r) => (
                      <span
                        key={r}
                        className="px-2 py-1 rounded-md bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[11.5px] font-mono flex items-center gap-1.5"
                      >
                        {r}
                        <button
                          type="button"
                          onClick={() => removeShieldRule(r)}
                          className="text-[var(--text-muted)] hover:text-[var(--danger)] cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-[var(--bg-input)] border border-[var(--border-hairline)] space-y-2">
                  <h4 className="text-[13px] font-semibold text-[var(--text-primary)]">
                    Paused / Whitelisted Sites
                  </h4>
                  {shield.whitelistedDomains.length === 0 ? (
                    <p className="text-[12px] text-[var(--text-muted)]">No whitelisted domains.</p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {shield.whitelistedDomains.map((d) => (
                        <span
                          key={d}
                          className="px-2 py-1 rounded-md bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[11.5px] font-mono flex items-center gap-1.5"
                        >
                          {d}
                          <button
                            type="button"
                            onClick={() => toggleShieldDomain(d)}
                            className="text-[var(--text-muted)] hover:text-[var(--danger)] cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* EXTENSIONS & USERSCRIPTS TAB */}
            {activeTab === "extensions" && (
              <div className="space-y-5">
                <section className="p-4 rounded-xl bg-[var(--bg-input)] border border-[var(--border-hairline)] space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-[13.5px] font-semibold text-[var(--text-primary)]">
                        Unpacked Chrome Extensions
                      </h3>
                      <p className="text-[11.5px] text-[var(--text-secondary)]">
                        Load manifest.json folders via native WebView2 or Kova content-script engine
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        const picked = await openDialog({ directory: true, multiple: false }).catch(
                          () => null
                        );
                        if (typeof picked !== "string" || !picked) return;
                        try {
                          await invoke("install_unpacked_extension", { folderPath: picked });
                          await refreshExtensions();
                          showToast("Extension installed cleanly", "success");
                        } catch (err) {
                          showToast(String(err), "error");
                        }
                      }}
                      className="h-8 px-3 rounded-lg bg-[var(--accent)] text-[var(--accent-ink)] text-[12px] font-semibold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Load Unpacked Folder
                    </button>
                  </div>

                  <div className="space-y-2">
                    {extensions.map((ext) => (
                      <div
                        key={ext.id}
                        className="p-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="text-[12.5px] font-semibold text-[var(--text-primary)]">
                            {ext.name} <span className="font-mono text-[11px] text-[var(--text-muted)]">v{ext.version}</span>
                          </div>
                          <div className="text-[11px] text-[var(--text-secondary)] truncate">
                            {ext.description || ext.path}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={async () => {
                              await invoke("toggle_extension", { id: ext.id }).catch(() => {});
                              await refreshExtensions();
                            }}
                            className={`h-7 px-2.5 rounded-md text-[11px] font-medium cursor-pointer ${
                              ext.enabled
                                ? "bg-[var(--shield-soft)] text-[var(--shield-green)]"
                                : "bg-[var(--bg-hover)] text-[var(--text-muted)]"
                            }`}
                          >
                            {ext.enabled ? "Enabled" : "Disabled"}
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await invoke("remove_extension", { id: ext.id }).catch(() => {});
                              await refreshExtensions();
                            }}
                            className="p-1 rounded hover:bg-[var(--danger-soft)] text-[var(--text-muted)] hover:text-[var(--danger)] cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>

                <section className="p-4 rounded-xl bg-[var(--bg-input)] border border-[var(--border-hairline)] space-y-3">
                  <div className="flex items-center gap-2">
                    <Code2 className="w-4 h-4 text-[var(--accent)]" />
                    <h3 className="text-[13.5px] font-semibold text-[var(--text-primary)]">
                      Built-in Userscripts
                    </h3>
                  </div>

                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (!usName.trim() || !usCode.trim()) return;
                      await invoke("save_userscript", {
                        id: null,
                        name: usName.trim(),
                        matchPattern: usPattern.trim() || "*://*/*",
                        code: usCode,
                        enabled: true,
                      }).catch((err) => showToast(String(err), "error"));
                      setUsName("");
                      setUsCode("");
                      await refreshUserscripts();
                    }}
                    className="space-y-2"
                  >
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={usName}
                        onChange={(e) => setUsName(e.target.value)}
                        placeholder="Script Name"
                        className="h-8 px-2.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[12px] text-[var(--text-primary)] outline-none"
                      />
                      <input
                        type="text"
                        value={usPattern}
                        onChange={(e) => setUsPattern(e.target.value)}
                        placeholder="Match URL pattern (*://*/*)"
                        className="h-8 px-2.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[12px] font-mono text-[var(--text-primary)] outline-none"
                      />
                    </div>
                    <textarea
                      rows={3}
                      value={usCode}
                      onChange={(e) => setUsCode(e.target.value)}
                      placeholder="// JavaScript executed on matching domains"
                      className="w-full p-2.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[12px] font-mono text-[var(--text-primary)] outline-none"
                    />
                    <button
                      type="submit"
                      className="h-8 px-3.5 rounded-lg bg-[var(--accent)] text-[var(--accent-ink)] text-[12px] font-semibold cursor-pointer"
                    >
                      Save Userscript
                    </button>
                  </form>

                  <div className="space-y-1.5">
                    {userscripts.map((u) => (
                      <div
                        key={u.id}
                        className="p-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] flex items-center justify-between"
                      >
                        <div>
                          <div className="text-[12.5px] font-medium text-[var(--text-primary)]">
                            {u.name}
                          </div>
                          <div className="text-[11px] font-mono text-[var(--text-secondary)]">
                            {u.matchPattern}
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={async () => {
                              await invoke("toggle_userscript", { id: u.id });
                              await refreshUserscripts();
                            }}
                            className={`h-7 px-2 rounded-md text-[11px] cursor-pointer ${
                              u.enabled
                                ? "bg-[var(--shield-soft)] text-[var(--shield-green)]"
                                : "bg-[var(--bg-hover)] text-[var(--text-muted)]"
                            }`}
                          >
                            {u.enabled ? "On" : "Off"}
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await invoke("delete_userscript", { id: u.id });
                              await refreshUserscripts();
                            }}
                            className="p-1 text-[var(--text-muted)] hover:text-[var(--danger)] cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              </div>
            )}

            {/* MULTI-BROWSER SAFE IMPORT TAB */}
            {activeTab === "import" && (
              <div className="space-y-4">
                <div className="p-5 rounded-xl bg-[var(--bg-input)] border border-[var(--border-hairline)] space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <Import className="w-5 h-5 text-[var(--accent)] shrink-0" />
                      <div>
                        <h3 className="text-[14px] font-semibold text-[var(--text-primary)]">
                          {t.wizard.step2Title}
                        </h3>
                        <p className="text-[12px] text-[var(--text-secondary)]">
                          {t.wizard.step2Desc}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setOnboardingOpen(true)}
                      className="h-8 px-3 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[12px] text-[var(--text-primary)] shrink-0 cursor-pointer"
                    >
                      {t.settings.openWizard}
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-4 text-[12.5px]">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={importBm}
                        onChange={(e) => setImportBm(e.target.checked)}
                        className="accent-[var(--accent)]"
                      />
                      <span>{t.wizard.importBookmarks}</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={importHist}
                        onChange={(e) => setImportHist(e.target.checked)}
                        className="accent-[var(--accent)]"
                      />
                      <span>{t.wizard.importHistory}</span>
                    </label>
                  </div>

                  {detectedBrowsers.length === 0 ? (
                    <div className="text-[12.5px] text-[var(--text-muted)]">
                      {t.wizard.noBrowsers}
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {detectedBrowsers.map((prof) => (
                        <div
                          key={prof.id}
                          className="p-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <div className="text-[13px] font-medium text-[var(--text-primary)] truncate">
                              {prof.browser} · {prof.profileName}
                            </div>
                            <div className="text-[11px] text-[var(--text-muted)]">
                              {prof.bookmarkCount} bookmarks
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={importing || (!importBm && !importHist)}
                            onClick={async () => {
                              setImporting(true);
                              try {
                                const res = await invoke<BrowserImportResult>(
                                  "import_browser_data",
                                  {
                                    profilePath: prof.path,
                                    browser: prof.browser,
                                    importBookmarks: importBm,
                                    importHistory: importHist,
                                  }
                                );
                                await Promise.all([refreshBookmarks(), refreshTopSites()]);
                                if (res.bookmarksImported > 0) {
                                  await setBookmarksBarVisible(true);
                                }
                                setImportResults((prev) => [res.message, ...prev]);
                                showToast(res.message, "success");
                              } catch (err) {
                                showToast(String(err), "error");
                              } finally {
                                setImporting(false);
                              }
                            }}
                            style={{ backgroundColor: "var(--accent)", color: "var(--accent-ink)" }}
                            className="h-8 px-3 rounded-lg text-[12px] font-semibold cursor-pointer shrink-0 disabled:opacity-50"
                          >
                            {importing ? t.wizard.importing : "Import"}
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  {importResults.length > 0 && (
                    <div className="space-y-1 pt-1">
                      {importResults.map((msg, i) => (
                        <div key={i} className="text-[12px] text-[var(--status-ok)]">
                          ✓ {msg}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* AGENT BRIDGES TAB */}
            {activeTab === "bridges" && bridgeStatus && (
              <div className="space-y-4">
                <section className="p-4 rounded-xl bg-[var(--bg-input)] border border-[var(--border-hairline)] space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Bot className="w-4 h-4 text-[var(--accent)]" />
                      <h3 className="text-[13.5px] font-semibold text-[var(--text-primary)]">
                        Localhost CDP &amp; MCP Bridge
                      </h3>
                    </div>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-mono ${
                        bridgeStatus.running
                          ? "bg-[var(--shield-soft)] text-[var(--shield-green)]"
                          : "bg-[var(--bg-hover)] text-[var(--text-muted)]"
                      }`}
                    >
                      {bridgeStatus.running ? "127.0.0.1 LISTENING" : "OFFLINE"}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-3 text-[12px]">
                    <div>
                      <label className="text-[11px] text-[var(--text-secondary)] block mb-1">
                        CDP Port (127.0.0.1)
                      </label>
                      <input
                        type="number"
                        value={cdpPort}
                        onChange={(e) => setCdpPort(parseInt(e.target.value, 10) || 9222)}
                        className="w-full h-8 px-2.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)] font-mono text-[var(--text-primary)]"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] text-[var(--text-secondary)] block mb-1">
                        MCP Port (127.0.0.1)
                      </label>
                      <input
                        type="number"
                        value={mcpPort}
                        onChange={(e) => setMcpPort(parseInt(e.target.value, 10) || 9333)}
                        className="w-full h-8 px-2.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)] font-mono text-[var(--text-primary)]"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        const updated = await invoke<AgentBridgeStatus>(
                          "update_agent_bridge_config",
                          {
                            enabled: true,
                            cdpPort,
                            mcpPort,
                          }
                        );
                        setBridgeStatus(updated);
                        showToast("Bridge ports saved (restart for CDP flag changes)", "info");
                      }}
                      className="h-8 px-3 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[12px] text-[var(--text-primary)] cursor-pointer"
                    >
                      Save Ports
                    </button>

                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          const msg = await invoke<string>("auto_link_codex");
                          showToast(msg, "success");
                        } catch (err) {
                          showToast(String(err), "error");
                        }
                      }}
                      className="h-8 px-3 rounded-lg bg-[var(--accent)] text-[var(--accent-ink)] text-[12px] font-semibold cursor-pointer"
                    >
                      Auto-Link Codex
                    </button>

                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          const msg = await invoke<string>("auto_link_antigravity");
                          showToast(msg, "success");
                        } catch (err) {
                          showToast(String(err), "error");
                        }
                      }}
                      className="h-8 px-3 rounded-lg bg-[var(--accent-soft)] text-[var(--accent)] text-[12px] font-medium cursor-pointer"
                    >
                      Auto-Link Antigravity
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(bridgeStatus.mcpJsonSnippet);
                        showToast("Copied MCP JSON snippet", "success");
                      }}
                      className="h-8 px-3 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[12px] text-[var(--text-primary)] flex items-center gap-1 cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      Copy MCP JSON
                    </button>

                    <button
                      type="button"
                      onClick={async () => {
                        const res = await invoke<AgentBridgeTestResult>(
                          "test_agent_bridge_connection"
                        );
                        setBridgeTest(res);
                      }}
                      className="h-8 px-3 rounded-lg bg-[var(--shield-soft)] text-[var(--shield-green)] text-[12px] font-medium cursor-pointer"
                    >
                      Test Live Connection
                    </button>
                  </div>

                  {bridgeTest && (
                    <div className="p-3 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[11.5px] font-mono space-y-1">
                      <div className="flex items-center gap-1.5">
                        <CheckCircle2
                          className={`w-3.5 h-3.5 ${
                            bridgeTest.cdpOk ? "text-[var(--shield-green)]" : "text-[var(--warning)]"
                          }`}
                        />
                        <span>
                          CDP: {bridgeTest.cdpOk ? bridgeTest.cdpBrowser || "Reachable" : "Offline"}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <CheckCircle2
                          className={`w-3.5 h-3.5 ${
                            bridgeTest.mcpOk ? "text-[var(--shield-green)]" : "text-[var(--danger)]"
                          }`}
                        />
                        <span>MCP: {bridgeTest.message}</span>
                      </div>
                    </div>
                  )}
                </section>
              </div>
            )}
          </div>
        </div>
    </aside>
  );
};
