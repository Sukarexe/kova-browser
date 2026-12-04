import { useEffect, useRef, useState } from "react";
import {
  DownloadsIcon,
  FolderIcon,
  TrashIcon,
  XMarkIcon,
} from "../icons/SFSymbols";
import { useBrowserStore } from "../../store/useBrowserStore";

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  let idx = 0;
  let val = bytes;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  return `${val.toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`;
}

export function DownloadsPopover() {
  const activePopover = useBrowserStore((s) => s.activePopover);
  const setActivePopover = useBrowserStore((s) => s.setActivePopover);
  const downloads = useBrowserStore((s) => s.downloads);
  const openDownloadFile = useBrowserStore((s) => s.openDownloadFile);
  const showDownloadInExplorer = useBrowserStore((s) => s.showDownloadInExplorer);
  const clearDownloads = useBrowserStore((s) => s.clearDownloads);
  const startDownload = useBrowserStore((s) => s.startDownload);

  const [manualUrl, setManualUrl] = useState("");
  const [downloading, setDownloading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const popRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (activePopover !== "downloads") return;
    const onDown = (e: MouseEvent) => {
      if (popRef.current && !popRef.current.contains(e.target as Node)) {
        setActivePopover("none");
      }
    };
    window.addEventListener("mousedown", onDown);
    return () => window.removeEventListener("mousedown", onDown);
  }, [activePopover, setActivePopover]);

  if (activePopover !== "downloads") return null;

  const handleManualDownload = async (e: React.FormEvent) => {
    e.preventDefault();
    const target = manualUrl.trim();
    if (!target) return;
    setDownloading(true);
    setErrorMsg(null);
    try {
      await startDownload(target);
      setManualUrl("");
    } catch (err) {
      setErrorMsg(String(err));
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div
      ref={popRef}
      className="sequoia-popover-enter fixed top-[58px] right-12 z-50 w-96 rounded-[12px] p-3.5 backdrop-blur-3xl space-y-3"
      style={{
        backgroundColor: "var(--bg-popover)",
        boxShadow: "var(--shadow-popover)",
      }}
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <DownloadsIcon size={15} className="text-[var(--accent-blue)]" />
          <span className="text-[13px] font-semibold text-[var(--text-primary)]">
            Downloads
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {downloads.length > 0 && (
            <button
              type="button"
              onClick={clearDownloads}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[6px] text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--tab-hover-bg)]"
            >
              <TrashIcon size={11} />
              Clear
            </button>
          )}
          <button
            type="button"
            onClick={() => setActivePopover("none")}
            className="w-6 h-6 rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--tab-hover-bg)]"
          >
            <XMarkIcon size={12} />
          </button>
        </div>
      </div>

      {/* Direct download URL form */}
      <form onSubmit={handleManualDownload} className="flex items-center gap-1.5">
        <input
          type="url"
          value={manualUrl}
          onChange={(e) => setManualUrl(e.target.value)}
          placeholder="Paste direct file URL to download..."
          className="flex-1 h-7 px-2.5 rounded-[7px] text-[12px] outline-none text-[var(--text-primary)]"
          style={{
            backgroundColor: "var(--bg-url-bar)",
            boxShadow: "inset 0 0 0 0.5px var(--border-subtle)",
          }}
        />
        <button
          type="submit"
          disabled={downloading || !manualUrl.trim()}
          className="h-7 px-2.5 rounded-[7px] text-[11.5px] font-medium text-white disabled:opacity-50"
          style={{ backgroundColor: "var(--accent-blue)" }}
        >
          {downloading ? "..." : "Get"}
        </button>
      </form>

      {errorMsg && (
        <div className="text-[11px] text-[#FF453A] px-1 truncate">{errorMsg}</div>
      )}

      {downloads.length === 0 ? (
        <div className="py-6 text-center text-[12px] text-[var(--text-secondary)]">
          No downloads yet. Files saved to your Downloads folder appear here.
        </div>
      ) : (
        <div className="max-h-72 overflow-y-auto sequoia-scroll space-y-1.5 pr-0.5">
          {downloads.map((item) => {
            const pct =
              item.totalBytes > 0
                ? Math.min(100, Math.round((item.receivedBytes / item.totalBytes) * 100))
                : item.status === "completed"
                ? 100
                : 0;

            return (
              <div
                key={item.id}
                className="rounded-[9px] p-2.5 transition-colors hover:bg-[var(--tab-hover-bg)]"
                style={{
                  backgroundColor: "var(--bg-card)",
                  boxShadow: "inset 0 0 0 0.5px var(--border-subtle)",
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => openDownloadFile(item.filepath)}
                    className="text-left min-w-0 flex-1"
                    title="Open file"
                  >
                    <div className="text-[12.5px] font-medium truncate text-[var(--text-primary)] hover:underline">
                      {item.filename}
                    </div>
                    <div className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                      {item.status === "downloading"
                        ? `${formatBytes(item.receivedBytes)}${
                            item.totalBytes > 0
                              ? ` of ${formatBytes(item.totalBytes)} (${pct}%)`
                              : ""
                          }`
                        : item.status === "completed"
                        ? `${formatBytes(item.totalBytes || item.receivedBytes)} · Completed`
                        : "Failed"}
                    </div>
                  </button>

                  <button
                    type="button"
                    title="Show in Explorer"
                    onClick={() => showDownloadInExplorer(item.filepath)}
                    className="sequoia-toolbar-btn !w-7 !h-7 shrink-0"
                  >
                    <FolderIcon size={14} />
                  </button>
                </div>

                {item.status === "downloading" && (
                  <div
                    className="mt-2 h-1 rounded-full overflow-hidden"
                    style={{ backgroundColor: "var(--bg-url-bar)" }}
                  >
                    <div
                      className="h-full transition-all duration-150"
                      style={{
                        width: `${pct || 25}%`,
                        backgroundColor: "var(--accent-blue)",
                      }}
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
