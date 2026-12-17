import { useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";

/**
 * Iron Law #3: Reference-counted Win32 Airspace Guard.
 * Child WebView2 HWNDs always sit above shell DOM. Whenever any floating modal,
 * popover, or dropdown opens, push a unique overlay id so Rust temporarily hides
 * child WebViews, and ALWAYS pop on close or unmount.
 */
export function useOverlayGuard(id: string, isOpen: boolean) {
  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    invoke("push_overlay", { id }).catch(() => {});
    return () => {
      if (active) {
        active = false;
        invoke("pop_overlay", { id }).catch(() => {});
      }
    };
  }, [id, isOpen]);
}
