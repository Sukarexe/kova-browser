import React, { useEffect, useMemo, useState } from "react";
import {
  Bookmark,
  BookOpen,
  Camera,
  Columns2,
  EyeOff,
  Globe,
  Import,
  Layers,
  Layout,
  Moon,
  Plus,
  Search,
  Settings,
  Sun,
  Zap,
} from "lucide-react";
import { useKovaStore } from "../../store/useKovaStore";
import { useT } from "../../i18n/translations";

interface PaletteItem {
  id: string;
  label: string;
  category: string;
  shortcut?: string;
  icon: React.ReactNode;
  run: () => void;
}

export const CommandPalette: React.FC = () => {
  const open = useKovaStore((s) => s.commandPaletteOpen);
  const setOpen = useKovaStore((s) => s.setCommandPaletteOpen);
  const tabs = useKovaStore((s) => s.tabs);
  const workspaces = useKovaStore((s) => s.workspaces);
  const bookmarks = useKovaStore((s) => s.bookmarks);
  const theme = useKovaStore((s) => s.theme);
  const bookmarksBarVisible = useKovaStore((s) => s.bookmarksBarVisible);

  const activateTab = useKovaStore((s) => s.activateTab);
  const switchWorkspace = useKovaStore((s) => s.switchWorkspace);
  const createTab = useKovaStore((s) => s.createTab);
  const setTheme = useKovaStore((s) => s.setTheme);
  const setLayoutMode = useKovaStore((s) => s.setLayoutMode);
  const setBookmarksBarVisible = useKovaStore((s) => s.setBookmarksBarVisible);
  const toggleSplitView = useKovaStore((s) => s.toggleSplitView);
  const toggleReaderMode = useKovaStore((s) => s.toggleReaderMode);
  const togglePrivacyBlur = useKovaStore((s) => s.togglePrivacyBlur);
  const captureScreenshot = useKovaStore((s) => s.captureScreenshot);
  const purgeRamNow = useKovaStore((s) => s.purgeRamNow);
  const openSettings = useKovaStore((s) => s.openSettings);
  const navigateActive = useKovaStore((s) => s.navigateActive);
  const t = useT();

  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(0);

  useEffect(() => {
    if (open) {
      setQuery("");
      setSelected(0);
    }
  }, [open]);

  const items = useMemo<PaletteItem[]>(() => {
    const closeAnd = (fn: () => void) => () => {
      setOpen(false);
      fn();
    };

    const actions: PaletteItem[] = [
      {
        id: "act-new-tab",
        label: "New Tab",
        category: "Action",
        shortcut: "Ctrl+T",
        icon: <Plus className="w-4 h-4" />,
        run: closeAnd(() => createTab("kova://start")),
      },
      {
        id: "act-bookmarks-bar",
        label: bookmarksBarVisible ? "Hide Bookmarks Bar" : "Show Bookmarks Bar",
        category: "Bookmarks",
        shortcut: "Ctrl+Shift+B",
        icon: <Bookmark className="w-4 h-4 text-[var(--accent)]" />,
        run: closeAnd(() => setBookmarksBarVisible(!bookmarksBarVisible)),
      },
      {
        id: "act-split",
        label: "Toggle Split Screen",
        category: "Action",
        shortcut: "Ctrl+Shift+S",
        icon: <Columns2 className="w-4 h-4 text-[var(--accent)]" />,
        run: closeAnd(() => toggleSplitView()),
      },
      {
        id: "act-theme",
        label: `Switch Theme to ${theme === "dark" ? "Light" : "Dark"}`,
        category: "Look",
        icon: theme === "dark" ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />,
        run: closeAnd(() => setTheme(theme === "dark" ? "light" : "dark")),
      },
      {
        id: "act-layout-compact",
        label: "Layout: Compact Top Bar",
        category: "Look",
        icon: <Layout className="w-4 h-4" />,
        run: closeAnd(() => setLayoutMode("compact")),
      },
      {
        id: "act-layout-separate",
        label: "Layout: Separate Tab Bar",
        category: "Look",
        icon: <Layout className="w-4 h-4" />,
        run: closeAnd(() => setLayoutMode("separate")),
      },
      {
        id: "act-layout-vertical",
        label: "Layout: Vertical Sidebar",
        category: "Look",
        icon: <Layout className="w-4 h-4" />,
        run: closeAnd(() => setLayoutMode("vertical")),
      },
      {
        id: "act-reader",
        label: "Toggle Reading Mode",
        category: "Action",
        shortcut: "Ctrl+Shift+R",
        icon: <BookOpen className="w-4 h-4" />,
        run: closeAnd(() => toggleReaderMode()),
      },
      {
        id: "act-privacy",
        label: "Hide Open Pages",
        category: "Privacy",
        icon: <EyeOff className="w-4 h-4" />,
        run: closeAnd(() => togglePrivacyBlur()),
      },
      {
        id: "act-screenshot",
        label: "Take Screenshot",
        category: "Action",
        icon: <Camera className="w-4 h-4" />,
        run: closeAnd(() => captureScreenshot()),
      },
      {
        id: "act-purge",
        label: "Save Memory (Sleep Idle Tabs)",
        category: "Performance",
        icon: <Zap className="w-4 h-4 text-[var(--status-ok)]" />,
        run: closeAnd(() => purgeRamNow()),
      },
      {
        id: "act-import",
        label: "Import from Chrome, Edge, Brave or Firefox",
        category: "Import",
        icon: <Import className="w-4 h-4 text-[var(--accent)]" />,
        run: closeAnd(() => openSettings("import")),
      },
      {
        id: "act-settings",
        label: t.menu.settings,
        category: "Settings",
        shortcut: "Ctrl+,",
        icon: <Settings className="w-4 h-4" />,
        run: closeAnd(() => openSettings("general")),
      },
    ];

    const tabItems: PaletteItem[] = tabs.map((tb) => ({
      id: `tab-${tb.id}`,
      label: tb.title || tb.url,
      category: "Open Tab",
      icon: <Globe className="w-4 h-4 text-[var(--accent)]" />,
      run: closeAnd(() => activateTab(tb.id)),
    }));

    const wsItems: PaletteItem[] = workspaces.map((w) => ({
      id: `ws-${w.id}`,
      label: `Switch to Workspace: ${w.name}`,
      category: "Workspace",
      icon: <Layers className="w-4 h-4" />,
      run: closeAnd(() => switchWorkspace(w.id)),
    }));

    const bmItems: PaletteItem[] = bookmarks
      .filter((b) => !b.isFolder && Boolean(b.url))
      .slice(0, 12)
      .map((b) => ({
        id: `bm-${b.id}`,
        label: b.title || b.url || "Bookmark",
        category: "Bookmark",
        icon: <Bookmark className="w-4 h-4 text-[var(--text-secondary)]" />,
        run: closeAnd(() => createTab(b.url ?? "kova://start")),
      }));

    return [...tabItems, ...actions, ...wsItems, ...bmItems];
  }, [tabs, workspaces, bookmarks, theme, bookmarksBarVisible, t.menu.settings]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q
      ? items.filter(
          (i) => i.label.toLowerCase().includes(q) || i.category.toLowerCase().includes(q)
        )
      : items.slice(0, 14);

    if (q) {
      list.push({
        id: "web-search",
        label: `Search Google for "${query.trim()}"`,
        category: "Search",
        icon: <Search className="w-4 h-4 text-[var(--accent)]" />,
        run: () => {
          setOpen(false);
          navigateActive(query.trim());
        },
      });
    }
    return list;
  }, [items, query]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[1500] bg-black/55 flex items-start justify-center pt-[12vh] px-4"
      onClick={() => setOpen(false)}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{ boxShadow: "var(--shadow-popover)" }}
        className="w-full max-w-[580px] rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-strong)] overflow-hidden"
      >
        <div className="h-12 px-4 flex items-center gap-3 border-b border-[var(--border-hairline)]">
          <Search className="w-4 h-4 text-[var(--text-secondary)] shrink-0" />
          <input
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelected(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.stopPropagation();
                setOpen(false);
              } else if (e.key === "ArrowDown") {
                e.preventDefault();
                setSelected((s) => Math.min(filtered.length - 1, s + 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setSelected((s) => Math.max(0, s - 1));
              } else if (e.key === "Enter" && filtered[selected]) {
                e.preventDefault();
                filtered[selected].run();
              }
            }}
            placeholder="Search tabs, bookmarks, or commands…"
            className="flex-1 bg-transparent text-[14px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
            autoFocus
          />
          <kbd className="text-[11px] font-mono px-1.5 py-0.5 rounded bg-[var(--bg-input)] text-[var(--text-muted)]">
            Esc
          </kbd>
        </div>

        <div className="max-h-[360px] overflow-y-auto p-2">
          {filtered.map((item, idx) => (
            <button
              key={item.id}
              type="button"
              onMouseEnter={() => setSelected(idx)}
              onClick={item.run}
              className={`w-full px-3 py-2 rounded-xl flex items-center justify-between gap-3 text-start cursor-pointer ${
                idx === selected
                  ? "bg-[var(--accent-soft)] text-[var(--text-primary)]"
                  : "text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <span className="shrink-0 text-[var(--text-secondary)]">{item.icon}</span>
                <span className="text-[13px] truncate">{item.label}</span>
              </span>
              <span className="flex items-center gap-2 shrink-0">
                {item.shortcut && (
                  <kbd className="text-[10.5px] font-mono px-1.5 py-0.5 rounded bg-[var(--bg-input)] text-[var(--text-muted)]">
                    {item.shortcut}
                  </kbd>
                )}
                <span className="text-[11px] text-[var(--text-muted)]">{item.category}</span>
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
