(() => {
  if (window.top !== window.self) return;

  const GOOGLE_HOST_RE = /^(www\.)?google\.(com|co\.[a-z]{2}|com\.[a-z]{2}|[a-z]{2,3})$/i;

  function isExcludedPath() {
    const p = location.pathname || "/";
    if (p.startsWith("/sorry")) return true;
    if (
      p.startsWith("/maps") ||
      p.startsWith("/travel") ||
      p.startsWith("/flights") ||
      p.startsWith("/finance")
    ) {
      return true;
    }
    return false;
  }

  function hasCaptchaChallenge() {
    return Boolean(
      document.querySelector("#captcha-form, .g-recaptcha, iframe[src*='recaptcha']")
    );
  }

  function isTargetGoogleSearch() {
    const host = (location.hostname || "").toLowerCase();
    if (!GOOGLE_HOST_RE.test(host)) return false;
    if (isExcludedPath()) return false;
    const p = location.pathname || "/";
    if (!(p === "/search" || p.startsWith("/search/"))) return false;
    const params = new URLSearchParams(location.search || "");
    const q = (params.get("q") || "").trim();
    const udm = params.get("udm");
    const tbm = params.get("tbm");
    return Boolean(q || udm || tbm);
  }

  if (!isTargetGoogleSearch()) return;
  if (window.__kovaSearchSkinLoaded) return;
  window.__kovaSearchSkinLoaded = true;

  const defaultPrefs = {
    enabled: true,
    finish: "sky",
    accent: "#38bdf8",
    accentInk: "#08131a",
  };

  let prefs = Object.assign({}, defaultPrefs, window.__KOVA_SEARCH_PREFS || {});

  const SKIN_CSS = `
    html.kova-search-active {
      --kova-bg: #101114;
      --kova-deck: #14151a;
      --kova-card: #16171d;
      --kova-card-hover: #1b1d25;
      --kova-border: rgba(255, 255, 255, 0.075);
      --kova-border-strong: rgba(255, 255, 255, 0.14);
      --kova-text: #f1f2f5;
      --kova-text-secondary: #a1a8b5;
      --kova-text-muted: #6c7280;
      --kova-cite: #78a88b;
      --kova-accent: #38bdf8;
      --kova-accent-ink: #08131a;
      color-scheme: dark !important;
      background-color: var(--kova-bg) !important;
    }

    html.kova-search-active body {
      background:
        radial-gradient(ellipse 60% 28% at 50% 0%, rgba(255, 255, 255, 0.03), transparent 70%),
        var(--kova-bg) !important;
      color: var(--kova-text) !important;
    }

    html.kova-search-active #cnt,
    html.kova-search-active #rcnt,
    html.kova-search-active #center_col,
    html.kova-search-active #main,
    html.kova-search-active #search,
    html.kova-search-active #rso,
    html.kova-search-active #topstuff,
    html.kova-search-active #botstuff,
    html.kova-search-active #appbar {
      background: transparent !important;
      color: var(--kova-text) !important;
    }

    /* Solid Machined Header (zero backdrop-filter stall in WebView2) */
    html.kova-search-active header,
    html.kova-search-active #searchform {
      background: #14151a !important;
      border-bottom: 1px solid var(--kova-border) !important;
    }

    html.kova-search-active form[role="search"] {
      background: #181920 !important;
      border: 1px solid var(--kova-border) !important;
      border-radius: 14px !important;
      box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.06), 0 6px 20px -8px rgba(0, 0, 0, 0.5) !important;
    }

    html.kova-search-active form[role="search"]:focus-within {
      border-color: color-mix(in srgb, var(--kova-accent) 60%, transparent) !important;
      box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.06), 0 6px 22px -8px rgba(0, 0, 0, 0.6) !important;
    }

    html.kova-search-active textarea[name="q"],
    html.kova-search-active input[name="q"] {
      background: transparent !important;
      color: var(--kova-text) !important;
      caret-color: var(--kova-accent) !important;
    }

    /* Navigation Tabs */
    html.kova-search-active #top_nav,
    html.kova-search-active [role="navigation"] {
      border-bottom-color: var(--kova-border) !important;
    }

    html.kova-search-active [role="tablist"] [role="tab"],
    html.kova-search-active [role="navigation"] a {
      color: #8e95a3 !important;
    }

    html.kova-search-active [role="tablist"] [role="tab"]:hover,
    html.kova-search-active [role="navigation"] a:hover {
      color: var(--kova-text) !important;
    }

    html.kova-search-active [role="navigation"] [aria-selected="true"],
    html.kova-search-active [role="tablist"] [aria-selected="true"] {
      color: var(--kova-text) !important;
      border-bottom: 2px solid var(--kova-accent) !important;
    }

    /* Flat Result Cards (zero :has() layout thrashing) */
    html.kova-search-active #rso .g,
    html.kova-search-active #rso .MjjYud > div > div[data-hveid] {
      background: var(--kova-card) !important;
      border: 1px solid var(--kova-border) !important;
      border-radius: 14px !important;
      padding: 14px 18px !important;
      margin-bottom: 12px !important;
      box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.04) !important;
      transition: background-color 140ms cubic-bezier(0.22, 1, 0.36, 1), border-color 140ms cubic-bezier(0.22, 1, 0.36, 1) !important;
    }

    html.kova-search-active #rso .g:hover,
    html.kova-search-active #rso .MjjYud > div > div[data-hveid]:hover {
      background: var(--kova-card-hover) !important;
      border-color: var(--kova-border-strong) !important;
    }

    html.kova-search-active #rso h3 {
      color: var(--kova-text) !important;
      font-size: 18px !important;
      font-weight: 600 !important;
      letter-spacing: -0.015em !important;
      line-height: 1.35 !important;
    }

    html.kova-search-active #rso a:hover h3 {
      color: var(--kova-accent) !important;
    }

    html.kova-search-active #rso a {
      color: #d8dce5;
    }

    html.kova-search-active cite {
      color: var(--kova-cite) !important;
    }

    html.kova-search-active #rso span,
    html.kova-search-active #rso em {
      color: var(--kova-text-secondary);
    }

    html.kova-search-active #rso h3 span,
    html.kova-search-active #rso h3 {
      color: var(--kova-text) !important;
    }

    /* Knowledge Panel (#rhs) */
    html.kova-search-active #rhs > div {
      background: var(--kova-card) !important;
      border: 1px solid var(--kova-border) !important;
      border-radius: 14px !important;
      padding: 16px !important;
      box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.04) !important;
    }

    /* Pagination & Footer */
    html.kova-search-active a#pnnext,
    html.kova-search-active a#pnprev,
    html.kova-search-active #botstuff a {
      border-radius: 10px !important;
    }

    html.kova-search-active a#pnnext,
    html.kova-search-active a#pnprev {
      background: #181920 !important;
      border: 1px solid var(--kova-border) !important;
      color: var(--kova-text) !important;
      padding-inline: 14px !important;
      padding-block: 7px !important;
    }

    html.kova-search-active a#pnnext:hover,
    html.kova-search-active a#pnprev:hover {
      border-color: var(--kova-accent) !important;
      color: var(--kova-accent) !important;
    }

    html.kova-search-active #footcnt,
    html.kova-search-active footer {
      background: var(--kova-bg) !important;
      border-top: 1px solid var(--kova-border) !important;
      color: #606673 !important;
    }

    html.kova-search-active #footcnt a,
    html.kova-search-active footer a {
      color: #7c8392 !important;
    }

    /* Kova Header Brand Swap */
    html.kova-search-active [data-kova-logo-hidden="1"] {
      opacity: 0 !important;
      position: absolute !important;
      pointer-events: none !important;
      width: 0 !important;
      height: 0 !important;
      overflow: hidden !important;
    }

    .kova-search-brand {
      display: none;
      align-items: center;
      gap: 8px;
      text-decoration: none !important;
      padding-inline: 2px 10px;
      white-space: nowrap;
    }

    html.kova-search-active .kova-search-brand {
      display: inline-flex;
    }

    .kova-search-brand-title {
      font-family: "Plus Jakarta Sans", "Segoe UI Variable", system-ui, sans-serif;
      font-size: 15px;
      font-weight: 600;
      letter-spacing: -0.02em;
      color: #f1f2f5;
      line-height: 1.1;
    }

    .kova-search-brand-sub {
      font-family: "JetBrains Mono", "Cascadia Mono", monospace;
      font-size: 10px;
      color: #6b717e;
      letter-spacing: 0.02em;
      line-height: 1;
      margin-top: 2px;
    }

    /* Floating Kova | Classic Toggle Pill */
    #kova-search-toggle-pill {
      position: fixed;
      bottom: 16px;
      inset-inline-end: 16px;
      z-index: 99999;
      display: inline-flex;
      align-items: center;
      gap: 2px;
      padding: 3px;
      border-radius: 999px;
      background: #14151a;
      border: 1px solid rgba(255, 255, 255, 0.11);
      box-shadow: 0 12px 32px rgba(0, 0, 0, 0.52);
      font-family: "Plus Jakarta Sans", "Segoe UI Variable", system-ui, sans-serif;
    }

    #kova-search-toggle-pill button {
      border: none;
      background: transparent;
      color: #8f95a3;
      font-size: 11px;
      font-weight: 600;
      padding: 4px 10px;
      border-radius: 999px;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 5px;
      transition: color 120ms ease, background-color 120ms ease;
    }

    #kova-search-toggle-pill button[data-active="true"] {
      background: #232630;
      color: #f1f2f5;
    }

    #kova-search-toggle-pill .kova-dot {
      width: 6px;
      height: 6px;
      border-radius: 999px;
      background: #38bdf8;
    }
  `;

  function ensureStyle() {
    const parent = document.head || document.documentElement;
    if (!parent) return;
    let st = document.getElementById("kova-search-style");
    if (!st) {
      st = document.createElement("style");
      st.id = "kova-search-style";
      st.textContent = SKIN_CSS;
      parent.appendChild(st);
    }
  }

  function applyAccentVars() {
    const root = document.documentElement;
    if (!root) return;
    root.style.setProperty("--kova-accent", prefs.accent || "#38bdf8");
    root.style.setProperty("--kova-accent-ink", prefs.accentInk || "#08131a");
    const dot = document.querySelector("#kova-search-toggle-pill .kova-dot");
    if (dot) dot.style.background = prefs.accent || "#38bdf8";
    const slash = document.querySelector(".kova-search-brand svg path[data-accent='1']");
    if (slash) slash.setAttribute("fill", prefs.accent || "#38bdf8");
  }

  function syncLogoSwap() {
    const logoLink = document.querySelector(
      '#logo, header a[href*="google."][data-hveid], .logo a'
    );
    if (!logoLink) return;

    const existingBrand = logoLink.querySelector(".kova-search-brand");
    const innerGraphics = logoLink.querySelectorAll("img, svg:not(.kova-k-svg)");

    if (prefs.enabled && !hasCaptchaChallenge()) {
      innerGraphics.forEach((el) => el.setAttribute("data-kova-logo-hidden", "1"));
      if (!existingBrand && logoLink.getAttribute("data-kova-logo-injected") !== "1") {
        logoLink.setAttribute("data-kova-logo-injected", "1");
        const wrap = document.createElement("span");
        wrap.className = "kova-search-brand";
        wrap.innerHTML = `<svg class="kova-k-svg" width="22" height="22" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
          <rect x="2" y="2" width="60" height="60" rx="15" fill="#181920" stroke="rgba(255,255,255,0.12)" stroke-width="2"/>
          <path d="M18.5 16H25.5V48H18.5V16Z" fill="#f1f2f5"/>
          <path d="M25.5 32L40.5 16H48.5L33.5 32L48.5 48H40.5L25.5 32Z" fill="#b4bac7"/>
          <path data-accent="1" d="M33.5 32L48.5 16H42.5L28 31.2L33.5 32Z" fill="${prefs.accent || "#38bdf8"}"/>
        </svg>
        <span style="display:flex;flex-direction:column;">
          <span class="kova-search-brand-title">Kova Search</span>
          <span class="kova-search-brand-sub">via Google</span>
        </span>`;
        logoLink.appendChild(wrap);
      }
    } else {
      innerGraphics.forEach((el) => el.removeAttribute("data-kova-logo-hidden"));
    }
  }

  function syncTogglePill() {
    if (!document.body || hasCaptchaChallenge()) return;
    let pill = document.getElementById("kova-search-toggle-pill");
    if (!pill) {
      pill = document.createElement("div");
      pill.id = "kova-search-toggle-pill";
      const kovaBtn = document.createElement("button");
      kovaBtn.type = "button";
      kovaBtn.setAttribute("data-mode", "kova");
      kovaBtn.innerHTML = `<span class="kova-dot"></span><span>Kova</span>`;
      const classicBtn = document.createElement("button");
      classicBtn.type = "button";
      classicBtn.setAttribute("data-mode", "classic");
      classicBtn.textContent = "Classic";

      const setMode = (enabled) => {
        prefs.enabled = Boolean(enabled);
        applyState();
        if (window.chrome && window.chrome.webview && window.chrome.webview.postMessage) {
          window.chrome.webview.postMessage(
            JSON.stringify({ type: "kova_set_search_skin", enabled: prefs.enabled })
          );
        }
      };

      kovaBtn.addEventListener("click", () => setMode(true));
      classicBtn.addEventListener("click", () => setMode(false));
      pill.appendChild(kovaBtn);
      pill.appendChild(classicBtn);
      document.body.appendChild(pill);
    }

    const kBtn = pill.querySelector('button[data-mode="kova"]');
    const cBtn = pill.querySelector('button[data-mode="classic"]');
    if (kBtn) kBtn.setAttribute("data-active", prefs.enabled ? "true" : "false");
    if (cBtn) cBtn.setAttribute("data-active", !prefs.enabled ? "true" : "false");
  }

  function applyState() {
    ensureStyle();
    if (hasCaptchaChallenge() || !isTargetGoogleSearch()) {
      document.documentElement.classList.remove("kova-search-active");
      const pill = document.getElementById("kova-search-toggle-pill");
      if (pill) pill.remove();
      syncLogoSwap();
      return;
    }
    if (prefs.enabled) {
      document.documentElement.classList.add("kova-search-active");
    } else {
      document.documentElement.classList.remove("kova-search-active");
    }
    applyAccentVars();
    syncLogoSwap();
    syncTogglePill();
  }

  // Immediate FOUC protection before body parses
  ensureStyle();
  if (prefs.enabled && !isExcludedPath()) {
    document.documentElement.classList.add("kova-search-active");
    applyAccentVars();
  }

  window.__kovaApplySearchPrefs = (nextPrefs) => {
    prefs = Object.assign({}, prefs, nextPrefs || {});
    applyState();
  };

  const onReady = () => {
    applyState();
    if (hasCaptchaChallenge()) return;
    if (document.querySelector(".kova-search-brand")) return;
    // Brief CAPTCHA/logo guard observer on root childList only; disconnects promptly
    const obs = new MutationObserver(() => {
      if (hasCaptchaChallenge()) {
        document.documentElement.classList.remove("kova-search-active");
        const pill = document.getElementById("kova-search-toggle-pill");
        if (pill) pill.remove();
        syncLogoSwap();
        obs.disconnect();
      } else if (document.querySelector("#logo, .logo a")) {
        syncLogoSwap();
        obs.disconnect();
      }
    });
    obs.observe(document.documentElement, { childList: true, subtree: false });
    setTimeout(() => obs.disconnect(), 2500);
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", onReady, { once: true });
  } else {
    onReady();
  }
})();
