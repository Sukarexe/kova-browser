import { useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";

export function useOverlayGuard(id: string, isOpen: boolean) {
  useEffect(() => {
    if (!isOpen) return;
    invoke("push_overlay", { id }).catch(() => {});
    return () => {
      invoke("pop_overlay", { id }).catch(() => {});
    };
  }, [id, isOpen]);
}

export function clearAllOverlays() {
  invoke("clear_all_overlays").catch(() => {});
}
