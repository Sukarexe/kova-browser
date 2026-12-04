import { useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { useBrowserStore } from "../../store/useBrowserStore";
import type {
  AiChatMessage,
  AiConfig,
  AiTurnResponse,
  YouTubeContext,
} from "../../types/browser";
import {
  getSpeechRecognitionCtor,
  playJarvisChime,
  speakJarvis,
  startVadVoiceCapture,
  stopJarvisSpeech,
  type VoiceCaptureHandle,
} from "../../utils/jarvisVoice";
import {
  GearIcon,
  MicIcon,
  SparklesIcon,
  XMarkIcon,
} from "../icons/SFSymbols";

function formatTimestamp(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function KovaAiPanel() {
  const aiPanelOpen = useBrowserStore((s) => s.aiPanelOpen);
  const setAiPanelOpen = useBrowserStore((s) => s.setAiPanelOpen);
  const aiHistory = useBrowserStore((s) => s.aiHistory);
  const addAiMessage = useBrowserStore((s) => s.addAiMessage);
  const clearAiHistory = useBrowserStore((s) => s.clearAiHistory);
  const aiVoiceState = useBrowserStore((s) => s.aiVoiceState);
  const setAiVoiceState = useBrowserStore((s) => s.setAiVoiceState);
  const aiPendingPrompt = useBrowserStore((s) => s.aiPendingPrompt);
  const consumeAiPendingPrompt = useBrowserStore((s) => s.consumeAiPendingPrompt);
  const jarvisToggleTick = useBrowserStore((s) => s.jarvisToggleTick);
  const organizeTabsWithAi = useBrowserStore((s) => s.organizeTabsWithAi);
  const openSettings = useBrowserStore((s) => s.openSettings);
  const activeTab = useBrowserStore((s) =>
    s.tabs.find((t) => t.id === s.activeTabId)
  );

  const [config, setConfig] = useState<AiConfig | null>(null);
  const [input, setInput] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [audioLevel, setAudioLevel] = useState(0);
  const [wakeEnabled, setWakeEnabled] = useState(false);
  const [wakeBadge, setWakeBadge] = useState<string | null>(null);
  const [ytCtx, setYtCtx] = useState<YouTubeContext | null>(null);

  const captureRef = useRef<VoiceCaptureHandle | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const turnSeqRef = useRef(0);
  const lastToggleTickRef = useRef(jarvisToggleTick);

  useEffect(() => {
    if (!aiPanelOpen) return;
    invoke<AiConfig>("get_ai_config")
      .then(setConfig)
      .catch(() => {});
  }, [aiPanelOpen]);

  useEffect(() => {
    if (!aiPanelOpen) return;
    const url = activeTab?.url || "";
    if (/youtube\.com\/watch|youtu\.be\//i.test(url)) {
      invoke<YouTubeContext>("get_youtube_context")
        .then((ctx) => setYtCtx(ctx.isYoutube ? ctx : null))
        .catch(() => setYtCtx(null));
    } else {
      setYtCtx(null);
    }
  }, [aiPanelOpen, activeTab?.id, activeTab?.url]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [aiHistory, aiVoiceState]);

  const sendTurn = useCallback(
    async (opts: {
      text?: string | null;
      audioBase64?: string | null;
      audioMime?: string | null;
    }) => {
      const turnId = ++turnSeqRef.current;
      stopJarvisSpeech();
      setErrorMsg(null);
      setAiVoiceState("PROCESSING");

      const currentHistory = useBrowserStore
        .getState()
        .aiHistory.slice(-10)
        .map((m) => ({ role: m.role, text: m.text }));

      if (opts.text) {
        addAiMessage({
          id: `u-${Date.now()}`,
          role: "user",
          text: opts.text,
          timestamp: Date.now(),
        });
      }

      try {
        const res = await invoke<AiTurnResponse>("ai_send_turn", {
          req: {
            text: opts.text ?? null,
            audioBase64: opts.audioBase64 ?? null,
            audioMime: opts.audioMime ?? null,
            history: currentHistory,
          },
        });

        // Barge-in check: if a newer turn started, discard stale reply
        if (turnSeqRef.current !== turnId) return;

        if (!opts.text && res.transcript) {
          addAiMessage({
            id: `u-${Date.now()}-tx`,
            role: "user",
            text: res.transcript,
            timestamp: Date.now(),
          });
        } else if (!opts.text) {
          addAiMessage({
            id: `u-${Date.now()}-aud`,
            role: "user",
            text: "🎙️ [Voice command]",
            timestamp: Date.now(),
          });
        }

        addAiMessage({
          id: `a-${Date.now()}`,
          role: "assistant",
          text: res.reply,
          toolsUsed: res.toolsUsed,
          timestamp: Date.now(),
        });

        const cfg = config || (await invoke<AiConfig>("get_ai_config").catch(() => null));
        if (cfg?.ttsEnabled) {
          setAiVoiceState("SPEAKING");
          speakJarvis(
            res.reply,
            { speed: cfg.ttsSpeed, voiceName: cfg.ttsVoice },
            () => {
              if (turnSeqRef.current === turnId) {
                setAiVoiceState("IDLE");
              }
            }
          );
        } else {
          setAiVoiceState("IDLE");
        }
      } catch (err) {
        if (turnSeqRef.current !== turnId) return;
        setErrorMsg(String(err));
        setAiVoiceState("ERROR");
      }
    },
    [addAiMessage, config, setAiVoiceState]
  );

  // Triggered by Floating Selection Pill ("Explain", "Summarize", "Translate")
  useEffect(() => {
    if (!aiPendingPrompt) return;
    const prompt = aiPendingPrompt.prompt;
    consumeAiPendingPrompt();
    sendTurn({ text: prompt });
  }, [aiPendingPrompt, consumeAiPendingPrompt, sendTurn]);

  const toggleVoiceCapture = useCallback(async () => {
    // Instant barge-in if currently speaking or listening
    if (aiVoiceState === "SPEAKING") {
      stopJarvisSpeech();
      turnSeqRef.current += 1;
    }

    if (aiVoiceState === "LISTENING" && captureRef.current) {
      captureRef.current.stop();
      captureRef.current = null;
      return;
    }

    try {
      setErrorMsg(null);
      playJarvisChime();
      setAiVoiceState("LISTENING");
      const handle = await startVadVoiceCapture({
        onLevel: (lvl) => setAudioLevel(lvl),
        onComplete: (b64, mime) => {
          captureRef.current = null;
          sendTurn({ audioBase64: b64, audioMime: mime });
        },
        onError: (msg) => {
          captureRef.current = null;
          setErrorMsg(msg);
          setAiVoiceState("ERROR");
        },
      });
      captureRef.current = handle;
    } catch (err) {
      setErrorMsg(String(err));
      setAiVoiceState("ERROR");
    }
  }, [aiVoiceState, sendTurn, setAiVoiceState]);

  // Triggered by Alt+Space
  useEffect(() => {
    if (jarvisToggleTick !== lastToggleTickRef.current) {
      lastToggleTickRef.current = jarvisToggleTick;
      toggleVoiceCapture();
    }
  }, [jarvisToggleTick, toggleVoiceCapture]);

  // Optional opt-in SpeechRecognition wake-word listener (disabled while LISTENING/SPEAKING for anti-echo)
  useEffect(() => {
    if (!wakeEnabled || aiVoiceState === "LISTENING" || aiVoiceState === "SPEAKING") {
      return;
    }
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setWakeBadge("SpeechRecognition unsupported here — use Alt+Space PTT.");
      setWakeEnabled(false);
      return;
    }
    const rec = new Ctor();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = "en-US";
    const wake = (config?.wakeWord || "Jarvis").toLowerCase();

    rec.onresult = (ev) => {
      const last = ev.results[ev.results.length - 1];
      const text = last?.[0]?.transcript?.toLowerCase() || "";
      if (text.includes(wake)) {
        rec.stop();
        toggleVoiceCapture();
      }
    };
    rec.onerror = (ev) => {
      if (ev.error === "network" || ev.error === "not-allowed") {
        setWakeBadge(
          ev.error === "network"
            ? "WebView2 SpeechRecognition network blocked — Alt+Space PTT ready."
            : "Mic permission denied."
        );
        setWakeEnabled(false);
      }
    };
    try {
      rec.start();
    } catch {
      // ignore restart race
    }
    return () => {
      try {
        rec.stop();
      } catch {
        // ignore
      }
    };
  }, [wakeEnabled, aiVoiceState, config?.wakeWord, toggleVoiceCapture]);

  if (!aiPanelOpen) return null;

  const isExternal = Boolean(activeTab && activeTab.url !== "sequoia://start");

  const handleOrganizeTabs = async () => {
    setErrorMsg(null);
    setAiVoiceState("PROCESSING");
    try {
      const summary = await organizeTabsWithAi();
      addAiMessage({
        id: `org-${Date.now()}`,
        role: "assistant",
        text: summary,
        toolsUsed: ["organize_tabs_with_ai"],
        timestamp: Date.now(),
      });
      setAiVoiceState("IDLE");
    } catch (err) {
      setErrorMsg(String(err));
      setAiVoiceState("ERROR");
    }
  };

  return (
    <aside
      data-no-drag="true"
      className="w-[348px] max-w-[42vw] h-full shrink-0 flex flex-col border-l select-text"
      style={{
        backgroundColor: "var(--bg-sidebar)",
        borderColor: "var(--border-subtle)",
      }}
    >
      {/* Panel Header */}
      <div
        className="h-[44px] px-3 flex items-center justify-between border-b shrink-0"
        style={{ borderColor: "var(--border-subtle)" }}
      >
        <div className="flex items-center gap-2 min-w-0">
          <SparklesIcon size={15} className="text-[var(--accent-blue)] shrink-0" />
          <span className="text-[13px] font-semibold text-[var(--text-primary)] truncate">
            Kova AI · Jarvis
          </span>
          <span className="text-[10px] font-medium px-1.5 py-0.5 rounded-full bg-[var(--tab-active-bg)] text-[var(--text-secondary)]">
            {aiVoiceState}
          </span>
        </div>

        <div className="flex items-center gap-1">
          {aiHistory.length > 0 && (
            <button
              type="button"
              onClick={() => {
                stopJarvisSpeech();
                clearAiHistory();
              }}
              className="text-[11px] px-2 py-1 rounded-[6px] text-[var(--text-secondary)] hover:bg-[var(--tab-hover-bg)]"
            >
              Clear
            </button>
          )}
          <button
            type="button"
            title="Kova AI Settings"
            onClick={() => openSettings("ai")}
            className="sequoia-toolbar-btn !w-7 !h-7"
          >
            <GearIcon size={13} />
          </button>
          <button
            type="button"
            title="Close Kova AI (Ctrl+Shift+A)"
            onClick={() => {
              stopJarvisSpeech();
              captureRef.current?.abort();
              setAiPanelOpen(false);
            }}
            className="sequoia-toolbar-btn !w-7 !h-7"
          >
            <XMarkIcon size={13} />
          </button>
        </div>
      </div>

      {/* Voice Control Bar */}
      <div
        className="px-3 py-2.5 border-b space-y-2 shrink-0"
        style={{ borderColor: "var(--border-subtle)" }}
      >
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={toggleVoiceCapture}
            className={`relative w-10 h-10 rounded-full flex items-center justify-center shrink-0 transition-transform ${
              aiVoiceState === "LISTENING"
                ? "scale-105 bg-red-500 text-white"
                : aiVoiceState === "SPEAKING"
                  ? "bg-emerald-500 text-white"
                  : "bg-[var(--accent-blue)] text-white"
            }`}
            title="Push-to-Talk / Barge-In (Alt+Space)"
          >
            <MicIcon size={17} />
          </button>

          <div className="flex-1 min-w-0">
            <div className="text-[12px] font-medium text-[var(--text-primary)] truncate">
              {aiVoiceState === "LISTENING"
                ? "Listening… pause 1.3s to send"
                : aiVoiceState === "PROCESSING"
                  ? "Jarvis is thinking…"
                  : aiVoiceState === "SPEAKING"
                    ? "Speaking (click Mic or Alt+Space to barge in)"
                    : "Press Alt+Space or Mic to speak"}
            </div>
            <div className="mt-1 h-1.5 w-full rounded-full bg-black/15 dark:bg-white/10 overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-75"
                style={{
                  width: `${Math.round(audioLevel * 100)}%`,
                  backgroundColor:
                    aiVoiceState === "LISTENING" ? "#ef4444" : "var(--accent-blue)",
                }}
              />
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setWakeBadge(null);
              setWakeEnabled((v) => !v);
            }}
            className={`px-2 py-1 rounded-[6px] text-[10.5px] font-medium border ${
              wakeEnabled
                ? "border-[var(--accent-blue)] text-[var(--accent-blue)] bg-[var(--tab-active-bg)]"
                : "border-[var(--border-subtle)] text-[var(--text-secondary)]"
            }`}
            title="Optional Wake Word Listener"
          >
            {wakeEnabled ? "Wake On" : "Wake Off"}
          </button>
        </div>

        {wakeBadge && (
          <div className="text-[11px] text-amber-500">{wakeBadge}</div>
        )}

        {!config?.hasApiKey && (
          <div className="flex items-center justify-between gap-2 rounded-[7px] px-2.5 py-1.5 bg-amber-500/10 border border-amber-500/25 text-[11px] text-amber-400">
            <span>Add your Gemini API key to enable Jarvis.</span>
            <button
              type="button"
              onClick={() => openSettings("ai")}
              className="font-semibold underline shrink-0"
            >
              Configure
            </button>
          </div>
        )}

        {/* Quick Actions */}
        <div className="flex flex-wrap gap-1.5">
          {isExternal && (
            <>
              <button
                type="button"
                onClick={() =>
                  sendTurn({ text: "Summarize the current active webpage clearly with key takeaways." })
                }
                className="px-2 py-1 rounded-[6px] text-[11px] font-medium bg-[var(--tab-active-bg)] text-[var(--text-primary)] hover:opacity-85"
              >
                Summarize Page
              </button>
              <button
                type="button"
                onClick={() =>
                  sendTurn({ text: "Explain the current page in simple terms." })
                }
                className="px-2 py-1 rounded-[6px] text-[11px] font-medium bg-[var(--tab-active-bg)] text-[var(--text-primary)] hover:opacity-85"
              >
                Explain
              </button>
              <button
                type="button"
                onClick={() =>
                  sendTurn({
                    text: "Translate the main content of this page between Arabic and English automatically.",
                  })
                }
                className="px-2 py-1 rounded-[6px] text-[11px] font-medium bg-[var(--tab-active-bg)] text-[var(--text-primary)] hover:opacity-85"
              >
                Translate AR↔EN
              </button>
            </>
          )}
          <button
            type="button"
            onClick={handleOrganizeTabs}
            className="px-2 py-1 rounded-[6px] text-[11px] font-medium bg-[var(--tab-active-bg)] text-[var(--accent-blue)] hover:opacity-85"
          >
            Organize Tabs
          </button>
        </div>

        {/* YouTube Co-Pilot */}
        {ytCtx && (
          <div
            className="rounded-[8px] p-2.5 border space-y-1.5"
            style={{
              backgroundColor: "var(--bg-start-tile)",
              borderColor: "var(--border-subtle)",
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-red-400">
                YouTube Co-Pilot · {formatTimestamp(ytCtx.currentTimeSec)}
              </span>
              <button
                type="button"
                onClick={() =>
                  sendTurn({
                    text: "Inspect this YouTube video context & transcript and give me a structured timestamped summary.",
                  })
                }
                className="text-[11px] font-medium text-[var(--accent-blue)] hover:underline"
              >
                Summarize Video
              </button>
            </div>
            <div className="text-[11.5px] font-medium text-[var(--text-primary)] truncate">
              {ytCtx.title}
            </div>
            {ytCtx.chapters.length > 0 && (
              <div className="flex flex-wrap gap-1 max-h-16 overflow-y-auto">
                {ytCtx.chapters.slice(0, 8).map(([label, sec], idx) => (
                  <button
                    key={`${sec}-${idx}`}
                    type="button"
                    onClick={() =>
                      invoke("youtube_seek_to", { seconds: sec }).catch(() => {})
                    }
                    className="px-1.5 py-0.5 rounded-[5px] text-[10.5px] bg-[var(--tab-active-bg)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] truncate max-w-[140px]"
                    title={`${formatTimestamp(sec)} — ${label}`}
                  >
                    {formatTimestamp(sec)} {label}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Chat Log */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto sequoia-scroll p-3 space-y-2.5">
        {aiHistory.length === 0 && (
          <div className="text-[12px] text-[var(--text-secondary)] py-6 text-center space-y-1">
            <p className="font-medium text-[var(--text-primary)]">
              Ready to assist in English or Arabic
            </p>
            <p>
              Ask Jarvis to summarize pages, navigate, organize tabs, seek YouTube
              timestamps, or explain highlighted text.
            </p>
          </div>
        )}

        {aiHistory.map((m: AiChatMessage) => (
          <div
            key={m.id}
            className={`flex flex-col ${
              m.role === "user" ? "items-end" : "items-start"
            }`}
          >
            <div
              className={`max-w-[90%] rounded-[10px] px-3 py-2 text-[12.5px] leading-relaxed whitespace-pre-wrap ${
                m.role === "user"
                  ? "bg-[var(--accent-blue)] text-white"
                  : "bg-[var(--tab-active-bg)] text-[var(--text-primary)]"
              }`}
              dir="auto"
            >
              {m.text}
            </div>
            {m.toolsUsed && m.toolsUsed.length > 0 && (
              <div className="flex flex-wrap gap-1 mt-1">
                {m.toolsUsed.map((tool, i) => (
                  <span
                    key={`${tool}-${i}`}
                    className="text-[10px] px-1.5 py-0.5 rounded bg-black/10 dark:bg-white/10 text-[var(--text-secondary)]"
                  >
                    {tool}
                  </span>
                ))}
              </div>
            )}
          </div>
        ))}

        {errorMsg && (
          <div className="rounded-[8px] px-3 py-2 text-[11.5px] bg-red-500/10 border border-red-500/25 text-red-400">
            {errorMsg}
          </div>
        )}
      </div>

      {/* Text Input Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const trimmed = input.trim();
          if (!trimmed || aiVoiceState === "PROCESSING") return;
          setInput("");
          sendTurn({ text: trimmed });
        }}
        className="p-2.5 border-t flex items-end gap-2 shrink-0"
        style={{ borderColor: "var(--border-subtle)" }}
      >
        <textarea
          rows={2}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              const trimmed = input.trim();
              if (!trimmed || aiVoiceState === "PROCESSING") return;
              setInput("");
              sendTurn({ text: trimmed });
            }
          }}
          placeholder="Ask Kova AI… (Enter to send)"
          className="flex-1 resize-none px-2.5 py-1.5 rounded-[8px] text-[12.5px] bg-[var(--bg-field)] text-[var(--text-primary)] border border-[var(--border-subtle)] outline-none focus:border-[var(--accent-blue)]"
          dir="auto"
        />
        <button
          type="submit"
          disabled={!input.trim() || aiVoiceState === "PROCESSING"}
          className="px-3 py-2 rounded-[8px] text-[12px] font-medium bg-[var(--accent-blue)] text-white hover:opacity-90 disabled:opacity-45 shrink-0"
        >
          Send
        </button>
      </form>
    </aside>
  );
}
