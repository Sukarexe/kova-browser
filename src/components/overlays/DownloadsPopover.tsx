import React from "react";
import { invoke } from "@tauri-apps/api/core";
import { Download, ExternalLink, FolderOpen, Trash2, X } from "lucide-react";
import { useKovaStore } from "../../store/useKovaStore";
import { useOverlayGuard } from "../../hooks/useOverlayGuard";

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
  const showToast = useKovaStore((s) => s.showToast);

  useOverlayGuard("downloads-popover", open);

  if (!open) return null;

  return (
    <>
      <div className="fixed inset-0 z-[998]" onClick={() => setOpen(false)} />
      <div
        data-no-drag="true"
        onMouseDown={(e) => e.stopPropagation()}
        style={{ boxShadow: "var(--shadow-popover)" }}
        className="absolute right-8 top-[40px] z-[999] w-[360px] rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-3.5"
      >
        <div className="flex items-center justify-between mb-2.5">
          <div className="flex items-center gap-2">
            <Download className="w-4 h-4 text-[var(--accent)]" />
            <h3 className="text-[13px] font-semibold text-[var(--text-primary)]">Downloads</h3>
          </div>
          {downloads.length > 0 && (
            <button
              type="button"
              onClick={clearDownloads}
              className="text-[11px] text-[var(--text-secondary)] hover:text-[var(--danger)] flex items-center gap-1 cursor-pointer"
            >
              <Trash2 className="w-3 h-3" />
              <span>Clear</span>
            </button>
          )}
        </div>

        <div className="max-h-80 overflow-y-auto space-y-2">
          {downloads.length === 0 ? (
            <div className="py-8 text-center text-[12px] text-[var(--text-muted)]">
              No downloads yet.
            </div>
          ) : (
            downloads.map((d) => {
              const isActive = d.status === "in_progress" || d.status === "downloading";
              const isDone = d.status === "completed";
              const pct =
                d.totalBytes > 0
                  ? Math.min(100, Math.round((d.receivedBytes / d.totalBytes) * 100))
                  : 0;

              return (
                <div
                  key={d.id}
                  className="p-2.5 rounded-xl bg-[var(--bg-input)] border border-[var(--border-hairline)] space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="text-[12.5px] font-medium text-[var(--text-primary)] truncate">
                        {d.filename}
                      </div>
                      <div className="text-[11px] font-mono flex items-center gap-1.5">
                        <span
                          className={
                            isDone
                              ? "text-[var(--shield-green)]"
                              : isActive
                              ? "text-[var(--accent)]"
                              : "text-[var(--text-muted)]"
                          }
                        >
                          {isActive
                            ? d.totalBytes > 0
                              ? `${pct}% · ${formatBytes(d.receivedBytes)} / ${formatBytes(d.totalBytes)}`
                              : `Downloading · ${formatBytes(d.receivedBytes)}`
                            : isDone
                            ? `Completed · ${formatBytes(d.totalBytes || d.receivedBytes)}`
                            : d.status}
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
                          title="Cancel download"
                          className="p-1.5 rounded-lg hover:bg-[var(--danger-soft)] text-[var(--text-secondary)] hover:text-[var(--danger)] cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      ) : (
                        d.filepath &&
                        isDone && (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                invoke("open_download_file", { filepath: d.filepath }).catch((e) =>
                                  showToast(String(e), "error")
                                )
                              }
                              title="Open file"
                              className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                invoke("show_in_explorer", { filepath: d.filepath }).catch((e) =>
                                  showToast(String(e), "error")
                                )
                              }
                              title="Show in Explorer"
                              className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                            >
                              <FolderOpen className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )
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
