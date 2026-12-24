import React, { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { RefreshCw, Settings, Shield, ShieldCheck, ShieldOff, X } from "lucide-react";
import { useKovaStore } from "../../store/useKovaStore";
import { useT } from "../../i18n/translations";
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
  const t = useT();

  const [report, setReport] = useState<ShieldTabReport | null>(null);
  const [syncing, setSyncing] = useState(false);

  const activeTab = tabs.find((tb) => tb.id === activeTabId) ?? null;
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
    <aside
      data-no-drag="true"
      className="w-[332px] h-full shrink-0 bg-[var(--bg-surface)] border-s border-[var(--border-hairline)] flex flex-col overflow-hidden"
    >
      <div className="h-11 px-4 flex items-center justify-between border-b border-[var(--border-hairline)] shrink-0">
        <div className="flex items-center gap-2">
          {shield.globalEnabled ? (
            <ShieldCheck className="w-4 h-4 text-[var(--status-ok)]" />
          ) : (
            <ShieldOff className="w-4 h-4 text-[var(--text-muted)]" />
          )}
          <h3 className="text-[13px] font-semibold text-[var(--text-primary)]">
            {t.adblock.title}
          </h3>
        </div>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="p-1 rounded-lg hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        <div className="flex items-center justify-between">
          <p className="text-[11.5px] text-[var(--text-secondary)]">{t.adblock.subtitle}</p>
          <button
            type="button"
            onClick={toggleShieldGlobal}
            className={`h-7 px-2.5 rounded-full text-[11.5px] font-medium cursor-pointer transition-colors shrink-0 ${
              shield.globalEnabled
                ? "bg-[var(--status-ok)] text-[#06140c]"
                : "bg-[var(--bg-hover)] text-[var(--text-secondary)]"
            }`}
          >
            {shield.globalEnabled ? t.adblock.active : t.adblock.paused}
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div className="p-2.5 rounded-xl bg-[var(--bg-input)] border border-[var(--border-hairline)]">
            <div className="kova-num text-[18px] font-semibold text-[var(--text-primary)]">
              {(report?.blockedCount ?? activeTab?.blockedCount ?? 0).toLocaleString()}
            </div>
            <div className="text-[11px] text-[var(--text-secondary)]">{t.adblock.blockedTab}</div>
          </div>
          <div className="p-2.5 rounded-xl bg-[var(--bg-input)] border border-[var(--border-hairline)]">
            <div className="kova-num text-[18px] font-semibold text-[var(--status-ok)]">
              {shield.totalBlocked.toLocaleString()}
            </div>
            <div className="text-[11px] text-[var(--text-secondary)]">
              {t.adblock.blockedTotal}
            </div>
          </div>
        </div>

        {domain && (
          <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-[var(--bg-input)] border border-[var(--border-hairline)]">
            <div className="min-w-0 pr-2">
              <div dir="ltr" className="text-[12px] font-mono text-[var(--text-primary)] truncate">
                {domain}
              </div>
              <div className="text-[10.5px] text-[var(--text-secondary)]">
                {domainWhitelisted ? t.adblock.sitePaused : t.adblock.siteProtected}
              </div>
            </div>
            <button
              type="button"
              onClick={() => toggleShieldDomain(domain)}
              style={
                domainWhitelisted
                  ? { backgroundColor: "var(--accent)", color: "var(--accent-ink)" }
                  : undefined
              }
              className={`h-7 px-2.5 rounded-lg text-[11.5px] font-medium shrink-0 cursor-pointer ${
                domainWhitelisted ? "" : "bg-[var(--bg-hover)] text-[var(--text-primary)]"
              }`}
            >
              {domainWhitelisted ? t.adblock.enableSite : t.adblock.pauseSite}
            </button>
          </div>
        )}

        <div>
          <div className="text-[11px] font-semibold text-[var(--text-muted)] mb-1.5">
            {t.adblock.recent}
          </div>
          <div className="max-h-56 overflow-y-auto rounded-xl bg-[var(--bg-input)] border border-[var(--border-hairline)] divide-y divide-[var(--border-hairline)]">
            {report && report.recentDomains.length > 0 ? (
              report.recentDomains.slice(0, 30).map((item, i) => (
                <div
                  key={`${item}-${i}`}
                  dir="ltr"
                  className="px-2.5 py-1.5 flex items-center gap-2 text-[11.5px] font-mono text-[var(--text-secondary)]"
                >
                  <Shield className="w-3 h-3 text-[var(--status-ok)] shrink-0" />
                  <span className="truncate">{item}</span>
                </div>
              ))
            ) : (
              <div className="px-3 py-4 text-[11.5px] text-[var(--text-muted)] text-center">
                {t.adblock.noneYet}
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 pt-1">
          <button
            type="button"
            disabled={syncing}
            onClick={async () => {
              setSyncing(true);
              try {
                const count = await syncShieldLists();
                showToast(`Ad Blocker updated (${count} rules)`, "success");
              } catch (err) {
                showToast(String(err), "error");
              } finally {
                setSyncing(false);
              }
            }}
            className="h-8 px-2.5 rounded-lg bg-[var(--bg-input)] hover:bg-[var(--bg-hover)] border border-[var(--border-hairline)] text-[11.5px] text-[var(--text-primary)] flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? "animate-spin" : ""}`} />
            <span>{syncing ? t.adblock.updating : t.adblock.updateFilters}</span>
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
            <span>{t.adblock.manageRules}</span>
          </button>
        </div>
      </div>
    </aside>
  );
};
