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
  PlusSquare,
  Settings,
  StickyNote,
  X,
  Zap,
} from "lucide-react";
import { useKovaStore } from "../../store/useKovaStore";
import { useT } from "../../i18n/translations";

export const OverflowMenu: React.FC = () => {
  const open = useKovaStore((s) => s.overflowOpen);
  const setOpen = useKovaStore((s) => s.setOverflowOpen);
  const activeTabId = useKovaStore((s) => s.activeTabId);
  const privacyBlur = useKovaStore((s) => s.privacyBlur);
  const bookmarksBarVisible = useKovaStore((s) => s.bookmarksBarVisible);

  const createTab = useKovaStore((s) => s.createTab);
  const toggleSplitView = useKovaStore((s) => s.toggleSplitView);
  const toggleReaderMode = useKovaStore((s) => s.toggleReaderMode);
  const captureScreenshot = useKovaStore((s) => s.captureScreenshot);
  const togglePrivacyBlur = useKovaStore((s) => s.togglePrivacyBlur);
  const setBookmarksBarVisible = useKovaStore((s) => s.setBookmarksBarVisible);
  const setDownloadsOpen = useKovaStore((s) => s.setDownloadsOpen);
  const setNotesOpen = useKovaStore((s) => s.setNotesOpen);
  const setBookmarksOpen = useKovaStore((s) => s.setBookmarksOpen);
  const setHistoryOpen = useKovaStore((s) => s.setHistoryOpen);
  const setCommandPaletteOpen = useKovaStore((s) => s.setCommandPaletteOpen);
  const openSettings = useKovaStore((s) => s.openSettings);
  const openDevTools = useKovaStore((s) => s.openDevTools);
  const purgeRamNow = useKovaStore((s) => s.purgeRamNow);
  const t = useT();

  if (!open) return null;

  const itemCls =
    "w-full flex items-center justify-between gap-3 px-3 py-2 text-[12.5px] text-[var(--text-primary)] hover:bg-[var(--bg-hover)] rounded-lg transition-colors cursor-pointer text-start";

  return (
    <aside
      data-no-drag="true"
      className="w-[276px] h-full shrink-0 bg-[var(--bg-surface)] border-s border-[var(--border-hairline)] flex flex-col overflow-hidden"
    >
      <div className="h-11 px-3.5 flex items-center justify-between border-b border-[var(--border-hairline)] shrink-0">
        <span className="text-[13px] font-semibold text-[var(--text-primary)]">{t.toolbar.menu}</span>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="p-1 rounded-lg hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-2 space-y-0.5">
        <button
          type="button"
          className={itemCls}
          onClick={() => {
            setOpen(false);
            createTab("kova://start", true);
          }}
        >
          <span className="flex items-center gap-2">
            <PlusSquare className="w-3.5 h-3.5 text-[var(--accent)]" strokeWidth={1.6} />
            {t.menu.newPrivate}
          </span>
          <span dir="ltr" className="text-[10.5px] font-mono text-[var(--text-muted)]">Ctrl+Shift+N</span>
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
            {t.menu.splitView}
          </span>
          <span dir="ltr" className="text-[10.5px] font-mono text-[var(--text-muted)]">Ctrl+Shift+S</span>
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
            {t.menu.commandPalette}
          </span>
          <span dir="ltr" className="text-[10.5px] font-mono text-[var(--text-muted)]">Ctrl+K</span>
        </button>

        <div className="my-1.5 border-t border-[var(--border-hairline)]" />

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
            {t.menu.readerMode}
          </span>
          <span dir="ltr" className="text-[10.5px] font-mono text-[var(--text-muted)]">Ctrl+Shift+R</span>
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
            {t.menu.screenshot}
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
            {privacyBlur ? t.menu.revealPages : t.menu.privacyBlur}
          </span>
        </button>

        <div className="my-1.5 border-t border-[var(--border-hairline)]" />

        <button
          type="button"
          className={itemCls}
          onClick={() => {
            setOpen(false);
            setBookmarksBarVisible(!bookmarksBarVisible);
          }}
        >
          <span className="flex items-center gap-2">
            <Bookmark className="w-3.5 h-3.5 text-[var(--accent)]" strokeWidth={1.6} />
            {t.menu.bookmarksBar}
          </span>
          <span dir="ltr" className="text-[10.5px] font-mono text-[var(--text-muted)]">Ctrl+Shift+B</span>
        </button>

        <button type="button" className={itemCls} onClick={() => setBookmarksOpen(true)}>
          <span className="flex items-center gap-2">
            <Bookmark className="w-3.5 h-3.5 text-[var(--text-secondary)]" strokeWidth={1.6} />
            {t.menu.bookmarks}
          </span>
          <span dir="ltr" className="text-[10.5px] font-mono text-[var(--text-muted)]">Ctrl+B</span>
        </button>

        <button type="button" className={itemCls} onClick={() => setHistoryOpen(true)}>
          <span className="flex items-center gap-2">
            <History className="w-3.5 h-3.5 text-[var(--text-secondary)]" strokeWidth={1.6} />
            {t.menu.history}
          </span>
          <span dir="ltr" className="text-[10.5px] font-mono text-[var(--text-muted)]">Ctrl+H</span>
        </button>

        <button type="button" className={itemCls} onClick={() => setDownloadsOpen(true)}>
          <span className="flex items-center gap-2">
            <Download className="w-3.5 h-3.5 text-[var(--text-secondary)]" strokeWidth={1.6} />
            {t.menu.downloads}
          </span>
          <span dir="ltr" className="text-[10.5px] font-mono text-[var(--text-muted)]">Ctrl+J</span>
        </button>

        <button type="button" className={itemCls} onClick={() => setNotesOpen(true)}>
          <span className="flex items-center gap-2">
            <StickyNote className="w-3.5 h-3.5 text-[var(--text-secondary)]" strokeWidth={1.6} />
            {t.menu.notes}
          </span>
        </button>

        <div className="my-1.5 border-t border-[var(--border-hairline)]" />

        <button
          type="button"
          className={itemCls}
          onClick={() => {
            setOpen(false);
            purgeRamNow();
          }}
        >
          <span className="flex items-center gap-2">
            <Zap className="w-3.5 h-3.5 text-[var(--status-ok)]" strokeWidth={1.6} />
            {t.menu.saveMemory}
          </span>
        </button>

        <button type="button" className={itemCls} onClick={() => openSettings("import")}>
          <span className="flex items-center gap-2">
            <Import className="w-3.5 h-3.5 text-[var(--accent)]" strokeWidth={1.6} />
            {t.menu.importData}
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
            {t.menu.devTools}
          </span>
          <span dir="ltr" className="text-[10.5px] font-mono text-[var(--text-muted)]">F12</span>
        </button>

        <button type="button" className={itemCls} onClick={() => openSettings("general")}>
          <span className="flex items-center gap-2">
            <Settings className="w-3.5 h-3.5 text-[var(--text-secondary)]" strokeWidth={1.6} />
            {t.menu.settings}
          </span>
          <span dir="ltr" className="text-[10.5px] font-mono text-[var(--text-muted)]">Ctrl+,</span>
        </button>
      </div>
    </aside>
  );
};
