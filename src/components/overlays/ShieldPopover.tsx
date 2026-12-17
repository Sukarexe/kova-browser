import React, { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { RefreshCw, Settings, Shield, ShieldCheck, ShieldOff } from "lucide-react";
import { useKovaStore } from "../../store/useKovaStore";
import { useOverlayGuard } from "../../hooks/useOverlayGuard";
import type { ShieldTabReport } from "../../types/kova";

function extractDomain(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

export const ShieldPopover: React.FC = () => {
  const open = useKovaStore((s) => s.shieldOpen);
  const setOpen = useKovaStore((s) => s.setShieldOpen);
  const shield = useKovaStore((s) => s.shield);
  const tabs = useKovaStore((s) => s.tabs);
  const activeTabId = useKovaStore((s) => s.activeTabId);
  const toggleShieldGlobal = useKovaStore((s) => s.toggleShieldGlobal);
  const toggleShieldDomain = useKovaStore((s) => s.toggleShieldDomain);
  const syncShieldLists = useKovaStore((s) => s.syncShieldLists);
  const refreshShield = useKovaStore((s) => s.refreshShield);
  const openSettings = useKovaStore((s) => s.openSettings);
  const showToast = useKovaStore((s) => s.showToast);

  const [report, setReport] = useState<ShieldTabReport | null>(null);
  const [syncing, setSyncing] = useState(false);

  useOverlayGuard("shield-popover", open);

  const activeTab = tabs.find((t) => t.id === activeTabId) ?? null;
  const domain = extractDomain(activeTab?.url ?? "");
  const domainWhitelisted = Boolean(domain && shield.whitelistedDomains.includes(domain));

  useEffect(() => {
    if (!open || !activeTabId) return;
    refreshShield();
    invoke<ShieldTabReport>("get_shield_tab_report", { tabId: activeTabId })
      .then(setReport)
      .catch(() => setReport(null));
  }, [open, activeTabId, activeTab?.blockedCount, refreshShield]);

  if (!open) return null;

  return (
    <>
      <div className="fixed inset-0 z-[998]" onClick={() => setOpen(false)} />
      <div
        data-no-drag="true"
        onMouseDown={(e) => e.stopPropagation()}
        style={{ boxShadow: "var(--shadow-popover)" }}
        className="absolute right-12 top-[40px] z-[999] w-[328px] rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-4"
      >
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            {shield.globalEnabled ? (
              <ShieldCheck className="w-5 h-5 text-[var(--shield-green)]" />
            ) : (
              <ShieldOff className="w-5 h-5 text-[var(--text-muted)]" />
            )}
            <div>
              <h3 className="text-[13.5px] font-semibold text-[var(--text-primary)]">Kova Shield</h3>
              <p className="text-[11px] text-[var(--text-secondary)]">
                Pure-Rust Network &amp; YouTube Ad-Stripper
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={toggleShieldGlobal}
            className={`h-7 px-2.5 rounded-full text-[11.5px] font-medium cursor-pointer transition-colors ${
              shield.globalEnabled
                ? "bg-[var(--shield-green)] text-white"
                : "bg-[var(--bg-hover)] text-[var(--text-secondary)]"
            }`}
          >
            {shield.globalEnabled ? "Active" : "Paused"}
          </button>
        </div>

        {/* Counters */}
        <div className="grid grid-cols-2 gap-2 mb-3">
          <div className="p-2.5 rounded-xl bg-[var(--bg-input)] border border-[var(--border-hairline)]">
            <div className="kova-num text-[18px] font-semibold text-[var(--text-primary)]">
              {(report?.blockedCount ?? activeTab?.blockedCount ?? 0).toLocaleString()}
            </div>
            <div className="text-[11px] text-[var(--text-secondary)]">Blocked on this tab</div>
          </div>
          <div className="p-2.5 rounded-xl bg-[var(--bg-input)] border border-[var(--border-hairline)]">
            <div className="kova-num text-[18px] font-semibold text-[var(--shield-green)]">
              {shield.totalBlocked.toLocaleString()}
            </div>
            <div className="text-[11px] text-[var(--text-secondary)]">
              Total ({shield.ruleCount} rules)
            </div>
          </div>
        </div>

        {/* Per-site Toggle */}
        {domain && (
          <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-[var(--bg-input)] border border-[var(--border-hairline)] mb-3">
            <div className="min-w-0 pr-2">
              <div className="text-[12px] font-mono text-[var(--text-primary)] truncate">
                {domain}
              </div>
              <div className="text-[10.5px] text-[var(--text-secondary)]">
                {domainWhitelisted ? "Shield paused on this site" : "Full protection active"}
              </div>
            </div>
            <button
              type="button"
              onClick={() => toggleShieldDomain(domain)}
              className={`h-7 px-2.5 rounded-lg text-[11.5px] font-medium shrink-0 cursor-pointer ${
                domainWhitelisted
                  ? "bg-[var(--accent)] text-white"
                  : "bg-[var(--bg-hover)] text-[var(--text-primary)]"
              }`}
            >
              {domainWhitelisted ? "Enable" : "Pause Site"}
            </button>
          </div>
        )}

        {/* Recent Blocked Ring Buffer */}
        <div className="mb-3">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1.5">
            Recently Blocked Requests
          </div>
          <div className="max-h-32 overflow-y-auto rounded-xl bg-[var(--bg-input)] border border-[var(--border-hairline)] divide-y divide-[var(--border-hairline)]">
            {report && report.recentDomains.length > 0 ? (
              report.recentDomains.slice(0, 20).map((item, i) => (
                <div
                  key={`${item}-${i}`}
                  className="px-2.5 py-1.5 flex items-center gap-2 text-[11.5px] font-mono text-[var(--text-secondary)]"
                >
                  <Shield className="w-3 h-3 text-[var(--shield-green)] shrink-0" />
                  <span className="truncate">{item}</span>
                </div>
              ))
            ) : (
              <div className="px-3 py-3 text-[11.5px] text-[var(--text-muted)] text-center">
                No ad/tracker requests intercepted yet on this tab.
              </div>
            )}
          </div>
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            disabled={syncing}
            onClick={async () => {
              setSyncing(true);
              try {
                const count = await syncShieldLists();
                showToast(`Kova Shield updated: ${count} rules active`, "success");
              } catch (err) {
                showToast(String(err), "error");
              } finally {
                setSyncing(false);
              }
            }}
            className="h-8 px-2.5 rounded-lg bg-[var(--bg-input)] hover:bg-[var(--bg-hover)] border border-[var(--border-hairline)] text-[11.5px] text-[var(--text-primary)] flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? "animate-spin" : ""}`} />
            <span>Update Lists</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setOpen(false);
              openSettings("shield");
            }}
            className="h-8 px-2.5 rounded-lg bg-[var(--bg-input)] hover:bg-[var(--bg-hover)] border border-[var(--border-hairline)] text-[11.5px] text-[var(--text-primary)] flex items-center gap-1.5 cursor-pointer"
          >
            <Settings className="w-3.5 h-3.5" />
            <span>Manage Rules</span>
          </button>
        </div>
      </div>
    </>
  );
};
