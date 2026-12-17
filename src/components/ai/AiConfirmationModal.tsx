import React from "react";
import { ShieldAlert } from "lucide-react";
import { useKovaStore } from "../../store/useKovaStore";
import { useOverlayGuard } from "../../hooks/useOverlayGuard";

export const AiConfirmationModal: React.FC = () => {
  const pending = useKovaStore((s) => s.pendingAiConfirmation);
  const resolve = useKovaStore((s) => s.resolveAiConfirmation);

  useOverlayGuard("ai-safety-confirm", Boolean(pending));

  if (!pending) return null;

  return (
    <div className="fixed inset-0 z-[2000] bg-black/60 flex items-center justify-center p-4">
      <div
        style={{ boxShadow: "var(--shadow-popover)" }}
        className="w-full max-w-[440px] rounded-2xl bg-[var(--bg-surface)] border border-[var(--danger)]/45 p-5"
      >
        <div className="flex items-start gap-3 mb-4">
          <div className="w-10 h-10 rounded-xl bg-[var(--danger-soft)] flex items-center justify-center shrink-0">
            <ShieldAlert className="w-5 h-5 text-[var(--danger)]" />
          </div>
          <div>
            <h3 className="text-[15px] font-semibold text-[var(--text-primary)]">
              Jarvis Action Approval Required
            </h3>
            <p className="text-[12px] text-[var(--text-secondary)] mt-0.5">
              Kova Safety Shield paused a high-risk action. Explicit physical confirmation is required.
            </p>
          </div>
        </div>

        <div className="rounded-xl bg-[var(--bg-input)] border border-[var(--border-hairline)] p-3 mb-4 space-y-1.5 text-[12px]">
          <div>
            <span className="text-[var(--text-muted)]">Tool:</span>{" "}
            <span className="font-mono text-[var(--text-primary)]">{pending.toolName}</span>
          </div>
          <div>
            <span className="text-[var(--text-muted)]">Reason:</span>{" "}
            <span className="text-[var(--warning)] font-medium">{pending.riskReason}</span>
          </div>
          <div className="text-[var(--text-primary)] break-words pt-1">{pending.summary}</div>
        </div>

        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => resolve(pending.actionId, false)}
            className="h-9 px-4 rounded-xl bg-[var(--bg-hover)] hover:bg-[var(--border-strong)] text-[12.5px] font-medium text-[var(--text-primary)] cursor-pointer"
          >
            Cancel &amp; Block
          </button>
          <button
            type="button"
            onClick={() => resolve(pending.actionId, true)}
            className="h-9 px-4 rounded-xl bg-[var(--danger)] hover:opacity-90 text-white text-[12.5px] font-medium cursor-pointer"
          >
            Approve Action
          </button>
        </div>
      </div>
    </div>
  );
};
