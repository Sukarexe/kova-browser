import React from "react";
import { invoke } from "@tauri-apps/api/core";
import { Minus, Square, X } from "lucide-react";

export const WindowControls: React.FC = () => {
  const stopDrag = (e: React.MouseEvent) => {
    e.stopPropagation();
  };

  return (
    <div
      data-no-drag="true"
      onMouseDown={stopDrag}
      className="flex items-center h-full shrink-0"
    >
      <button
        type="button"
        data-no-drag="true"
        onMouseDown={stopDrag}
        onClick={() => invoke("win_minimize").catch((e) => console.error("[Kova][win] min:", e))}
        title="Minimize"
        aria-label="Minimize window"
        className="w-[42px] h-full flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-white/[0.06] kova-micro cursor-pointer"
      >
        <Minus className="w-3.5 h-3.5" strokeWidth={1.6} />
      </button>
      <button
        type="button"
        data-no-drag="true"
        onMouseDown={stopDrag}
        onClick={() =>
          invoke("win_toggle_maximize").catch((e) => console.error("[Kova][win] max:", e))
        }
        title="Maximize / Restore"
        aria-label="Maximize or restore window"
        className="w-[42px] h-full flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-white/[0.06] kova-micro cursor-pointer"
      >
        <Square className="w-3 h-3" strokeWidth={1.6} />
      </button>
      <button
        type="button"
        data-no-drag="true"
        onMouseDown={stopDrag}
        onClick={() => invoke("win_close").catch((e) => console.error("[Kova][win] close:", e))}
        title="Close Kova"
        aria-label="Close window"
        className="w-[42px] h-full flex items-center justify-center text-[var(--text-secondary)] hover:text-white hover:bg-[#c44343] kova-micro cursor-pointer"
      >
        <X className="w-3.5 h-3.5" strokeWidth={1.65} />
      </button>
    </div>
  );
};
