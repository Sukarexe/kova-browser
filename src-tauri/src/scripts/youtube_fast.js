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
  // Module 0: Stealth Pre-Player Ad & Anti-Enforcement Stripping (document_start)
  // ---------------------------------------------------------------------------
  const STRIP_KEYS = [
    "adPlacements",
    "playerAds",
    "adSlots",
    "adBreakHeartbeatParams",
    "enforcementMessageViewModel",
    "bkaEnforcementMessageViewModel",
    "adBlockEnforcement",
  ];

  const stripAdPayload = (obj) => {
    if (!obj || typeof obj !== "object") return obj;
    for (let i = 0; i < STRIP_KEYS.length; i++) {
      const k = STRIP_KEYS[i];
      if (k in obj) {
        if (k === "adPlacements" || k === "playerAds" || k === "adSlots") {
          obj[k] = [];
        } else {
          delete obj[k];
        }
      }
    }
    if (obj.auxiliaryUi && obj.auxiliaryUi.messageRenderers) {
      const mr = obj.auxiliaryUi.messageRenderers;
      if ("bkaEnforcementMessageViewModel" in mr) delete mr.bkaEnforcementMessageViewModel;
      if ("enforcementMessageViewModel" in mr) delete mr.enforcementMessageViewModel;
    }
    if (obj.playerResponse && typeof obj.playerResponse === "object") {
      stripAdPayload(obj.playerResponse);
    }
    return obj;
  };

  // Property trap for initial player response
  try {
    let _initialPlayer = window.ytInitialPlayerResponse
      ? stripAdPayload(window.ytInitialPlayerResponse)
      : undefined;
    Object.defineProperty(window, "ytInitialPlayerResponse", {
      configurable: true,
      enumerable: true,
      get() {
        return _initialPlayer;
      },
      set(val) {
        const p = getPrefs();
        _initialPlayer = p.enabled && p.autoSkipAds ? stripAdPayload(val) : val;
      },
    });
  } catch (_) {}

  // Fast-path JSON.parse wrapper (only inspects strings containing target keys)
  const origJsonParse = JSON.parse;
  JSON.parse = function (text, reviver) {
    const parsed = origJsonParse.call(this, text, reviver);
    const p = getPrefs();
    if (
      p.enabled &&
      p.autoSkipAds &&
      typeof text === "string" &&
      (text.indexOf('"adPlacements"') !== -1 ||
        text.indexOf('"playerAds"') !== -1 ||
        text.indexOf('"adSlots"') !== -1 ||
        text.indexOf('"enforcementMessageViewModel"') !== -1 ||
        text.indexOf('"adBlockEnforcement"') !== -1)
    ) {
      try {
        stripAdPayload(parsed);
      } catch (_) {}
    }
    return parsed;
  };

  // Scoped fetch wrapper strictly for /youtubei/v1/player
  if (typeof window.fetch === "function") {
    const origFetch = window.fetch.bind(window);
    window.fetch = async function (input, init) {
      const res = await origFetch(input, init);
      const p = getPrefs();
      if (!p.enabled || !p.autoSkipAds) return res;
      const reqUrl = typeof input === "string" ? input : (input && input.url) || "";
      if (reqUrl.indexOf("/youtubei/v1/player") === -1) return res;
      if (reqUrl.indexOf("/youtubei/v1/player/ad_break") !== -1) return res;
      try {
        const cloned = res.clone();
        const data = await cloned.json();
        stripAdPayload(data);
        const headers = new Headers(res.headers);
        headers.delete("content-length");
        headers.set("content-type", "application/json; charset=UTF-8");
        return new Response(JSON.stringify(data), {
          status: res.status,
          statusText: res.statusText,
          headers,
        });
      } catch (_) {
        return res;
      }
    };
  }

  // ---------------------------------------------------------------------------
  // Module A: Hardware-Friendly Codec Priority Shim (VP9 / H.264)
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
      if (
        p.enabled &&
        p.preferFastCodec &&
        hasFastCodec &&
        typeof mimeType === "string" &&
        /av01/i.test(mimeType)
      ) {
        return false;
      }
      return origIsTypeSupported(mimeType);
    };
  }

  if (origCanPlayType) {
    HTMLMediaElement.prototype.canPlayType = function (mimeType) {
      const p = getPrefs();
      if (
        p.enabled &&
        p.preferFastCodec &&
        hasFastCodec &&
        typeof mimeType === "string" &&
        /av01/i.test(mimeType)
      ) {
        return "";
      }
      return origCanPlayType.call(this, mimeType);
    };
  }

  // ---------------------------------------------------------------------------
  // Module B: Pre-Click Bloat Suppression & Anti-Enforcement CSS
  // ---------------------------------------------------------------------------
  const applyFastCss = () => {
    const p = getPrefs();
    let styleEl = document.getElementById("kova-yt-fast-css");
    if (!p.enabled) {
      if (styleEl) styleEl.remove();
      return;
    }

    const parts = [];
    if (p.autoSkipAds) {
      parts.push(`
        ytd-enforcement-message-view-model,
        tp-yt-paper-dialog:has(ytd-enforcement-message-view-model),
        tp-yt-iron-overlay-backdrop {
          display: none !important;
          visibility: hidden !important;
          opacity: 0 !important;
          pointer-events: none !important;
        }
      `);
    }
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

  // Dismiss any enforcement modal cleanly & resume video playback
  let enforcementTimer = null;
  const defuseEnforcement = () => {
    const p = getPrefs();
    if (!p.enabled || !p.autoSkipAds) return;
    const msg = document.querySelector("ytd-enforcement-message-view-model");
    if (msg) {
      const dialog = msg.closest("tp-yt-paper-dialog");
      if (dialog) dialog.remove();
      else msg.remove();
      document.querySelectorAll("tp-yt-iron-overlay-backdrop").forEach((el) => el.remove());
      if (document.body) document.body.style.overflow = "";
      const video = document.querySelector("#movie_player video, .html5-video-player video");
      if (video && video.paused && video.readyState >= 2) {
        video.play().catch(() => {});
      }
    }
  };

  const startEnforcementWatch = () => {
    if (enforcementTimer !== null) {
      clearInterval(enforcementTimer);
      enforcementTimer = null;
    }
    if (!location.pathname.startsWith("/watch")) return;
    defuseEnforcement();
    enforcementTimer = setInterval(defuseEnforcement, 1500);
  };

  // ---------------------------------------------------------------------------
  // Module C: Passive Mute + Single-Skip Button Fallback (NO currentTime seeking)
  // ---------------------------------------------------------------------------
  let inAd = false;
  let savedMuted = false;
  let savedRate = 1;
  let skipTimer = null;
  let skipClickedForCurrentAd = false;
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
    skipClickedForCurrentAd = false;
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

  const tryClickSkipOnce = (player) => {
    if (skipClickedForCurrentAd) return;
    const btn = player.querySelector(
      ".ytp-skip-ad-button, .ytp-ad-skip-button-modern, .ytp-ad-skip-button, .ytp-ad-overlay-close-button"
    );
    if (btn && typeof btn.click === "function" && btn.offsetParent !== null) {
      try {
        btn.click();
        skipClickedForCurrentAd = true;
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
        skipClickedForCurrentAd = false;
        if (video) {
          savedMuted = Boolean(video.muted);
          const curRate = Number(video.playbackRate);
          savedRate = Number.isFinite(curRate) ? Math.max(0.25, Math.min(4, curRate)) : 1;
        }
      }
      if (video) {
        try {
          video.muted = true;
        } catch (_) {}
      }
      tryClickSkipOnce(player);
      if (skipTimer === null) {
        skipTimer = setInterval(() => {
          const activePlayer =
            document.getElementById("movie_player") ||
            document.querySelector(".html5-video-player");
          if (
            !activePlayer ||
            (!activePlayer.classList.contains("ad-showing") &&
              !activePlayer.classList.contains("ad-interrupting"))
          ) {
            restoreVideoState();
            return;
          }
          tryClickSkipOnce(activePlayer);
        }, 400);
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

  const prefetchCache = new Map();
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
    defuseEnforcement();
    const player =
      document.getElementById("movie_player") || document.querySelector(".html5-video-player");
    if (player) evaluatePlayerAdState(player);
  };

  const init = () => {
    injectEarlyConnections();
    applyFastCss();
    bindPlayerObserver();
    startEnforcementWatch();
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }

  document.addEventListener("yt-navigate-start", restoreVideoState);
  document.addEventListener("pagehide", () => {
    restoreVideoState();
    if (enforcementTimer !== null) {
      clearInterval(enforcementTimer);
      enforcementTimer = null;
    }
  });
  document.addEventListener("yt-navigate-finish", () => {
    applyFastCss();
    setTimeout(bindPlayerObserver, 180);
    startEnforcementWatch();
  });
  document.addEventListener("yt-page-data-updated", () => {
    setTimeout(bindPlayerObserver, 180);
    defuseEnforcement();
  });
})();
