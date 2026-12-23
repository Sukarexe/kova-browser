import { useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import { useKovaStore } from "../store/useKovaStore";

export function useShortcuts() {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const s = useKovaStore.getState();
      const ctrl = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();

      if (e.key === "Escape") {
        if (s.findBarOpen) {
          s.setFindBarOpen(false);
          if (
            !s.settingsOpen &&
            !s.commandPaletteOpen &&
            !s.bookmarksOpen &&
            !s.historyOpen &&
            !s.onboardingOpen &&
            !s.qrModalUrl
          ) {
            invoke("set_overlay_visible", { visible: false }).catch(() => {});
          }
          return;
        }
        s.closeAllPopovers();
        return;
      }

      if (e.key === "F5") {
        e.preventDefault();
        s.reloadTab();
        return;
      }

      if (e.key === "F11") {
        e.preventDefault();
        invoke<boolean>("win_toggle_fullscreen")
          .then((fs) => useKovaStore.setState({ isHtmlFullscreen: fs }))
          .catch(() => {});
        return;
      }

      if (e.key === "F12") {
        e.preventDefault();
        s.openDevTools();
        return;
      }

      if (e.altKey && !ctrl) {
        if (e.key === "ArrowLeft") {
          e.preventDefault();
          s.goBack();
          return;
        }
        if (e.key === "ArrowRight") {
          e.preventDefault();
          s.goForward();
          return;
        }
      }

      if (!ctrl) return;

      if (e.shiftKey) {
        if (key === "n") {
          e.preventDefault();
          s.createTab("kova://start", true);
        } else if (key === "t") {
          e.preventDefault();
          s.reopenClosedTab();
        } else if (key === "r") {
          e.preventDefault();
          s.toggleReaderMode();
        } else if (key === "s") {
          e.preventDefault();
          s.toggleSplitView();
        } else if (key === "b") {
          e.preventDefault();
          s.setBookmarksBarVisible(!s.bookmarksBarVisible);
        } else if (key === "i") {
          e.preventDefault();
          s.openDevTools();
        } else if (e.key === "Tab" && s.tabs.length > 1 && s.activeTabId) {
          e.preventDefault();
          const idx = s.tabs.findIndex((t) => t.id === s.activeTabId);
          const prev = s.tabs[(idx - 1 + s.tabs.length) % s.tabs.length];
          if (prev) s.activateTab(prev.id);
        }
        return;
      }

      if (key === "t") {
        e.preventDefault();
        s.createTab();
      } else if (key === "w") {
        e.preventDefault();
        if (s.activeTabId) s.closeTab(s.activeTabId);
      } else if (key === "l") {
        e.preventDefault();
        s.triggerOmniboxFocus();
      } else if (key === "k") {
        e.preventDefault();
        s.setCommandPaletteOpen(!s.commandPaletteOpen);
      } else if (key === "r") {
        e.preventDefault();
        s.reloadTab();
      } else if (key === "f") {
        e.preventDefault();
        s.setFindBarOpen(true);
      } else if (key === "b") {
        e.preventDefault();
        if (s.layoutMode === "vertical") {
          s.setSidebarCollapsed(!s.sidebarCollapsed);
        } else {
          s.setBookmarksOpen(!s.bookmarksOpen);
        }
      } else if (key === "d") {
        e.preventDefault();
        s.toggleCurrentBookmark();
      } else if (key === "j") {
        e.preventDefault();
        s.setDownloadsOpen(!s.downloadsOpen);
      } else if (key === "h") {
        e.preventDefault();
        s.setHistoryOpen(!s.historyOpen);
      } else if (key === "p") {
        e.preventDefault();
        if (s.activeTabId) {
          invoke("page_edit_action", { tabId: s.activeTabId, action: "print" }).catch(() => {});
        }
      } else if (key === "u") {
        e.preventDefault();
        if (s.activeTabId) {
          invoke("view_page_source", { tabId: s.activeTabId }).catch(() => {});
        }
      } else if (e.key === ",") {
        e.preventDefault();
        s.openSettings("general");
      } else if (e.key === "=" || e.key === "+") {
        e.preventDefault();
        if (s.activeTabId) {
          const cur = s.tabs.find((t) => t.id === s.activeTabId)?.zoomLevel ?? 1;
          s.zoomTab(s.activeTabId, Math.min(2.5, Number((cur + 0.1).toFixed(2))));
        }
      } else if (e.key === "-") {
        e.preventDefault();
        if (s.activeTabId) {
          const cur = s.tabs.find((t) => t.id === s.activeTabId)?.zoomLevel ?? 1;
          s.zoomTab(s.activeTabId, Math.max(0.5, Number((cur - 0.1).toFixed(2))));
        }
      } else if (e.key === "0") {
        e.preventDefault();
        if (s.activeTabId) s.zoomTab(s.activeTabId, 1.0);
      } else if (e.key === "Tab" && s.tabs.length > 1 && s.activeTabId) {
        e.preventDefault();
        const idx = s.tabs.findIndex((t) => t.id === s.activeTabId);
        const next = s.tabs[(idx + 1) % s.tabs.length];
        if (next) s.activateTab(next.id);
      } else if (e.key >= "1" && e.key <= "9") {
        e.preventDefault();
        const n = parseInt(e.key, 10);
        const target = n === 9 ? s.tabs[s.tabs.length - 1] : s.tabs[n - 1];
        if (target) s.activateTab(target.id);
      }
    };

    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, []);
}
