import React, { useEffect, useMemo, useState } from "react";
import {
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
  Sparkles,
  Sun,
  Zap,
} from "lucide-react";
import { useKovaStore } from "../../store/useKovaStore";
import { useOverlayGuard } from "../../hooks/useOverlayGuard";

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

  const activateTab = useKovaStore((s) => s.activateTab);
  const switchWorkspace = useKovaStore((s) => s.switchWorkspace);
  const createTab = useKovaStore((s) => s.createTab);
  const setTheme = useKovaStore((s) => s.setTheme);
  const setLayoutMode = useKovaStore((s) => s.setLayoutMode);
  const toggleSplitView = useKovaStore((s) => s.toggleSplitView);
  const toggleReaderMode = useKovaStore((s) => s.toggleReaderMode);
  const togglePrivacyBlur = useKovaStore((s) => s.togglePrivacyBlur);
  const captureScreenshot = useKovaStore((s) => s.captureScreenshot);
  const purgeRamNow = useKovaStore((s) => s.purgeRamNow);
  const organizeTabsWithAi = useKovaStore((s) => s.organizeTabsWithAi);
  const setMigratorOpen = useKovaStore((s) => s.setMigratorOpen);
  const openSettings = useKovaStore((s) => s.openSettings);
  const setAiPanelOpen = useKovaStore((s) => s.setAiPanelOpen);
  const sendAiTextTurn = useKovaStore((s) => s.sendAiTextTurn);

  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(0);

  useOverlayGuard("command-palette", open);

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
        id: "act-split",
        label: "Toggle Split-Screen Dual View",
        category: "Action",
        shortcut: "Ctrl+Shift+S",
        icon: <Columns2 className="w-4 h-4 text-[var(--accent)]" />,
        run: closeAnd(() => toggleSplitView()),
      },
      {
        id: "act-theme",
        label: `Switch Theme to ${theme === "dark" ? "Light (Porcelain)" : "Dark (Obsidian)"}`,
        category: "Appearance",
        icon: theme === "dark" ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />,
        run: closeAnd(() => setTheme(theme === "dark" ? "light" : "dark")),
      },
      {
        id: "act-layout-compact",
        label: "Layout: Compact Top Bar (38px)",
        category: "Appearance",
        icon: <Layout className="w-4 h-4" />,
        run: closeAnd(() => setLayoutMode("compact")),
      },
      {
        id: "act-layout-separate",
        label: "Layout: Classic Separate Bar (72px)",
        category: "Appearance",
        icon: <Layout className="w-4 h-4" />,
        run: closeAnd(() => setLayoutMode("separate")),
      },
      {
        id: "act-layout-vertical",
        label: "Layout: Vertical Arc-Style Sidebar",
        category: "Appearance",
        icon: <Layout className="w-4 h-4" />,
        run: closeAnd(() => setLayoutMode("vertical")),
      },
      {
        id: "act-reader",
        label: "Toggle Reader Mode",
        category: "Action",
        shortcut: "Ctrl+Shift+R",
        icon: <BookOpen className="w-4 h-4" />,
        run: closeAnd(() => toggleReaderMode()),
      },
      {
        id: "act-privacy",
        label: "Toggle Privacy Blur",
        category: "Privacy",
        shortcut: "Ctrl+Shift+B",
        icon: <EyeOff className="w-4 h-4" />,
        run: closeAnd(() => togglePrivacyBlur()),
      },
      {
        id: "act-screenshot",
        label: "Capture Visible Page Screenshot",
        category: "Action",
        icon: <Camera className="w-4 h-4" />,
        run: closeAnd(() => captureScreenshot()),
      },
      {
        id: "act-purge",
        label: "Sleep Idle Tabs & Purge RAM Now",
        category: "Performance",
        icon: <Zap className="w-4 h-4 text-[var(--shield-green)]" />,
        run: closeAnd(() => purgeRamNow()),
      },
      {
        id: "act-organize",
        label: "Organize Tabs into Groups Smartly",
        category: "Workspace",
        icon: <Layers className="w-4 h-4 text-[var(--accent)]" />,
        run: closeAnd(() => organizeTabsWithAi()),
      },
      {
        id: "act-migrator",
        label: "Open Brave Migrator Wizard",
        category: "Import",
        icon: <Import className="w-4 h-4 text-[#f97316]" />,
        run: closeAnd(() => setMigratorOpen(true)),
      },
      {
        id: "act-settings",
        label: "Open Kova Settings",
        category: "Settings",
        shortcut: "Ctrl+,",
        icon: <Settings className="w-4 h-4" />,
        run: closeAnd(() => openSettings("general")),
      },
    ];

    const tabItems: PaletteItem[] = tabs.map((t) => ({
      id: `tab-${t.id}`,
      label: t.title || t.url,
      category: "Open Tab",
      icon: <Globe className="w-4 h-4 text-[var(--accent)]" />,
      run: closeAnd(() => activateTab(t.id)),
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
        icon: <Globe className="w-4 h-4 text-[var(--text-secondary)]" />,
        run: closeAnd(() => createTab(b.url ?? "kova://start")),
      }));

    return [...tabItems, ...actions, ...wsItems, ...bmItems];
  }, [tabs, workspaces, bookmarks, theme]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q
      ? items.filter(
          (i) =>
            i.label.toLowerCase().includes(q) || i.category.toLowerCase().includes(q)
        )
      : items.slice(0, 14);

    if (q) {
      list.push({
        id: "ask-jarvis",
        label: `Ask Jarvis AI: "${query.trim()}"`,
        category: "Kova AI",
        icon: <Sparkles className="w-4 h-4 text-[var(--accent)]" />,
        run: () => {
          setOpen(false);
          setAiPanelOpen(true);
          sendAiTextTurn(query.trim());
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
            placeholder="Search tabs, workspaces, bookmarks, commands, or ask Jarvis..."
            autoFocus
            className="flex-1 bg-transparent text-[14px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
          />
          <span className="text-[11px] font-mono text-[var(--text-muted)]">ESC</span>
        </div>

        <div className="max-h-[380px] overflow-y-auto p-1.5">
          {filtered.map((item, idx) => (
            <button
              key={item.id}
              type="button"
              onClick={item.run}
              className={`w-full px-3 py-2 rounded-xl flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                idx === selected ? "bg-[var(--accent-soft)]" : "hover:bg-[var(--bg-hover)]"
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <span className="shrink-0 text-[var(--text-secondary)]">{item.icon}</span>
                <span className="text-[13px] text-[var(--text-primary)] truncate">
                  {item.label}
                </span>
              </span>
              <span className="flex items-center gap-2 shrink-0">
                {item.shortcut && (
                  <span className="text-[10.5px] font-mono px-1.5 py-0.5 rounded bg-[var(--bg-input)] text-[var(--text-muted)]">
                    {item.shortcut}
                  </span>
                )}
                <span className="text-[10.5px] uppercase tracking-wider text-[var(--text-muted)]">
                  {item.category}
                </span>
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
