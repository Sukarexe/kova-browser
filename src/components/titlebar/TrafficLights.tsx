import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { useBrowserStore } from "../../store/useBrowserStore";

export function TrafficLights() {
  const windowFocused = useBrowserStore((s) => s.windowFocused);
  const [hovered, setHovered] = useState(false);

  const unfocusedBg = "var(--traffic-unfocused)";
  const showColors = windowFocused || hovered;

  const stopDragMouseDown = (e: React.MouseEvent) => {
    e.stopPropagation();
    e.nativeEvent.stopPropagation();
  };

  return (
    <div
      data-no-drag="true"
      className="flex items-center gap-[8px] pl-4 pr-2 shrink-0 pointer-events-auto"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onMouseDown={stopDragMouseDown}
    >
      <button
        type="button"
        data-no-drag="true"
        aria-label="Close"
        title="Close"
        onMouseDown={stopDragMouseDown}
        onClick={(e) => {
          e.stopPropagation();
          invoke("win_close").catch((err) => console.error("win_close failed:", err));
        }}
        className="w-3 h-3 rounded-full flex items-center justify-center transition-colors duration-150 cursor-pointer pointer-events-auto"
        style={{
          backgroundColor: showColors ? "#FF5F57" : unfocusedBg,
          border: "0.5px solid rgba(0, 0, 0, 0.14)",
        }}
      >
        {hovered && (
          <svg width="6" height="6" viewBox="0 0 6 6" aria-hidden="true" className="pointer-events-none">
            <path
              d="M1.2 1.2L4.8 4.8M4.8 1.2L1.2 4.8"
              stroke="rgba(77, 0, 0, 0.78)"
              strokeWidth="1.15"
              strokeLinecap="round"
            />
          </svg>
        )}
      </button>

      <button
        type="button"
        data-no-drag="true"
        aria-label="Minimize"
        title="Minimize"
        onMouseDown={stopDragMouseDown}
        onClick={(e) => {
          e.stopPropagation();
          invoke("win_minimize").catch((err) => console.error("win_minimize failed:", err));
        }}
        className="w-3 h-3 rounded-full flex items-center justify-center transition-colors duration-150 cursor-pointer pointer-events-auto"
        style={{
          backgroundColor: showColors ? "#FEBC2E" : unfocusedBg,
          border: "0.5px solid rgba(0, 0, 0, 0.14)",
        }}
      >
        {hovered && (
          <svg width="6" height="6" viewBox="0 0 6 6" aria-hidden="true" className="pointer-events-none">
            <line
              x1="1"
              y1="3"
              x2="5"
              y2="3"
              stroke="rgba(115, 68, 0, 0.78)"
              strokeWidth="1.2"
              strokeLinecap="round"
            />
          </svg>
        )}
      </button>

      <button
        type="button"
        data-no-drag="true"
        aria-label="Maximize"
        title="Zoom"
        onMouseDown={stopDragMouseDown}
        onClick={(e) => {
          e.stopPropagation();
          invoke("win_toggle_maximize").catch((err) => console.error("win_toggle_maximize failed:", err));
        }}
        className="w-3 h-3 rounded-full flex items-center justify-center transition-colors duration-150 cursor-pointer pointer-events-auto"
        style={{
          backgroundColor: showColors ? "#28C840" : unfocusedBg,
          border: "0.5px solid rgba(0, 0, 0, 0.14)",
        }}
      >
        {hovered && (
          <svg width="6" height="6" viewBox="0 0 6 6" aria-hidden="true">
            <path
              d="M1.3 4.7V2.6M1.3 4.7H3.4M4.7 1.3V3.4M4.7 1.3H2.6"
              stroke="rgba(0, 77, 15, 0.8)"
              strokeWidth="1.05"
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />
          </svg>
        )}
      </button>
    </div>
  );
}
