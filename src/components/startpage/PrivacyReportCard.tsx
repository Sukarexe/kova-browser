import { ShieldIcon } from "../icons/SFSymbols";
import { useBrowserStore } from "../../store/useBrowserStore";

export function PrivacyReportCard() {
  const adblockStatus = useBrowserStore((s) => s.adblockStatus);
  const privacyStats = useBrowserStore((s) => s.privacyStats);
  const toggleAdblockGlobal = useBrowserStore((s) => s.toggleAdblockGlobal);

  const topBlocked = privacyStats.slice(0, 3);

  return (
    <section className="space-y-3">
      <h2 className="text-[19px] font-semibold tracking-tight text-[var(--text-primary)]">
        Privacy Report
      </h2>

      <div
        className="rounded-[14px] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        style={{
          backgroundColor: "var(--bg-card)",
          boxShadow:
            "0 8px 24px rgba(0, 0, 0, 0.08), inset 0 0 0 0.5px var(--border-subtle)",
        }}
      >
        <div className="flex items-center gap-3.5">
          <div
            className="w-11 h-11 rounded-[11px] flex items-center justify-center shrink-0"
            style={{
              backgroundColor: adblockStatus.globalEnabled
                ? "rgba(0, 122, 255, 0.14)"
                : "var(--bg-url-bar)",
              color: adblockStatus.globalEnabled
                ? "var(--accent-blue)"
                : "var(--text-secondary)",
            }}
          >
            <ShieldIcon size={22} />
          </div>

          <div>
            <div className="text-[14px] font-semibold text-[var(--text-primary)]">
              {adblockStatus.totalBlocked > 0
                ? `${adblockStatus.totalBlocked} trackers prevented from profiling you`
                : "Intelligent Tracking & Ad Protection Active"}
            </div>
            <div className="text-[12px] text-[var(--text-secondary)] mt-0.5">
              {topBlocked.length > 0
                ? `Top blocked: ${topBlocked
                    .map((s) => `${s.domain} (${s.blockedCount})`)
                    .join(" · ")}`
                : "Powered by Rust adblock-rust engine across all websites."}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={toggleAdblockGlobal}
          className="px-3 py-1.5 rounded-[8px] text-[12px] font-medium shrink-0 transition-colors"
          style={{
            backgroundColor: adblockStatus.globalEnabled
              ? "var(--accent-blue)"
              : "var(--bg-url-bar)",
            color: adblockStatus.globalEnabled ? "#FFFFFF" : "var(--text-primary)",
          }}
        >
          {adblockStatus.globalEnabled ? "Shield On" : "Shield Paused"}
        </button>
      </div>
    </section>
  );
}
