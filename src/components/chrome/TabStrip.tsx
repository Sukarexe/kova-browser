import React, { useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Globe, Lock, Plus, Volume2, VolumeX, X } from "lucide-react";
import { useKovaStore } from "../../store/useKovaStore";
import { useT } from "../../i18n/translations";
import type { TabRecord } from "../../types/kova";

interface TabItemProps {
  tab: TabRecord;
  isActive: boolean;
  compact: boolean;
  onActivate: (id: string) => void;
  onClose: (id: string) => void;
  onToggleMute: (id: string) => void;
  onContextMenu: (tabId: string, x: number, y: number) => void;
}

const TabItem = React.memo<TabItemProps>(
  ({ tab, isActive, compact, onActivate, onClose, onToggleMute, onContextMenu }) => {
    const t = useT();
    const isStart = tab.url === "kova://start";
    const displayTitle = isStart ? t.toolbar.startPageTitle : tab.title || t.toolbar.newTab;

    return (
      <div
        data-no-drag="true"
        role="tab"
        aria-selected={isActive}
        onMouseDown={(e) => {
          e.stopPropagation();
          if (e.button === 1) {
            e.preventDefault();
            onClose(tab.id);
          }
        }}
        onClick={() => {
          // Iron Law #5: Clicking inactive tab ONLY activates it; never focuses omnibox
          if (!isActive) onActivate(tab.id);
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
          onContextMenu(tab.id, e.clientX, e.clientY);
        }}
        title={
          tab.isSleeping
            ? `${displayTitle} — Sleeping to save RAM`
            : displayTitle
        }
        style={isActive && !compact ? { boxShadow: "var(--bevel-top)" } : undefined}
        className={`group relative flex items-center gap-2 px-2.5 text-[12px] font-medium kova-micro cursor-pointer shrink-0 ${
          tab.isPinned
            ? "w-[36px] justify-center px-1.5"
            : compact
            ? "min-w-[108px] max-w-[180px]"
            : "min-w-[132px] max-w-[216px]"
        } ${
          isActive
            ? compact
              ? "h-[28px] rounded-[8px] bg-[var(--bg-surface-elevated)] text-[var(--text-primary)]"
              : "h-[30px] mt-[8px] rounded-t-[10px] rounded-b-none bg-[var(--bg-surface)] text-[var(--text-primary)]"
            : compact
            ? "h-[28px] rounded-[8px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-white/[0.045]"
            : "h-[28px] mt-[8px] mb-[2px] rounded-[8px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-white/[0.045]"
        }`}
      >
        {/* Top Accent Micro-Notch on Active Tab */}
        {isActive && !compact && (
          <span
            style={{ backgroundColor: "var(--accent)" }}
            className="absolute top-0 left-1/2 -translate-x-1/2 w-[20px] h-[2px] rounded-b-[2px]"
          />
        )}

        {tab.isLoading ? (
          <span className="w-3 h-3 rounded-full border-[1.5px] border-[var(--text-secondary)] border-t-transparent animate-spin shrink-0" />
        ) : tab.isPrivate ? (
          <Lock className="w-3.5 h-3.5 shrink-0 text-[var(--text-secondary)]" strokeWidth={1.65} />
        ) : tab.favicon ? (
          <img
            src={tab.favicon}
            alt=""
            className={`w-[14px] h-[14px] rounded-[3px] shrink-0 object-contain ${
              tab.isSleeping ? "opacity-65" : ""
            }`}
          />
        ) : (
          <Globe
            className={`w-[14px] h-[14px] shrink-0 text-[var(--text-secondary)] ${
              isStart ? "opacity-80" : "opacity-65"
            } ${tab.isSleeping ? "opacity-50" : ""}`}
            strokeWidth={1.6}
          />
        )}

        {!tab.isPinned && (
          <span
            dir="auto"
            className={`truncate flex-1 ${tab.isSleeping ? "opacity-65" : ""}`}
          >
            {displayTitle}
          </span>
        )}

        {tab.isSleeping && !tab.isPinned && (
          <span
            title="Sleeping to save RAM"
            className="w-1.5 h-1.5 rounded-full bg-[var(--text-muted)] shrink-0"
          />
        )}

        {(tab.isPlayingAudio || tab.isMuted) && !tab.isPinned && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleMute(tab.id);
            }}
            title={tab.isMuted ? "Unmute Tab" : "Mute Tab"}
            className="w-[18px] h-[18px] rounded-full flex items-center justify-center hover:bg-white/[0.08] text-[var(--text-secondary)] shrink-0 cursor-pointer"
          >
            {tab.isMuted ? (
              <VolumeX className="w-3 h-3" strokeWidth={1.7} />
            ) : (
              <Volume2 className="w-3 h-3" strokeWidth={1.7} />
            )}
          </button>
        )}

        {!tab.isPinned && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onClose(tab.id);
            }}
            title="Close Tab (Ctrl+W)"
            className={`${
              isActive ? "opacity-65 hover:opacity-100" : "opacity-0 group-hover:opacity-100"
            } w-[18px] h-[18px] rounded-full flex items-center justify-center hover:bg-white/[0.1] text-[var(--text-secondary)] hover:text-[var(--text-primary)] kova-micro shrink-0 cursor-pointer`}
          >
            <X className="w-3 h-3" strokeWidth={1.7} />
          </button>
        )}
      </div>
    );
  }
);

export const TabStrip: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const tabs = useKovaStore((s) => s.tabs);
  const activeTabId = useKovaStore((s) => s.activeTabId);
  const activateTab = useKovaStore((s) => s.activateTab);
  const closeTab = useKovaStore((s) => s.closeTab);
  const createTab = useKovaStore((s) => s.createTab);
  const toggleMuteTab = useKovaStore((s) => s.toggleMuteTab);
  const setTabContextMenu = useKovaStore((s) => s.setTabContextMenu);
  const railRef = useRef<HTMLDivElement>(null);

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    const el = railRef.current;
    if (!el || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
    el.scrollLeft += e.deltaY;
  };

  return (
    <div
      ref={railRef}
      onWheel={handleWheel}
      className="flex items-end gap-[3px] flex-1 min-w-0 h-full overflow-x-auto no-scrollbar"
    >
      {tabs.map((tab) => (
        <TabItem
          key={tab.id}
          tab={tab}
          isActive={tab.id === activeTabId}
          compact={compact}
          onActivate={activateTab}
          onClose={closeTab}
          onToggleMute={toggleMuteTab}
          onContextMenu={(tabId, _x, _y) => {
            const tb = tabs.find((item) => item.id === tabId);
            if (!tb) return;
            invoke("open_popup_menu", {
              data: {
                kind: "tab",
                payload: {
                  tabId: tb.id,
                  isPinned: tb.isPinned,
                  isMuted: tb.isMuted,
                },
              },
              width: 228,
              height: 298,
            }).catch(() => {
              setTabContextMenu({ tabId, x: _x, y: _y });
            });
          }}
        />
      ))}

      <button
        type="button"
        data-no-drag="true"
        onMouseDown={(e) => e.stopPropagation()}
        onClick={() => createTab("kova://start")}
        title="New Tab (Ctrl+T)"
        className="w-7 h-7 mb-[5px] ml-0.5 rounded-lg flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] kova-micro shrink-0 cursor-pointer"
      >
        <Plus className="w-3.5 h-3.5" strokeWidth={1.75} />
      </button>
    </div>
  );
};
