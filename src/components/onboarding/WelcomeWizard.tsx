import React, { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Check, CheckCircle2, Globe, Import, Palette, Sparkles, X } from "lucide-react";
import { useKovaStore } from "../../store/useKovaStore";
import { useT } from "../../i18n/translations";
import type {
  BrowserImportResult,
  DefaultBrowserStatus,
  DetectedBrowserProfile,
  KovaFinish,
} from "../../types/kova";
import { KovaLogo } from "../brand/KovaLogo";

export const WelcomeWizard: React.FC = () => {
  const open = useKovaStore((s) => s.onboardingOpen);
  const completeOnboarding = useKovaStore((s) => s.completeOnboarding);
  const uiLanguage = useKovaStore((s) => s.uiLanguage);
  const setUiLanguage = useKovaStore((s) => s.setUiLanguage);
  const kovaFinish = useKovaStore((s) => s.kovaFinish);
  const setKovaFinish = useKovaStore((s) => s.setKovaFinish);
  const refreshBookmarks = useKovaStore((s) => s.refreshBookmarks);
  const refreshTopSites = useKovaStore((s) => s.refreshTopSites);
  const setBookmarksBarVisible = useKovaStore((s) => s.setBookmarksBarVisible);
  const showToast = useKovaStore((s) => s.showToast);
  const t = useT();

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [profiles, setProfiles] = useState<DetectedBrowserProfile[]>([]);
  const [scanning, setScanning] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [importBookmarks, setImportBookmarks] = useState(true);
  const [importHistory, setImportHistory] = useState(true);
  const [importing, setImporting] = useState(false);
  const [importSummary, setImportSummary] = useState<string[]>([]);
  const [defaultStatus, setDefaultStatus] = useState<DefaultBrowserStatus | null>(null);

  useEffect(() => {
    if (!open) return;
    setStep(1);
    setImportSummary([]);
    setScanning(true);
    invoke<DetectedBrowserProfile[]>("discover_installed_browsers")
      .then((list) => {
        setProfiles(list);
        setSelectedIds(list.slice(0, 1).map((p) => p.id));
      })
      .catch(() => setProfiles([]))
      .finally(() => setScanning(false));

    invoke<DefaultBrowserStatus>("check_default_browser")
      .then(setDefaultStatus)
      .catch(() => {});
  }, [open]);

  if (!open) return null;

  const toggleProfile = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleImport = async () => {
    const chosen = profiles.filter((p) => selectedIds.includes(p.id));
    if (chosen.length === 0 || (!importBookmarks && !importHistory)) return;
    setImporting(true);
    const msgs: string[] = [];
    let importedAnyBookmarks = false;
    try {
      for (const prof of chosen) {
        const res = await invoke<BrowserImportResult>("import_browser_data", {
          profilePath: prof.path,
          browser: prof.browser,
          importBookmarks,
          importHistory,
        });
        msgs.push(res.message);
        if (res.bookmarksImported > 0) importedAnyBookmarks = true;
      }
      await Promise.all([refreshBookmarks(), refreshTopSites()]);
      if (importedAnyBookmarks) {
        await setBookmarksBarVisible(true);
      }
      setImportSummary(msgs);
      showToast(msgs[0] || "Import completed", "success");
    } catch (err) {
      showToast(String(err), "error");
    } finally {
      setImporting(false);
    }
  };

  const finishes: { id: KovaFinish; label: string; color: string }[] = [
    { id: "sky", label: t.wizard.skyBlue, color: "#38bdf8" },
    { id: "titanium", label: t.wizard.titanium, color: "#d4d8e1" },
    { id: "sage", label: t.wizard.sage, color: "#5fa37d" },
  ];

  return (
    <div className="fixed inset-0 z-[1750] bg-black/70 flex items-center justify-center p-4">
      <div
        style={{ boxShadow: "var(--shadow-popover)" }}
        className="w-full max-w-[580px] rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-strong)] overflow-hidden"
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-[var(--border-hairline)] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <KovaLogo size={24} />
            <span className="text-[12.5px] font-medium text-[var(--text-secondary)]">
              {t.wizard.stepOf.replace("{step}", String(step))}
            </span>
          </div>
          <button
            type="button"
            onClick={() => completeOnboarding()}
            className="text-[12px] text-[var(--text-muted)] hover:text-[var(--text-primary)] flex items-center gap-1 cursor-pointer"
          >
            <span>{t.wizard.skipSetup}</span>
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Step Indicator */}
        <div className="px-6 pt-4 flex items-center gap-2">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              style={{
                backgroundColor: n <= step ? "var(--accent)" : "rgba(255,255,255,0.08)",
              }}
              className="h-1 flex-1 rounded-full transition-colors"
            />
          ))}
        </div>

        {/* Body */}
        <div className="p-6 min-h-[300px] flex flex-col justify-between">
          {step === 1 && (
            <div>
              <h2 className="text-[22px] font-semibold text-[var(--text-primary)] mb-2">
                {t.wizard.step1Title}
              </h2>
              <p className="text-[13.5px] text-[var(--text-secondary)] mb-6 leading-relaxed">
                {t.wizard.step1Desc}
              </p>

              <div className="grid grid-cols-2 gap-3">
                {[
                  { id: "en" as const, title: "English", sub: "Left to Right (LTR)" },
                  { id: "ar" as const, title: "العربية", sub: "من اليمين لليسار (RTL)" },
                ].map((opt) => {
                  const active = uiLanguage === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setUiLanguage(opt.id)}
                      style={active ? { borderColor: "var(--accent)" } : undefined}
                      className={`p-4 rounded-xl border text-start cursor-pointer transition-colors ${
                        active
                          ? "bg-[var(--accent-soft)] text-[var(--text-primary)]"
                          : "bg-[var(--bg-input)] border-[var(--border-hairline)] hover:border-[var(--border-strong)]"
                      }`}
                    >
                      <div className="flex items-center justify-between mb-1">
                        <Globe className="w-4 h-4 text-[var(--accent)]" />
                        {active && <Check className="w-4 h-4 text-[var(--accent)]" />}
                      </div>
                      <div className="text-[15px] font-semibold text-[var(--text-primary)]">
                        {opt.title}
                      </div>
                      <div className="text-[11.5px] text-[var(--text-secondary)]">{opt.sub}</div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {step === 2 && (
            <div>
              <div className="flex items-center gap-2 mb-1.5">
                <Import className="w-5 h-5 text-[var(--accent)]" />
                <h2 className="text-[20px] font-semibold text-[var(--text-primary)]">
                  {t.wizard.step2Title}
                </h2>
              </div>
              <p className="text-[13px] text-[var(--text-secondary)] mb-4">
                {t.wizard.step2Desc}
              </p>

              {scanning ? (
                <div className="py-8 text-center text-[13px] text-[var(--text-secondary)]">
                  {t.wizard.scanning}
                </div>
              ) : profiles.length === 0 ? (
                <div className="p-4 rounded-xl bg-[var(--bg-input)] border border-[var(--border-hairline)] text-[13px] text-[var(--text-secondary)]">
                  {t.wizard.noBrowsers}
                </div>
              ) : (
                <>
                  <div className="max-h-36 overflow-y-auto space-y-2 mb-4">
                    {profiles.map((p) => {
                      const checked = selectedIds.includes(p.id);
                      return (
                        <label
                          key={p.id}
                          style={checked ? { borderColor: "var(--accent)" } : undefined}
                          className={`flex items-center justify-between px-3 py-2.5 rounded-xl border cursor-pointer ${
                            checked
                              ? "bg-[var(--accent-soft)]"
                              : "bg-[var(--bg-input)] border-[var(--border-hairline)]"
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleProfile(p.id)}
                              className="accent-[var(--accent)]"
                            />
                            <div className="min-w-0">
                              <div className="text-[13px] font-medium text-[var(--text-primary)] truncate">
                                {p.browser} · {p.profileName}
                              </div>
                              <div className="text-[11px] text-[var(--text-muted)]">
                                {p.bookmarkCount} bookmarks
                              </div>
                            </div>
                          </div>
                        </label>
                      );
                    })}
                  </div>

                  <div className="flex flex-wrap items-center gap-4 mb-3 text-[12.5px] text-[var(--text-primary)]">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={importBookmarks}
                        onChange={(e) => setImportBookmarks(e.target.checked)}
                        className="accent-[var(--accent)]"
                      />
                      <span>{t.wizard.importBookmarks}</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={importHistory}
                        onChange={(e) => setImportHistory(e.target.checked)}
                        className="accent-[var(--accent)]"
                      />
                      <span>{t.wizard.importHistory}</span>
                    </label>
                  </div>

                  <button
                    type="button"
                    disabled={importing || selectedIds.length === 0 || (!importBookmarks && !importHistory)}
                    onClick={handleImport}
                    style={{ backgroundColor: "var(--accent)", color: "var(--accent-ink)" }}
                    className="h-9 px-4 rounded-xl text-[12.5px] font-semibold cursor-pointer disabled:opacity-50"
                  >
                    {importing ? t.wizard.importing : t.wizard.importSelected}
                  </button>

                  {importSummary.length > 0 && (
                    <div className="mt-3 space-y-1">
                      {importSummary.map((line, i) => (
                        <div
                          key={i}
                          className="text-[12px] text-[var(--status-ok)] flex items-center gap-1.5"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          <span>{line}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {step === 3 && (
            <div>
              <div className="flex items-center gap-2 mb-1.5">
                <Palette className="w-5 h-5 text-[var(--accent)]" />
                <h2 className="text-[20px] font-semibold text-[var(--text-primary)]">
                  {t.wizard.step3Title}
                </h2>
              </div>
              <p className="text-[13px] text-[var(--text-secondary)] mb-5">
                {t.wizard.step3Desc}
              </p>

              <div className="text-[12px] font-medium text-[var(--text-secondary)] mb-2">
                {t.wizard.chooseAccent}
              </div>
              <div className="grid grid-cols-3 gap-2.5 mb-5">
                {finishes.map((f) => {
                  const active = kovaFinish === f.id;
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setKovaFinish(f.id)}
                      style={active ? { borderColor: f.color } : undefined}
                      className={`px-3 py-3 rounded-xl border flex flex-col items-center gap-2 cursor-pointer ${
                        active
                          ? "bg-[var(--bg-hover)] text-[var(--text-primary)]"
                          : "bg-[var(--bg-input)] border-[var(--border-hairline)] text-[var(--text-secondary)]"
                      }`}
                    >
                      <span
                        style={{ backgroundColor: f.color }}
                        className="w-5 h-5 rounded-full"
                      />
                      <span className="text-[12.5px] font-medium">{f.label}</span>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={async () => {
                  try {
                    const res = await invoke<DefaultBrowserStatus>("set_default_browser");
                    setDefaultStatus(res);
                    showToast(res.message, "success");
                  } catch (err) {
                    showToast(String(err), "error");
                  }
                }}
                className="w-full h-10 px-4 rounded-xl bg-[var(--bg-input)] hover:bg-[var(--bg-hover)] border border-[var(--border-hairline)] text-[13px] font-medium text-[var(--text-primary)] flex items-center justify-center gap-2 cursor-pointer"
              >
                <Sparkles className="w-4 h-4 text-[var(--accent)]" />
                <span>
                  {defaultStatus?.isDefault ? t.wizard.defaultActive : t.wizard.setDefault}
                </span>
              </button>
            </div>
          )}

          {/* Footer Navigation */}
          <div className="pt-5 mt-5 border-t border-[var(--border-hairline)] flex items-center justify-between">
            <button
              type="button"
              onClick={() => (step > 1 ? setStep((s) => (s - 1) as 1 | 2 | 3) : completeOnboarding())}
              className="h-9 px-4 rounded-xl text-[12.5px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer"
            >
              {step > 1 ? t.common.back : t.common.skip}
            </button>

            {step < 3 ? (
              <button
                type="button"
                onClick={() => setStep((s) => (s + 1) as 1 | 2 | 3)}
                style={{ backgroundColor: "var(--accent)", color: "var(--accent-ink)" }}
                className="h-9 px-5 rounded-xl text-[13px] font-semibold cursor-pointer"
              >
                {t.common.next}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => completeOnboarding()}
                style={{ backgroundColor: "var(--accent)", color: "var(--accent-ink)" }}
                className="h-9 px-5 rounded-xl text-[13px] font-semibold cursor-pointer"
              >
                {t.wizard.startBrowsing}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
