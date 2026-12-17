import React from "react";
import { invoke } from "@tauri-apps/api/core";
import { Download, ExternalLink, FolderOpen, Trash2 } from "lucide-react";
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

  useOverlayGuard("downloads-popover", open);

  if (!open) return null;

  return (
    <>
      <div className="fixed inset-0 z-[998]" onClick={() => setOpen(false)} />
      <div
        data-no-drag="true"
        onMouseDown={(e) => e.stopPropagation()}
        style={{ boxShadow: "var(--shadow-popover)" }}
        className="absolute right-8 top-[40px] z-[999] w-[340px] rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-3.5"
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

        <div className="max-h-72 overflow-y-auto space-y-2">
          {downloads.length === 0 ? (
            <div className="py-8 text-center text-[12px] text-[var(--text-muted)]">
              No downloads yet.
            </div>
          ) : (
            downloads.map((d) => (
              <div
                key={d.id}
                className="p-2.5 rounded-xl bg-[var(--bg-input)] border border-[var(--border-hairline)] flex items-center justify-between gap-2"
              >
                <div className="min-w-0 flex-1">
                  <div className="text-[12.5px] font-medium text-[var(--text-primary)] truncate">
                    {d.filename}
                  </div>
                  <div className="text-[11px] font-mono text-[var(--text-secondary)]">
                    {d.status} · {formatBytes(d.totalBytes || d.receivedBytes)}
                  </div>
                </div>
                {d.filepath && (
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => invoke("open_download_file", { filepath: d.filepath }).catch(() => {})}
                      title="Open file"
                      className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => invoke("show_in_explorer", { filepath: d.filepath }).catch(() => {})}
                      title="Show in Explorer"
                      className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      <FolderOpen className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </>
  );
};
