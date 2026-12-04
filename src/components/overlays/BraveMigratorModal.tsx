import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { open } from "@tauri-apps/plugin-dialog";
import {
  CheckIcon,
  CodeIcon,
  CopyIcon,
  FolderIcon,
  PlusIcon,
  ShieldIcon,
  XMarkIcon,
} from "../icons/SFSymbols";
import { useBrowserStore } from "../../store/useBrowserStore";
import type {
  BraveDiscoveryResult,
  BraveImportProgress,
  BraveMigrationReport,
  CookieImportResult,
  PasswordCsvImportResult,
} from "../../types/browser";

export function BraveMigratorModal() {
  const activePopover = useBrowserStore((s) => s.activePopover);
  const setActivePopover = useBrowserStore((s) => s.setActivePopover);
  const saveUserscript = useBrowserStore((s) => s.saveUserscript);
  const initialize = useBrowserStore((s) => s.initialize);

  const [discovery, setDiscovery] = useState<BraveDiscoveryResult | null>(null);
  const [selectedUserDataDir, setSelectedUserDataDir] = useState("");
  const [selectedProfiles, setSelectedProfiles] = useState<string[]>([]);
  const [importBookmarks, setImportBookmarks] = useState(true);
  const [importHistory, setImportHistory] = useState(true);
  const [importFavicons, setImportFavicons] = useState(true);
  const [importSessions, setImportSessions] = useState(true);
  const [importWebData, setImportWebData] = useState(true);
  const [importPreferences, setImportPreferences] = useState(true);
  const [copySiteData, setCopySiteData] = useState(true);
  const [scanExtensions, setScanExtensions] = useState(true);

  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<BraveImportProgress | null>(null);
  const [report, setReport] = useState<BraveMigrationReport | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [addedScripts, setAddedScripts] = useState<Record<string, boolean>>({});
  const [deleteCsvAfter, setDeleteCsvAfter] = useState(true);
  const [csvResult, setCsvResult] = useState<PasswordCsvImportResult | null>(null);
  const [cookieResult, setCookieResult] = useState<CookieImportResult | null>(null);
  const [copiedPwdUrl, setCopiedPwdUrl] = useState(false);

  const runDiscovery = async (customPath?: string) => {
    try {
      const res = await invoke<BraveDiscoveryResult>("discover_brave_profiles", {
        customPath: customPath ?? null,
      });
      setDiscovery(res);
      if (res.profiles.length > 0) {
        const firstDir = customPath || res.profiles[0].userDataDir;
        setSelectedUserDataDir(firstDir);
        const matching = res.profiles
          .filter((p) => p.userDataDir === firstDir)
          .map((p) => p.profileDirName);
        setSelectedProfiles(matching);
      }
    } catch (err) {
      setError(String(err));
    }
  };

  useEffect(() => {
    if (activePopover !== "brave-migrator") return;
    setError(null);
    runDiscovery();

    let unlisten = () => {};
    listen<BraveImportProgress>("brave-import-progress", (e) => {
      setProgress(e.payload);
    }).then((u) => {
      unlisten = u;
    });

    return () => unlisten();
  }, [activePopover]);

  if (activePopover !== "brave-migrator") return null;

  const profilesInDir =
    discovery?.profiles.filter((p) => p.userDataDir === selectedUserDataDir) ?? [];

  const handleBrowseFolder = async () => {
    const selected = await open({ directory: true, multiple: false });
    if (selected && !Array.isArray(selected)) {
      await runDiscovery(selected);
    }
  };

  const toggleProfile = (dirName: string) => {
    setSelectedProfiles((prev) =>
      prev.includes(dirName) ? prev.filter((p) => p !== dirName) : [...prev, dirName]
    );
  };

  const handleStartMigration = async () => {
    if (!selectedUserDataDir || selectedProfiles.length === 0) return;
    setRunning(true);
    setError(null);
    setReport(null);
    setProgress({
      step: "starting",
      percent: 5,
      message: "Preparing safe snapshot...",
    });

    try {
      const res = await invoke<BraveMigrationReport>("run_brave_migration", {
        options: {
          userDataDir: selectedUserDataDir,
          profileDirNames: selectedProfiles,
          importBookmarks,
          importHistory,
          importFavicons,
          importSessions,
          importWebData,
          importPreferences,
          copySiteData,
          scanExtensions,
        },
      });
      setReport(res);
      await initialize();
    } catch (err) {
      setError(String(err));
    } finally {
      setRunning(false);
    }
  };

  const handleImportCsv = async () => {
    const selected = await open({
      multiple: false,
      filters: [{ name: "CSV Passwords", extensions: ["csv"] }],
    });
    if (!selected || Array.isArray(selected)) return;
    try {
      const res = await invoke<PasswordCsvImportResult>(
        "import_brave_passwords_csv",
        { csvPath: selected, deleteAfter: deleteCsvAfter }
      );
      setCsvResult(res);
    } catch (err) {
      setError(String(err));
    }
  };

  const handleImportCookies = async () => {
    const selected = await open({
      multiple: false,
      filters: [{ name: "Cookies", extensions: ["json", "txt"] }],
    });
    if (!selected || Array.isArray(selected)) return;
    try {
      const res = await invoke<CookieImportResult>("import_cookies_file", {
        filePath: selected,
      });
      setCookieResult(res);
    } catch (err) {
      setError(String(err));
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4"
      onClick={() => !running && setActivePopover("none")}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-[760px] max-w-[95vw] max-h-[90vh] rounded-[14px] flex flex-col overflow-hidden"
        style={{
          backgroundColor: "var(--bg-popover)",
          boxShadow: "var(--shadow-popover)",
        }}
      >
        {/* Header */}
        <div
          className="px-5 py-3.5 border-b flex items-center justify-between shrink-0"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          <div>
            <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">
              Import Everything from Brave Browser
            </h2>
            <p className="text-[11.5px] text-[var(--text-secondary)]">
              9-layer snapshot migration: Bookmarks, History, Favicons, Open Tabs &amp; Groups, Search Engines, Zooms, Site Data, Extensions &amp; Passwords
            </p>
          </div>
          {!running && (
            <button
              type="button"
              onClick={() => setActivePopover("none")}
              className="w-7 h-7 rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--tab-hover-bg)]"
            >
              <XMarkIcon size={13} />
            </button>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto sequoia-scroll p-5 space-y-5">
          {discovery?.braveRunning && !report && (
            <div
              className="rounded-[10px] p-3 flex items-center justify-between gap-3"
              style={{
                backgroundColor: "rgba(255, 149, 0, 0.14)",
                boxShadow: "inset 0 0 0 1px rgba(255, 149, 0, 0.35)",
              }}
            >
              <div className="text-[12px] text-[var(--text-primary)]">
                <strong>Brave is currently running.</strong> Close Brave for a 100% complete copy of open tabs &amp; site data (Local Storage / IndexedDB).
              </div>
              <button
                type="button"
                onClick={() => runDiscovery(selectedUserDataDir || undefined)}
                className="px-2.5 py-1 rounded-[6px] text-[11.5px] font-semibold shrink-0 bg-[#FF9500] text-white"
              >
                Check Again
              </button>
            </div>
          )}

          {error && (
            <div className="rounded-[9px] p-3 text-[12px] text-[#FF453A] bg-[#FF453A]/10">
              {error}
            </div>
          )}

          {!report && !running && (
            <>
              {/* Source Directory & Profiles */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="sequoia-section-header">
                    Detected Brave Profiles
                  </span>
                  <button
                    type="button"
                    onClick={handleBrowseFolder}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[7px] text-[11.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--tab-hover-bg)]"
                    style={{ boxShadow: "inset 0 0 0 0.5px var(--border-subtle)" }}
                  >
                    <FolderIcon size={13} />
                    Browse Custom Brave Folder...
                  </button>
                </div>

                {profilesInDir.length === 0 ? (
                  <div
                    className="rounded-[10px] p-4 text-[12.5px] text-[var(--text-secondary)]"
                    style={{
                      backgroundColor: "var(--bg-card)",
                      boxShadow: "inset 0 0 0 0.5px var(--border-subtle)",
                    }}
                  >
                    No Brave installation auto-detected. Click &ldquo;Browse Custom Brave Folder...&rdquo; and pick your Brave <code>User Data</code> directory.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {profilesInDir.map((p) => {
                      const checked = selectedProfiles.includes(p.profileDirName);
                      return (
                        <label
                          key={`${p.userDataDir}-${p.profileDirName}`}
                          className="rounded-[10px] p-3 flex items-start gap-2.5 cursor-pointer"
                          style={{
                            backgroundColor: "var(--bg-card)",
                            boxShadow: checked
                              ? "0 0 0 1.5px var(--accent-blue)"
                              : "inset 0 0 0 0.5px var(--border-subtle)",
                          }}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleProfile(p.profileDirName)}
                            className="mt-1 accent-[var(--accent-blue)]"
                          />
                          <div className="min-w-0">
                            <div className="text-[13px] font-semibold text-[var(--text-primary)]">
                              {p.displayName}{" "}
                              <span className="text-[11px] font-normal text-[var(--text-secondary)]">
                                ({p.channel})
                              </span>
                            </div>
                            <div className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                              {p.bookmarkCount} bookmarks · {p.historySizeKb} KB history
                              {p.hasSessions ? " · Open sessions" : ""}
                            </div>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* 9-Layer Toggles */}
              <div className="space-y-2">
                <span className="sequoia-section-header">Data Layers to Migrate</span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {[
                    ["Bookmarks Hierarchy (Bar, Other, Synced)", importBookmarks, setImportBookmarks],
                    ["Full History & Omnibox Ranking", importHistory, setImportHistory],
                    ["Website Favicons Blob Cache", importFavicons, setImportFavicons],
                    ["Open Tabs & Tab Groups (Sleeping 0MB)", importSessions, setImportSessions],
                    ["Custom Search Engines & Autofill", importWebData, setImportWebData],
                    ["Per-Site Zoom Levels", importPreferences, setImportPreferences],
                    ["Deep Site Data (Local Storage & IndexedDB)", copySiteData, setCopySiteData],
                    ["Extensions Scan & Userscript Bridge", scanExtensions, setScanExtensions],
                  ].map(([label, val, setter]) => (
                    <label
                      key={label as string}
                      className="flex items-center gap-2 px-3 py-2 rounded-[8px] cursor-pointer text-[12px] text-[var(--text-primary)]"
                      style={{
                        backgroundColor: "var(--bg-card)",
                        boxShadow: "inset 0 0 0 0.5px var(--border-subtle)",
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={val as boolean}
                        onChange={(e) =>
                          (setter as (v: boolean) => void)(e.target.checked)
                        }
                        className="accent-[var(--accent-blue)]"
                      />
                      <span>{label as string}</span>
                    </label>
                  ))}
                </div>
              </div>
            </>
          )}

          {/* Live Progress */}
          {running && progress && (
            <div
              className="rounded-[12px] p-5 space-y-3"
              style={{
                backgroundColor: "var(--bg-card)",
                boxShadow: "inset 0 0 0 0.5px var(--border-subtle)",
              }}
            >
              <div className="flex items-center justify-between text-[13px] font-semibold text-[var(--text-primary)]">
                <span>{progress.message}</span>
                <span>{progress.percent}%</span>
              </div>
              <div
                className="h-2 rounded-full overflow-hidden"
                style={{ backgroundColor: "var(--bg-url-bar)" }}
              >
                <div
                  className="h-full transition-all duration-150"
                  style={{
                    width: `${progress.percent}%`,
                    backgroundColor: "var(--accent-blue)",
                  }}
                />
              </div>
            </div>
          )}

          {/* Migration Summary + Extensions Bridge + Passwords/Cookies */}
          {report && (
            <div className="space-y-4">
              <div
                className="rounded-[12px] p-4 space-y-3"
                style={{
                  backgroundColor: "rgba(48, 209, 88, 0.10)",
                  boxShadow: "inset 0 0 0 1px rgba(48, 209, 88, 0.30)",
                }}
              >
                <div className="flex items-center gap-2 text-[13.5px] font-semibold text-[var(--text-primary)]">
                  <CheckIcon size={15} className="text-[#30D158]" />
                  <span>
                    Successfully Migrated {report.profilesMigrated} Brave Profile(s)
                  </span>
                </div>
                <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 text-[12px]">
                  {[
                    ["Bookmarks", report.bookmarksImported],
                    ["History Items", report.historyImported],
                    ["Favicons", report.faviconsImported],
                    ["Sleeping Tabs", report.tabsImported],
                    ["Tab Groups", report.tabGroupsImported],
                    ["Search Engines", report.searchEnginesImported],
                    ["Autofill Entries", report.autofillImported],
                    ["Site Zooms", report.zoomsImported],
                  ].map(([k, v]) => (
                    <div
                      key={k as string}
                      className="rounded-[8px] p-2"
                      style={{ backgroundColor: "var(--bg-card)" }}
                    >
                      <div className="text-[15px] font-bold text-[var(--text-primary)]">
                        {v as number}
                      </div>
                      <div className="text-[10.5px] text-[var(--text-secondary)]">
                        {k as string}
                      </div>
                    </div>
                  ))}
                </div>
                {report.warnings.map((w, i) => (
                  <div key={i} className="text-[11.5px] text-[#FF9500]">
                    Note: {w}
                  </div>
                ))}
              </div>

              {report.extensions.length > 0 && (
                <div className="space-y-2">
                  <span className="sequoia-section-header">
                    Brave Extensions Bridge ({report.extensions.length})
                  </span>
                  <div className="max-h-44 overflow-y-auto sequoia-scroll space-y-1.5">
                    {report.extensions.map((ext) => (
                      <div
                        key={ext.id}
                        className="rounded-[8px] px-3 py-2 flex items-center justify-between gap-2"
                        style={{
                          backgroundColor: "var(--bg-card)",
                          boxShadow: "inset 0 0 0 0.5px var(--border-subtle)",
                        }}
                      >
                        <div className="min-w-0">
                          <div className="text-[12.5px] font-medium truncate text-[var(--text-primary)]">
                            {ext.name}{" "}
                            <span className="text-[10.5px] text-[var(--text-secondary)]">
                              v{ext.version}
                            </span>
                          </div>
                        </div>
                        {ext.category === "native_adblock" ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-medium bg-[#30D158]/15 text-[#30D158] shrink-0">
                            <ShieldIcon size={11} />
                            Replaced Natively by Kova Rust AdBlocker
                          </span>
                        ) : ext.suggestedUserscriptName && ext.suggestedCode ? (
                          <button
                            type="button"
                            disabled={Boolean(addedScripts[ext.id])}
                            onClick={async () => {
                              await saveUserscript(
                                null,
                                ext.suggestedUserscriptName!,
                                ext.suggestedMatch || "*://*/*",
                                ext.suggestedCode!,
                                true
                              );
                              setAddedScripts((prev) => ({
                                ...prev,
                                [ext.id]: true,
                              }));
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[6px] text-[11px] font-medium text-white shrink-0 disabled:opacity-60"
                            style={{ backgroundColor: "var(--accent-blue)" }}
                          >
                            {addedScripts[ext.id] ? (
                              <>
                                <CheckIcon size={11} /> Added
                              </>
                            ) : (
                              <>
                                <CodeIcon size={11} /> Add Equivalent Userscript
                              </>
                            )}
                          </button>
                        ) : null}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Layer 9: Passwords CSV & Cookies Importers (Always accessible) */}
          {!running && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div
                className="rounded-[10px] p-3.5 space-y-2"
                style={{
                  backgroundColor: "var(--bg-card)",
                  boxShadow: "inset 0 0 0 0.5px var(--border-subtle)",
                }}
              >
                <div className="text-[12.5px] font-semibold text-[var(--text-primary)]">
                  Brave Passwords CSV Importer
                </div>
                <ol className="text-[11px] text-[var(--text-secondary)] list-decimal pl-4 space-y-0.5">
                  <li>Open Brave Password Manager Settings</li>
                  <li>Click &ldquo;Download file&rdquo; under Export passwords</li>
                  <li>Import CSV into Kova&apos;s local vault below</li>
                </ol>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={async () => {
                      await navigator.clipboard.writeText(
                        "brave://password-manager/settings"
                      );
                      setCopiedPwdUrl(true);
                      setTimeout(() => setCopiedPwdUrl(false), 1500);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[6px] text-[11px] font-medium text-[var(--text-primary)]"
                    style={{ boxShadow: "inset 0 0 0 0.5px var(--border-subtle)" }}
                  >
                    <CopyIcon size={11} />
                    {copiedPwdUrl ? "Copied!" : "Copy brave://password-manager/settings"}
                  </button>
                  <button
                    type="button"
                    onClick={handleImportCsv}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[6px] text-[11px] font-medium text-white"
                    style={{ backgroundColor: "var(--accent-blue)" }}
                  >
                    <PlusIcon size={11} />
                    Import CSV...
                  </button>
                </div>
                <label className="flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={deleteCsvAfter}
                    onChange={(e) => setDeleteCsvAfter(e.target.checked)}
                    className="accent-[var(--accent-blue)]"
                  />
                  Securely overwrite &amp; delete CSV after import
                </label>
                {csvResult && (
                  <div className="text-[11.5px] text-[#30D158] font-medium">
                    Imported {csvResult.importedCount} passwords
                    {csvResult.deletedSourceFile ? " (CSV shredded)" : ""}.
                  </div>
                )}
              </div>

              <div
                className="rounded-[10px] p-3.5 space-y-2"
                style={{
                  backgroundColor: "var(--bg-card)",
                  boxShadow: "inset 0 0 0 0.5px var(--border-subtle)",
                }}
              >
                <div className="text-[12.5px] font-semibold text-[var(--text-primary)]">
                  Session Cookies Importer (.json / .txt)
                </div>
                <p className="text-[11px] text-[var(--text-secondary)]">
                  Transfer logged-in sessions directly into WebView2&apos;s native CookieManager from any exported JSON or Netscape cookies.txt file.
                </p>
                <button
                  type="button"
                  onClick={handleImportCookies}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-[6px] text-[11.5px] font-medium text-white"
                  style={{ backgroundColor: "var(--accent-blue)" }}
                >
                  <PlusIcon size={11} />
                  Import Cookies File...
                </button>
                {cookieResult && (
                  <div className="text-[11.5px] text-[#30D158] font-medium">
                    Injected {cookieResult.importedCount} cookies ({cookieResult.skippedCount} skipped).
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div
          className="px-5 py-3 border-t flex items-center justify-end gap-2 shrink-0"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          {!running && !report && (
            <>
              <button
                type="button"
                onClick={() => setActivePopover("none")}
                className="px-3.5 py-1.5 rounded-[7px] text-[12px] font-medium text-[var(--text-secondary)] hover:bg-[var(--tab-hover-bg)]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={selectedProfiles.length === 0}
                onClick={handleStartMigration}
                className="px-4 py-1.5 rounded-[7px] text-[12px] font-semibold text-white disabled:opacity-50"
                style={{ backgroundColor: "var(--accent-blue)" }}
              >
                Copy Everything from Brave
              </button>
            </>
          )}
          {report && (
            <button
              type="button"
              onClick={() => setActivePopover("none")}
              className="px-4 py-1.5 rounded-[7px] text-[12px] font-semibold text-white"
              style={{ backgroundColor: "var(--accent-blue)" }}
            >
              Done
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
