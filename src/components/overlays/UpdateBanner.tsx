import React, { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { ArrowDownToLine, Sparkles, X } from "lucide-react";
import { useKovaStore } from "../../store/useKovaStore";
import { useT } from "../../i18n/translations";
import type { UpdateProgressPayload } from "../../types/kova";

export const UpdateBanner: React.FC = () => {
  const availableUpdate = useKovaStore((s) => s.availableUpdate);
  const dismissUpdate = useKovaStore((s) => s.dismissUpdate);
  const snoozeUpdate = useKovaStore((s) => s.snoozeUpdate);
  const showToast = useKovaStore((s) => s.showToast);
  const t = useT();

  const [installing, setInstalling] = useState(false);
  const [progress, setProgress] = useState<UpdateProgressPayload | null>(null);

  useEffect(() => {
    const unlistenProm = listen<UpdateProgressPayload>("update-download-progress", (e) => {
      setProgress(e.payload);
    });
    return () => {
      unlistenProm.then((fn) => fn()).catch(() => {});
    };
  }, []);

  if (!availableUpdate || !availableUpdate.hasUpdate) return null;

  const handleInstall = async () => {
    if (!availableUpdate.downloadUrl || !availableUpdate.assetName) {
      dismissUpdate();
      return;
    }
    setInstalling(true);
    try {
      await invoke("download_and_install_update", {
        downloadUrl: availableUpdate.downloadUrl,
        assetName: availableUpdate.assetName,
        isMsi: availableUpdate.isMsi,
      });
    } catch (err) {
      setInstalling(false);
      setProgress(null);
      showToast(String(err), "error");
    }
  };

  return (
    <div
      style={{
        backgroundColor: "var(--bg-surface)",
        borderBottom: "1px solid var(--accent-border)",
      }}
      className="w-full px-4 py-2.5 shrink-0 flex flex-col gap-2"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0 flex-1">
          <div className="w-7 h-7 rounded-lg bg-[var(--accent-soft)] flex items-center justify-center shrink-0 mt-0.5">
            <Sparkles className="w-4 h-4 text-[var(--accent)]" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-[13px] font-semibold text-[var(--text-primary)]">
                {t.updater.title}
              </span>
              <span
                dir="ltr"
                className="font-mono text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[var(--accent-soft)] text-[var(--accent)] border border-[var(--accent-border)]"
              >
                v{availableUpdate.latestVersion}
              </span>
            </div>
            {availableUpdate.notesPreview && (
              <p className="text-[11.5px] text-[var(--text-secondary)] whitespace-pre-line line-clamp-3 mt-0.5">
                {availableUpdate.notesPreview}
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {!installing ? (
            <>
              <button
                type="button"
                onClick={snoozeUpdate}
                className="h-8 px-3 rounded-lg bg-[var(--bg-input)] hover:bg-[var(--bg-hover)] border border-[var(--border-hairline)] text-[12px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                {t.updater.remindLater}
              </button>
              <button
                type="button"
                onClick={handleInstall}
                style={{ backgroundColor: "var(--accent)", color: "var(--accent-ink)" }}
                className="h-8 px-3.5 rounded-lg text-[12px] font-semibold flex items-center gap-1.5 hover:opacity-95 cursor-pointer"
              >
                <ArrowDownToLine className="w-3.5 h-3.5" />
                <span>{t.updater.updateNow}</span>
              </button>
              <button
                type="button"
                onClick={dismissUpdate}
                title={t.updater.close}
                className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] text-[var(--text-muted)] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </>
          ) : (
            <span className="text-[12px] font-mono text-[var(--accent)]">
              {progress?.status === "installing"
                ? t.updater.installing
                : `${t.updater.downloading} ${progress?.percent ?? 0}%`}
            </span>
          )}
        </div>
      </div>

      {installing && (
        <div className="h-1.5 w-full rounded-full bg-[var(--bg-hover)] overflow-hidden">
          <div
            style={{
              width: `${progress?.percent ?? 8}%`,
              backgroundColor: "var(--accent)",
            }}
            className="h-full transition-all duration-150"
          />
        </div>
      )}
    </div>
  );
};
