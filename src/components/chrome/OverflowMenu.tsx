import React from "react";
import {
  Bookmark,
  BookOpen,
  Camera,
  Code2,
  Columns2,
  Command,
  Download,
  EyeOff,
  History,
  Import,
  Layers,
  PlusSquare,
  Settings,
  StickyNote,
  Zap,
} from "lucide-react";
import { useKovaStore } from "../../store/useKovaStore";
import { useOverlayGuard } from "../../hooks/useOverlayGuard";

export const OverflowMenu: React.FC = () => {
  const open = useKovaStore((s) => s.overflowOpen);
  const setOpen = useKovaStore((s) => s.setOverflowOpen);
  const activeTabId = useKovaStore((s) => s.activeTabId);
  const privacyBlur = useKovaStore((s) => s.privacyBlur);

  const createTab = useKovaStore((s) => s.createTab);
  const toggleSplitView = useKovaStore((s) => s.toggleSplitView);
  const toggleReaderMode = useKovaStore((s) => s.toggleReaderMode);
  const captureScreenshot = useKovaStore((s) => s.captureScreenshot);
  const togglePrivacyBlur = useKovaStore((s) => s.togglePrivacyBlur);
  const setDownloadsOpen = useKovaStore((s) => s.setDownloadsOpen);
  const setNotesOpen = useKovaStore((s) => s.setNotesOpen);
  const setBookmarksOpen = useKovaStore((s) => s.setBookmarksOpen);
  const setHistoryOpen = useKovaStore((s) => s.setHistoryOpen);
  const setCommandPaletteOpen = useKovaStore((s) => s.setCommandPaletteOpen);
  const setMigratorOpen = useKovaStore((s) => s.setMigratorOpen);
  const openSettings = useKovaStore((s) => s.openSettings);
  const openDevTools = useKovaStore((s) => s.openDevTools);
  const purgeRamNow = useKovaStore((s) => s.purgeRamNow);
  const organizeTabsWithAi = useKovaStore((s) => s.organizeTabsWithAi);

  useOverlayGuard("overflow-menu", open);

  if (!open) return null;

  const itemCls =
    "w-full flex items-center justify-between gap-3 px-3 py-1.5 text-[12.5px] text-[var(--text-primary)] hover:bg-[var(--bg-hover)] rounded-lg transition-colors cursor-pointer text-left";

  return (
    <>
      <div className="fixed inset-0 z-[998]" onClick={() => setOpen(false)} />
      <div
        data-no-drag="true"
        onMouseDown={(e) => e.stopPropagation()}
        style={{ boxShadow: "var(--shadow-popover)" }}
        className="absolute right-2 top-[40px] z-[999] w-[256px] rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-1.5"
      >
        <button
          type="button"
          className={itemCls}
          onClick={() => {
            setOpen(false);
            createTab("kova://start", true);
          }}
        >
          <span className="flex items-center gap-2">
            <PlusSquare className="w-3.5 h-3.5 text-[#a855f7]" strokeWidth={1.6} />
            New Private Tab
          </span>
          <span className="text-[11px] font-mono text-[var(--text-muted)]">Ctrl+Shift+N</span>
        </button>

        <button
          type="button"
          className={itemCls}
          onClick={() => {
            setOpen(false);
            toggleSplitView();
          }}
        >
          <span className="flex items-center gap-2">
            <Columns2 className="w-3.5 h-3.5 text-[var(--accent)]" strokeWidth={1.6} />
            Split Screen View
          </span>
          <span className="text-[11px] font-mono text-[var(--text-muted)]">Ctrl+Shift+S</span>
        </button>

        <button
          type="button"
          className={itemCls}
          onClick={() => {
            setOpen(false);
            setCommandPaletteOpen(true);
          }}
        >
          <span className="flex items-center gap-2">
            <Command className="w-3.5 h-3.5 text-[var(--text-secondary)]" strokeWidth={1.6} />
            Command Palette
          </span>
          <span className="text-[11px] font-mono text-[var(--text-muted)]">Ctrl+K</span>
        </button>

        <div className="my-1 border-t border-[var(--border-hairline)]" />

        <button
          type="button"
          className={itemCls}
          onClick={() => {
            setOpen(false);
            toggleReaderMode(activeTabId ?? undefined);
          }}
        >
          <span className="flex items-center gap-2">
            <BookOpen className="w-3.5 h-3.5 text-[var(--text-secondary)]" strokeWidth={1.6} />
            Reader Mode
          </span>
          <span className="text-[11px] font-mono text-[var(--text-muted)]">Ctrl+Shift+R</span>
        </button>

        <button
          type="button"
          className={itemCls}
          onClick={() => {
            setOpen(false);
            captureScreenshot();
          }}
        >
          <span className="flex items-center gap-2">
            <Camera className="w-3.5 h-3.5 text-[var(--text-secondary)]" strokeWidth={1.6} />
            Capture Screenshot
          </span>
        </button>

        <button
          type="button"
          className={itemCls}
          onClick={() => {
            setOpen(false);
            togglePrivacyBlur();
          }}
        >
          <span className="flex items-center gap-2">
            <EyeOff className="w-3.5 h-3.5 text-[var(--text-secondary)]" strokeWidth={1.6} />
            {privacyBlur ? "Disable Privacy Blur" : "Privacy Blur Mode"}
          </span>
          <span className="text-[11px] font-mono text-[var(--text-muted)]">Ctrl+Shift+B</span>
        </button>

        <div className="my-1 border-t border-[var(--border-hairline)]" />

        <button
          type="button"
          className={itemCls}
          onClick={() => setBookmarksOpen(true)}
        >
          <span className="flex items-center gap-2">
            <Bookmark className="w-3.5 h-3.5 text-[var(--text-secondary)]" strokeWidth={1.6} />
            Bookmarks
          </span>
          <span className="text-[11px] font-mono text-[var(--text-muted)]">Ctrl+B</span>
        </button>

        <button
          type="button"
          className={itemCls}
          onClick={() => setHistoryOpen(true)}
        >
          <span className="flex items-center gap-2">
            <History className="w-3.5 h-3.5 text-[var(--text-secondary)]" strokeWidth={1.6} />
            History
          </span>
          <span className="text-[11px] font-mono text-[var(--text-muted)]">Ctrl+H</span>
        </button>

        <button
          type="button"
          className={itemCls}
          onClick={() => setDownloadsOpen(true)}
        >
          <span className="flex items-center gap-2">
            <Download className="w-3.5 h-3.5 text-[var(--text-secondary)]" strokeWidth={1.6} />
            Downloads
          </span>
          <span className="text-[11px] font-mono text-[var(--text-muted)]">Ctrl+J</span>
        </button>

        <button
          type="button"
          className={itemCls}
          onClick={() => setNotesOpen(true)}
        >
          <span className="flex items-center gap-2">
            <StickyNote className="w-3.5 h-3.5 text-[var(--text-secondary)]" strokeWidth={1.6} />
            Quick Notes
          </span>
        </button>

        <div className="my-1 border-t border-[var(--border-hairline)]" />

        <button
          type="button"
          className={itemCls}
          onClick={() => {
            setOpen(false);
            organizeTabsWithAi();
          }}
        >
          <span className="flex items-center gap-2">
            <Layers className="w-3.5 h-3.5 text-[var(--accent)]" strokeWidth={1.6} />
            Organize Tabs Smartly
          </span>
        </button>

        <button
          type="button"
          className={itemCls}
          onClick={() => {
            setOpen(false);
            purgeRamNow();
          }}
        >
          <span className="flex items-center gap-2">
            <Zap className="w-3.5 h-3.5 text-[var(--shield-green)]" strokeWidth={1.6} />
            Sleep Idle Tabs &amp; Purge RAM
          </span>
        </button>

        <button
          type="button"
          className={itemCls}
          onClick={() => setMigratorOpen(true)}
        >
          <span className="flex items-center gap-2">
            <Import className="w-3.5 h-3.5 text-[#f97316]" strokeWidth={1.6} />
            Import from Brave...
          </span>
        </button>

        <button
          type="button"
          className={itemCls}
          onClick={() => {
            setOpen(false);
            openDevTools();
          }}
        >
          <span className="flex items-center gap-2">
            <Code2 className="w-3.5 h-3.5 text-[var(--text-secondary)]" strokeWidth={1.6} />
            Developer Tools
          </span>
          <span className="text-[11px] font-mono text-[var(--text-muted)]">F12</span>
        </button>

        <button
          type="button"
          className={itemCls}
          onClick={() => openSettings("general")}
        >
          <span className="flex items-center gap-2">
            <Settings className="w-3.5 h-3.5 text-[var(--text-secondary)]" strokeWidth={1.6} />
            Kova Settings
          </span>
          <span className="text-[11px] font-mono text-[var(--text-muted)]">Ctrl+,</span>
        </button>
      </div>
    </>
  );
};
