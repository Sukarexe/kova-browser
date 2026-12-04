export interface VoiceCaptureHandle {
  stop: () => void;
  abort: () => void;
}

export function playJarvisChime() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const tones = [587.33, 880]; // D5 -> A5 crisp glass chime
    tones.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now + idx * 0.06);
      gain.gain.setValueAtTime(0.0001, now + idx * 0.06);
      gain.gain.exponentialRampToValueAtTime(0.075, now + idx * 0.06 + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.06 + 0.16);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.06);
      osc.stop(now + idx * 0.06 + 0.18);
    });
    setTimeout(() => {
      ctx.close().catch(() => {});
    }, 450);
  } catch {
    // ignore WebAudio failures when muted/restricted
  }
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      const comma = result.indexOf(",");
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(new Error("Failed to read recorded audio."));
    reader.readAsDataURL(blob);
  });
}

export async function startVadVoiceCapture(options: {
  onLevel: (level: number) => void;
  onComplete: (audioBase64: string, mimeType: string) => void;
  onError: (message: string) => void;
}): Promise<VoiceCaptureHandle> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error("Microphone capture is unavailable in this WebView context.");
  }

  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    },
  });

  const preferredMimes = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/ogg;codecs=opus",
  ];
  const mimeType =
    preferredMimes.find((m) => MediaRecorder.isTypeSupported(m)) || "audio/webm";

  const recorder = new MediaRecorder(stream, { mimeType });
  const chunks: Blob[] = [];
  let finished = false;
  let aborted = false;

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext })
      .webkitAudioContext;
  const ctx = AudioCtx ? new AudioCtx() : null;
  const source = ctx ? ctx.createMediaStreamSource(stream) : null;
  const analyser = ctx ? ctx.createAnalyser() : null;
  if (source && analyser) {
    analyser.fftSize = 1024;
    source.connect(analyser);
  }

  const dataArray = analyser ? new Uint8Array(analyser.fftSize) : null;
  let rafId = 0;
  let heardSpeech = false;
  const startedAt = performance.now();
  let lastSpeechAt = startedAt;
  const MAX_RECORD_MS = 15_000;
  const SILENCE_STOP_MS = 1_300;
  const RMS_THRESHOLD = 0.025;

  const cleanupStreams = () => {
    if (rafId) cancelAnimationFrame(rafId);
    stream.getTracks().forEach((t) => t.stop());
    if (ctx && ctx.state !== "closed") {
      ctx.close().catch(() => {});
    }
    options.onLevel(0);
  };

  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  recorder.onerror = () => {
    if (finished) return;
    finished = true;
    cleanupStreams();
    options.onError("Microphone recorder failed.");
  };

  recorder.onstop = async () => {
    cleanupStreams();
    if (aborted || finished) return;
    finished = true;
    try {
      const blob = new Blob(chunks, { type: mimeType });
      if (blob.size < 400) {
        options.onError("No voice audio captured. Speak slightly louder or hold PTT.");
        return;
      }
      const b64 = await blobToBase64(blob);
      options.onComplete(b64, mimeType);
    } catch (err) {
      options.onError(String(err));
    }
  };

  const finishRecording = () => {
    if (finished || aborted) return;
    if (recorder.state === "recording") {
      recorder.stop();
    }
  };

  const pollVad = () => {
    if (finished || aborted) return;
    const now = performance.now();
    if (analyser && dataArray) {
      analyser.getByteTimeDomainData(dataArray);
      let sum = 0;
      for (let i = 0; i < dataArray.length; i += 1) {
        const v = (dataArray[i] - 128) / 128;
        sum += v * v;
      }
      const rms = Math.sqrt(sum / dataArray.length);
      options.onLevel(Math.min(1, rms * 6));
      if (rms > RMS_THRESHOLD) {
        heardSpeech = true;
        lastSpeechAt = now;
      } else if (heardSpeech && now - lastSpeechAt >= SILENCE_STOP_MS) {
        finishRecording();
        return;
      }
    }

    if (now - startedAt >= MAX_RECORD_MS) {
      finishRecording();
      return;
    }

    rafId = requestAnimationFrame(pollVad);
  };

  recorder.start(200);
  rafId = requestAnimationFrame(pollVad);

  return {
    stop: () => finishRecording(),
    abort: () => {
      aborted = true;
      finished = true;
      if (recorder.state === "recording") {
        recorder.stop();
      } else {
        cleanupStreams();
      }
    },
  };
}

export function speakJarvis(
  text: string,
  options: { speed: number; voiceName?: string },
  onDone?: () => void
) {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    onDone?.();
    return;
  }
  const cleaned = text
    .replace(/```[\s\S]*?```/g, " code snippet ")
    .replace(/[#*_`]/g, "")
    .trim();
  if (!cleaned) {
    onDone?.();
    return;
  }

  window.speechSynthesis.cancel();
  const utt = new SpeechSynthesisUtterance(cleaned);
  const isArabic = /[\u0600-\u06FF]/.test(cleaned);
  const voices = window.speechSynthesis.getVoices();

  if (options.voiceName) {
    const exact = voices.find((v) => v.name === options.voiceName);
    if (exact && (!isArabic || exact.lang.toLowerCase().startsWith("ar"))) {
      utt.voice = exact;
    }
  }
  if (!utt.voice && isArabic) {
    const arVoice = voices.find((v) => v.lang.toLowerCase().startsWith("ar"));
    if (arVoice) utt.voice = arVoice;
    utt.lang = "ar-SA";
  } else if (!utt.voice) {
    const enVoice = voices.find((v) => v.lang.toLowerCase().startsWith("en"));
    if (enVoice) utt.voice = enVoice;
    utt.lang = "en-US";
  }

  utt.rate = Math.min(1.5, Math.max(0.75, options.speed || 1.0));
  let called = false;
  const finish = () => {
    if (called) return;
    called = true;
    onDone?.();
  };
  utt.onend = finish;
  utt.onerror = finish;
  window.speechSynthesis.speak(utt);
}

export function stopJarvisSpeech() {
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }
}

export interface SpeechRecognitionCtor {
  new (): {
    continuous: boolean;
    interimResults: boolean;
    lang: string;
    onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
    onerror: ((ev: { error: string }) => void) | null;
    onend: (() => void) | null;
    start: () => void;
    stop: () => void;
  };
}

export function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}
