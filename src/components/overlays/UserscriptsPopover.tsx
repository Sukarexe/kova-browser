import { useEffect, useRef } from "react";
import { CodeIcon, PlusIcon, TrashIcon, XMarkIcon } from "../icons/SFSymbols";
import { useBrowserStore } from "../../store/useBrowserStore";

export function UserscriptsPopover() {
  const activePopover = useBrowserStore((s) => s.activePopover);
  const setActivePopover = useBrowserStore((s) => s.setActivePopover);
  const userscripts = useBrowserStore((s) => s.userscripts);
  const toggleUserscript = useBrowserStore((s) => s.toggleUserscript);
  const deleteUserscript = useBrowserStore((s) => s.deleteUserscript);
  const openSettings = useBrowserStore((s) => s.openSettings);

  const popRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (activePopover !== "userscripts") return;
    const onDown = (e: MouseEvent) => {
      if (popRef.current && !popRef.current.contains(e.target as Node)) {
        setActivePopover("none");
      }
    };
    window.addEventListener("mousedown", onDown);
    return () => window.removeEventListener("mousedown", onDown);
  }, [activePopover, setActivePopover]);

  if (activePopover !== "userscripts") return null;

  return (
    <div
      ref={popRef}
      className="sequoia-popover-enter fixed top-[58px] right-24 z-50 w-80 rounded-[12px] p-3.5 backdrop-blur-3xl space-y-3"
      style={{
        backgroundColor: "var(--bg-popover)",
        boxShadow: "var(--shadow-popover)",
      }}
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <CodeIcon size={15} className="text-[var(--accent-blue)]" />
          <span className="text-[13px] font-semibold text-[var(--text-primary)]">
            Userscripts
          </span>
        </div>
        <button
          type="button"
          onClick={() => setActivePopover("none")}
          className="w-6 h-6 rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--tab-hover-bg)]"
        >
          <XMarkIcon size={12} />
        </button>
      </div>

      {userscripts.length === 0 ? (
        <div className="py-5 text-center text-[12px] text-[var(--text-secondary)]">
          No userscripts installed yet. Add custom JS/CSS tweaks in the Userscripts editor.
        </div>
      ) : (
        <div className="max-h-60 overflow-y-auto sequoia-scroll space-y-1.5">
          {userscripts.map((script) => (
            <div
              key={script.id}
              className="flex items-center justify-between gap-2 p-2 rounded-[8px]"
              style={{
                backgroundColor: "var(--bg-card)",
                boxShadow: "inset 0 0 0 0.5px var(--border-subtle)",
              }}
            >
              <div className="min-w-0 flex-1">
                <div className="text-[12.5px] font-medium truncate text-[var(--text-primary)]">
                  {script.name}
                </div>
                <div className="text-[10.5px] truncate text-[var(--text-secondary)]">
                  {script.matchPattern}
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => toggleUserscript(script.id)}
                  className="px-2 py-0.5 rounded-[6px] text-[11px] font-medium"
                  style={{
                    backgroundColor: script.enabled
                      ? "var(--accent-blue)"
                      : "var(--bg-url-bar)",
                    color: script.enabled ? "#FFFFFF" : "var(--text-secondary)",
                  }}
                >
                  {script.enabled ? "On" : "Off"}
                </button>
                <button
                  type="button"
                  title="Delete Userscript"
                  onClick={() => deleteUserscript(script.id)}
                  className="p-1 text-[#FF453A] hover:bg-[var(--tab-hover-bg)] rounded"
                >
                  <TrashIcon size={12} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <button
        type="button"
        onClick={() => openSettings("userscripts")}
        className="w-full flex items-center justify-center gap-1.5 py-1.5 rounded-[7px] text-[12px] font-medium text-white"
        style={{ backgroundColor: "var(--accent-blue)" }}
      >
        <PlusIcon size={13} />
        <span>Manage & Edit Userscripts</span>
      </button>
    </div>
  );
}
