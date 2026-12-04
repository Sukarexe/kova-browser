import { invoke } from "@tauri-apps/api/core";
import { useBrowserStore } from "../../store/useBrowserStore";
import { useSettingsStore } from "../../store/useSettingsStore";
import { GearIcon, GlobeIcon, ShieldIcon } from "../icons/SFSymbols";
import { TrafficLights } from "../titlebar/TrafficLights";
import { BookmarksSection } from "./BookmarksSection";
import { ProfileSwitcher } from "./ProfileSwitcher";
import { ReadingListSection } from "./ReadingListSection";
import { TabGroupsSection } from "./TabGroupsSection";

export function Sidebar() {
  const sidebarOpen = useBrowserStore((s) => s.sidebarOpen);
  const activeTabId = useBrowserStore((s) => s.activeTabId);
  const navigateTab = useBrowserStore((s) => s.navigateTab);
  const createTab = useBrowserStore((s) => s.createTab);
  const adblockStatus = useBrowserStore((s) => s.adblockStatus);
  const setActivePopover = useBrowserStore((s) => s.setActivePopover);

  const resolvedTheme = useSettingsStore((s) => s.resolvedTheme);
  const tabLayout = useSettingsStore((s) => s.tabLayout);
  const updateSetting = useSettingsStore((s) => s.updateSetting);

  return (
    <aside
      aria-hidden={!sidebarOpen}
      className="h-full shrink-0 overflow-hidden flex flex-col"
      style={{
        width: sidebarOpen ? 260 : 0,
        display: sidebarOpen ? "flex" : "none",
        backgroundColor: "var(--bg-sidebar)",
        borderRight: sidebarOpen ? "1px solid var(--border-subtle)" : "none",
      }}
    >
      <div className="w-[260px] h-full flex flex-col">
        {/* Top 52px header hosting TrafficLights when sidebar is open */}
        <div
          data-tauri-drag-region
          onMouseDown={(e) => {
            if (
              e.button === 0 &&
              e.target instanceof HTMLElement &&
              !e.target.closest('button, input, select, textarea, a, [data-no-drag="true"], [data-no-drag]')
            ) {
              e.nativeEvent.stopPropagation();
              if (e.detail === 1) {
                invoke("win_start_drag").catch((err) => console.error("win_start_drag failed:", err));
              }
            }
          }}
          onDoubleClick={(e) => {
            if (
              e.target instanceof HTMLElement &&
              !e.target.closest('button, input, select, textarea, a, [data-no-drag="true"], [data-no-drag]')
            ) {
              invoke("win_toggle_maximize").catch((err) => console.error("win_toggle_maximize failed:", err));
            }
          }}
          className="relative z-[9999] pointer-events-auto select-none h-[52px] flex items-center justify-between pr-3 shrink-0"
        >
          <TrafficLights />
          <button
            type="button"
            title="Start Page"
            onClick={() => {
              if (activeTabId) {
                navigateTab(activeTabId, "sequoia://start");
              } else {
                createTab("sequoia://start");
              }
            }}
            className="sequoia-toolbar-btn"
          >
            <GlobeIcon size={15} />
          </button>
        </div>

        <ProfileSwitcher />

        <div className="flex-1 overflow-y-auto sequoia-scroll divide-y divide-[var(--border-subtle)]">
          <TabGroupsSection />
          <BookmarksSection />
          <ReadingListSection />
        </div>

        {/* Compact Sidebar Footer */}
        <div
          className="px-3 py-2 border-t flex items-center justify-between gap-1.5 shrink-0"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          <button
            type="button"
            onClick={() =>
              setActivePopover("privacy")
            }
            className="inline-flex items-center gap-1.5 px-2 py-1 rounded-[6px] text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--tab-hover-bg)]"
            title="Privacy Report"
          >
            <ShieldIcon size={13} className="text-[var(--accent-blue)]" />
            <span>{adblockStatus.totalBlocked} blocked</span>
          </button>

          <div className="flex items-center gap-1">
            <button
              type="button"
              title="Import from Brave Browser"
              onClick={() => setActivePopover("brave-migrator")}
              className="px-2 py-1 rounded-[6px] text-[11px] font-medium text-[var(--accent-blue)] hover:bg-[var(--tab-hover-bg)]"
            >
              Brave
            </button>

            <button
              type="button"
              title="Toggle Light/Dark Mode"
              onClick={() =>
                updateSetting("theme", resolvedTheme === "dark" ? "light" : "dark")
              }
              className="px-2 py-1 rounded-[6px] text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--tab-hover-bg)]"
            >
              {resolvedTheme === "dark" ? "Dark" : "Light"}
            </button>

            <button
              type="button"
              title="Switch Separate / Compact Tabs"
              onClick={() =>
                updateSetting(
                  "tabLayout",
                  tabLayout === "separate" ? "compact" : "separate"
                )
              }
              className="px-2 py-1 rounded-[6px] text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--tab-hover-bg)]"
            >
              {tabLayout === "separate" ? "Separate" : "Compact"}
            </button>

            <button
              type="button"
              title="Settings (Ctrl+,)"
              onClick={() => setActivePopover("settings")}
              className="sequoia-toolbar-btn !w-6 !h-6"
            >
              <GearIcon size={13} />
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
}
