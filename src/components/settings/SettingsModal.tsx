import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import {
  BridgeIcon,
  CodeIcon,
  GearIcon,
  ImageIcon,
  PersonCircleIcon,
  PuzzleIcon,
  ShieldIcon,
  SparklesIcon,
  TabOverviewIcon,
  XMarkIcon,
} from "../icons/SFSymbols";
import {
  type SettingsTabId,
  useBrowserStore,
} from "../../store/useBrowserStore";
import { AgentBridgesSettings } from "./AgentBridgesSettings";
import { AppearanceSettings } from "./AppearanceSettings";
import { ExtensionsSettings } from "./ExtensionsSettings";
import { GeneralSettings } from "./GeneralSettings";
import { KovaAiSettings } from "./KovaAiSettings";
import { PrivacySettings } from "./PrivacySettings";
import { ProfilesSettings } from "./ProfilesSettings";
import { TabsSettings } from "./TabsSettings";
import { UserscriptsSettings } from "./UserscriptsSettings";

const TABS: Array<{ id: SettingsTabId; label: string; icon: ReactNode }> = [
  { id: "general", label: "General", icon: <GearIcon size={17} /> },
  { id: "tabs", label: "Tabs", icon: <TabOverviewIcon size={17} /> },
  { id: "privacy", label: "Privacy", icon: <ShieldIcon size={17} /> },
  { id: "profiles", label: "Profiles", icon: <PersonCircleIcon size={17} /> },
  { id: "extensions", label: "Extensions", icon: <PuzzleIcon size={17} /> },
  { id: "userscripts", label: "Userscripts", icon: <CodeIcon size={17} /> },
  { id: "bridges", label: "Bridges", icon: <BridgeIcon size={17} /> },
  { id: "ai", label: "Kova AI", icon: <SparklesIcon size={17} /> },
  { id: "appearance", label: "Appearance", icon: <ImageIcon size={17} /> },
];

export function SettingsModal() {
  const activePopover = useBrowserStore((s) => s.activePopover);
  const setActivePopover = useBrowserStore((s) => s.setActivePopover);
  const settingsInitialTab = useBrowserStore((s) => s.settingsInitialTab);

  const [activeTab, setActiveTab] = useState<SettingsTabId>(settingsInitialTab);

  useEffect(() => {
    if (activePopover === "settings") {
      setActiveTab(settingsInitialTab);
    }
  }, [activePopover, settingsInitialTab]);

  if (activePopover !== "settings") return null;

  return (
    <div
      className="sequoia-fade-enter fixed inset-0 z-50 flex items-center justify-center bg-black/25 backdrop-blur-md p-4"
      onClick={() => setActivePopover("none")}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-[740px] max-w-[94vw] h-[540px] max-h-[88vh] rounded-[14px] flex flex-col overflow-hidden backdrop-blur-3xl"
        style={{
          backgroundColor: "var(--bg-popover)",
          boxShadow: "var(--shadow-popover)",
        }}
      >
        {/* macOS Preferences Header + Icon Tab Strip */}
        <div
          className="px-4 pt-3 pb-2.5 border-b shrink-0"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          <div className="flex items-center justify-between mb-2.5">
            <div className="w-6" />
            <span className="text-[13px] font-semibold text-[var(--text-primary)]">
              Kova Settings
            </span>
            <button
              type="button"
              aria-label="Close Settings"
              onClick={() => setActivePopover("none")}
              className="w-6 h-6 rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--tab-hover-bg)]"
            >
              <XMarkIcon size={12} />
            </button>
          </div>

          <div className="flex items-center justify-center gap-1.5 flex-wrap">
            {TABS.map((tab) => {
              const selected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className="flex flex-col items-center gap-1 px-2.5 py-1.5 rounded-[8px] transition-colors min-w-[68px]"
                  style={{
                    backgroundColor: selected
                      ? "var(--tab-active-bg)"
                      : "transparent",
                    color: selected
                      ? "var(--accent-blue)"
                      : "var(--text-secondary)",
                    boxShadow: selected
                      ? "inset 0 0 0 0.5px var(--border-subtle)"
                      : undefined,
                  }}
                >
                  {tab.icon}
                  <span className="text-[11px] font-medium">{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Settings Body */}
        <div className="flex-1 overflow-y-auto sequoia-scroll p-6">
          {activeTab === "general" && <GeneralSettings />}
          {activeTab === "tabs" && <TabsSettings />}
          {activeTab === "privacy" && <PrivacySettings />}
          {activeTab === "profiles" && <ProfilesSettings />}
          {activeTab === "extensions" && (
            <ExtensionsSettings
              onSwitchToUserscripts={() => setActiveTab("userscripts")}
            />
          )}
          {activeTab === "userscripts" && <UserscriptsSettings />}
          {activeTab === "bridges" && <AgentBridgesSettings />}
          {activeTab === "ai" && <KovaAiSettings />}
          {activeTab === "appearance" && <AppearanceSettings />}
        </div>
      </div>
    </div>
  );
}
