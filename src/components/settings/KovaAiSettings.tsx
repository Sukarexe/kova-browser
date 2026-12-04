import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { AiConfig } from "../../types/browser";
import { CheckIcon, SparklesIcon } from "../icons/SFSymbols";

const PRESET_MODELS = [
  { id: "gemini-2.5-flash", label: "gemini-2.5-flash (Recommended — Fast & Multimodal)" },
  { id: "gemini-2.5-pro", label: "gemini-2.5-pro (Deep Reasoning)" },
  { id: "gemini-2.0-flash", label: "gemini-2.0-flash" },
];

export function KovaAiSettings() {
  const [config, setConfig] = useState<AiConfig | null>(null);
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [model, setModel] = useState("gemini-2.5-flash");
  const [customModel, setCustomModel] = useState("");
  const [wakeWord, setWakeWord] = useState("Jarvis");
  const [ttsEnabled, setTtsEnabled] = useState(true);
  const [ttsSpeed, setTtsSpeed] = useState(1.0);
  const [ttsVoice, setTtsVoice] = useState("");
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    invoke<AiConfig>("get_ai_config")
      .then((cfg) => {
        setConfig(cfg);
        const isPreset = PRESET_MODELS.some((m) => m.id === cfg.model);
        if (isPreset) {
          setModel(cfg.model);
          setCustomModel("");
        } else {
          setModel("custom");
          setCustomModel(cfg.model);
        }
        setWakeWord(cfg.wakeWord || "Jarvis");
        setTtsEnabled(cfg.ttsEnabled);
        setTtsSpeed(cfg.ttsSpeed || 1.0);
        setTtsVoice(cfg.ttsVoice || "");
      })
      .catch((err) => setStatusMsg({ ok: false, text: String(err) }));

    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      const loadVoices = () => setVoices(window.speechSynthesis.getVoices());
      loadVoices();
      window.speechSynthesis.addEventListener("voiceschanged", loadVoices);
      return () =>
        window.speechSynthesis.removeEventListener("voiceschanged", loadVoices);
    }
  }, []);

  const effectiveModel =
    model === "custom" ? customModel.trim() || "gemini-2.5-flash" : model;

  const handleSave = async (andTest = false) => {
    setBusy(true);
    setStatusMsg(null);
    try {
      const trimmedKey = apiKeyInput.trim();
      const saved = await invoke<AiConfig>("save_ai_config", {
        apiKey: trimmedKey.length > 0 ? trimmedKey : null,
        model: effectiveModel,
        wakeWord: wakeWord.trim() || "Jarvis",
        ttsEnabled,
        ttsSpeed,
        ttsVoice,
      });
      setConfig(saved);
      setApiKeyInput("");

      if (andTest) {
        const testMsg = await invoke<string>("test_gemini_key", {
          apiKey: trimmedKey,
          model: effectiveModel,
        });
        setStatusMsg({ ok: true, text: testMsg });
      } else {
        setStatusMsg({
          ok: true,
          text: trimmedKey
            ? "API key encrypted with Windows DPAPI and settings saved."
            : "Kova AI settings saved.",
        });
      }
    } catch (err) {
      setStatusMsg({ ok: false, text: String(err) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5 max-w-xl">
      <div>
        <div className="flex items-center gap-2">
          <SparklesIcon size={17} className="text-[var(--accent-blue)]" />
          <h3 className="text-[14px] font-semibold text-[var(--text-primary)]">
            Kova AI (&ldquo;Jarvis&rdquo; Multimodal Voice &amp; Browser Agent)
          </h3>
        </div>
        <p className="text-[12px] text-[var(--text-secondary)] mt-1">
          Powered directly by Google Gemini. Your API key is encrypted at rest using
          Windows DPAPI (`CryptProtectData`) and never sent back in plaintext.
        </p>
      </div>

      {/* API Key Card */}
      <div
        className="rounded-[10px] p-4 space-y-3 border"
        style={{
          backgroundColor: "var(--bg-start-tile)",
          borderColor: "var(--border-subtle)",
        }}
      >
        <div className="flex items-center justify-between gap-2">
          <label className="text-[12.5px] font-medium text-[var(--text-primary)]">
            Gemini API Key
          </label>
          <span
            className="text-[11px] font-medium px-2 py-0.5 rounded-full"
            style={{
              backgroundColor: config?.hasApiKey
                ? "rgba(52, 199, 89, 0.14)"
                : "rgba(255, 149, 0, 0.14)",
              color: config?.hasApiKey ? "#34c759" : "#ff9500",
            }}
          >
            {config?.hasApiKey
              ? `Encrypted (${config.apiKeyHint})`
              : "Not configured"}
          </span>
        </div>

        <input
          type="password"
          value={apiKeyInput}
          onChange={(e) => setApiKeyInput(e.target.value)}
          placeholder={
            config?.hasApiKey
              ? "Leave blank to keep existing DPAPI-encrypted key, or paste new AIza... key"
              : "Paste your Google AI Studio Gemini key (AIza...)"
          }
          className="w-full px-3 py-2 rounded-[8px] text-[12.5px] bg-[var(--bg-field)] text-[var(--text-primary)] border border-[var(--border-subtle)] outline-none focus:border-[var(--accent-blue)]"
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          <label className="block">
            <span className="text-[11.5px] text-[var(--text-secondary)] block mb-1">
              Gemini Model
            </span>
            <select
              value={model}
              onChange={(e) => setModel(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-[7px] text-[12.5px] bg-[var(--bg-field)] text-[var(--text-primary)] border border-[var(--border-subtle)] outline-none"
            >
              {PRESET_MODELS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
              <option value="custom">Custom Model ID…</option>
            </select>
          </label>

          <label className="block">
            <span className="text-[11.5px] text-[var(--text-secondary)] block mb-1">
              Wake Word (Opt-in Hands-Free)
            </span>
            <input
              type="text"
              value={wakeWord}
              onChange={(e) => setWakeWord(e.target.value)}
              placeholder="Jarvis"
              className="w-full px-2.5 py-1.5 rounded-[7px] text-[12.5px] bg-[var(--bg-field)] text-[var(--text-primary)] border border-[var(--border-subtle)] outline-none"
            />
          </label>
        </div>

        {model === "custom" && (
          <input
            type="text"
            value={customModel}
            onChange={(e) => setCustomModel(e.target.value)}
            placeholder="e.g. gemini-2.5-flash-preview-05-20"
            className="w-full px-2.5 py-1.5 rounded-[7px] text-[12.5px] bg-[var(--bg-field)] text-[var(--text-primary)] border border-[var(--border-subtle)] outline-none"
          />
        )}
      </div>

      {/* Speech Output Card */}
      <div
        className="rounded-[10px] p-4 space-y-3 border"
        style={{
          backgroundColor: "var(--bg-start-tile)",
          borderColor: "var(--border-subtle)",
        }}
      >
        <div className="flex items-center justify-between">
          <div>
            <div className="text-[12.5px] font-medium text-[var(--text-primary)]">
              Voice Responses (Arabic &amp; English TTS)
            </div>
            <div className="text-[11px] text-[var(--text-secondary)]">
              Automatically speaks replies with anti-echo pause and instant barge-in.
            </div>
          </div>
          <input
            type="checkbox"
            checked={ttsEnabled}
            onChange={(e) => setTtsEnabled(e.target.checked)}
            className="w-4 h-4 accent-[var(--accent-blue)] cursor-pointer"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="block">
            <span className="text-[11.5px] text-[var(--text-secondary)] block mb-1">
              Speech Speed ({ttsSpeed.toFixed(2)}x)
            </span>
            <input
              type="range"
              min={0.75}
              max={1.5}
              step={0.05}
              value={ttsSpeed}
              onChange={(e) => setTtsSpeed(Number(e.target.value))}
              className="w-full accent-[var(--accent-blue)]"
            />
          </label>

          <label className="block">
            <span className="text-[11.5px] text-[var(--text-secondary)] block mb-1">
              Preferred English Voice (Arabic auto-matched)
            </span>
            <select
              value={ttsVoice}
              onChange={(e) => setTtsVoice(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-[7px] text-[12px] bg-[var(--bg-field)] text-[var(--text-primary)] border border-[var(--border-subtle)] outline-none"
            >
              <option value="">System Default (Auto)</option>
              {voices.map((v) => (
                <option key={v.name} value={v.name}>
                  {v.name} ({v.lang})
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      {/* Actions */}
      <div className="flex items-center gap-2.5">
        <button
          type="button"
          disabled={busy}
          onClick={() => handleSave(true)}
          className="px-3.5 py-1.5 rounded-[8px] text-[12.5px] font-medium text-white bg-[var(--accent-blue)] hover:opacity-90 disabled:opacity-50"
        >
          {busy ? "Testing…" : "Save & Test Key"}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => handleSave(false)}
          className="px-3.5 py-1.5 rounded-[8px] text-[12.5px] font-medium text-[var(--text-primary)] bg-[var(--tab-active-bg)] hover:opacity-90 disabled:opacity-50"
        >
          Save Settings
        </button>
      </div>

      {statusMsg && (
        <div
          className="rounded-[8px] px-3 py-2 text-[12px] flex items-center gap-2 border"
          style={{
            borderColor: statusMsg.ok
              ? "rgba(52, 199, 89, 0.35)"
              : "rgba(255, 59, 48, 0.35)",
            backgroundColor: statusMsg.ok
              ? "rgba(52, 199, 89, 0.1)"
              : "rgba(255, 59, 48, 0.1)",
            color: statusMsg.ok ? "#34c759" : "#ff453a",
          }}
        >
          {statusMsg.ok && <CheckIcon size={14} />}
          <span>{statusMsg.text}</span>
        </div>
      )}
    </div>
  );
}
