import { memo, useEffect, useState } from "react";
import {
  GlobeIcon,
  IncognitoIcon,
  MoonIcon,
  PinIcon,
  SpeakerSlashIcon,
  SpeakerWaveIcon,
  XMarkIcon,
} from "../icons/SFSymbols";
import { ContextMenu, type ContextMenuItem } from "../overlays/ContextMenu";
import { useBrowserStore } from "../../store/useBrowserStore";
import type { TabRecord } from "../../types/browser";

interface TabItemProps {
  tab: TabRecord;
  isActive: boolean;
  compact?: boolean;
  showDivider?: boolean;
  onDragStartTab: (tabId: string) => void;
  onDropOnTab: (targetTabId: string) => void;
}

export const TabItem = memo(function TabItem({
  tab,
  isActive,
  compact = false,
  showDivider = false,
  onDragStartTab,
  onDropOnTab,
}: TabItemProps) {
  const activateTab = useBrowserStore((s) => s.activateTab);
  const closeTab = useBrowserStore((s) => s.closeTab);
  const reloadTab = useBrowserStore((s) => s.reloadTab);
  const duplicateTab = useBrowserStore((s) => s.duplicateTab);
  const pinTab = useBrowserStore((s) => s.pinTab);
  const muteTab = useBrowserStore((s) => s.muteTab);
  const sleepTab = useBrowserStore((s) => s.sleepTab);
  const openDevtools = useBrowserStore((s) => s.openDevtools);
  const tabGroups = useBrowserStore((s) => s.tabGroups);
  const assignTabToGroup = useBrowserStore((s) => s.assignTabToGroup);
  const setActivePopover = useBrowserStore((s) => s.setActivePopover);
  const activeTabId = useBrowserStore((s) => s.activeTabId);
  const splitView = useBrowserStore((s) => s.splitView);
  const openSplitView = useBrowserStore((s) => s.openSplitView);
  const closeSplitView = useBrowserStore((s) => s.closeSplitView);
  const privacyBlur = useBrowserStore((s) => s.privacyBlur);

  const [hovered, setHovered] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);
  const [menuPos, setMenuPos] = useState<{ x: number; y: number } | null>(null);

  useEffect(() => {
    setImgFailed(false);
  }, [tab.favicon]);

  const showClose = !tab.isPinned && (hovered || isActive);

  const contextItems: ContextMenuItem[] = [
    {
      id: "reload",
      label: "Reload Tab",
      shortcut: "Ctrl+R",
      onSelect: () => reloadTab(tab.id),
    },
    {
      id: "duplicate",
      label: "Duplicate Tab",
      onSelect: () => duplicateTab(tab.id),
    },
    {
      id: "pin",
      label: tab.isPinned ? "Unpin Tab" : "Pin Tab",
      icon: <PinIcon size={12} />,
      onSelect: () => pinTab(tab.id),
    },
    {
      id: "mute",
      label: tab.isMuted ? "Unmute Tab" : "Mute Tab",
      onSelect: () => muteTab(tab.id),
    },
    ...(activeTabId && activeTabId !== tab.id && tab.url !== "sequoia://start"
      ? [
          {
            id: "split-view",
            label: "Open in Split View with Active Tab",
            onSelect: () => openSplitView(activeTabId, tab.id),
          },
        ]
      : splitView &&
          (splitView.leftTabId === tab.id || splitView.rightTabId === tab.id)
        ? [
            {
              id: "exit-split-view",
              label: "Exit Split View",
              onSelect: () => closeSplitView(),
            },
          ]
        : []),
    ...(tab.url !== "sequoia://start" && !isActive && !tab.isSleeping
      ? [
          {
            id: "sleep",
            label: "Sleep Tab (Free RAM)",
            icon: <MoonIcon size={12} />,
            onSelect: () => sleepTab(tab.id),
          },
        ]
      : []),
    ...(tab.url !== "sequoia://start"
      ? [
          {
            id: "devtools",
            label: "Inspect Element",
            shortcut: "F12",
            onSelect: () => openDevtools(tab.id),
          },
        ]
      : []),
    ...(tabGroups.length > 0
      ? [
          { id: "div-groups", divider: true },
          ...tabGroups.map((g) => ({
            id: `group-${g.id}`,
            label: `Group: ${g.name}`,
            checked: tab.groupId === g.id,
            onSelect: () =>
              assignTabToGroup(tab.id, tab.groupId === g.id ? null : g.id),
          })),
        ]
      : []),
    { id: "div-close", divider: true },
    {
      id: "close",
      label: "Close Tab",
      shortcut: "Ctrl+W",
      danger: true,
      onSelect: () => closeTab(tab.id),
    },
  ];

  return (
    <div
      data-no-drag="true"
      draggable
      onDragStart={() => onDragStartTab(tab.id)}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        onDropOnTab(tab.id);
      }}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onMouseDown={(e) => {
        e.stopPropagation();
        if (e.button === 1) {
          e.preventDefault();
          closeTab(tab.id);
        }
      }}
      onClick={() => activateTab(tab.id)}
      onContextMenu={(e) => {
        e.preventDefault();
        setMenuPos({ x: e.clientX, y: e.clientY });
        setActivePopover("tab-context");
      }}
      title={tab.isSleeping ? `${tab.title || tab.url} (Sleeping — 0 MB RAM)` : tab.title || tab.url}
      className={`group relative flex items-center gap-1.5 rounded-[6px] cursor-default select-none ${
        tab.isPinned
          ? "w-9 justify-center px-1.5 shrink-0"
          : compact
          ? "min-w-[110px] max-w-[180px] flex-1 px-2 h-[28px]"
          : "min-w-[120px] flex-1 px-2.5 h-[26px]"
      }`}
      style={{
        backgroundColor: isActive
          ? "var(--tab-active-bg)"
          : hovered
          ? "var(--tab-hover-bg)"
          : "transparent",
        boxShadow: isActive
          ? "0 1px 3px rgba(0, 0, 0, 0.08), inset 0 0 0 0.5px var(--border-subtle)"
          : undefined,
      }}
    >
      {showDivider && !isActive && !hovered && (
        <span
          className="absolute left-0 top-1.5 bottom-1.5 w-[1px] pointer-events-none"
          style={{ backgroundColor: "var(--border-subtle)" }}
        />
      )}

      {!tab.isPinned && (
        <button
          type="button"
          aria-label="Close Tab"
          onClick={(e) => {
            e.stopPropagation();
            closeTab(tab.id);
          }}
          className={`w-4 h-4 rounded-[4px] flex items-center justify-center shrink-0 hover:bg-black/10 dark:hover:bg-white/15 ${
            showClose ? "opacity-75 hover:opacity-100" : "opacity-0 w-0 overflow-hidden"
          }`}
          style={{ color: "var(--text-secondary)" }}
        >
          <XMarkIcon size={11} />
        </button>
      )}

      {(!showClose || tab.isPinned) && (
        <span
          className={`w-3.5 h-3.5 flex items-center justify-center shrink-0 ${
            tab.isSleeping ? "opacity-50" : ""
          }`}
        >
          {tab.isLoading ? (
            <span
              className="w-3 h-3 rounded-full border-[1.5px] border-t-transparent animate-spin"
              style={{
                borderColor: "var(--accent-blue)",
                borderTopColor: "transparent",
              }}
            />
          ) : tab.favicon && !imgFailed ? (
            <img
              src={tab.favicon}
              alt=""
              onError={() => setImgFailed(true)}
              className="w-3.5 h-3.5 rounded-[3px] object-contain"
            />
          ) : tab.isPrivate ? (
            <IncognitoIcon size={13} style={{ color: "var(--private-accent)" }} />
          ) : (
            <GlobeIcon size={13} className="opacity-55" />
          )}
        </span>
      )}

      {!tab.isPinned && (
        <span
          className={`sequoia-label truncate flex-1 text-center transition-[filter] ${
            tab.isSleeping ? "opacity-65" : ""
          } ${privacyBlur && tab.url !== "sequoia://start" ? "blur-[5px]" : ""}`}
          style={{
            color: isActive ? "var(--text-primary)" : "var(--text-secondary)",
          }}
        >
          {tab.title || "Start Page"}
        </span>
      )}

      {!tab.isPinned && tab.isSleeping && (
        <MoonIcon
          size={11}
          className="shrink-0 opacity-60 text-[var(--accent-blue)]"
        />
      )}

      {!tab.isPinned && !tab.isSleeping && (tab.isMuted || tab.isPlayingAudio || hovered) && tab.url !== "sequoia://start" && (
        <button
          type="button"
          title={tab.isMuted ? "Unmute Tab" : "Mute Tab"}
          onClick={(e) => {
            e.stopPropagation();
            muteTab(tab.id);
          }}
          className={`w-4 h-4 rounded-[4px] flex items-center justify-center shrink-0 ${
            tab.isMuted || tab.isPlayingAudio
              ? "opacity-90 text-[var(--accent-blue)]"
              : "opacity-0 group-hover:opacity-65 hover:!opacity-100"
          }`}
        >
          {tab.isMuted ? <SpeakerSlashIcon size={12} /> : <SpeakerWaveIcon size={12} />}
        </button>
      )}

      {menuPos && (
        <ContextMenu
          x={menuPos.x}
          y={menuPos.y}
          items={contextItems}
          onClose={() => {
            setMenuPos(null);
            setActivePopover("none");
          }}
        />
      )}
    </div>
  );
});
