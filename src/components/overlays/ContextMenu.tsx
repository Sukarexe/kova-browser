import React from "react";
import { Copy, Moon, Pin, RotateCcw, RotateCw, Trash2, VolumeX, X } from "lucide-react";
import { useKovaStore } from "../../store/useKovaStore";
import { useT } from "../../i18n/translations";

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
  const closeOtherTabs = useKovaStore((s) => s.closeOtherTabs);
  const reopenClosedTab = useKovaStore((s) => s.reopenClosedTab);
  const t = useT();

  if (!menu) return null;
  const tab = tabs.find((tb) => tb.id === menu.tabId);
  if (!tab) return null;

  const btnCls =
    "w-full px-3 py-1.5 rounded-lg flex items-center gap-2 text-[12px] text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer text-start";

  return (
    <>
      <div className="fixed inset-0 z-[1400]" onClick={() => setMenu(null)} />
      <div
        style={{
          left: Math.min(menu.x, window.innerWidth - 224),
          top: Math.min(menu.y, window.innerHeight - 310),
          boxShadow: "var(--shadow-popover)",
        }}
        className="fixed z-[1401] w-[216px] rounded-xl bg-[var(--bg-surface)] border border-[var(--border-strong)] p-1.5"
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
          <span>{t.tabMenu.reload}</span>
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
          <span>{t.tabMenu.duplicate}</span>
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
          <span>{tab.isPinned ? t.tabMenu.unpin : t.tabMenu.pin}</span>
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
          <span>{tab.isMuted ? t.tabMenu.unmute : t.tabMenu.mute}</span>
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
          <span>{t.tabMenu.sleep}</span>
        </button>
        <div className="my-1 border-t border-[var(--border-hairline)]" />
        <button
          type="button"
          className={btnCls}
          onClick={() => {
            setMenu(null);
            reopenClosedTab();
          }}
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>{t.tabMenu.reopenClosed}</span>
        </button>
        <button
          type="button"
          className={btnCls}
          onClick={() => {
            setMenu(null);
            closeOtherTabs(tab.id);
          }}
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span>{t.tabMenu.closeOthers}</span>
        </button>
        <button
          type="button"
          className={`${btnCls} text-[var(--danger)] hover:bg-[var(--danger-soft)]`}
          onClick={() => {
            setMenu(null);
            closeTab(tab.id);
          }}
        >
          <X className="w-3.5 h-3.5" />
          <span>{t.tabMenu.close}</span>
        </button>
      </div>
    </>
  );
};
