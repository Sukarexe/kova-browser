import { useEffect, useRef } from "react";
import type { ReactNode } from "react";
import { useOverlayGuard } from "../../hooks/useOverlayGuard";
import { CheckIcon } from "../icons/SFSymbols";

export interface ContextMenuItem {
  id: string;
  label?: string;
  shortcut?: string;
  icon?: ReactNode;
  checked?: boolean;
  danger?: boolean;
  divider?: boolean;
  disabled?: boolean;
  onSelect?: () => void;
}

interface ContextMenuProps {
  x: number;
  y: number;
  items: ContextMenuItem[];
  onClose: () => void;
}

export function ContextMenu({ x, y, items, onClose }: ContextMenuProps) {
  useOverlayGuard("context-menu", true);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  const clampedX = Math.min(x, Math.max(8, window.innerWidth - 210));
  const clampedY = Math.min(y, Math.max(8, window.innerHeight - 280));

  return (
    <div
      ref={menuRef}
      onClick={(e) => e.stopPropagation()}
      className="sequoia-popover-enter fixed z-50 min-w-[196px] max-w-[260px] rounded-[10px] p-1.5 backdrop-blur-2xl"
      style={{
        left: clampedX,
        top: clampedY,
        backgroundColor: "var(--bg-popover)",
        boxShadow: "var(--shadow-popover)",
      }}
    >
      {items.map((item) => {
        if (item.divider) {
          return (
            <div
              key={item.id}
              className="my-1 h-[1px]"
              style={{ backgroundColor: "var(--border-subtle)" }}
            />
          );
        }

        return (
          <button
            key={item.id}
            type="button"
            disabled={item.disabled}
            onClick={() => {
              item.onSelect?.();
              onClose();
            }}
            className={`w-full flex items-center justify-between gap-3 px-2.5 py-1.5 rounded-[6px] text-[12.5px] transition-colors disabled:opacity-40 ${
              item.danger
                ? "text-[#FF453A] hover:bg-[#FF453A] hover:text-white"
                : "text-[var(--text-primary)] hover:bg-[var(--accent-blue)] hover:text-white"
            }`}
          >
            <span className="flex items-center gap-2 min-w-0">
              {item.checked !== undefined && (
                <span className="w-3.5 flex items-center justify-center shrink-0">
                  {item.checked ? <CheckIcon size={11} /> : null}
                </span>
              )}
              {item.icon && <span className="shrink-0 opacity-85">{item.icon}</span>}
              <span className="truncate">{item.label}</span>
            </span>

            {item.shortcut && (
              <span className="text-[11px] opacity-65 shrink-0">{item.shortcut}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
