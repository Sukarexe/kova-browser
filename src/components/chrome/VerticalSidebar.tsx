import React, { useState } from "react";
import { Globe, Lock, Moon, Plus, Volume2, VolumeX, X } from "lucide-react";
import { useKovaStore } from "../../store/useKovaStore";

export const VerticalSidebar: React.FC = () => {
  const layoutMode = useKovaStore((s) => s.layoutMode);
  const sidebarCollapsed = useKovaStore((s) => s.sidebarCollapsed);
  const workspaces = useKovaStore((s) => s.workspaces);
  const activeWorkspaceId = useKovaStore((s) => s.activeWorkspaceId);
  const tabs = useKovaStore((s) => s.tabs);
  const activeTabId = useKovaStore((s) => s.activeTabId);

  const activateTab = useKovaStore((s) => s.activateTab);
  const closeTab = useKovaStore((s) => s.closeTab);
  const createTab = useKovaStore((s) => s.createTab);
  const toggleMuteTab = useKovaStore((s) => s.toggleMuteTab);
  const switchWorkspace = useKovaStore((s) => s.switchWorkspace);
  const createWorkspace = useKovaStore((s) => s.createWorkspace);
  const setTabContextMenu = useKovaStore((s) => s.setTabContextMenu);

  const [addingWs, setAddingWs] = useState(false);
  const [wsName, setWsName] = useState("");

  if (layoutMode !== "vertical" || sidebarCollapsed) return null;

  const pinnedTabs = tabs.filter((t) => t.isPinned);
  const normalTabs = tabs.filter((t) => !t.isPinned);

  return (
    <aside
      style={{ backgroundColor: "var(--chrome-bg-effective)" }}
      className="w-[240px] shrink-0 h-full flex flex-col border-r border-[var(--border-hairline)] select-none"
    >
      {/* Pinned Grid */}
      {pinnedTabs.length > 0 && (
        <div className="p-2 grid grid-cols-4 gap-1.5 border-b border-[var(--border-hairline)]">
          {pinnedTabs.map((t) => {
            const active = t.id === activeTabId;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => !active && activateTab(t.id)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  setTabContextMenu({ tabId: t.id, x: e.clientX, y: e.clientY });
                }}
                title={t.title || t.url}
                className={`h-9 rounded-lg flex items-center justify-center border transition-colors cursor-pointer ${
                  active
                    ? "bg-[var(--bg-surface)] border-[var(--accent)]"
                    : "bg-[var(--bg-input)] border-[var(--border-hairline)] hover:bg-[var(--bg-hover)]"
                }`}
              >
                {t.favicon ? (
                  <img src={t.favicon} alt="" className="w-4 h-4 rounded-sm" />
                ) : (
                  <Globe className="w-4 h-4 text-[var(--text-secondary)]" strokeWidth={1.6} />
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* New Tab CTA */}
      <div className="p-2">
        <button
          type="button"
          onClick={() => createTab("kova://start")}
          className="w-full h-8 rounded-lg px-2.5 flex items-center gap-2 text-[12.5px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] bg-[var(--bg-input)] hover:bg-[var(--bg-hover)] border border-[var(--border-hairline)] transition-colors cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" strokeWidth={1.7} />
          <span>New Tab</span>
          <span className="ml-auto text-[10.5px] font-mono text-[var(--text-muted)]">Ctrl+T</span>
        </button>
      </div>

      {/* Vertical Tabs List */}
      <div className="flex-1 overflow-y-auto px-2 space-y-0.5">
        {normalTabs.map((tab) => {
          const active = tab.id === activeTabId;
          return (
            <div
              key={tab.id}
              onClick={() => !active && activateTab(tab.id)}
              onMouseDown={(e) => {
                if (e.button === 1) {
                  e.preventDefault();
                  closeTab(tab.id);
                }
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                setTabContextMenu({ tabId: tab.id, x: e.clientX, y: e.clientY });
              }}
              className={`group flex items-center gap-2 h-8 px-2.5 rounded-lg text-[12.5px] cursor-pointer transition-colors ${
                active
                  ? "bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-hairline)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] border border-transparent"
              }`}
            >
              {tab.isLoading ? (
                <span className="w-3 h-3 rounded-full border-2 border-[var(--accent)] border-t-transparent animate-spin shrink-0" />
              ) : tab.isPrivate ? (
                <Lock className="w-3.5 h-3.5 text-[#a855f7] shrink-0" strokeWidth={1.6} />
              ) : tab.favicon ? (
                <img src={tab.favicon} alt="" className="w-3.5 h-3.5 rounded-sm shrink-0" />
              ) : (
                <Globe className="w-3.5 h-3.5 shrink-0 text-[var(--text-muted)]" strokeWidth={1.6} />
              )}

              <span className={`truncate flex-1 ${tab.isSleeping ? "opacity-55" : ""}`}>
                {tab.title || "New Tab"}
              </span>

              {tab.isSleeping && <Moon className="w-3 h-3 text-[var(--text-muted)] shrink-0" />}

              {(tab.isPlayingAudio || tab.isMuted) && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleMuteTab(tab.id);
                  }}
                  className="p-0.5 rounded hover:bg-[var(--bg-hover)] text-[var(--accent)] cursor-pointer"
                >
                  {tab.isMuted ? (
                    <VolumeX className="w-3 h-3" />
                  ) : (
                    <Volume2 className="w-3 h-3" />
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  closeTab(tab.id);
                }}
                className="opacity-0 group-hover:opacity-100 p-0.5 rounded hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          );
        })}
      </div>

      {/* Bottom Workspaces Switcher */}
      <div className="p-2 border-t border-[var(--border-hairline)]">
        <div className="flex items-center justify-between px-1 mb-1.5">
          <span className="text-[10.5px] uppercase tracking-wider font-semibold text-[var(--text-muted)]">
            Workspaces
          </span>
          <button
            type="button"
            onClick={() => setAddingWs(!addingWs)}
            title="New Workspace"
            className="p-0.5 rounded hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] cursor-pointer"
          >
            <Plus className="w-3 h-3" />
          </button>
        </div>

        {addingWs && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (wsName.trim()) {
                createWorkspace(wsName.trim(), "layers", "#3b82f6");
                setWsName("");
                setAddingWs(false);
              }
            }}
            className="mb-1.5 flex gap-1"
          >
            <input
              type="text"
              value={wsName}
              onChange={(e) => setWsName(e.target.value)}
              placeholder="Space name..."
              autoFocus
              className="flex-1 h-7 px-2 rounded-md bg-[var(--bg-input)] border border-[var(--border-hairline)] text-[12px] text-[var(--text-primary)] outline-none"
            />
          </form>
        )}

        <div className="grid grid-cols-4 gap-1">
          {workspaces.map((ws) => {
            const active = ws.id === activeWorkspaceId;
            return (
              <button
                key={ws.id}
                type="button"
                onClick={() => switchWorkspace(ws.id)}
                title={ws.name}
                className={`h-8 rounded-lg px-1.5 text-[11px] font-medium truncate border transition-colors cursor-pointer ${
                  active
                    ? "bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--text-primary)]"
                    : "bg-[var(--bg-input)] border-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                }`}
              >
                {ws.name}
              </button>
            );
          })}
        </div>
      </div>
    </aside>
  );
};
