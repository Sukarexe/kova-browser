import { useOverlayGuard } from "../../hooks/useOverlayGuard";
import { useBrowserStore } from "../../store/useBrowserStore";
import { ShieldIcon } from "../icons/SFSymbols";

export function AiConfirmationModal() {
  const aiConfirmation = useBrowserStore((s) => s.aiConfirmation);
  const resolveAiConfirmation = useBrowserStore((s) => s.resolveAiConfirmation);
  const setAiVoiceState = useBrowserStore((s) => s.setAiVoiceState);

  useOverlayGuard("ai-safety-confirm", Boolean(aiConfirmation));

  if (!aiConfirmation) return null;

  const handleDecision = (approved: boolean) => {
    setAiVoiceState("PROCESSING");
    resolveAiConfirmation(aiConfirmation.actionId, approved);
  };

  return (
    <div className="sequoia-fade-enter fixed inset-0 z-[10000] flex items-center justify-center bg-black/45 backdrop-blur-md p-4">
      <div
        className="w-[440px] max-w-[92vw] rounded-[14px] p-5 space-y-4 border"
        style={{
          backgroundColor: "var(--bg-popover)",
          borderColor: "var(--border-subtle)",
          boxShadow: "var(--shadow-popover)",
        }}
      >
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-full bg-amber-500/15 text-amber-400 flex items-center justify-center shrink-0">
            <ShieldIcon size={18} />
          </div>
          <div>
            <h3 className="text-[14px] font-semibold text-[var(--text-primary)]">
              Confirm High-Risk AI Action
            </h3>
            <p className="text-[12px] text-[var(--text-secondary)] mt-0.5">
              Kova Safety Shield paused execution. Physical click confirmation is
              required before continuing.
            </p>
          </div>
        </div>

        <div
          className="rounded-[9px] p-3 space-y-1.5 border text-[12px]"
          style={{
            backgroundColor: "var(--bg-start-tile)",
            borderColor: "var(--border-subtle)",
          }}
        >
          <div className="flex items-center justify-between">
            <span className="text-[var(--text-secondary)]">Tool</span>
            <code className="text-[var(--accent-blue)] font-mono">
              {aiConfirmation.toolName}
            </code>
          </div>
          <div>
            <span className="text-[var(--text-secondary)] block">Reason</span>
            <span className="text-amber-400 font-medium">
              {aiConfirmation.riskReason}
            </span>
          </div>
          <div>
            <span className="text-[var(--text-secondary)] block">Target Summary</span>
            <span className="text-[var(--text-primary)] break-all">
              {aiConfirmation.summary}
            </span>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => handleDecision(false)}
            className="px-3.5 py-1.5 rounded-[8px] text-[12.5px] font-medium text-[var(--text-primary)] bg-[var(--tab-active-bg)] hover:opacity-85"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => handleDecision(true)}
            className="px-3.5 py-1.5 rounded-[8px] text-[12.5px] font-medium text-white bg-amber-500 hover:bg-amber-600"
          >
            Approve Once
          </button>
        </div>
      </div>
    </div>
  );
}
