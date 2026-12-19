import React from "react";
import { Globe, Lock, Moon, Plus, Volume2, VolumeX, X } from "lucide-react";
import { useKovaStore } from "../../store/useKovaStore";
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
    const isStart = tab.url === "kova://start";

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
        title={tab.title || tab.url}
        style={isActive ? { boxShadow: "var(--shadow-tab)" } : undefined}
        className={`group relative flex items-center gap-2 h-[30px] rounded-[10px] px-2.5 text-[12px] kova-micro cursor-pointer shrink-0 ${
          tab.isPinned ? "w-[36px] justify-center px-1.5" : compact ? "min-w-[110px] max-w-[180px]" : "min-w-[132px] max-w-[216px]"
        } ${
          isActive
            ? "bg-[var(--bg-tab-active)] text-[var(--text-primary)] border border-[var(--border-hairline)]"
            : "text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]/70 border border-transparent"
        }`}
      >
        {tab.isLoading ? (
          <span className="w-3 h-3 rounded-full border-2 border-[var(--text-secondary)] border-t-transparent animate-spin shrink-0" />
        ) : tab.isPrivate ? (
          <Lock className="w-3 h-3 shrink-0 text-[var(--text-secondary)]" strokeWidth={1.7} />
        ) : tab.favicon ? (
          <img
            src={tab.favicon}
            alt=""
            className={`w-3.5 h-3.5 rounded-sm shrink-0 object-contain ${
              tab.isSleeping ? "opacity-45" : ""
            }`}
          />
        ) : (
          <Globe
            className={`w-3.5 h-3.5 shrink-0 ${
              isStart ? "text-[var(--text-secondary)]" : "text-[var(--text-secondary)]"
            } ${tab.isSleeping ? "opacity-45" : ""}`}
            strokeWidth={1.6}
          />
        )}

        {!tab.isPinned && (
          <span className={`truncate flex-1 ${tab.isSleeping ? "opacity-55" : ""}`}>
            {tab.title || "New Tab"}
          </span>
        )}

        {tab.isSleeping && !tab.isPinned && (
          <Moon className="w-2.5 h-2.5 text-[var(--text-muted)] shrink-0" strokeWidth={1.7} />
        )}

        {(tab.isPlayingAudio || tab.isMuted) && !tab.isPinned && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleMute(tab.id);
            }}
            title={tab.isMuted ? "Unmute Tab" : "Mute Tab"}
            className="p-0.5 rounded hover:bg-[var(--bg-hover)] text-[var(--accent)] shrink-0 cursor-pointer"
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
              isActive ? "opacity-70 hover:opacity-100" : "opacity-0 group-hover:opacity-100"
            } p-0.5 rounded hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] kova-micro shrink-0 cursor-pointer`}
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

  return (
    <div className="flex items-center gap-1 flex-1 min-w-0 overflow-x-auto no-scrollbar py-0.5">
      {tabs.map((tab) => (
        <TabItem
          key={tab.id}
          tab={tab}
          isActive={tab.id === activeTabId}
          compact={compact}
          onActivate={activateTab}
          onClose={closeTab}
          onToggleMute={toggleMuteTab}
          onContextMenu={(tabId, x, y) => setTabContextMenu({ tabId, x, y })}
        />
      ))}

      <button
        type="button"
        data-no-drag="true"
        onMouseDown={(e) => e.stopPropagation()}
        onClick={() => createTab("kova://start")}
        title="New Tab (Ctrl+T)"
        className="w-7 h-7 rounded-[9px] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] kova-micro shrink-0 cursor-pointer"
      >
        <Plus className="w-3.5 h-3.5" strokeWidth={1.8} />
      </button>
    </div>
  );
};
