import { invoke } from "@tauri-apps/api/core";
import { useBrowserStore } from "../../store/useBrowserStore";
import { useSettingsStore } from "../../store/useSettingsStore";
import { CompactTabBar } from "../tabs/CompactTabBar";
import { SmartSearchField } from "./SmartSearchField";
import { ToolbarLeftControls, ToolbarRightControls } from "./ToolbarActions";
import { TrafficLights } from "./TrafficLights";

function canStartWindowDrag(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return !target.closest('button, input, select, textarea, a, [data-no-drag="true"], [data-no-drag]');
}

export function Toolbar() {
  const tabLayout = useSettingsStore((s) => s.tabLayout);
  const adaptiveToolbarTint = useSettingsStore((s) => s.adaptiveToolbarTint);
  const sidebarOpen = useBrowserStore((s) => s.sidebarOpen);
  const activeTab = useBrowserStore((s) =>
    s.tabs.find((t) => t.id === s.activeTabId)
  );

  const tintColor =
    adaptiveToolbarTint && activeTab?.themeColor && !activeTab.isPrivate
      ? activeTab.themeColor
      : null;

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button === 0 && canStartWindowDrag(e.target)) {
      e.nativeEvent.stopPropagation();
      if (e.detail === 1) {
        invoke("win_start_drag").catch((err) => console.error("win_start_drag failed:", err));
      }
    }
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (canStartWindowDrag(e.target)) {
      invoke("win_toggle_maximize").catch((err) => console.error("win_toggle_maximize failed:", err));
    }
  };

  return (
    <header
      data-tauri-drag-region
      onMouseDown={handleMouseDown}
      onDoubleClick={handleDoubleClick}
      className="relative z-[9999] pointer-events-auto h-[52px] w-full flex items-center justify-between gap-2 shrink-0 select-none"
      style={{
        backgroundColor: "var(--bg-toolbar)",
        backgroundImage: tintColor
          ? `linear-gradient(to bottom, color-mix(in srgb, ${tintColor} 16%, transparent), transparent)`
          : undefined,
        borderBottom:
          tabLayout === "compact" ? "1px solid var(--border-subtle)" : "none",
      }}
    >
      <div className="flex items-center gap-1 shrink-0">
        {!sidebarOpen && <TrafficLights />}
        <div
          data-no-drag="true"
          className={sidebarOpen ? "pl-2" : ""}
          onMouseDown={(e) => {
            e.stopPropagation();
            e.nativeEvent.stopPropagation();
          }}
        >
          <ToolbarLeftControls />
        </div>
      </div>

      {tabLayout === "separate" ? (
        <div className="flex-1 flex items-center justify-center px-3 min-w-0">
          <SmartSearchField />
        </div>
      ) : (
        <div className="flex-1 flex items-center min-w-0 px-1">
          <CompactTabBar />
        </div>
      )}

      <div
        data-no-drag="true"
        className="flex items-center shrink-0"
        onMouseDown={(e) => {
          e.stopPropagation();
          e.nativeEvent.stopPropagation();
        }}
      >
        <ToolbarRightControls />
      </div>
    </header>
  );
}
