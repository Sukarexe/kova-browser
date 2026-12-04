import { useState } from "react";
import { XMarkIcon } from "../icons/SFSymbols";
import { useBrowserStore } from "../../store/useBrowserStore";
import { useSettingsStore } from "../../store/useSettingsStore";

export function PrivacySettings() {
  const adblockStatus = useBrowserStore((s) => s.adblockStatus);
  const toggleAdblockGlobal = useBrowserStore((s) => s.toggleAdblockGlobal);
  const toggleAdblockDomain = useBrowserStore((s) => s.toggleAdblockDomain);
  const updateFilterLists = useBrowserStore((s) => s.updateFilterLists);

  const doNotTrack = useSettingsStore((s) => s.doNotTrack);
  const updateSetting = useSettingsStore((s) => s.updateSetting);

  const [updating, setUpdating] = useState(false);
  const [updateResult, setUpdateResult] = useState<string | null>(null);

  const handleUpdateLists = async () => {
    setUpdating(true);
    setUpdateResult(null);
    try {
      const ruleLines = await updateFilterLists();
      setUpdateResult(`Updated EasyList & EasyPrivacy (${ruleLines.toLocaleString()} rules).`);
    } catch (err) {
      setUpdateResult(`Update failed: ${String(err)}`);
    } finally {
      setUpdating(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-[14px] font-semibold text-[var(--text-primary)] mb-2">
          Built-in Ad & Tracker Blocker (`adblock-rust`)
        </h3>
        <div
          className="rounded-[10px] divide-y divide-[var(--border-subtle)]"
          style={{
            backgroundColor: "var(--bg-card)",
            boxShadow: "inset 0 0 0 0.5px var(--border-subtle)",
          }}
        >
          <label className="flex items-center justify-between px-3 py-2.5 cursor-pointer">
            <div>
              <div className="text-[12.5px] font-medium text-[var(--text-primary)]">
                Block trackers & ads globally
              </div>
              <div className="text-[11px] text-[var(--text-secondary)]">
                {adblockStatus.totalBlocked} requests blocked across all sites
              </div>
            </div>
            <input
              type="checkbox"
              checked={adblockStatus.globalEnabled}
              onChange={() => toggleAdblockGlobal()}
              className="accent-[var(--accent-blue)] w-3.5 h-3.5"
            />
          </label>

          <label className="flex items-center justify-between px-3 py-2.5 cursor-pointer">
            <div>
              <div className="text-[12.5px] font-medium text-[var(--text-primary)]">
                Ask websites not to track me (Do Not Track)
              </div>
              <div className="text-[11px] text-[var(--text-secondary)]">
                Preference persisted in local SQLite settings
              </div>
            </div>
            <input
              type="checkbox"
              checked={doNotTrack}
              onChange={(e) =>
                updateSetting("doNotTrack", e.target.checked ? "true" : "false")
              }
              className="accent-[var(--accent-blue)] w-3.5 h-3.5"
            />
          </label>
        </div>
      </div>

      <div>
        <h3 className="text-[14px] font-semibold text-[var(--text-primary)] mb-2">
          Filter Lists
        </h3>
        <div
          className="rounded-[10px] p-3 flex flex-wrap items-center justify-between gap-3"
          style={{
            backgroundColor: "var(--bg-card)",
            boxShadow: "inset 0 0 0 0.5px var(--border-subtle)",
          }}
        >
          <div>
            <div className="text-[12.5px] font-medium text-[var(--text-primary)]">
              EasyList & EasyPrivacy
            </div>
            <div className="text-[11px] text-[var(--text-secondary)]">
              {updateResult || "Built-in offline core rules active; download full lists anytime."}
            </div>
          </div>

          <button
            type="button"
            disabled={updating}
            onClick={handleUpdateLists}
            className="px-3 py-1.5 rounded-[7px] text-[12px] font-medium text-white disabled:opacity-50"
            style={{ backgroundColor: "var(--accent-blue)" }}
          >
            {updating ? "Downloading..." : "Update Filter Lists"}
          </button>
        </div>
      </div>

      <div>
        <h3 className="text-[14px] font-semibold text-[var(--text-primary)] mb-2">
          Whitelisted Domains
        </h3>
        {adblockStatus.whitelistedDomains.length === 0 ? (
          <div className="text-[12px] text-[var(--text-secondary)]">
            No websites are currently paused from adblocking.
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            {adblockStatus.whitelistedDomains.map((domain) => (
              <span
                key={domain}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[12px] text-[var(--text-primary)]"
                style={{
                  backgroundColor: "var(--bg-card)",
                  boxShadow: "inset 0 0 0 0.5px var(--border-subtle)",
                }}
              >
                <span>{domain}</span>
                <button
                  type="button"
                  onClick={() => toggleAdblockDomain(domain)}
                  className="text-[var(--text-secondary)] hover:text-[#FF453A]"
                >
                  <XMarkIcon size={11} />
                </button>
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
