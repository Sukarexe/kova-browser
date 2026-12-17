// WebView2-safe audio capture (MediaRecorder + AudioContext RMS VAD) + Anti-Echo TTS

export interface CapturedAudio {
  audioBase64: string;
  mimeType: string;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = "";
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const sub = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...sub);
  }
  return btoa(binary);
}

export class VoiceCaptureSession {
  private stream: MediaStream | null = null;
  private audioCtx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private recorder: MediaRecorder | null = null;
  private chunks: BlobPart[] = [];
  private rafId: number | null = null;
  private maxTimer: number | null = null;
  private settled = false;
  private mimeType = "audio/webm";
  private resolveFn: ((res: CapturedAudio | null) => void) | null = null;

  async capture(
    onLevel: (level: number) => void,
    maxDurationMs = 15000,
    silenceStopMs = 1350
  ): Promise<CapturedAudio | null> {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error("Microphone capture API unavailable in this WebView runtime.");
    }

    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });

    const preferredTypes = ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus"];
    this.mimeType =
      preferredTypes.find((t) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(t)) ||
      "audio/webm";

    this.audioCtx = new AudioContext();
    const source = this.audioCtx.createMediaStreamSource(this.stream);
    this.analyser = this.audioCtx.createAnalyser();
    this.analyser.fftSize = 1024;
    source.connect(this.analyser);

    this.chunks = [];
    this.recorder = new MediaRecorder(this.stream, { mimeType: this.mimeType });

    return new Promise<CapturedAudio | null>((resolve, reject) => {
      this.resolveFn = resolve;

      if (!this.recorder) {
        reject(new Error("MediaRecorder failed to initialize."));
        return;
      }

      this.recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          this.chunks.push(ev.data);
        }
      };

      this.recorder.onerror = () => {
        this.cleanup();
        if (!this.settled) {
          this.settled = true;
          reject(new Error("Microphone recording interrupted."));
        }
      };

      this.recorder.onstop = async () => {
        const blob = new Blob(this.chunks, { type: this.mimeType });
        this.cleanup();
        if (this.settled) return;
        this.settled = true;
        if (blob.size < 600) {
          resolve(null);
          return;
        }
        try {
          const buf = await blob.arrayBuffer();
          resolve({
            audioBase64: arrayBufferToBase64(buf),
            mimeType: this.mimeType.split(";")[0],
          });
        } catch (err) {
          reject(err instanceof Error ? err : new Error("Failed encoding voice audio."));
        }
      };

      this.recorder.start(200);

      // Voice Activity Detection loop (auto-stops after sustained silence post-speech)
      const data = new Uint8Array(this.analyser!.fftSize);
      const startedAt = performance.now();
      let spokeAtLeastOnce = false;
      let silenceStart = 0;

      const tick = () => {
        if (this.settled || !this.analyser) return;
        this.analyser.getByteTimeDomainData(data);
        let sumSq = 0;
        for (let i = 0; i < data.length; i++) {
          const norm = (data[i] - 128) / 128;
          sumSq += norm * norm;
        }
        const rms = Math.sqrt(sumSq / data.length);
        onLevel(Math.min(1, rms * 5.2));

        const now = performance.now();
        if (rms > 0.024) {
          spokeAtLeastOnce = true;
          silenceStart = 0;
        } else if (spokeAtLeastOnce && now - startedAt > 900) {
          if (silenceStart === 0) silenceStart = now;
          if (now - silenceStart >= silenceStopMs) {
            this.stop();
            return;
          }
        }
        this.rafId = requestAnimationFrame(tick);
      };

      this.rafId = requestAnimationFrame(tick);
      this.maxTimer = window.setTimeout(() => {
        this.stop();
      }, maxDurationMs);
    });
  }

  stop() {
    if (this.recorder && this.recorder.state === "recording") {
      try {
        this.recorder.stop();
      } catch {
        this.cleanup();
      }
    }
  }

  cancel() {
    if (!this.settled) {
      this.settled = true;
      if (this.recorder && this.recorder.state === "recording") {
        try {
          this.recorder.stop();
        } catch {
          // ignore
        }
      }
      this.cleanup();
      this.resolveFn?.(null);
    }
  }

  private cleanup() {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.maxTimer !== null) {
      clearTimeout(this.maxTimer);
      this.maxTimer = null;
    }
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    if (this.audioCtx) {
      this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
    }
    this.analyser = null;
    this.recorder = null;
  }
}

export function stopSpeaking() {
  if ("speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }
}

export function speakJarvisReply(
  text: string,
  language: string,
  speed: number,
  preferredVoice: string,
  onStart: () => void,
  onDone: () => void
) {
  if (!("speechSynthesis" in window) || !text.trim()) {
    onDone();
    return;
  }
  window.speechSynthesis.cancel();
  const utter = new SpeechSynthesisUtterance(text);
  const isArabic = language === "ar" || /[\u0600-\u06FF]/.test(text);
  utter.lang = isArabic ? "ar-SA" : "en-US";
  utter.rate = Math.max(0.75, Math.min(1.6, speed || 1.05));

  const voices = window.speechSynthesis.getVoices();
  if (preferredVoice) {
    const exact = voices.find((v) => v.name === preferredVoice);
    if (exact) utter.voice = exact;
  }
  if (!utter.voice && voices.length > 0) {
    const prefix = isArabic ? "ar" : "en";
    const match = voices.find((v) => v.lang.toLowerCase().startsWith(prefix));
    if (match) utter.voice = match;
  }

  let finished = false;
  const finish = () => {
    if (!finished) {
      finished = true;
      clearTimeout(safetyTimeout);
      onDone();
    }
  };
  const safetyTimeout = window.setTimeout(finish, 25000);

  utter.onstart = () => onStart();
  utter.onend = finish;
  utter.onerror = finish;
  window.speechSynthesis.speak(utter);
}

export function supportsBrowserSpeechRecognition(): boolean {
  const w = window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown };
  return Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
}

export function playChime(kind: "start" | "confirm" = "start") {
  try {
    const ctx = new AudioContext();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(kind === "start" ? 660 : 520, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(kind === "start" ? 880 : 720, ctx.currentTime + 0.09);
    gain.gain.setValueAtTime(0.05, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.14);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.15);
    setTimeout(() => ctx.close().catch(() => {}), 260);
  } catch {
    // non-fatal
  }
}
