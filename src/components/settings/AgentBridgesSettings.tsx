import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { CheckIcon, CopyIcon } from "../icons/SFSymbols";
import type { AgentBridgeStatus, AgentBridgeTestResult } from "../../types/browser";

export function AgentBridgesSettings() {
  const [status, setStatus] = useState<AgentBridgeStatus | null>(null);
  const [enabled, setEnabled] = useState(true);
  const [cdpPort, setCdpPort] = useState("9222");
  const [mcpPort, setMcpPort] = useState("9333");
  const [feedback, setFeedback] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<AgentBridgeTestResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const loadStatus = async () => {
    try {
      const st = await invoke<AgentBridgeStatus>("get_agent_bridge_status");
      setStatus(st);
      setEnabled(st.enabled);
      setCdpPort(String(st.cdpPort));
      setMcpPort(String(st.mcpPort));
    } catch (err) {
      setFeedback(String(err));
    }
  };

  useEffect(() => {
    loadStatus();
  }, []);

  const handleSaveConfig = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await invoke<AgentBridgeStatus>("update_agent_bridge_config", {
        enabled,
        cdpPort: Number(cdpPort) || 9222,
        mcpPort: Number(mcpPort) || 9333,
      });
      setStatus(res);
      setFeedback(
        "Port configuration saved. Restart Kova to rebind CDP / MCP listener ports."
      );
    } catch (err) {
      setFeedback(String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleLinkCodex = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      const msg = await invoke<string>("auto_link_codex");
      setFeedback(msg);
    } catch (err) {
      setFeedback(String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleLinkAntigravity = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      const msg = await invoke<string>("auto_link_antigravity");
      setFeedback(msg);
    } catch (err) {
      setFeedback(String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleCopySnippet = async () => {
    if (!status?.mcpJsonSnippet) return;
    try {
      await navigator.clipboard.writeText(status.mcpJsonSnippet);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // ignore
    }
  };

  const handleTest = async () => {
    setBusy(true);
    setTestResult(null);
    try {
      const res = await invoke<AgentBridgeTestResult>(
        "test_agent_bridge_connection"
      );
      setTestResult(res);
    } catch (err) {
      setFeedback(String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h3 className="text-[14px] font-semibold text-[var(--text-primary)]">
            Developer &amp; Agent Bridges (Antigravity &amp; Codex)
          </h3>
          <p className="text-[11.5px] text-[var(--text-secondary)] mt-0.5">
            Localhost-only (<code className="text-[11px]">127.0.0.1</code>) WebView2
            CDP &amp; authenticated MCP server for AI coding agents.
          </p>
        </div>

        <span
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold shrink-0"
          style={{
            backgroundColor: status?.running
              ? "rgba(48, 209, 88, 0.16)"
              : "rgba(255, 159, 10, 0.16)",
            color: status?.running ? "#30D158" : "#FF9F0A",
          }}
        >
          <span
            className="w-2 h-2 rounded-full"
            style={{
              backgroundColor: status?.running ? "#30D158" : "#FF9F0A",
            }}
          />
          {status?.running
            ? `Listening on 127.0.0.1:${status.cdpPort} & 127.0.0.1:${status.mcpPort}`
            : status?.enabled
            ? "Stopped / Binding"
            : "Disabled"}
        </span>
      </div>

      {/* Config */}
      <div
        className="rounded-[10px] p-3.5 space-y-3"
        style={{
          backgroundColor: "var(--bg-card)",
          boxShadow: "inset 0 0 0 0.5px var(--border-subtle)",
        }}
      >
        <label className="flex items-center justify-between cursor-pointer">
          <span className="text-[12.5px] font-medium text-[var(--text-primary)]">
            Enable Localhost Agent Bridges on Startup
          </span>
          <input
            type="checkbox"
            checked={enabled}
            onChange={(e) => setEnabled(e.target.checked)}
            className="accent-[var(--accent-blue)] w-4 h-4"
          />
        </label>

        <div className="grid grid-cols-3 gap-2.5 items-end">
          <div>
            <label className="block text-[11px] text-[var(--text-secondary)] mb-1">
              CDP Port (WebView2)
            </label>
            <input
              type="number"
              min={1024}
              max={65535}
              value={cdpPort}
              onChange={(e) => setCdpPort(e.target.value)}
              className="w-full h-7 px-2.5 rounded-[6px] text-[12px] outline-none text-[var(--text-primary)]"
              style={{
                backgroundColor: "var(--bg-url-bar)",
                boxShadow: "inset 0 0 0 0.5px var(--border-subtle)",
              }}
            />
          </div>
          <div>
            <label className="block text-[11px] text-[var(--text-secondary)] mb-1">
              MCP HTTP Port
            </label>
            <input
              type="number"
              min={1024}
              max={65535}
              value={mcpPort}
              onChange={(e) => setMcpPort(e.target.value)}
              className="w-full h-7 px-2.5 rounded-[6px] text-[12px] outline-none text-[var(--text-primary)]"
              style={{
                backgroundColor: "var(--bg-url-bar)",
                boxShadow: "inset 0 0 0 0.5px var(--border-subtle)",
              }}
            />
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={handleSaveConfig}
            className="h-7 px-3 rounded-[6px] text-[12px] font-medium text-white disabled:opacity-60"
            style={{ backgroundColor: "var(--accent-blue)" }}
          >
            Save Ports
          </button>
        </div>

        {status?.tokenPreview && (
          <div className="text-[11px] text-[var(--text-secondary)] flex items-center justify-between gap-2 pt-1 border-t border-[var(--border-subtle)]">
            <span>
              Bearer Token: <code className="text-[var(--text-primary)]">{status.tokenPreview}</code>
            </span>
            <span className="truncate max-w-[290px]" title={status.bridgeFilePath}>
              {status.bridgeFilePath}
            </span>
          </div>
        )}
      </div>

      {/* 1-Click Auto-Link Actions */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <button
          type="button"
          disabled={busy}
          onClick={handleLinkCodex}
          className="rounded-[10px] p-3 text-left transition-colors hover:bg-[var(--bg-card-hover)] disabled:opacity-60"
          style={{
            backgroundColor: "var(--bg-card)",
            boxShadow: "inset 0 0 0 0.5px var(--border-subtle)",
          }}
        >
          <div className="text-[12.5px] font-semibold text-[var(--text-primary)]">
            Auto-Link Codex (~/.codex/config.toml)
          </div>
          <div className="text-[11px] text-[var(--text-secondary)] mt-0.5">
            Safely backs up config.toml and adds [mcp_servers.kova_browser]
          </div>
        </button>

        <button
          type="button"
          disabled={busy}
          onClick={handleLinkAntigravity}
          className="rounded-[10px] p-3 text-left transition-colors hover:bg-[var(--bg-card-hover)] disabled:opacity-60"
          style={{
            backgroundColor: "var(--bg-card)",
            boxShadow: "inset 0 0 0 0.5px var(--border-subtle)",
          }}
        >
          <div className="text-[12.5px] font-semibold text-[var(--text-primary)]">
            Auto-Link Antigravity (mcp_config.json)
          </div>
          <div className="text-[11px] text-[var(--text-secondary)] mt-0.5">
            Backs up and merges kova_browser into Antigravity MCP config
          </div>
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          onClick={handleCopySnippet}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[7px] text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--tab-hover-bg)]"
          style={{ boxShadow: "inset 0 0 0 0.5px var(--border-subtle)" }}
        >
          {copied ? <CheckIcon size={12} /> : <CopyIcon size={12} />}
          <span>{copied ? "Copied MCP Config" : "Copy Antigravity / MCP Config"}</span>
        </button>

        <button
          type="button"
          disabled={busy}
          onClick={handleTest}
          className="px-3 py-1.5 rounded-[7px] text-[12px] font-semibold text-white disabled:opacity-60"
          style={{ backgroundColor: "var(--accent-blue)" }}
        >
          Test Connection
        </button>
      </div>

      {testResult && (
        <div
          className="rounded-[9px] px-3 py-2 text-[12px]"
          style={{
            backgroundColor:
              testResult.mcpOk && testResult.cdpOk
                ? "rgba(48, 209, 88, 0.14)"
                : "rgba(255, 159, 10, 0.14)",
            color:
              testResult.mcpOk && testResult.cdpOk ? "#30D158" : "#FF9F0A",
          }}
        >
          {testResult.message}
        </div>
      )}

      {feedback && (
        <div className="rounded-[9px] px-3 py-2 text-[12px] text-[var(--accent-blue)] bg-[var(--accent-blue)]/10">
          {feedback}
        </div>
      )}
    </div>
  );
}
