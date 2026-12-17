import React from "react";
import { Copy, Moon, Pin, RotateCw, VolumeX, X } from "lucide-react";
import { useKovaStore } from "../../store/useKovaStore";
import { useOverlayGuard } from "../../hooks/useOverlayGuard";

export const ContextMenu: React.FC = () => {
  const menu = useKovaStore((s) => s.tabContextMenu);
  const setMenu = useKovaStore((s) => s.setTabContextMenu);
  const tabs = useKovaStore((s) => s.tabs);

  const reloadTab = useKovaStore((s) => s.reloadTab);
  const togglePinTab = useKovaStore((s) => s.togglePinTab);
  const toggleMuteTab = useKovaStore((s) => s.toggleMuteTab);
  const duplicateTab = useKovaStore((s) => s.duplicateTab);
  const sleepTab = useKovaStore((s) => s.sleepTab);
  const closeTab = useKovaStore((s) => s.closeTab);

  useOverlayGuard("tab-context-menu", Boolean(menu));

  if (!menu) return null;
  const tab = tabs.find((t) => t.id === menu.tabId);
  if (!tab) return null;

  const btnCls =
    "w-full px-3 py-1.5 rounded-lg flex items-center gap-2 text-[12px] text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer text-left";

  return (
    <>
      <div className="fixed inset-0 z-[1400]" onClick={() => setMenu(null)} />
      <div
        style={{
          left: Math.min(menu.x, window.innerWidth - 210),
          top: Math.min(menu.y, window.innerHeight - 230),
          boxShadow: "var(--shadow-popover)",
        }}
        className="fixed z-[1401] w-[196px] rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-1.5"
      >
        <button
          type="button"
          className={btnCls}
          onClick={() => {
            setMenu(null);
            reloadTab(tab.id);
          }}
        >
          <RotateCw className="w-3.5 h-3.5" />
          <span>Reload Tab</span>
        </button>
        <button
          type="button"
          className={btnCls}
          onClick={() => {
            setMenu(null);
            duplicateTab(tab.id);
          }}
        >
          <Copy className="w-3.5 h-3.5" />
          <span>Duplicate Tab</span>
        </button>
        <button
          type="button"
          className={btnCls}
          onClick={() => {
            setMenu(null);
            togglePinTab(tab.id);
          }}
        >
          <Pin className="w-3.5 h-3.5" />
          <span>{tab.isPinned ? "Unpin Tab" : "Pin Tab"}</span>
        </button>
        <button
          type="button"
          className={btnCls}
          onClick={() => {
            setMenu(null);
            toggleMuteTab(tab.id);
          }}
        >
          <VolumeX className="w-3.5 h-3.5" />
          <span>{tab.isMuted ? "Unmute Tab" : "Mute Tab"}</span>
        </button>
        <button
          type="button"
          className={btnCls}
          onClick={() => {
            setMenu(null);
            sleepTab(tab.id);
          }}
        >
          <Moon className="w-3.5 h-3.5" />
          <span>Sleep Tab (Free RAM)</span>
        </button>
        <div className="my-1 border-t border-[var(--border-hairline)]" />
        <button
          type="button"
          className={`${btnCls} text-[var(--danger)]`}
          onClick={() => {
            setMenu(null);
            closeTab(tab.id);
          }}
        >
          <X className="w-3.5 h-3.5" />
          <span>Close Tab</span>
        </button>
      </div>
    </>
  );
};
