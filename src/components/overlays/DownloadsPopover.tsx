import React, { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { AlertCircle, Download, ExternalLink, FolderOpen, Trash2, X } from "lucide-react";
import { useKovaStore } from "../../store/useKovaStore";
import { useT } from "../../i18n/translations";

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  let i = 0;
  let val = bytes;
  while (val >= 1024 && i < units.length - 1) {
    val /= 1024;
    i++;
  }
  return `${val.toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

export const DownloadsPopover: React.FC = () => {
  const open = useKovaStore((s) => s.downloadsOpen);
  const setOpen = useKovaStore((s) => s.setDownloadsOpen);
  const downloads = useKovaStore((s) => s.downloads);
  const clearDownloads = useKovaStore((s) => s.clearDownloads);
  const removeDownload = useKovaStore((s) => s.removeDownload);
  const showToast = useKovaStore((s) => s.showToast);
  const t = useT();
  const [missingIds, setMissingIds] = useState<Record<string, boolean>>({});

  if (!open) return null;

  const handleOpen = (id: string, filepath: string) => {
    invoke("open_download_file", { id, filepath }).catch((err) => {
      const msg = String(err);
      if (msg.includes("FILE_NOT_FOUND")) {
        setMissingIds((prev) => ({ ...prev, [id]: true }));
        showToast(t.downloads.fileNotFound, "error");
      } else {
        showToast(msg, "error");
      }
    });
  };

  const handleShowFolder = (id: string, filepath: string) => {
    invoke("show_in_explorer", { id, filepath }).catch((err) => {
      const msg = String(err);
      if (msg.includes("FILE_NOT_FOUND")) {
        setMissingIds((prev) => ({ ...prev, [id]: true }));
        showToast(t.downloads.fileNotFound, "error");
      } else {
        showToast(msg, "error");
      }
    });
  };

  return (
    <>
      <div className="fixed inset-0 z-[998]" onClick={() => setOpen(false)} />
      <div
        data-no-drag="true"
        onMouseDown={(e) => e.stopPropagation()}
        style={{ boxShadow: "var(--shadow-popover)" }}
        className="absolute right-8 top-[42px] z-[999] w-[372px] rounded-2xl bg-[var(--bg-popover)] backdrop-blur-md border border-[var(--border-popover)] p-4"
      >
        <div className="flex items-center justify-between mb-2.5">
          <div className="flex items-center gap-2">
            <Download className="w-4 h-4 text-[var(--accent)]" />
            <h3 className="text-[13.5px] font-semibold text-[var(--text-primary)]">
              {t.downloads.title}
            </h3>
          </div>
          {downloads.length > 0 && (
            <button
              type="button"
              onClick={clearDownloads}
              className="text-[11.5px] text-[var(--text-secondary)] hover:text-[var(--danger)] flex items-center gap-1 cursor-pointer"
            >
              <Trash2 className="w-3 h-3" />
              <span>{t.downloads.clearList}</span>
            </button>
          )}
        </div>

        <div className="max-h-80 overflow-y-auto space-y-2">
          {downloads.length === 0 ? (
            <div className="py-8 text-center text-[12.5px] text-[var(--text-muted)]">
              {t.downloads.empty}
            </div>
          ) : (
            downloads.map((d) => {
              const isActive = d.status === "in_progress" || d.status === "downloading";
              const isDone = d.status === "completed";
              const isMissing = Boolean(missingIds[d.id]);
              const pct =
                d.totalBytes > 0
                  ? Math.min(100, Math.round((d.receivedBytes / d.totalBytes) * 100))
                  : 0;

              const statusLabel = isActive
                ? d.totalBytes > 0
                  ? `${pct}% · ${formatBytes(d.receivedBytes)} / ${formatBytes(d.totalBytes)}`
                  : `${t.downloads.downloading} · ${formatBytes(d.receivedBytes)}`
                : isMissing
                ? t.downloads.fileNotFound
                : isDone
                ? `${t.downloads.completed} · ${formatBytes(d.totalBytes || d.receivedBytes)}`
                : d.status === "cancelled"
                ? t.downloads.cancelled
                : t.downloads.interrupted;

              return (
                <div
                  key={d.id}
                  className="p-2.5 rounded-xl bg-[var(--bg-input)] border border-[var(--border-hairline)] space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div
                        dir="auto"
                        className="text-[12.5px] font-medium text-[var(--text-primary)] truncate"
                      >
                        {d.filename}
                      </div>
                      <div className="text-[11px] font-mono flex items-center gap-1.5">
                        {isMissing && (
                          <AlertCircle className="w-3 h-3 text-[var(--danger)] shrink-0" />
                        )}
                        <span
                          className={
                            isMissing
                              ? "text-[var(--danger)]"
                              : isDone
                              ? "text-[var(--shield-green)]"
                              : isActive
                              ? "text-[var(--accent)]"
                              : "text-[var(--text-muted)]"
                          }
                        >
                          {statusLabel}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {isActive ? (
                        <button
                          type="button"
                          onClick={() =>
                            invoke("cancel_download", { id: d.id }).catch((e) =>
                              showToast(String(e), "error")
                            )
                          }
                          title={t.downloads.cancel}
                          className="p-1.5 rounded-lg hover:bg-[var(--danger-soft)] text-[var(--text-secondary)] hover:text-[var(--danger)] cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      ) : (
                        <>
                          {d.filepath && isDone && !isMissing && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleOpen(d.id, d.filepath)}
                                title={t.downloads.open}
                                className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleShowFolder(d.id, d.filepath)}
                                title={t.downloads.showInFolder}
                                className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                              >
                                <FolderOpen className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => removeDownload(d.id)}
                            title={t.downloads.remove}
                            className="p-1.5 rounded-lg hover:bg-[var(--danger-soft)] text-[var(--text-muted)] hover:text-[var(--danger)] cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {isActive && (
                    <div className="h-1 w-full rounded-full bg-[var(--bg-hover)] overflow-hidden">
                      <div
                        style={{ width: d.totalBytes > 0 ? `${pct}%` : "45%" }}
                        className={`h-full bg-[var(--accent)] transition-all duration-150 ${
                          d.totalBytes <= 0 ? "animate-pulse" : ""
                        }`}
                      />
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </>
  );
};
