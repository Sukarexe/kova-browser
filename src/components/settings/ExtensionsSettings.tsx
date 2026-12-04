import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import { CodeIcon, FolderIcon, PuzzleIcon, TrashIcon } from "../icons/SFSymbols";
import type { ExtensionItem } from "../../types/browser";

interface ExtensionsSettingsProps {
  onSwitchToUserscripts: () => void;
}

export function ExtensionsSettings({
  onSwitchToUserscripts,
}: ExtensionsSettingsProps) {
  const [extensions, setExtensions] = useState<ExtensionItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadExtensions = async () => {
    try {
      const list = await invoke<ExtensionItem[]>("list_extensions");
      setExtensions(list);
    } catch (err) {
      setError(String(err));
    }
  };

  useEffect(() => {
    loadExtensions();
  }, []);

  const handleLoadUnpacked = async () => {
    setError(null);
    try {
      const selected = await open({
        directory: true,
        multiple: false,
        title: "Select Unpacked Chrome Extension Folder (contains manifest.json)",
      });
      if (!selected || Array.isArray(selected)) return;
      setLoading(true);
      await invoke<ExtensionItem>("install_unpacked_extension", {
        folderPath: selected,
      });
      await loadExtensions();
    } catch (err) {
      setError(String(err));
    } finally {
      setLoading(false);
    }
  };

  const handleToggle = async (id: string) => {
    setError(null);
    try {
      const updated = await invoke<ExtensionItem>("toggle_extension", { id });
      setExtensions((prev) =>
        prev.map((item) => (item.id === id ? updated : item))
      );
    } catch (err) {
      setError(String(err));
    }
  };

  const handleRemove = async (id: string) => {
    setError(null);
    try {
      await invoke("remove_extension", { id });
      setExtensions((prev) => prev.filter((item) => item.id !== id));
    } catch (err) {
      setError(String(err));
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h3 className="text-[14px] font-semibold text-[var(--text-primary)]">
            Chrome Extensions (WebView2 Native)
          </h3>
          <p className="text-[11.5px] text-[var(--text-secondary)] mt-0.5">
            Load unpacked Manifest V2/V3 Chrome extension folders containing a{" "}
            <code className="text-[11px]">manifest.json</code>.
          </p>
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={handleLoadUnpacked}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[8px] text-[12px] font-semibold text-white shrink-0 disabled:opacity-60"
          style={{ backgroundColor: "var(--accent-blue)" }}
        >
          <FolderIcon size={13} />
          <span>{loading ? "Loading..." : "Load Unpacked Extension (Folder)"}</span>
        </button>
      </div>

      {error && (
        <div className="rounded-[9px] px-3 py-2 text-[12px] text-[#FF453A] bg-[#FF453A]/10">
          {error}
        </div>
      )}

      {extensions.length === 0 ? (
        <div
          className="rounded-[12px] p-6 text-center space-y-2"
          style={{
            backgroundColor: "var(--bg-card)",
            boxShadow: "inset 0 0 0 0.5px var(--border-subtle)",
          }}
        >
          <div className="w-10 h-10 mx-auto rounded-full flex items-center justify-center bg-[var(--bg-url-bar)] text-[var(--accent-blue)]">
            <PuzzleIcon size={18} />
          </div>
          <div className="text-[13px] font-medium text-[var(--text-primary)]">
            No Chrome extensions loaded yet
          </div>
          <div className="text-[11.5px] text-[var(--text-secondary)] max-w-md mx-auto">
            Pick an extracted extension folder from Chrome/Brave (or your
            Downloads folder). Native WebView2 extension support runs alongside
            Kova&apos;s automatic content-script injector.
          </div>
        </div>
      ) : (
        <div className="space-y-2">
          {extensions.map((ext) => (
            <div
              key={ext.id}
              className="rounded-[11px] p-3.5 flex items-start justify-between gap-3"
              style={{
                backgroundColor: "var(--bg-card)",
                boxShadow: "inset 0 0 0 0.5px var(--border-subtle)",
              }}
            >
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-[13px] font-semibold text-[var(--text-primary)]">
                    {ext.name}
                  </span>
                  <span className="px-1.5 py-[1px] rounded-[5px] text-[10px] font-medium bg-[var(--bg-url-bar)] text-[var(--text-secondary)]">
                    v{ext.version}
                  </span>
                  <span
                    className="px-1.5 py-[1px] rounded-[5px] text-[10px] font-medium"
                    style={{
                      backgroundColor: ext.webviewExtId
                        ? "rgba(48, 209, 88, 0.16)"
                        : "rgba(10, 132, 255, 0.14)",
                      color: ext.webviewExtId ? "#30D158" : "var(--accent-blue)",
                    }}
                  >
                    {ext.webviewExtId
                      ? "WebView2 Native"
                      : ext.hasContentScripts
                      ? "Content Scripts"
                      : "Loaded on Next Tab"}
                  </span>
                </div>
                {ext.description && (
                  <p className="text-[11.5px] text-[var(--text-secondary)] line-clamp-2">
                    {ext.description}
                  </p>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleToggle(ext.id)}
                  className="px-2.5 py-1 rounded-[7px] text-[11.5px] font-medium"
                  style={{
                    backgroundColor: ext.enabled
                      ? "var(--accent-blue)"
                      : "var(--bg-url-bar)",
                    color: ext.enabled ? "#FFFFFF" : "var(--text-secondary)",
                  }}
                >
                  {ext.enabled ? "Enabled" : "Disabled"}
                </button>
                <button
                  type="button"
                  title="Remove Extension"
                  onClick={() => handleRemove(ext.id)}
                  className="w-7 h-7 rounded-[7px] flex items-center justify-center text-[#FF453A] hover:bg-[var(--tab-hover-bg)]"
                >
                  <TrashIcon size={13} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <div
        className="rounded-[10px] px-3.5 py-2.5 flex items-center justify-between gap-3"
        style={{
          backgroundColor: "var(--bg-card)",
          boxShadow: "inset 0 0 0 0.5px var(--border-subtle)",
        }}
      >
        <div className="flex items-center gap-2 text-[11.5px] text-[var(--text-secondary)]">
          <CodeIcon size={14} className="text-[var(--accent-blue)] shrink-0" />
          <span>
            Have a single-file <code className="text-[11px]">.user.js</code>{" "}
            tweak? Manage lightweight scripts directly in Userscripts.
          </span>
        </div>
        <button
          type="button"
          onClick={onSwitchToUserscripts}
          className="px-2.5 py-1 rounded-[7px] text-[11.5px] font-medium text-[var(--accent-blue)] hover:bg-[var(--tab-hover-bg)] shrink-0"
        >
          Open Userscripts
        </button>
      </div>
    </div>
  );
}
