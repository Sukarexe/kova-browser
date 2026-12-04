import { useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import { clearAllOverlays } from "./useOverlayGuard";
import { useBrowserStore } from "../store/useBrowserStore";

export function useKeyboardShortcuts() {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const store = useBrowserStore.getState();
      const ctrl = e.ctrlKey || e.metaKey;
      const shift = e.shiftKey;
      const alt = e.altKey;
      const key = e.key.toLowerCase();
      const activeTab = store.tabs.find((t) => t.id === store.activeTabId);

      // Escape: close confirmation/command palette/omnibox, popovers, tab overview, or find bar
      if (e.key === "Escape") {
        if (store.commandPaletteOpen) {
          e.preventDefault();
          store.setCommandPaletteOpen(false);
          return;
        }
        if (store.urlBarFocused || store.omniboxOpen) {
          e.preventDefault();
          store.setUrlBarFocused(false);
          store.setOmniboxOpen(false);
          if (document.activeElement instanceof HTMLElement) {
            document.activeElement.blur();
          }
          return;
        }
        if (store.activePopover !== "none") {
          e.preventDefault();
          store.setActivePopover("none");
          return;
        }
        if (store.tabOverviewOpen) {
          e.preventDefault();
          store.setTabOverviewOpen(false);
          return;
        }
        if (store.findBarOpen) {
          e.preventDefault();
          store.setFindBarOpen(false);
          return;
        }
        // Emergency Win32 airspace reset if Escape is pressed with no modal open
        clearAllOverlays();
        return;
      }

      // Alt+Space: Jarvis Voice Assistant
      if (alt && !ctrl && !shift && e.code === "Space") {
        e.preventDefault();
        store.triggerJarvisVoice();
        return;
      }

      // F11: Fullscreen
      if (e.key === "F11") {
        e.preventDefault();
        invoke("win_toggle_fullscreen").catch(() => {});
        return;
      }

      // F5: Reload
      if (e.key === "F5" && store.activeTabId) {
        e.preventDefault();
        store.reloadTab(store.activeTabId);
        return;
      }

      // F12 or Ctrl+Shift+I: DevTools
      if (e.key === "F12" || (ctrl && shift && key === "i")) {
        if (store.activeTabId && activeTab?.url !== "sequoia://start") {
          e.preventDefault();
          store.openDevtools(store.activeTabId);
        }
        return;
      }

      // Alt+D: Focus Smart Search Field
      if (alt && !ctrl && key === "d") {
        e.preventDefault();
        store.requestUrlBarFocus();
        return;
      }

      // Alt+Left / Alt+Right: Back / Forward
      if (alt && !ctrl && e.key === "ArrowLeft" && store.activeTabId) {
        e.preventDefault();
        store.goBack(store.activeTabId);
        return;
      }
      if (alt && !ctrl && e.key === "ArrowRight" && store.activeTabId) {
        e.preventDefault();
        store.goForward(store.activeTabId);
        return;
      }

      if (!ctrl) return;

      // Ctrl+Tab / Ctrl+Shift+Tab: Next / Previous Tab
      if (e.key === "Tab") {
        e.preventDefault();
        const visible = store.activeGroupId
          ? store.tabs.filter((t) => t.groupId === store.activeGroupId)
          : store.tabs;
        if (visible.length > 1 && store.activeTabId) {
          const idx = visible.findIndex((t) => t.id === store.activeTabId);
          const nextIdx = shift
            ? (idx - 1 + visible.length) % visible.length
            : (idx + 1) % visible.length;
          store.activateTab(visible[nextIdx].id);
        }
        return;
      }

      // Ctrl+1..9: Jump to Tab
      if (!shift && !alt && /^[1-9]$/.test(e.key)) {
        e.preventDefault();
        const visible = store.activeGroupId
          ? store.tabs.filter((t) => t.groupId === store.activeGroupId)
          : store.tabs;
        if (visible.length === 0) return;
        const num = Number(e.key);
        const target = num === 9 ? visible[visible.length - 1] : visible[num - 1];
        if (target) store.activateTab(target.id);
        return;
      }

      if (shift && key === "t") {
        e.preventDefault();
        store.reopenClosedTab();
      } else if (shift && key === "a") {
        e.preventDefault();
        store.toggleAiPanel();
      } else if (shift && key === "s") {
        e.preventDefault();
        if (store.splitView) {
          store.closeSplitView();
        } else if (store.activeTabId) {
          const partner = store.tabs.find(
            (t) => t.id !== store.activeTabId && t.url !== "sequoia://start"
          );
          if (partner) {
            store.openSplitView(store.activeTabId, partner.id);
          }
        }
      } else if (shift && key === "b") {
        e.preventDefault();
        store.togglePrivacyBlur();
      } else if (!shift && key === "k") {
        e.preventDefault();
        store.toggleCommandPalette();
      } else if (shift && key === "n") {
        e.preventDefault();
        store.createTab("sequoia://start", true);
      } else if (shift && key === "l") {
        e.preventDefault();
        store.toggleSidebar();
      } else if (shift && key === "r") {
        if (store.activeTabId && activeTab?.url !== "sequoia://start") {
          e.preventDefault();
          store.toggleReaderMode(store.activeTabId);
        }
      } else if (!shift && key === "t") {
        e.preventDefault();
        store.createTab("sequoia://start");
      } else if (!shift && key === "w") {
        e.preventDefault();
        if (store.activeTabId) store.closeTab(store.activeTabId);
      } else if (!shift && key === "l") {
        e.preventDefault();
        store.requestUrlBarFocus();
      } else if (!shift && key === "r") {
        e.preventDefault();
        if (store.activeTabId) store.reloadTab(store.activeTabId);
      } else if (!shift && key === "f") {
        e.preventDefault();
        store.toggleFindBar();
      } else if (!shift && key === "d") {
        if (activeTab && activeTab.url !== "sequoia://start") {
          e.preventDefault();
          store.addBookmark(
            "favorites",
            activeTab.title || activeTab.url,
            activeTab.url,
            activeTab.favicon,
            false
          );
        }
      } else if (!shift && key === "j") {
        e.preventDefault();
        store.setActivePopover(
          store.activePopover === "downloads" ? "none" : "downloads"
        );
      } else if (!shift && e.key === ",") {
        e.preventDefault();
        store.openSettings("general");
      } else if (e.key === "=" || e.key === "+") {
        if (store.activeTabId && activeTab) {
          e.preventDefault();
          store.zoomTab(store.activeTabId, activeTab.zoomLevel + 0.1);
        }
      } else if (e.key === "-") {
        if (store.activeTabId && activeTab) {
          e.preventDefault();
          store.zoomTab(store.activeTabId, activeTab.zoomLevel - 0.1);
        }
      } else if (e.key === "0") {
        if (store.activeTabId && activeTab) {
          e.preventDefault();
          store.zoomTab(store.activeTabId, 1.0);
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
}
