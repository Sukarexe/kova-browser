import React, { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import {
  AlertCircle,
  CheckCircle2,
  Cookie,
  FolderSearch,
  Import,
  KeyRound,
  RefreshCw,
  X,
} from "lucide-react";
import { useKovaStore } from "../../store/useKovaStore";
import { useOverlayGuard } from "../../hooks/useOverlayGuard";
import type {
  BraveDiscoveryResult,
  BraveMigrationReport,
  CookieImportResult,
  PasswordCsvImportResult,
} from "../../types/kova";

export const BraveMigratorModal: React.FC = () => {
  const open = useKovaStore((s) => s.migratorOpen);
  const setOpen = useKovaStore((s) => s.setMigratorOpen);
  const refreshBookmarks = useKovaStore((s) => s.refreshBookmarks);
  const showToast = useKovaStore((s) => s.showToast);

  useOverlayGuard("brave-migrator-modal", open);

  const [discovery, setDiscovery] = useState<BraveDiscoveryResult | null>(null);
  const [selectedProfile, setSelectedProfile] = useState("Default");
  const [customPath, setCustomPath] = useState("");
  const [importBookmarks, setImportBookmarks] = useState(true);
  const [importHistory, setImportHistory] = useState(true);
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState<BraveMigrationReport | null>(null);
  const [extraStatus, setExtraStatus] = useState<string>("");

  const runDiscovery = async (pathOverride?: string) => {
    try {
      const res = await invoke<BraveDiscoveryResult>("discover_brave_profiles", {
        customPath: pathOverride || customPath || null,
      });
      setDiscovery(res);
      if (
        res.profiles.length > 0 &&
        !res.profiles.some((p) => p.profileDirName === selectedProfile)
      ) {
        setSelectedProfile(res.profiles[0].profileDirName);
      }
    } catch (err) {
      showToast(String(err), "error");
    }
  };

  useEffect(() => {
    if (open) {
      setReport(null);
      setExtraStatus("");
      runDiscovery();
    }
  }, [open]);

  if (!open) return null;

  const detectedDir = discovery?.profiles[0]?.userDataDir || customPath || "";

  const handleBrowseFolder = async () => {
    const picked = await openDialog({ directory: true, multiple: false }).catch(() => null);
    if (typeof picked === "string" && picked) {
      setCustomPath(picked);
      runDiscovery(picked);
    }
  };

  const handleRunMigration = async () => {
    const activeProfile = discovery?.profiles.find((p) => p.profileDirName === selectedProfile);
    const userDataDir = activeProfile?.userDataDir || detectedDir;
    if (!userDataDir) return;
    setBusy(true);
    try {
      const res = await invoke<BraveMigrationReport>("run_brave_migration", {
        options: {
          userDataDir,
          profileDirNames: [selectedProfile],
          importBookmarks,
          importHistory,
        },
      });
      setReport(res);
      await refreshBookmarks();
      showToast(
        `Imported ${res.bookmarksImported} bookmarks & ${res.historyImported} history entries`,
        "success"
      );
    } catch (err) {
      showToast(String(err), "error");
    } finally {
      setBusy(false);
    }
  };

  const handleImportCsv = async () => {
    const picked = await openDialog({
      multiple: false,
      filters: [{ name: "Brave Passwords CSV", extensions: ["csv"] }],
    }).catch(() => null);
    if (typeof picked !== "string" || !picked) return;
    try {
      const res = await invoke<PasswordCsvImportResult>("import_brave_passwords_csv", {
        csvPath: picked,
        deleteAfter: false,
      });
      setExtraStatus(
        `Passwords CSV imported: ${res.importedCount} credentials stored in Kova DPAPI Vault (${
          res.deletedSourceFile ? "CSV securely deleted" : "source CSV kept"
        }).`
      );
    } catch (err) {
      showToast(String(err), "error");
    }
  };

  const handleImportCookies = async () => {
    const picked = await openDialog({
      multiple: false,
      filters: [{ name: "Cookies JSON / Netscape TXT", extensions: ["json", "txt"] }],
    }).catch(() => null);
    if (typeof picked !== "string" || !picked) return;
    try {
      const res = await invoke<CookieImportResult>("import_cookies_file", {
        filePath: picked,
      });
      setExtraStatus(
        `Cookies imported directly into WebView2: ${res.importedCount} active cookies (${res.skippedCount} skipped).`
      );
    } catch (err) {
      showToast(String(err), "error");
    }
  };

  return (
    <div
      className="fixed inset-0 z-[1500] bg-black/60 flex items-center justify-center p-4"
      onClick={() => setOpen(false)}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{ boxShadow: "var(--shadow-popover)" }}
        className="w-full max-w-[580px] rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-strong)] p-5"
      >
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#f97316]/15 flex items-center justify-center">
              <Import className="w-4 h-4 text-[#f97316]" />
            </div>
            <div>
              <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">
                Brave Browser Deep Migrator
              </h2>
              <p className="text-[12px] text-[var(--text-secondary)]">
                Transfer bookmarks, history, passwords CSV &amp; cookies safely
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {discovery?.braveRunning && (
          <div className="mb-3 p-3 rounded-xl bg-[var(--warning)]/15 border border-[var(--warning)]/40 flex items-center justify-between gap-2 text-[12px] text-[var(--text-primary)]">
            <span className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-[var(--warning)] shrink-0" />
              Close Brave for a 100% snapshot of recent history.
            </span>
            <button
              type="button"
              onClick={() => runDiscovery()}
              className="h-7 px-2.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[11px] flex items-center gap-1 cursor-pointer shrink-0"
            >
              <RefreshCw className="w-3 h-3" />
              Check
            </button>
          </div>
        )}

        <div className="mb-4 flex items-center gap-2">
          <div className="flex-1 px-3 py-2 rounded-xl bg-[var(--bg-input)] border border-[var(--border-hairline)] text-[11.5px] font-mono text-[var(--text-secondary)] truncate">
            {detectedDir || "No default Brave User Data folder found"}
          </div>
          <button
            type="button"
            onClick={handleBrowseFolder}
            className="h-9 px-3 rounded-xl bg-[var(--bg-input)] hover:bg-[var(--bg-hover)] border border-[var(--border-hairline)] text-[12px] text-[var(--text-primary)] flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            <FolderSearch className="w-3.5 h-3.5" />
            Browse...
          </button>
        </div>

        {discovery && discovery.profiles.length > 0 && (
          <div className="mb-4 space-y-2">
            <label className="text-[11.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)] block">
              Select Brave Profile
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {discovery.profiles.map((p) => (
                <button
                  key={`${p.channel}-${p.profileDirName}`}
                  type="button"
                  onClick={() => setSelectedProfile(p.profileDirName)}
                  className={`p-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                    selectedProfile === p.profileDirName
                      ? "bg-[var(--accent-soft)] border-[var(--accent)]"
                      : "bg-[var(--bg-input)] border-[var(--border-hairline)] hover:bg-[var(--bg-hover)]"
                  }`}
                >
                  <div className="text-[12.5px] font-semibold text-[var(--text-primary)]">
                    {p.displayName} ({p.profileDirName})
                  </div>
                  <div className="text-[11px] font-mono text-[var(--text-secondary)]">
                    {p.bookmarkCount} bookmarks · {p.historySizeKb} KB history
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="mb-4 flex flex-wrap gap-3 text-[12.5px] text-[var(--text-primary)]">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={importBookmarks}
              onChange={(e) => setImportBookmarks(e.target.checked)}
            />
            Bookmarks
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={importHistory}
              onChange={(e) => setImportHistory(e.target.checked)}
            />
            History &amp; Omnibox Ranking
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2 mb-4">
          <button
            type="button"
            disabled={!detectedDir || busy}
            onClick={handleRunMigration}
            className="h-9 px-4 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-45 text-white text-[12.5px] font-medium cursor-pointer"
          >
            {busy ? "Importing..." : "Import Profile Now"}
          </button>

          <button
            type="button"
            onClick={handleImportCsv}
            className="h-9 px-3 rounded-xl bg-[var(--bg-input)] hover:bg-[var(--bg-hover)] border border-[var(--border-hairline)] text-[12px] text-[var(--text-primary)] flex items-center gap-1.5 cursor-pointer"
          >
            <KeyRound className="w-3.5 h-3.5" />
            Import Passwords CSV
          </button>

          <button
            type="button"
            onClick={handleImportCookies}
            className="h-9 px-3 rounded-xl bg-[var(--bg-input)] hover:bg-[var(--bg-hover)] border border-[var(--border-hairline)] text-[12px] text-[var(--text-primary)] flex items-center gap-1.5 cursor-pointer"
          >
            <Cookie className="w-3.5 h-3.5" />
            Import Cookies JSON/TXT
          </button>
        </div>

        {(report || extraStatus) && (
          <div className="p-3 rounded-xl bg-[var(--shield-soft)] border border-[var(--shield-green)]/30 text-[12px] text-[var(--text-primary)] space-y-1">
            <div className="flex items-center gap-1.5 font-semibold text-[var(--shield-green)]">
              <CheckCircle2 className="w-4 h-4" />
              Migration Complete
            </div>
            {report && (
              <>
                <p>
                  Migrated {report.profilesMigrated} profile(s): {report.bookmarksImported} bookmarks &amp;{" "}
                  {report.historyImported} history URLs imported.
                </p>
                {report.warnings.map((w, i) => (
                  <p key={i} className="text-[11px] text-[var(--warning)]">
                    {w}
                  </p>
                ))}
              </>
            )}
            {extraStatus && <p>{extraStatus}</p>}
          </div>
        )}
      </div>
    </div>
  );
};
