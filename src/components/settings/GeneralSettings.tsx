import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { useBrowserStore } from "../../store/useBrowserStore";
import { useSettingsStore } from "../../store/useSettingsStore";
import type { DefaultBrowserStatus, SearchEngineId } from "../../types/browser";

export function GeneralSettings() {
  const searchEngine = useSettingsStore((s) => s.searchEngine);
  const showFavorites = useSettingsStore((s) => s.showFavorites);
  const showFrequentlyVisited = useSettingsStore((s) => s.showFrequentlyVisited);
  const showPrivacyReport = useSettingsStore((s) => s.showPrivacyReport);
  const showReadingList = useSettingsStore((s) => s.showReadingList);
  const updateSetting = useSettingsStore((s) => s.updateSetting);

  const clearHistory = useBrowserStore((s) => s.clearHistory);
  const clearDownloads = useBrowserStore((s) => s.clearDownloads);
  const setActivePopover = useBrowserStore((s) => s.setActivePopover);
  const historyCount = useBrowserStore((s) => s.history.length);
  const downloadsCount = useBrowserStore((s) => s.downloads.length);

  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [defaultStatus, setDefaultStatus] = useState<DefaultBrowserStatus | null>(
    null
  );
  const [checkingDefault, setCheckingDefault] = useState(false);

  const recheckDefaultBrowser = async () => {
    setCheckingDefault(true);
    try {
      const res = await invoke<DefaultBrowserStatus>("check_default_browser");
      setDefaultStatus(res);
    } catch {
      // ignore
    } finally {
      setCheckingDefault(false);
    }
  };

  useEffect(() => {
    recheckDefaultBrowser();
  }, []);

  const handleSetDefaultBrowser = async () => {
    setCheckingDefault(true);
    try {
      const res = await invoke<DefaultBrowserStatus>("set_default_browser");
      setDefaultStatus(res);
    } catch (err) {
      setStatusMsg(String(err));
    } finally {
      setCheckingDefault(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-[14px] font-semibold text-[var(--text-primary)] mb-1">
          Default Browser
        </h3>
        <div
          className="rounded-[10px] p-3.5 space-y-2.5"
          style={{
            backgroundColor: "var(--bg-card)",
            boxShadow: "inset 0 0 0 0.5px var(--border-subtle)",
          }}
        >
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="min-w-0 flex-1 space-y-0.5">
              <div className="flex items-center gap-2">
                <span className="text-[12.5px] font-semibold text-[var(--text-primary)]">
                  Windows Default HTTP/HTTPS Handler
                </span>
                <span
                  className="px-2 py-0.5 rounded-full text-[10.5px] font-semibold"
                  style={{
                    backgroundColor: defaultStatus?.isDefault
                      ? "rgba(48, 209, 88, 0.16)"
                      : "rgba(255, 159, 10, 0.16)",
                    color: defaultStatus?.isDefault ? "#30D158" : "#FF9F0A",
                  }}
                >
                  {defaultStatus?.isDefault ? "Default Browser" : "Not Default"}
                </span>
              </div>
              <p className="text-[11px] text-[var(--text-secondary)]">
                {defaultStatus?.message ||
                  "Register Kova in Windows Settings to open web links."}
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={checkingDefault}
                onClick={recheckDefaultBrowser}
                className="px-2.5 py-1.5 rounded-[7px] text-[11.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--tab-hover-bg)] disabled:opacity-50"
                style={{ boxShadow: "inset 0 0 0 0.5px var(--border-subtle)" }}
              >
                Recheck Status
              </button>
              <button
                type="button"
                disabled={checkingDefault}
                onClick={handleSetDefaultBrowser}
                className="px-3 py-1.5 rounded-[7px] text-[12px] font-semibold text-white disabled:opacity-60"
                style={{ backgroundColor: "var(--accent-blue)" }}
              >
                Set Kova as Default Browser
              </button>
            </div>
          </div>

          {defaultStatus?.isDebugBuild && (
            <div className="text-[11px] text-[#FF9F0A] bg-[#FF9F0A]/10 rounded-[7px] px-2.5 py-1.5">
              Notice: Running a <strong>debug</strong> build (
              <code className="text-[10.5px]">target\debug\kova-browser.exe</code>
              ). Build the release executable for permanent Windows link handling.
            </div>
          )}
        </div>
      </div>

      <div>
        <h3 className="text-[14px] font-semibold text-[var(--text-primary)] mb-1">
          Search
        </h3>
        <p className="text-[12px] text-[var(--text-secondary)] mb-3">
          Choose the default search engine used in the Smart Search Field.
        </p>

        <div
          className="rounded-[10px] p-3 flex items-center justify-between"
          style={{
            backgroundColor: "var(--bg-card)",
            boxShadow: "inset 0 0 0 0.5px var(--border-subtle)",
          }}
        >
          <span className="text-[12.5px] font-medium text-[var(--text-primary)]">
            Search Engine
          </span>
          <select
            value={searchEngine}
            onChange={(e) =>
              updateSetting("searchEngine", e.target.value as SearchEngineId)
            }
            className="h-7 px-2.5 rounded-[6px] text-[12.5px] outline-none text-[var(--text-primary)]"
            style={{
              backgroundColor: "var(--bg-url-bar)",
              boxShadow: "inset 0 0 0 0.5px var(--border-subtle)",
            }}
          >
            <option value="google" style={{ color: "#1D1D1F" }}>Google</option>
            <option value="duckduckgo" style={{ color: "#1D1D1F" }}>DuckDuckGo</option>
            <option value="bing" style={{ color: "#1D1D1F" }}>Bing</option>
            <option value="ecosia" style={{ color: "#1D1D1F" }}>Ecosia</option>
            <option value="perplexity" style={{ color: "#1D1D1F" }}>Perplexity</option>
          </select>
        </div>
      </div>

      <div>
        <h3 className="text-[14px] font-semibold text-[var(--text-primary)] mb-2">
          Start Page Sections
        </h3>
        <div
          className="rounded-[10px] divide-y divide-[var(--border-subtle)]"
          style={{
            backgroundColor: "var(--bg-card)",
            boxShadow: "inset 0 0 0 0.5px var(--border-subtle)",
          }}
        >
          {[
            { label: "Favorites", key: "showFavorites", value: showFavorites },
            {
              label: "Frequently Visited",
              key: "showFrequentlyVisited",
              value: showFrequentlyVisited,
            },
            {
              label: "Privacy Report",
              key: "showPrivacyReport",
              value: showPrivacyReport,
            },
            {
              label: "Reading List",
              key: "showReadingList",
              value: showReadingList,
            },
          ].map((item) => (
            <label
              key={item.key}
              className="flex items-center justify-between px-3 py-2.5 cursor-pointer"
            >
              <span className="text-[12.5px] text-[var(--text-primary)]">
                {item.label}
              </span>
              <input
                type="checkbox"
                checked={item.value}
                onChange={(e) =>
                  updateSetting(item.key, e.target.checked ? "true" : "false")
                }
                className="accent-[var(--accent-blue)] w-3.5 h-3.5"
              />
            </label>
          ))}
        </div>
      </div>

      <div>
        <h3 className="text-[14px] font-semibold text-[var(--text-primary)] mb-2">
          Migrate from Brave Browser
        </h3>
        <div
          className="rounded-[10px] p-3 flex items-center justify-between gap-3"
          style={{
            backgroundColor: "var(--bg-card)",
            boxShadow: "inset 0 0 0 0.5px var(--border-subtle)",
          }}
        >
          <div>
            <div className="text-[12.5px] font-medium text-[var(--text-primary)]">
              Deep Brave Browser Migrator
            </div>
            <div className="text-[11px] text-[var(--text-secondary)]">
              Import bookmarks, history, favicons, sleeping tabs, zooms, site data &amp; passwords
            </div>
          </div>
          <button
            type="button"
            onClick={() => setActivePopover("brave-migrator")}
            className="px-3 py-1.5 rounded-[7px] text-[12px] font-medium text-white shrink-0"
            style={{ backgroundColor: "var(--accent-blue)" }}
          >
            Import from Brave...
          </button>
        </div>
      </div>

      <div>
        <h3 className="text-[14px] font-semibold text-[var(--text-primary)] mb-2">
          Browsing Data
        </h3>
        <div
          className="rounded-[10px] p-3 flex flex-wrap items-center justify-between gap-2"
          style={{
            backgroundColor: "var(--bg-card)",
            boxShadow: "inset 0 0 0 0.5px var(--border-subtle)",
          }}
        >
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={async () => {
                await clearHistory();
                setStatusMsg("Browsing history cleared.");
              }}
              className="px-3 py-1.5 rounded-[7px] text-[12px] font-medium text-[#FF453A] hover:bg-[#FF453A]/10"
              style={{ boxShadow: "inset 0 0 0 0.5px rgba(255,69,58,0.35)" }}
            >
              Clear History ({historyCount})
            </button>

            <button
              type="button"
              onClick={async () => {
                await clearDownloads();
                setStatusMsg("Downloads list cleared.");
              }}
              className="px-3 py-1.5 rounded-[7px] text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--tab-hover-bg)]"
              style={{ boxShadow: "inset 0 0 0 0.5px var(--border-subtle)" }}
            >
              Clear Downloads ({downloadsCount})
            </button>
          </div>

          {statusMsg && (
            <span className="text-[11.5px] text-[var(--accent-blue)]">
              {statusMsg}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
