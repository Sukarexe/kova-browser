import React, { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  AlertTriangle,
  Bot,
  Mic,
  MicOff,
  Play,
  Send,
  Settings,
  Sparkles,
  Volume2,
  X,
  Youtube,
} from "lucide-react";
import { useKovaStore } from "../../store/useKovaStore";
import { supportsBrowserSpeechRecognition } from "../../utils/jarvisVoice";
import type { YouTubeContext } from "../../types/kova";

export const KovaAiPanel: React.FC = () => {
  const aiPanelOpen = useKovaStore((s) => s.aiPanelOpen);
  const setAiPanelOpen = useKovaStore((s) => s.setAiPanelOpen);
  const aiConfig = useKovaStore((s) => s.aiConfig);
  const aiMessages = useKovaStore((s) => s.aiMessages);
  const voiceState = useKovaStore((s) => s.voiceState);
  const audioLevel = useKovaStore((s) => s.audioLevel);
  const aiError = useKovaStore((s) => s.aiError);
  const wakeModeEnabled = useKovaStore((s) => s.wakeModeEnabled);
  const setWakeModeEnabled = useKovaStore((s) => s.setWakeModeEnabled);
  const tabs = useKovaStore((s) => s.tabs);
  const activeTabId = useKovaStore((s) => s.activeTabId);

  const sendAiTextTurn = useKovaStore((s) => s.sendAiTextTurn);
  const toggleVoiceTurn = useKovaStore((s) => s.toggleVoiceTurn);
  const stopVoiceSession = useKovaStore((s) => s.stopVoiceSession);
  const organizeTabsWithAi = useKovaStore((s) => s.organizeTabsWithAi);
  const openSettings = useKovaStore((s) => s.openSettings);

  const [input, setInput] = useState("");
  const [ytCtx, setYtCtx] = useState<YouTubeContext | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const activeTab = tabs.find((t) => t.id === activeTabId);
  const isYoutubeTab = Boolean(activeTab?.url?.includes("youtube.com/watch"));
  const speechApiSupported = supportsBrowserSpeechRecognition();

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [aiMessages.length]);

  useEffect(() => {
    if (!aiPanelOpen || !isYoutubeTab) {
      setYtCtx(null);
      return;
    }
    invoke<YouTubeContext>("get_youtube_context")
      .then((ctx) => setYtCtx(ctx.isYoutube ? ctx : null))
      .catch(() => setYtCtx(null));
  }, [aiPanelOpen, isYoutubeTab, activeTab?.url]);

  if (!aiPanelOpen) return null;

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || voiceState === "PROCESSING") return;
    const text = input;
    setInput("");
    sendAiTextTurn(text);
  };

  return (
    <aside
      style={{ backgroundColor: "var(--chrome-bg-effective)" }}
      className="w-[356px] shrink-0 h-full flex flex-col border-l border-[var(--border-hairline)] select-text"
    >
      {/* Header */}
      <div className="h-[44px] px-3 flex items-center justify-between border-b border-[var(--border-hairline)] shrink-0">
        <div className="flex items-center gap-2">
          <div className="w-6 h-6 rounded-lg bg-[var(--accent-soft)] flex items-center justify-center">
            <Sparkles className="w-3.5 h-3.5 text-[var(--accent)]" />
          </div>
          <div>
            <div className="text-[13px] font-semibold text-[var(--text-primary)] leading-tight">
              Kova AI ({aiConfig.wakeWord})
            </div>
            <div className="text-[10.5px] font-mono text-[var(--text-secondary)]">
              {voiceState} · {aiConfig.model}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => openSettings("ai")}
            title="AI Settings & API Key"
            className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer"
          >
            <Settings className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setAiPanelOpen(false)}
            title="Close Panel (Ctrl+Shift+A)"
            className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Key Missing / Error Banner */}
      {(!aiConfig.hasApiKey || aiError) && (
        <div className="mx-3 mt-2.5 p-2.5 rounded-xl bg-[var(--danger-soft)] border border-[var(--danger)]/30 text-[12px] text-[var(--text-primary)] flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 text-[var(--danger)] shrink-0 mt-0.5" />
          <div className="flex-1 min-w-0">
            <p className="leading-snug">
              {aiError || "Add your Gemini API key in Settings to unlock voice & browsing intelligence."}
            </p>
            {!aiConfig.hasApiKey && (
              <button
                type="button"
                onClick={() => openSettings("ai")}
                className="mt-1.5 text-[11.5px] font-medium text-[var(--accent)] hover:underline cursor-pointer"
              >
                Open Kova AI Settings →
              </button>
            )}
          </div>
        </div>
      )}

      {/* Voice Control Bar */}
      <div className="p-3 border-b border-[var(--border-hairline)] flex flex-col gap-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() =>
              voiceState === "SPEAKING" ? stopVoiceSession() : toggleVoiceTurn()
            }
            className={`flex-1 h-9 rounded-xl px-3 flex items-center justify-center gap-2 text-[12.5px] font-medium transition-colors cursor-pointer ${
              voiceState === "LISTENING"
                ? "bg-[var(--danger)] text-white"
                : voiceState === "SPEAKING"
                ? "bg-[var(--shield-green)] text-white"
                : "bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white"
            }`}
          >
            {voiceState === "LISTENING" ? (
              <>
                <MicOff className="w-4 h-4" />
                <span>Listening... Click to Send</span>
              </>
            ) : voiceState === "SPEAKING" ? (
              <>
                <Volume2 className="w-4 h-4" />
                <span>Speaking (Click to Stop)</span>
              </>
            ) : voiceState === "PROCESSING" ? (
              <>
                <Bot className="w-4 h-4 animate-pulse" />
                <span>Thinking...</span>
              </>
            ) : (
              <>
                <Mic className="w-4 h-4" />
                <span>Talk to {aiConfig.wakeWord} (Alt+Space)</span>
              </>
            )}
          </button>
        </div>

        {/* Waveform meter during LISTENING */}
        {voiceState === "LISTENING" && (
          <div className="h-5 flex items-center justify-center gap-1 px-2">
            {[0.35, 0.7, 1, 0.85, 0.6, 0.95, 0.5, 0.75, 0.4].map((w, idx) => (
              <span
                key={idx}
                style={{
                  transform: `scaleY(${(0.25 + audioLevel * 1.15 * w).toFixed(3)})`,
                }}
                className="w-1 h-4 rounded-full bg-[var(--accent)] origin-center transition-transform duration-75"
              />
            ))}
          </div>
        )}

        {/* Quick Chip Strip */}
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => sendAiTextTurn("Summarize the current page clearly.")}
            className="px-2 py-1 rounded-md bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] border border-[var(--border-hairline)] text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            Summarize Page
          </button>
          <button
            type="button"
            onClick={organizeTabsWithAi}
            className="px-2 py-1 rounded-md bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] border border-[var(--border-hairline)] text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            Organize Tabs
          </button>
          <button
            type="button"
            onClick={() => setWakeModeEnabled(!wakeModeEnabled)}
            title={
              speechApiSupported
                ? "Toggle continuous wake word listener"
                : "WebView2 runtime uses Alt+Space Push-to-Talk cleanly"
            }
            className={`px-2 py-1 rounded-md border text-[11px] cursor-pointer ${
              wakeModeEnabled
                ? "bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent)]"
                : "bg-[var(--bg-surface)] border-[var(--border-hairline)] text-[var(--text-muted)]"
            }`}
          >
            {speechApiSupported ? "Wake: Beta" : "PTT Ready"}
          </button>
        </div>
      </div>

      {/* YouTube AI Co-Pilot Card */}
      {ytCtx && (
        <div className="mx-3 mt-2.5 p-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)]">
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <span className="flex items-center gap-1.5 text-[11.5px] font-semibold text-[#ef4444]">
              <Youtube className="w-3.5 h-3.5" />
              YouTube Co-Pilot
            </span>
            <button
              type="button"
              onClick={() =>
                sendAiTextTurn(
                  `Summarize this YouTube video "${ytCtx.title}" by ${ytCtx.channel} using extract_youtube_context.`
                )
              }
              className="text-[11px] font-medium text-[var(--accent)] hover:underline cursor-pointer"
            >
              Summarize Video
            </button>
          </div>
          <div className="text-[12px] font-medium text-[var(--text-primary)] truncate">
            {ytCtx.title}
          </div>
          {ytCtx.chapters.length > 0 && (
            <div className="mt-2 max-h-24 overflow-y-auto space-y-1">
              {ytCtx.chapters.slice(0, 6).map(([chTitle, chSec], i) => {
                const mins = Math.floor(chSec / 60);
                const secs = String(chSec % 60).padStart(2, "0");
                return (
                  <button
                    key={i}
                    type="button"
                    onClick={() =>
                      invoke("youtube_seek_to", { seconds: chSec }).catch(() => {})
                    }
                    className="w-full flex items-center gap-2 text-left text-[11px] px-1.5 py-0.5 rounded hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    <Play className="w-2.5 h-2.5 text-[var(--accent)] shrink-0" />
                    <span className="font-mono text-[var(--accent)]">
                      {mins}:{secs}
                    </span>
                    <span className="truncate">{chTitle}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Messages Feed */}
      <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
        {aiMessages.map((m) => (
          <div
            key={m.id}
            className={`rounded-xl px-3 py-2 text-[12.5px] leading-relaxed ${
              m.role === "user"
                ? "ml-6 bg-[var(--accent-soft)] border border-[var(--accent)]/30 text-[var(--text-primary)]"
                : m.role === "system"
                ? "bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[var(--text-secondary)] text-[11.5px]"
                : "mr-4 bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[var(--text-primary)]"
            }`}
          >
            <div dir="auto" className="whitespace-pre-wrap break-words">
              {m.text}
            </div>
            {m.tools && m.tools.length > 0 && (
              <div className="mt-1.5 flex flex-wrap gap-1">
                {m.tools.map((t, idx) => (
                  <span
                    key={idx}
                    className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[var(--bg-input)] text-[var(--text-secondary)]"
                  >
                    {t}
                  </span>
                ))}
              </div>
            )}
          </div>
        ))}
        <div ref={messagesEndRef} />
      </div>

      {/* Text Prompt Input */}
      <form
        onSubmit={handleSend}
        className="p-2.5 border-t border-[var(--border-hairline)] flex items-center gap-2"
      >
        <input
          type="text"
          dir="auto"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={`Ask ${aiConfig.wakeWord} (Arabic or English)...`}
          className="flex-1 h-9 px-3 rounded-xl bg-[var(--bg-input)] border border-[var(--border-hairline)] focus:border-[var(--accent)] text-[12.5px] text-[var(--text-primary)] outline-none"
        />
        <button
          type="submit"
          disabled={!input.trim() || voiceState === "PROCESSING"}
          className="w-9 h-9 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-40 text-white flex items-center justify-center shrink-0 cursor-pointer"
        >
          <Send className="w-4 h-4" />
        </button>
      </form>
    </aside>
  );
};
