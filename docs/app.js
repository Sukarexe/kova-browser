(() => {
  "use strict";

  const REPO = "Sukarexe/kova-browser";
  const RELEASE_API = `https://api.github.com/repos/${REPO}/releases/latest`;
  const FALLBACK_RELEASE_URL = `https://github.com/${REPO}/releases/latest`;
  const DEFAULT_VERSION = "v2.1.1";

  const I18N = {
    en: {
      pageTitle: "Kova Browser — Machined, quiet, and fast.",
      nav: {
        features: "Features",
        security: "Security",
        changelog: "Changelog",
        github: "GitHub",
        download: "Download",
      },
      hero: {
        eyebrow: "OPEN-SOURCE DESKTOP BROWSER · WINDOWS x64",
        title: "A desktop browser built to feel machined, quiet, and fast.",
        subtitle: "Rust · Tauri v2 · WebView2 · Windows x64",
        primaryCta: "Download for Windows (.msi)",
        secondaryCta: ".exe installer",
        metaRecommended: "Recommended (.msi fewer AV false positives)",
        metaFree: "Free & open source",
        mockupHint: "Interactive preview — click tabs above or toggle Kova / Classic inside Search.",
      },
      mock: {
        tabStart: "Start Page",
        tabSearch: "Kova Search",
        tabYoutube: "YouTube",
        shieldPill: "Ad Blocker · On",
        searchPlaceholder: "Search with Kova or enter a URL…",
        footer: "Kova Browser · Ready",
        serpSub: "via Google · zero proxy servers",
        serpToggleKova: "Kova",
        serpToggleClassic: "Classic",
        serpDesc1:
          "Open-source desktop browser built with Rust, Tauri v2, and WebView2. Machined Obsidian aesthetic with zero bloat.",
        serpDesc2:
          "Pure-Rust O(1) domain & telemetry blocking with built-in guards for Google sign-in, media playback, and downloads.",
        serpDesc3:
          "Apply a quiet obsidian design system directly over live Google Search results — switch back to Classic in one click.",
        ytStatus: "FAST-START ACTIVE",
        ytNoAds: "0 RESIDUAL ADS",
      },
      features: {
        eyebrow: "Architecture",
        title: "Engineered for speed, restraint, and daily clarity.",
        desc: "No crypto wallets, no news feeds, no telemetry bloat. Just focused browser fundamentals built on Rust and WebView2.",
        items: [
          {
            title: "Stealth YouTube Ad-Blocker",
            desc: "Uses benign 200 OK surrogates and pre-player stripping so YouTube plays smoothly without ad-blocker popups.",
            spec: "SURROGATE 200 OK · AUTO-UPDATE",
          },
          {
            title: "1-Click Import",
            desc: "Safely import bookmarks and history from Chrome, Edge, Brave, and Firefox — never touches passwords or cookies.",
            spec: "CHROME · EDGE · BRAVE · FIREFOX",
          },
          {
            title: "Context Menu & Ask AI",
            desc: "Native Win32 Paste/Copy/Cut, local QR codes, smart Ask Gemini & ChatGPT auto-fill, Translate, and Inspect.",
            spec: "NATIVE PASTE · GEMINI · QR",
          },
          {
            title: "Universal 128px Icon Upscaler",
            desc: "Rust Lanczos3 upscaling & sharpening turns every site icon into a crisp 128×128 PNG, paired with a bigger Start Page.",
            spec: "LANCZOS3 · 128×128 PNG",
          },
          {
            title: "Find, Zoom & Reopen Tabs",
            desc: "Built-in Find in Page (Ctrl+F), live Page Zoom pill (Ctrl+±/0), Reopen Closed Tab (Ctrl+Shift+T), and full Arabic RTL.",
            spec: "CTRL+F · ZOOM · CTRL+SHIFT+T",
          },
          {
            title: "OAuth, Downloads & Fullscreen",
            desc: "Working Google/OAuth sign-in popups, reliable Cancel & Open downloads, and exact YouTube fullscreen controls.",
            spec: "RUST · TAURI v2 · SKY BLUE",
          },
        ],
      },
      security: {
        eyebrow: "Trust & Transparency",
        title: "Is Kova safe to install?",
        desc: "Yes — Kova is fully open source and compiled directly from this repository. Here is what to expect on Windows.",
        points: [
          {
            title: "Transparent GitHub Actions builds",
            desc: "Every official installer is built directly from public source code via GitHub Actions. No hidden binaries or private build servers.",
          },
          {
            title: "Why unsigned binaries can trigger warnings",
            desc: "Kova is an independent free project without a paid EV code-signing certificate yet. Windows SmartScreen and some VirusTotal engines can flag new unsigned Rust/Tauri apps heuristically as false positives.",
          },
          {
            title: "Why .msi is recommended",
            desc: "The .msi package uses standard Windows Installer metadata and typically sees fewer false-positive flags than standalone NSIS .exe installers.",
          },
        ],
        verifyTitle: "Inspect it yourself",
        verifySub: "Verify source code, automated workflow logs, and release artifacts before installing.",
        linkSource: "Browse Source Code",
        linkActions: "GitHub Actions Build Logs",
        linkReleases: "Latest Release & Files",
      },
      changelog: {
        eyebrow: "Latest Release",
        title: "Live release notes",
        desc: "Fetched directly from GitHub Releases so links and file sizes always stay current.",
        loading: "Fetching latest release from GitHub…",
        liveStatus: "Synced live from GitHub Releases API",
        fallbackStatus: "GitHub API unavailable — showing direct fallback release links.",
        fallbackTitle: "View the latest release on GitHub",
        fallbackDesc:
          "Installers, release notes, and build details are published automatically for every version tag.",
        fullNotes: "View full release notes",
        recommended: "Recommended",
        publishedPrefix: "Released",
      },
      footer: {
        tagline: "Kova Browser · Open Source · Built with Rust & Tauri v2",
        github: "GitHub",
      },
    },
    ar: {
      pageTitle: "متصفح Kova — تصميم هندسي، هادئ وسريع.",
      nav: {
        features: "المزايا",
        security: "الأمان",
        changelog: "سجل التغييرات",
        github: "GitHub",
        download: "تحميل",
      },
      hero: {
        eyebrow: "متصفح مفتوح المصدر لسطح المكتب · WINDOWS x64",
        title: "متصفح سطح مكتب مصمم ليكون هادئاً، متقناً، وسريعاً.",
        subtitle: "Rust · Tauri v2 · WebView2 · Windows x64",
        primaryCta: "تحميل لويندوز (.msi)",
        secondaryCta: "مثبّت .exe",
        metaRecommended: "موصى به (.msi إنذارات مضاد فيروسات أقل)",
        metaFree: "مجاني ومفتوح المصدر",
        mockupHint: "معاينة تفاعلية — بدّل التبويبات أعلاه أو جرّب وضع Kova / Classic داخل البحث.",
      },
      mock: {
        tabStart: "الصفحة الرئيسية",
        tabSearch: "بحث Kova",
        tabYoutube: "YouTube",
        shieldPill: "مانع الإعلانات · مفعّل",
        searchPlaceholder: "ابحث مع Kova أو أدخل رابطاً…",
        footer: "متصفح Kova · جاهز",
        serpSub: "عبر Google · بدون خوادم وسيطة",
        serpToggleKova: "Kova",
        serpToggleClassic: "كلاسيكي",
        serpDesc1:
          "متصفح سطح مكتب مفتوح المصدر مبني على Rust و Tauri v2 و WebView2. واجهة داكنة متقنة بدون أي إضافات مزعجة.",
        serpDesc2:
          "حظر نطاقات وتتبع بسرعة O(1) بلغة Rust مع حماية كاملة لتسجيل الدخول وتشغيل الفيديو والتنزيلات.",
        serpDesc3:
          "مظهر أوبسيديان هادئ فوق نتائج Google الحقيقية مع إمكانية العودة للمظهر الكلاسيكي بنقرة واحدة.",
        ytStatus: "البدء السريع مفعّل",
        ytNoAds: "بدون إعلانات متبقية",
      },
      features: {
        eyebrow: "البنية",
        title: "مصمم للسرعة والهدوء ووضوح الاستخدام اليومي.",
        desc: "بدون محافظ عملات رقمية أو خلاصات أخبار أو تتبع زائد. أساسيات متصفح حقيقية مبنية على Rust و WebView2.",
        items: [
          {
            title: "مانع إعلانات YouTube الخفي",
            desc: "يستخدم استجابات 200 OK آمنة وتنقية ما قبل المشغّل ليعمل يوتيوب بسلاسة دون نوافذ منع مانع الإعلانات.",
            spec: "SURROGATE 200 OK · تحديث تلقائي",
          },
          {
            title: "استيراد بنقرة واحدة",
            desc: "استورد المفضلة والسجل بأمان من Chrome و Edge و Brave و Firefox دون لمس كلمات المرور أو ملفات تعريف الارتباط.",
            spec: "CHROME · EDGE · BRAVE · FIREFOX",
          },
          {
            title: "قائمة الزر الأيمن وسؤال الذكاء الاصطناعي",
            desc: "لصق/نسخ/قص أصلي عبر Win32، رمز QR محلي، تعبئة ذكية لـ Gemini و ChatGPT، ترجمة، وفحص العنصر.",
            spec: "لصق أصلي · GEMINI · QR",
          },
          {
            title: "تحسين شامل للأيقونات 128px",
            desc: "تكبير وتوضيح حقيقي عبر Rust Lanczos3 لكل أيقونات المواقع بدقة 128×128 مع صفحة بداية أكبر وأوضح.",
            spec: "LANCZOS3 · 128×128 PNG",
          },
          {
            title: "البحث والتكبير وإعادة التبويبات",
            desc: "بحث داخل الصفحة (Ctrl+F)، شارة تكبير حية (Ctrl+±/0)، إعادة فتح التبويب المغلق (Ctrl+Shift+T)، ودعم عربي RTL كامل.",
            spec: "CTRL+F · تكبير · CTRL+SHIFT+T",
          },
          {
            title: "تسجيل الدخول والتنزيلات وملء الشاشة",
            desc: "نوافذ Google/OAuth تعمل بسلاسة، إلغاء وفتح التنزيلات بدون أخطاء، وأزرار ملء شاشة YouTube دقيقة بالكامل.",
            spec: "RUST · TAURI v2 · SKY BLUE",
          },
        ],
      },
      security: {
        eyebrow: "الثقة والشفافية",
        title: "هل تثبيت Kova آمن؟",
        desc: "نعم — Kova مفتوح المصدر بالكامل ويُبنى تلقائياً من هذا المستودع. إليك ما تحتاج معرفته على ويندوز.",
        points: [
          {
            title: "بناء شفاف عبر GitHub Actions",
            desc: "كل ملف تثبيت رسمي يُبنى مباشرة من الشفرة المصدرية العامة عبر GitHub Actions دون ملفات مخفية أو خوادم خاصة.",
          },
          {
            title: "لماذا قد تظهر تحذيرات للملفات غير الموقّعة",
            desc: "Kova مشروع مستقل مجاني لا يملك شهادة توقيع رقمي مدفوعة (EV) بعد. قد تُظهر بعض برامج الحماية أو SmartScreen إنذارات كاذبة لبرامج Rust/Tauri الجديدة غير الموقّعة.",
          },
          {
            title: "لماذا نوصي بمثبّت .msi",
            desc: "يستخدم ملف .msi معيار Windows Installer الرسمي وغالباً ما يتعرض لإنذارات كاذبة أقل مقارنة بملفات NSIS .exe.",
          },
        ],
        verifyTitle: "تحقق بنفسك",
        verifySub: "راجع الشفرة المصدرية وسجلات البناء التلقائي وملفات الإصدار قبل التثبيت.",
        linkSource: "تصفّح الشفرة المصدرية",
        linkActions: "سجلات البناء في GitHub Actions",
        linkReleases: "أحدث إصدار وملفاته",
      },
      changelog: {
        eyebrow: "أحدث إصدار",
        title: "سجل التغييرات المباشر",
        desc: "يُجلب مباشرة من GitHub Releases لتبقى الروابط وأحجام الملفات محدثة دائماً.",
        loading: "جارٍ جلب أحدث إصدار من GitHub…",
        liveStatus: "متزامن مباشرة مع GitHub Releases API",
        fallbackStatus: "تعذّر الوصول إلى GitHub API — تم عرض روابط الإصدار الاحتياطية المباشرة.",
        fallbackTitle: "عرض أحدث إصدار على GitHub",
        fallbackDesc: "يتم نشر المثبّتات وسجل التغييرات وتفاصيل البناء تلقائياً مع كل إصدار جديد.",
        fullNotes: "عرض الملاحظات الكاملة للإصدار",
        recommended: "موصى به",
        publishedPrefix: "صدر في",
      },
      footer: {
        tagline: "متصفح Kova · مفتوح المصدر · مبني بـ Rust و Tauri v2",
        github: "GitHub",
      },
    },
  };

  let currentLang = "en";
  let releaseState = {
    status: "loading", // "loading" | "live" | "fallback"
    tag: DEFAULT_VERSION,
    publishedAt: null,
    htmlUrl: FALLBACK_RELEASE_URL,
    body: "",
    msi: null,
    exe: null,
  };

  function getNested(obj, path) {
    return path.split(".").reduce((acc, part) => (acc && acc[part] !== undefined ? acc[part] : null), obj);
  }

  function formatBytes(bytes) {
    if (!Number.isFinite(bytes) || bytes <= 0) return "";
    const mb = bytes / (1024 * 1024);
    return `${mb.toFixed(1)} MB`;
  }

  function formatDate(iso, lang) {
    if (!iso) return "";
    try {
      const d = new Date(iso);
      return new Intl.DateTimeFormat(lang === "ar" ? "ar-u-nu-latn" : "en-US", {
        year: "numeric",
        month: "short",
        day: "numeric",
      }).format(d);
    } catch {
      return iso.slice(0, 10);
    }
  }

  function appendFormattedInline(parent, text) {
    // Safe DOM renderer for inline `code` and **bold** without innerHTML
    const tokens = text.split(/(`[^`]+`|\*\*[^*]+\*\*)/g);
    for (const tok of tokens) {
      if (!tok) continue;
      if (tok.startsWith("`") && tok.endsWith("`") && tok.length > 2) {
        const code = document.createElement("code");
        code.textContent = tok.slice(1, -1);
        parent.appendChild(code);
      } else if (tok.startsWith("**") && tok.endsWith("**") && tok.length > 4) {
        const strong = document.createElement("strong");
        strong.textContent = tok.slice(2, -2);
        strong.style.color = "var(--text-primary)";
        strong.style.fontWeight = "600";
        parent.appendChild(strong);
      } else {
        parent.appendChild(document.createTextNode(tok));
      }
    }
  }

  function parseChangelogSections(markdown) {
    const groups = [];
    let current = null;
    const lines = String(markdown || "").split(/\r?\n/);

    for (const raw of lines) {
      const line = raw.trim();
      if (!line) continue;
      if (/^#{1,2}\s+/.test(line)) continue; // skip top title / version header

      const h3 = line.match(/^###\s+(.+)$/);
      if (h3) {
        current = { title: h3[1].trim(), items: [] };
        groups.push(current);
        continue;
      }

      const bullet = line.match(/^[-*]\s+(.+)$/);
      if (bullet) {
        if (!current) {
          current = { title: currentLang === "ar" ? "أبرز التغييرات" : "Highlights", items: [] };
          groups.push(current);
        }
        if (current.items.length < 3) {
          current.items.push(bullet[1].trim());
        }
      }
    }

    return groups.filter((g) => g.items.length > 0).slice(0, 3);
  }

  function renderRelease() {
    const t = I18N[currentLang];
    const tag = releaseState.tag || DEFAULT_VERSION;

    // Update all version readouts across nav, hero mockup, changelog, and footer
    document.querySelectorAll("[data-version]").forEach((el) => {
      el.textContent = tag;
    });

    const mockFooter = document.getElementById("mock-start-footer");
    if (mockFooter) {
      mockFooter.textContent = `${t.mock.footer} · ${tag.toUpperCase()}`;
    }

    // Primary (.msi) & secondary (.exe) CTA wiring
    const msiUrl = releaseState.msi ? releaseState.msi.url : FALLBACK_RELEASE_URL;
    const exeUrl = releaseState.exe ? releaseState.exe.url : FALLBACK_RELEASE_URL;
    const msiSize = releaseState.msi ? formatBytes(releaseState.msi.size) : "";
    const exeSize = releaseState.exe ? formatBytes(releaseState.exe.size) : "";

    const primaryBtn = document.getElementById("primary-download-btn");
    const primarySize = document.getElementById("primary-download-size");
    const secondaryBtn = document.getElementById("secondary-download-btn");
    const secondarySize = document.getElementById("secondary-download-size");
    const navDlBtn = document.getElementById("nav-download-btn");

    if (primaryBtn) primaryBtn.href = msiUrl;
    if (navDlBtn) navDlBtn.href = msiUrl;
    if (secondaryBtn) secondaryBtn.href = exeUrl;

    if (primarySize) {
      primarySize.textContent = msiSize || "x64";
    }
    if (secondarySize) {
      secondarySize.textContent = exeSize ? `(${exeSize})` : "";
    }

    // Hero date readout (isolated bidi elements so Arabic dates never reorder around version tag)
    const heroDate = document.getElementById("hero-release-date");
    if (heroDate) {
      heroDate.replaceChildren();
      const tagBdi = document.createElement("bdi");
      tagBdi.dir = "ltr";
      tagBdi.textContent = tag;
      heroDate.appendChild(tagBdi);
      if (releaseState.publishedAt) {
        heroDate.appendChild(document.createTextNode(" · "));
        const dateBdi = document.createElement("bdi");
        dateBdi.textContent = formatDate(releaseState.publishedAt, currentLang);
        heroDate.appendChild(dateBdi);
      }
    }

    // Changelog header date & asset chips
    const relDateEl = document.getElementById("release-date");
    if (relDateEl) {
      relDateEl.textContent = releaseState.publishedAt
        ? `${t.changelog.publishedPrefix} ${formatDate(releaseState.publishedAt, currentLang)}`
        : "Windows x64";
    }

    const relMsiChip = document.getElementById("release-msi-chip");
    const relMsiSize = document.getElementById("release-msi-size");
    const relExeChip = document.getElementById("release-exe-chip");
    const relExeSize = document.getElementById("release-exe-size");
    if (relMsiChip) relMsiChip.href = msiUrl;
    if (relMsiSize) relMsiSize.textContent = msiSize || t.changelog.recommended;
    if (relExeChip) relExeChip.href = exeUrl;
    if (relExeSize) relExeSize.textContent = exeSize || "x64";

    const notesLink = document.getElementById("release-notes-link");
    if (notesLink) notesLink.href = releaseState.htmlUrl || FALLBACK_RELEASE_URL;

    const statusEl = document.getElementById("release-status");
    if (statusEl) {
      if (releaseState.status === "live") statusEl.textContent = t.changelog.liveStatus;
      else if (releaseState.status === "fallback") statusEl.textContent = t.changelog.fallbackStatus;
      else statusEl.textContent = t.changelog.loading;
    }

    // Safe DOM changelog body render
    const bodyEl = document.getElementById("release-body");
    if (!bodyEl) return;
    bodyEl.replaceChildren();

    if (releaseState.status === "live") {
      const sections = parseChangelogSections(releaseState.body);
      if (sections.length > 0) {
        // GitHub release notes are authored in English; keep LTR so punctuation stays accurate in Arabic mode
        bodyEl.dir = "ltr";
        for (const group of sections) {
          const wrap = document.createElement("div");
          wrap.className = "changelog-group";
          const h = document.createElement("h3");
          h.className = "changelog-group-title";
          h.textContent = group.title;
          wrap.appendChild(h);

          const ul = document.createElement("ul");
          ul.className = "changelog-list";
          for (const item of group.items) {
            const li = document.createElement("li");
            appendFormattedInline(li, item);
            ul.appendChild(li);
          }
          wrap.appendChild(ul);
          bodyEl.appendChild(wrap);
        }
        return;
      }
    }

    bodyEl.removeAttribute("dir");

    // Loading or fallback summary
    const box = document.createElement("div");
    box.className = "changelog-group";
    const h = document.createElement("h3");
    h.className = "changelog-group-title";
    h.textContent = releaseState.status === "loading" ? tag : t.changelog.fallbackTitle;
    const p = document.createElement("p");
    p.style.margin = "0";
    p.style.fontSize = "13.5px";
    p.style.color = "var(--text-secondary)";
    p.textContent =
      releaseState.status === "loading" ? t.changelog.loading : t.changelog.fallbackDesc;
    box.appendChild(h);
    box.appendChild(p);
    bodyEl.appendChild(box);
  }

  function applyLanguage(lang) {
    currentLang = lang === "ar" ? "ar" : "en";
    const t = I18N[currentLang];
    document.documentElement.lang = currentLang;
    document.documentElement.dir = currentLang === "ar" ? "rtl" : "ltr";
    document.title = t.pageTitle;

    document.querySelectorAll("[data-i18n]").forEach((el) => {
      const val = getNested(t, el.dataset.i18n);
      if (typeof val === "string") {
        el.textContent = val;
      }
    });

    document.querySelectorAll("[data-lang-btn]").forEach((btn) => {
      const active = btn.dataset.langBtn === currentLang;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", String(active));
    });

    try {
      localStorage.setItem("kova-site-lang", currentLang);
    } catch {
      // ignore storage errors
    }

    renderRelease();
  }

  async function fetchLatestRelease() {
    try {
      const res = await fetch(RELEASE_API, {
        headers: { Accept: "application/vnd.github+json" },
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data = await res.json();
      const assets = Array.isArray(data.assets) ? data.assets : [];

      const msiAsset =
        assets.find((a) => /^Kova_.*_x64_en-US\.msi$/i.test(a.name || "")) ||
        assets.find((a) => /\.msi$/i.test(a.name || ""));
      const exeAsset =
        assets.find((a) => /^Kova_.*_x64-setup\.exe$/i.test(a.name || "")) ||
        assets.find((a) => /\.exe$/i.test(a.name || ""));

      releaseState = {
        status: "live",
        tag: typeof data.tag_name === "string" && data.tag_name ? data.tag_name : DEFAULT_VERSION,
        publishedAt: data.published_at || null,
        htmlUrl: data.html_url || FALLBACK_RELEASE_URL,
        body: typeof data.body === "string" ? data.body : "",
        msi: msiAsset
          ? { name: msiAsset.name, size: Number(msiAsset.size) || 0, url: msiAsset.browser_download_url }
          : null,
        exe: exeAsset
          ? { name: exeAsset.name, size: Number(exeAsset.size) || 0, url: exeAsset.browser_download_url }
          : null,
      };
    } catch {
      releaseState = {
        ...releaseState,
        status: "fallback",
        htmlUrl: FALLBACK_RELEASE_URL,
      };
    }
    renderRelease();
  }

  function updateMockClock() {
    const el = document.getElementById("mock-clock");
    if (!el) return;
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, "0");
    const mm = String(now.getMinutes()).padStart(2, "0");
    el.textContent = `${hh}:${mm}`;
  }

  function setupMockup() {
    const tabs = document.querySelectorAll("[data-mock-tab]");
    const panels = document.querySelectorAll("[data-mock-panel]");
    const omniBadge = document.getElementById("mock-omni-badge");
    const omniText = document.getElementById("mock-omni-text");

    const omniState = {
      start: { badge: "Kova", text: "kova://start" },
      search: { badge: "Kova Search", text: "kova browser rust webview2" },
      youtube: { badge: "YouTube", text: "youtube.com · VP9/H.264" },
    };

    tabs.forEach((tab) => {
      tab.addEventListener("click", () => {
        const key = tab.dataset.mockTab;
        tabs.forEach((t) => {
          const active = t.dataset.mockTab === key;
          t.classList.toggle("is-active", active);
          t.setAttribute("aria-selected", String(active));
        });
        panels.forEach((p) => {
          p.classList.toggle("is-active", p.dataset.mockPanel === key);
        });
        if (omniBadge && omniText && omniState[key]) {
          const labelEl = omniBadge.querySelector("span:last-child");
          if (labelEl) labelEl.textContent = omniState[key].badge;
          omniText.textContent = omniState[key].text;
        }
      });
    });

    // Kova | Classic toggle inside mockup Search tab
    const searchPanel = document.getElementById("mock-search-panel");
    document.querySelectorAll("[data-skin-mode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const mode = btn.dataset.skinMode;
        if (searchPanel) {
          searchPanel.classList.toggle("is-classic", mode === "classic");
        }
        document.querySelectorAll("[data-skin-mode]").forEach((b) => {
          b.classList.toggle("is-active", b.dataset.skinMode === mode);
        });
      });
    });

    updateMockClock();
    const delay = (60 - new Date().getSeconds()) * 1000 + 200;
    window.setTimeout(() => {
      updateMockClock();
      window.setInterval(updateMockClock, 60000);
    }, delay);
  }

  function setupMobileMenu() {
    const btn = document.getElementById("menu-btn");
    const drawer = document.getElementById("mobile-drawer");
    if (!btn || !drawer) return;

    btn.addEventListener("click", () => {
      const open = drawer.classList.toggle("is-open");
      btn.setAttribute("aria-expanded", String(open));
    });

    drawer.querySelectorAll("a").forEach((link) => {
      link.addEventListener("click", () => {
        drawer.classList.remove("is-open");
        btn.setAttribute("aria-expanded", "false");
      });
    });
  }

  // Initialize
  let savedLang = "en";
  try {
    const stored = localStorage.getItem("kova-site-lang");
    if (stored === "ar" || stored === "en") savedLang = stored;
  } catch {
    // ignore
  }

  document.querySelectorAll("[data-lang-btn]").forEach((btn) => {
    btn.addEventListener("click", () => applyLanguage(btn.dataset.langBtn));
  });

  setupMockup();
  setupMobileMenu();
  applyLanguage(savedLang);
  fetchLatestRelease();
})();
