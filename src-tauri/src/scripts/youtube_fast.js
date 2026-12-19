(() => {
  if (window.top !== window.self) return;
  const host = (location.hostname || "").toLowerCase();
  const isMainYouTube =
    host === "www.youtube.com" || host === "youtube.com" || host === "m.youtube.com";
  if (!isMainYouTube) return;
  if (window.__kovaYtFastLoaded) return;
  window.__kovaYtFastLoaded = true;

  const defaultPrefs = {
    enabled: true,
    preferFastCodec: true,
    disableHoverPreviews: true,
    disableAmbientMode: true,
    autoSkipAds: true,
    hoverPrefetch: true,
  };

  const getPrefs = () => Object.assign({}, defaultPrefs, window.__KOVA_YT_PREFS || {});

  // ---------------------------------------------------------------------------
  // Module A: Hardware-Friendly Codec Priority Shim (deprioritize AV1 if VP9/H.264 supported)
  // ---------------------------------------------------------------------------
  const origIsTypeSupported =
    window.MediaSource && typeof window.MediaSource.isTypeSupported === "function"
      ? window.MediaSource.isTypeSupported.bind(window.MediaSource)
      : null;
  const origCanPlayType =
    typeof HTMLMediaElement !== "undefined" && HTMLMediaElement.prototype.canPlayType
      ? HTMLMediaElement.prototype.canPlayType
      : null;

  const hasFastCodec = Boolean(
    origIsTypeSupported &&
      (origIsTypeSupported('video/webm; codecs="vp09.00.40.08"') ||
        origIsTypeSupported('video/webm; codecs="vp9"') ||
        origIsTypeSupported('video/mp4; codecs="avc1.640028"'))
  );

  if (origIsTypeSupported && window.MediaSource) {
    window.MediaSource.isTypeSupported = function (mimeType) {
      const p = getPrefs();
      if (p.enabled && p.preferFastCodec && hasFastCodec && typeof mimeType === "string" && /av01/i.test(mimeType)) {
        return false;
      }
      return origIsTypeSupported(mimeType);
    };
  }

  if (origCanPlayType) {
    HTMLMediaElement.prototype.canPlayType = function (mimeType) {
      const p = getPrefs();
      if (p.enabled && p.preferFastCodec && hasFastCodec && typeof mimeType === "string" && /av01/i.test(mimeType)) {
        return "";
      }
      return origCanPlayType.call(this, mimeType);
    };
  }

  // Compact diagnostic if a video element emits a playback error
  let loggedCodecErr = false;
  document.addEventListener(
    "error",
    (ev) => {
      if (loggedCodecErr) return;
      const target = ev.target;
      if (target && target.tagName === "VIDEO") {
        loggedCodecErr = true;
        console.warn("[Kova][yt-fast] Video element error detected; toggle 'Prefer VP9/H.264 Codec' in Settings if needed.");
      }
    },
    true
  );

  // ---------------------------------------------------------------------------
  // Module B: Pre-Click Bloat Suppression CSS
  // ---------------------------------------------------------------------------
  const applyFastCss = () => {
    const p = getPrefs();
    let styleEl = document.getElementById("kova-yt-fast-css");
    if (!p.enabled || (!p.disableHoverPreviews && !p.disableAmbientMode)) {
      if (styleEl) styleEl.remove();
      return;
    }

    const parts = [];
    if (p.disableHoverPreviews) {
      parts.push(`
        ytd-video-preview,
        #video-preview,
        ytd-moving-thumbnail-renderer #overlay {
          display: none !important;
          visibility: hidden !important;
          pointer-events: none !important;
        }
      `);
    }
    if (p.disableAmbientMode) {
      parts.push(`
        #cinematics,
        ytd-watch-flexy #cinematics-container,
        #ambient-container {
          display: none !important;
          visibility: hidden !important;
          opacity: 0 !important;
        }
        ytd-masthead #background {
          backdrop-filter: none !important;
          -webkit-backdrop-filter: none !important;
          transition: none !important;
        }
      `);
    }

    const css = parts.join("\n");
    const parent = document.head || document.documentElement;
    if (!parent) return;
    if (!styleEl) {
      styleEl = document.createElement("style");
      styleEl.id = "kova-yt-fast-css";
      parent.appendChild(styleEl);
    }
    if (styleEl.textContent !== css) {
      styleEl.textContent = css;
    }
  };

  // ---------------------------------------------------------------------------
  // Module C: Safe Residual In-Stream Ad Handler (no body subtree MutationObserver)
  // ---------------------------------------------------------------------------
  let inAd = false;
  let savedMuted = false;
  let savedRate = 1;
  let skipTimer = null;
  let playerObserver = null;
  let observedPlayer = null;

  const clearSkipTimer = () => {
    if (skipTimer !== null) {
      clearInterval(skipTimer);
      skipTimer = null;
    }
  };

  const restoreVideoState = () => {
    clearSkipTimer();
    if (!inAd) return;
    inAd = false;
    const video = document.querySelector("#movie_player video, .html5-video-player video");
    if (video) {
      try {
        video.muted = savedMuted;
        video.playbackRate = savedRate;
      } catch (_) {}
    }
  };

  const tryClickSkip = (player) => {
    const btn = player.querySelector(
      ".ytp-skip-ad-button, .ytp-ad-skip-button-modern, .ytp-ad-skip-button, .ytp-ad-overlay-close-button"
    );
    if (btn && typeof btn.click === "function") {
      try {
        btn.click();
      } catch (_) {}
    }
  };

  const evaluatePlayerAdState = (player) => {
    const p = getPrefs();
    if (!p.enabled || !p.autoSkipAds) {
      restoreVideoState();
      return;
    }
    const isAdNow =
      player.classList.contains("ad-showing") || player.classList.contains("ad-interrupting");
    const video = player.querySelector("video");

    if (isAdNow) {
      if (!inAd) {
        inAd = true;
        if (video) {
          savedMuted = Boolean(video.muted);
          const curRate = Number(video.playbackRate);
          savedRate = Number.isFinite(curRate) ? Math.max(0.25, Math.min(4, curRate)) : 1;
        }
      }
      if (video) {
        try {
          video.muted = true;
          if (Number.isFinite(video.duration) && video.duration > 0 && video.duration < 180) {
            if (video.currentTime < video.duration - 0.25) {
              video.currentTime = Math.max(0, video.duration - 0.1);
            }
          }
        } catch (_) {}
      }
      tryClickSkip(player);
      if (skipTimer === null) {
        skipTimer = setInterval(() => {
          const activePlayer = document.getElementById("movie_player") || document.querySelector(".html5-video-player");
          if (
            !activePlayer ||
            (!activePlayer.classList.contains("ad-showing") &&
              !activePlayer.classList.contains("ad-interrupting"))
          ) {
            restoreVideoState();
            return;
          }
          tryClickSkip(activePlayer);
        }, 250);
      }
    } else if (inAd) {
      restoreVideoState();
    }
  };

  const bindPlayerObserver = () => {
    const player =
      document.getElementById("movie_player") || document.querySelector(".html5-video-player");
    if (!player) return;
    if (observedPlayer === player && playerObserver) {
      evaluatePlayerAdState(player);
      return;
    }
    if (playerObserver) {
      playerObserver.disconnect();
      playerObserver = null;
    }
    observedPlayer = player;
    playerObserver = new MutationObserver(() => evaluatePlayerAdState(player));
    playerObserver.observe(player, { attributes: true, attributeFilter: ["class"] });
    evaluatePlayerAdState(player);
  };

  // ---------------------------------------------------------------------------
  // Module D: Early Preconnect Links + Conservative Hover Document Prefetch
  // ---------------------------------------------------------------------------
  const injectEarlyConnections = () => {
    if (!getPrefs().enabled) return;
    const head = document.head || document.documentElement;
    if (!head || document.getElementById("kova-yt-preconnect")) return;
    const links = [
      { rel: "preconnect", href: "https://i.ytimg.com", crossorigin: "anonymous" },
      { rel: "preconnect", href: "https://yt3.ggpht.com", crossorigin: "anonymous" },
      { rel: "dns-prefetch", href: "https://googlevideo.com" },
    ];
    links.forEach((cfg, idx) => {
      const link = document.createElement("link");
      if (idx === 0) link.id = "kova-yt-preconnect";
      link.rel = cfg.rel;
      link.href = cfg.href;
      if (cfg.crossorigin) link.crossOrigin = cfg.crossorigin;
      head.appendChild(link);
    });
  };

  const prefetchCache = new Map(); // url -> <link>
  let hoverTimer = null;

  const scheduleHoverPrefetch = (anchor) => {
    const p = getPrefs();
    if (!p.enabled || !p.hoverPrefetch) return;
    if (navigator.connection && navigator.connection.saveData === true) return;
    const rawHref = anchor.getAttribute("href");
    if (!rawHref || !rawHref.includes("/watch?v=")) return;
    let parsed;
    try {
      parsed = new URL(rawHref, location.origin);
    } catch (_) {
      return;
    }
    if (parsed.origin !== "https://www.youtube.com" || parsed.pathname !== "/watch") return;
    const v = parsed.searchParams.get("v");
    if (!v) return;
    const normalized = `https://www.youtube.com/watch?v=${encodeURIComponent(v)}`;
    if (prefetchCache.has(normalized)) return;

    if (hoverTimer !== null) clearTimeout(hoverTimer);
    hoverTimer = setTimeout(() => {
      hoverTimer = null;
      if (prefetchCache.has(normalized)) return;
      const head = document.head;
      if (!head) return;
      if (prefetchCache.size >= 15) {
        const oldestKey = prefetchCache.keys().next().value;
        const oldestNode = prefetchCache.get(oldestKey);
        if (oldestNode) oldestNode.remove();
        prefetchCache.delete(oldestKey);
      }
      const link = document.createElement("link");
      link.rel = "prefetch";
      link.as = "document";
      link.href = normalized;
      link.setAttribute("data-kova-prefetch", "1");
      head.appendChild(link);
      prefetchCache.set(normalized, link);
    }, 220);
  };

  document.addEventListener(
    "pointerenter",
    (ev) => {
      const target = ev.target;
      if (!target || typeof target.closest !== "function") return;
      const anchor = target.closest('a[href*="/watch?v="]');
      if (anchor) scheduleHoverPrefetch(anchor);
    },
    { capture: true, passive: true }
  );

  document.addEventListener(
    "pointerleave",
    (ev) => {
      const target = ev.target;
      if (!target || typeof target.closest !== "function") return;
      if (hoverTimer !== null && target.closest('a[href*="/watch?v="]')) {
        clearTimeout(hoverTimer);
        hoverTimer = null;
      }
    },
    { capture: true, passive: true }
  );

  // ---------------------------------------------------------------------------
  // Module E: Live Prefs Sync & SPA Lifecycle Cleanup
  // ---------------------------------------------------------------------------
  window.__kovaApplyYtPrefs = (nextPrefs) => {
    window.__KOVA_YT_PREFS = Object.assign({}, defaultPrefs, nextPrefs || {});
    applyFastCss();
    const player =
      document.getElementById("movie_player") || document.querySelector(".html5-video-player");
    if (player) evaluatePlayerAdState(player);
  };

  const init = () => {
    injectEarlyConnections();
    applyFastCss();
    bindPlayerObserver();
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }

  document.addEventListener("yt-navigate-start", restoreVideoState);
  document.addEventListener("pagehide", restoreVideoState);
  document.addEventListener("yt-navigate-finish", () => {
    applyFastCss();
    setTimeout(bindPlayerObserver, 180);
  });
  document.addEventListener("yt-page-data-updated", () => {
    setTimeout(bindPlayerObserver, 180);
  });
})();
