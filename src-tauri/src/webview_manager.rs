use std::fs;
use std::path::{Path, PathBuf};
use std::time::Instant;

use chrono::Utc;
use serde::Deserialize;
use tauri::{
    webview::{DownloadEvent, NewWindowResponse, PageLoadEvent, WebviewBuilder},
    AppHandle, Emitter, LogicalPosition, LogicalSize, Manager, WebviewUrl,
};
use url::Url;

use crate::adblock_engine::AdblockEngine;
use crate::downloads;
use crate::extensions;
use crate::models::{
    ExtensionItem, FindInPageResult, SelectionActionPayload, TabHistoryEntry, TabRecord,
    TabUpdatedPayload, ViewportBounds,
};
use crate::state::AppState;
use crate::userscripts;

const METADATA_EXTRACT_JS: &str = r#"(() => {
  try {
    const title = (document.title || location.hostname || '').trim();
    let favicon = null;
    const iconEl = document.querySelector('link[rel~="icon"], link[rel="shortcut icon"], link[rel="apple-touch-icon"]');
    if (iconEl && iconEl.href) {
      favicon = iconEl.href;
    } else if (location.origin && location.origin !== 'null') {
      favicon = location.origin + '/favicon.ico';
    }
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    const themeColor = themeMeta && themeMeta.content ? themeMeta.content.trim() : null;
    return JSON.stringify({ title, favicon, themeColor });
  } catch (_) {
    return JSON.stringify({ title: '', favicon: null, themeColor: null });
  }
})();"#;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct CosmeticBlockedMsg {
    #[serde(rename = "type")]
    msg_type: String,
    count: u64,
    domain: String,
}

const PERSISTENT_COSMETIC_ADBLOCK_JS: &str = r#"(() => {
  if (window.__sequoiaCosmeticInstalled) return;
  window.__sequoiaCosmeticInstalled = true;
  if (window.__sequoiaAdblockEnabled === undefined) {
    window.__sequoiaAdblockEnabled = true;
  }

  const GENERIC_AD_CSS = `
    .ad-banner,
    .ad-container,
    .ad-slot,
    .ad-wrapper,
    .sponsored-content,
    [id^="google_ads_iframe"],
    ins.adsbygoogle,
    .adsbygoogle,
    [data-ad-slot],
    iframe[src*="doubleclick.net"],
    iframe[src*="googlesyndication.com"] {
      display: none !important;
      visibility: hidden !important;
      height: 0 !important;
      min-height: 0 !important;
    }
  `;

  const YT_AD_CSS = `
    ytd-ad-slot-renderer,
    ytd-in-feed-ad-layout-renderer,
    ytd-promoted-sparkles-web-renderer,
    ytd-promoted-video-renderer,
    ytd-display-ad-renderer,
    ytd-banner-promo-renderer,
    ytd-action-companion-ad-renderer,
    ytd-companion-slot-renderer,
    ytd-statement-banner-renderer,
    ytd-brand-video-singleton-renderer,
    #masthead-ad,
    #player-ads,
    ytd-merch-shelf-renderer,
    .ytp-ad-overlay-container,
    .ytp-ad-player-overlay,
    .ytp-ad-module,
    .ytp-ad-message-container,
    .ytd-mealbar-promo-renderer,
    ytd-rich-item-renderer:has(ytd-ad-slot-renderer),
    ytd-rich-item-renderer:has(ad-badge-view-model),
    ytd-rich-item-renderer:has(ytd-in-feed-ad-layout-renderer),
    ytd-rich-section-renderer:has(ytd-statement-banner-renderer),
    ytd-rich-section-renderer:has(ytd-brand-video-singleton-renderer),
    ytd-rich-section-renderer:has(ytd-ad-slot-renderer) {
      display: none !important;
      visibility: hidden !important;
      height: 0 !important;
      min-height: 0 !important;
      margin: 0 !important;
      padding: 0 !important;
      overflow: hidden !important;
    }
  `;

  const isYouTube = () => {
    const h = (location.hostname || '').toLowerCase();
    return h === 'youtube.com' || h.endsWith('.youtube.com');
  };

  const ensureGenericStyle = () => {
    if (window.__sequoiaAdblockEnabled === false) {
      document.getElementById('sequoia-cosmetic-adblock')?.remove();
      return;
    }
    const parent = document.head || document.documentElement;
    if (!parent) return;
    let style = document.getElementById('sequoia-cosmetic-adblock');
    if (!style) {
      style = document.createElement('style');
      style.id = 'sequoia-cosmetic-adblock';
      style.textContent = GENERIC_AD_CSS;
      parent.appendChild(style);
    }
  };

  const ensureYouTubeStyle = () => {
    if (!isYouTube()) return;
    if (window.__sequoiaAdblockEnabled === false) {
      document.getElementById('sequoia-yt-adblock')?.remove();
      return;
    }
    const parent = document.head || document.documentElement;
    if (!parent) return;
    let style = document.getElementById('sequoia-yt-adblock');
    if (!style) {
      style = document.createElement('style');
      style.id = 'sequoia-yt-adblock';
      style.textContent = YT_AD_CSS;
      parent.appendChild(style);
    }
  };

  const handleYouTubePlayerAds = () => {
    if (!isYouTube() || window.__sequoiaAdblockEnabled === false) return 0;
    const player = document.querySelector('.html5-video-player');
    const video = document.querySelector('video.html5-main-video, #movie_player video');
    let blocked = 0;

    if (player && player.classList.contains('ad-showing')) {
      if (video) {
        if (!video.muted) {
          video.dataset.kovaAdMuted = '1';
          video.muted = true;
        }
        if (Number.isFinite(video.duration) && video.duration > 0.5 && video.currentTime < video.duration - 0.25) {
          video.currentTime = video.duration;
        }
      }
      const skipBtns = document.querySelectorAll('.ytp-skip-ad-button, .ytp-ad-skip-button-modern, .ytp-ad-skip-button, .ytp-skip-ad-button__text');
      skipBtns.forEach((btn) => {
        if (typeof btn.click === 'function') btn.click();
      });
      if (!player.getAttribute('data-kova-ad-counted')) {
        player.setAttribute('data-kova-ad-counted', '1');
        blocked += 1;
      }
    } else {
      if (player) player.removeAttribute('data-kova-ad-counted');
      if (video && video.dataset.kovaAdMuted === '1') {
        delete video.dataset.kovaAdMuted;
        video.muted = Boolean(window.__sequoiaMuted);
      }
    }
    return blocked;
  };

  const hideNode = (el) => {
    if (!el || el.nodeType !== 1) return false;
    const already = el.getAttribute('data-sequoia-ad-counted') === '1';
    el.style.setProperty('display', 'none', 'important');
    el.style.setProperty('height', '0', 'important');
    el.style.setProperty('margin', '0', 'important');
    el.style.setProperty('padding', '0', 'important');
    if (!already) {
      el.setAttribute('data-sequoia-ad-counted', '1');
      return true;
    }
    return false;
  };

  const scanAndCollapseAds = () => {
    if (window.__sequoiaAdblockEnabled === false) return;
    ensureGenericStyle();
    ensureYouTubeStyle();
    let newlyBlocked = handleYouTubePlayerAds();
    if (!isYouTube()) return;
    const directSelectors = [
      'ytd-ad-slot-renderer',
      'ytd-in-feed-ad-layout-renderer',
      'ytd-promoted-sparkles-web-renderer',
      'ytd-promoted-video-renderer',
      'ytd-display-ad-renderer',
      'ytd-banner-promo-renderer',
      'ytd-action-companion-ad-renderer',
      'ytd-companion-slot-renderer',
      'ytd-statement-banner-renderer',
      'ytd-brand-video-singleton-renderer',
      '#masthead-ad',
      '#player-ads',
      'ytd-merch-shelf-renderer',
      '.ytp-ad-overlay-container',
      '.ytd-mealbar-promo-renderer',
      'ad-badge-view-model',
    ];

    document.querySelectorAll(directSelectors.join(',')).forEach((el) => {
      const card = el.closest('ytd-rich-item-renderer, ytd-rich-section-renderer, ytd-item-section-renderer');
      if (card) {
        if (hideNode(card)) newlyBlocked += 1;
      } else if (hideNode(el)) {
        newlyBlocked += 1;
      }
    });

    document.querySelectorAll('ytd-rich-item-renderer').forEach((card) => {
      if (card.getAttribute('data-sequoia-ad-counted') === '1') return;
      const badge = card.querySelector('ytd-badge-supported-renderer, .badge-style-type-ad, [aria-label="Sponsored"]');
      if (badge && /sponsored/i.test((badge.textContent || '') + ' ' + (badge.getAttribute('aria-label') || ''))) {
        if (hideNode(card)) newlyBlocked += 1;
      }
    });

    if (newlyBlocked > 0 && window.chrome && window.chrome.webview && window.chrome.webview.postMessage) {
      try {
        window.chrome.webview.postMessage(JSON.stringify({
          type: 'sequoia-cosmetic-blocked',
          count: newlyBlocked,
          domain: location.hostname || 'youtube.com',
        }));
      } catch (_) {}
    }
  };

  let scanTimer = null;
  const scheduleScan = () => {
    if (scanTimer !== null) return;
    scanTimer = setTimeout(() => {
      scanTimer = null;
      scanAndCollapseAds();
    }, 150);
  };

  ensureGenericStyle();
  ensureYouTubeStyle();
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', scheduleScan, { once: true });
  } else {
    scheduleScan();
  }

  let observerTarget = null;
  const observer = new MutationObserver(scheduleScan);
  const attachObserver = () => {
    const target = document.querySelector('ytd-rich-grid-renderer') || document.body || document.documentElement;
    if (target && target !== observerTarget) {
      observer.disconnect();
      observerTarget = target;
      observer.observe(target, { childList: true, subtree: true });
    }
  };

  attachObserver();
  document.addEventListener('yt-navigate-finish', () => {
    attachObserver();
    ensureGenericStyle();
    ensureYouTubeStyle();
    scheduleScan();
  });
  window.addEventListener('popstate', () => {
    ensureGenericStyle();
    ensureYouTubeStyle();
    scheduleScan();
  });

  let lastHref = location.href;
  setInterval(() => {
    if (location.href !== lastHref) {
      lastHref = location.href;
      attachObserver();
      ensureGenericStyle();
      ensureYouTubeStyle();
      scheduleScan();
    } else if (isYouTube() && document.querySelector('.html5-video-player.ad-showing')) {
      handleYouTubePlayerAds();
    }
  }, 300);

  // Floating minimal text selection pill (Explain / Summarize / Translate)
  const ensureSelectionPill = () => {
    let host = document.getElementById('kova-selection-pill-host');
    if (host) return host;
    host = document.createElement('div');
    host.id = 'kova-selection-pill-host';
    host.style.cssText = 'position:fixed;z-index:2147483647;display:none;pointer-events:auto;';
    const shadow = host.attachShadow({ mode: 'closed' });
    const bar = document.createElement('div');
    bar.style.cssText = 'display:flex;align-items:center;gap:4px;padding:4px 6px;border-radius:999px;background:rgba(28,28,30,0.92);color:#fff;font-family:-apple-system,Segoe UI,sans-serif;font-size:11.5px;box-shadow:0 8px 24px rgba(0,0,0,0.28);border:1px solid rgba(255,255,255,0.14);backdrop-filter:blur(12px);';
    for (const [act, label] of [['explain', 'Explain'], ['summarize', 'Summarize'], ['translate', 'Translate']]) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = label;
      btn.style.cssText = 'background:transparent;border:none;color:#f5f5f7;padding:3px 8px;border-radius:999px;cursor:pointer;font-size:11.5px;font-weight:500;';
      btn.addEventListener('mouseenter', () => { btn.style.background = '#0A84FF'; });
      btn.addEventListener('mouseleave', () => { btn.style.background = 'transparent'; });
      btn.addEventListener('mousedown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const text = (window.getSelection()?.toString() || '').trim().slice(0, 2500);
        if (text && window.chrome?.webview?.postMessage) {
          window.chrome.webview.postMessage(JSON.stringify({
            type: 'kova-selection-action',
            action: act,
            text,
          }));
        }
        host.style.display = 'none';
      });
      bar.appendChild(btn);
    }
    shadow.appendChild(bar);
    (document.body || document.documentElement).appendChild(host);
    return host;
  };

  document.addEventListener('mouseup', () => {
    setTimeout(() => {
      const sel = window.getSelection();
      const text = sel ? sel.toString().trim() : '';
      const host = document.getElementById('kova-selection-pill-host');
      if (!text || text.length < 3 || !sel || sel.rangeCount === 0) {
        if (host) host.style.display = 'none';
        return;
      }
      const rect = sel.getRangeAt(0).getBoundingClientRect();
      if (!rect || (rect.width === 0 && rect.height === 0)) return;
      const pill = ensureSelectionPill();
      pill.style.left = Math.max(8, Math.min(window.innerWidth - 230, rect.left + rect.width / 2 - 105)) + 'px';
      pill.style.top = Math.max(8, rect.top - 40) + 'px';
      pill.style.display = 'block';
    }, 30);
  });

  document.addEventListener('mousedown', () => {
    const host = document.getElementById('kova-selection-pill-host');
    if (host) host.style.display = 'none';
  });
})();"#;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ExtractedMetadata {
    title: String,
    favicon: Option<String>,
    theme_color: Option<String>,
}

fn parse_eval_json<T: serde::de::DeserializeOwned>(raw: &str) -> Option<T> {
    if let Ok(inner) = serde_json::from_str::<String>(raw) {
        if let Ok(parsed) = serde_json::from_str::<T>(&inner) {
            return Some(parsed);
        }
    }
    serde_json::from_str::<T>(raw).ok()
}

pub fn profile_data_dir(app_data_dir: &Path, profile_id: &str) -> Result<PathBuf, String> {
    let dir = app_data_dir.join("profiles").join(profile_id);
    fs::create_dir_all(&dir).map_err(|e| format!("Failed to create profile directory: {e}"))?;
    Ok(dir)
}

pub fn emit_tab_updated(app: &AppHandle, tab: &TabRecord) {
    let payload = TabUpdatedPayload {
        tab_id: tab.id.clone(),
        url: tab.url.clone(),
        title: tab.title.clone(),
        favicon: tab.favicon.clone(),
        is_loading: tab.is_loading,
        can_go_back: tab.can_go_back,
        can_go_forward: tab.can_go_forward,
        is_secure: tab.is_secure,
        theme_color: tab.theme_color.clone(),
        is_sleeping: tab.is_sleeping,
        is_playing_audio: tab.is_playing_audio,
        blocked_count: tab.blocked_count,
    };
    let _ = app.emit_to("main", "tab-updated", payload);
}

fn update_tab_history(state: &AppState, tab_id: &str, url: &str, title: &str) -> (bool, bool) {
    let Ok(mut history_map) = state.tab_history.lock() else {
        return (false, false);
    };
    let (entries, cursor) = history_map
        .entry(tab_id.to_string())
        .or_insert_with(|| (Vec::new(), 0));

    if entries.is_empty() {
        entries.push(TabHistoryEntry {
            url: url.to_string(),
            title: title.to_string(),
        });
        *cursor = 0;
    } else if entries[*cursor].url == url {
        if !title.is_empty() {
            entries[*cursor].title = title.to_string();
        }
    } else if *cursor > 0 && entries[*cursor - 1].url == url {
        *cursor -= 1;
    } else if *cursor + 1 < entries.len() && entries[*cursor + 1].url == url {
        *cursor += 1;
    } else {
        entries.truncate(*cursor + 1);
        entries.push(TabHistoryEntry {
            url: url.to_string(),
            title: title.to_string(),
        });
        *cursor = entries.len() - 1;
    }

    let can_go_back = *cursor > 0;
    let can_go_forward = *cursor + 1 < entries.len();
    (can_go_back, can_go_forward)
}

fn is_internal_or_error_url(url: &str) -> bool {
    let lower = url.trim().to_ascii_lowercase();
    lower.is_empty()
        || lower.starts_with("chrome-error://")
        || lower.starts_with("about:")
        || lower.starts_with("data:")
        || lower.starts_with("edge://")
        || lower.starts_with("sequoia://")
        || lower.contains("chromewebdata")
}

fn record_last_requested_url(state: &AppState, tab_id: &str, url: &str) {
    if !(url.starts_with("http://") || url.starts_with("https://")) || is_internal_or_error_url(url)
    {
        return;
    }
    if let Ok(mut map) = state.last_requested_url.lock() {
        map.insert(tab_id.to_string(), url.to_string());
    }
}

fn get_last_requested_url(state: &AppState, tab_id: &str) -> Option<String> {
    if let Ok(map) = state.last_requested_url.lock() {
        if let Some(url) = map.get(tab_id) {
            if !is_internal_or_error_url(url)
                && (url.starts_with("http://") || url.starts_with("https://"))
            {
                return Some(url.clone());
            }
        }
    }
    state.tabs.lock().ok().and_then(|tabs| {
        tabs.get(tab_id).and_then(|t| {
            if !is_internal_or_error_url(&t.url)
                && (t.url.starts_with("http://") || t.url.starts_with("https://"))
            {
                Some(t.url.clone())
            } else {
                None
            }
        })
    })
}

fn escape_html(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    for ch in input.chars() {
        match ch {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            '\'' => out.push_str("&#39;"),
            _ => out.push(ch),
        }
    }
    out
}

#[cfg(target_os = "windows")]
fn is_genuine_network_error(
    status: webview2_com::Microsoft::Web::WebView2::Win32::COREWEBVIEW2_WEB_ERROR_STATUS,
) -> bool {
    use webview2_com::Microsoft::Web::WebView2::Win32::*;
    if status == COREWEBVIEW2_WEB_ERROR_STATUS_UNKNOWN
        || status == COREWEBVIEW2_WEB_ERROR_STATUS_OPERATION_CANCELED
    {
        return false;
    }
    matches!(
        status,
        COREWEBVIEW2_WEB_ERROR_STATUS_HOST_NAME_NOT_RESOLVED
            | COREWEBVIEW2_WEB_ERROR_STATUS_CANNOT_CONNECT
            | COREWEBVIEW2_WEB_ERROR_STATUS_CONNECTION_ABORTED
            | COREWEBVIEW2_WEB_ERROR_STATUS_CONNECTION_RESET
            | COREWEBVIEW2_WEB_ERROR_STATUS_DISCONNECTED
            | COREWEBVIEW2_WEB_ERROR_STATUS_TIMEOUT
            | COREWEBVIEW2_WEB_ERROR_STATUS_SERVER_UNREACHABLE
            | COREWEBVIEW2_WEB_ERROR_STATUS_CERTIFICATE_COMMON_NAME_IS_INCORRECT
            | COREWEBVIEW2_WEB_ERROR_STATUS_CERTIFICATE_EXPIRED
            | COREWEBVIEW2_WEB_ERROR_STATUS_CLIENT_CERTIFICATE_CONTAINS_ERRORS
            | COREWEBVIEW2_WEB_ERROR_STATUS_CERTIFICATE_REVOKED
            | COREWEBVIEW2_WEB_ERROR_STATUS_CERTIFICATE_IS_INVALID
    )
}

#[cfg(target_os = "windows")]
fn map_resource_context(
    ctx: webview2_com::Microsoft::Web::WebView2::Win32::COREWEBVIEW2_WEB_RESOURCE_CONTEXT,
) -> &'static str {
    use webview2_com::Microsoft::Web::WebView2::Win32::*;
    match ctx {
        COREWEBVIEW2_WEB_RESOURCE_CONTEXT_DOCUMENT => "document",
        COREWEBVIEW2_WEB_RESOURCE_CONTEXT_STYLESHEET => "stylesheet",
        COREWEBVIEW2_WEB_RESOURCE_CONTEXT_IMAGE => "image",
        COREWEBVIEW2_WEB_RESOURCE_CONTEXT_MEDIA => "media",
        COREWEBVIEW2_WEB_RESOURCE_CONTEXT_FONT => "font",
        COREWEBVIEW2_WEB_RESOURCE_CONTEXT_SCRIPT => "script",
        COREWEBVIEW2_WEB_RESOURCE_CONTEXT_XML_HTTP_REQUEST
        | COREWEBVIEW2_WEB_RESOURCE_CONTEXT_FETCH => "xmlhttprequest",
        COREWEBVIEW2_WEB_RESOURCE_CONTEXT_WEBSOCKET => "websocket",
        COREWEBVIEW2_WEB_RESOURCE_CONTEXT_PING => "ping",
        _ => "other",
    }
}

#[cfg(target_os = "windows")]
fn match_browser_shortcut(vk: u32, ctrl: bool, shift: bool, alt: bool) -> Option<&'static str> {
    if vk == 0x7A && !ctrl && !alt {
        // F11
        return Some("toggle-fullscreen");
    }
    if vk == 0x74 && !ctrl && !alt {
        // F5
        return Some("reload-tab");
    }
    if vk == 0x7B || (ctrl && shift && vk == 0x49) {
        // F12 or Ctrl+Shift+I
        return Some("open-devtools");
    }
    if alt && !ctrl && vk == 0x20 {
        // Alt+Space
        return Some("toggle-jarvis");
    }
    if alt && !ctrl && vk == 0x44 {
        // Alt+D
        return Some("focus-omnibox");
    }
    if alt && !ctrl && vk == 0x25 {
        // Alt+Left
        return Some("go-back");
    }
    if alt && !ctrl && vk == 0x27 {
        // Alt+Right
        return Some("go-forward");
    }
    if !ctrl {
        return None;
    }

    if vk == 0x09 {
        // Ctrl+Tab / Ctrl+Shift+Tab
        return Some(if shift { "prev-tab" } else { "next-tab" });
    }
    if !shift && !alt && (0x31..=0x39).contains(&vk) {
        return Some(match vk {
            0x31 => "tab-1",
            0x32 => "tab-2",
            0x33 => "tab-3",
            0x34 => "tab-4",
            0x35 => "tab-5",
            0x36 => "tab-6",
            0x37 => "tab-7",
            0x38 => "tab-8",
            _ => "tab-9",
        });
    }

    match (shift, vk) {
        (true, 0x54) => Some("reopen-closed-tab"), // Ctrl+Shift+T
        (true, 0x4E) => Some("new-private-tab"),   // Ctrl+Shift+N
        (true, 0x4C) => Some("toggle-sidebar"),    // Ctrl+Shift+L
        (true, 0x52) => Some("toggle-reader"),     // Ctrl+Shift+R
        (true, 0x41) => Some("toggle-ai-panel"),   // Ctrl+Shift+A
        (true, 0x53) => Some("toggle-split-view"), // Ctrl+Shift+S
        (true, 0x42) => Some("toggle-privacy-blur"), // Ctrl+Shift+B
        (false, 0x4B) => Some("open-command-palette"), // Ctrl+K
        (false, 0x54) => Some("new-tab"),          // Ctrl+T
        (false, 0x57) => Some("close-tab"),        // Ctrl+W
        (false, 0x4C) => Some("focus-omnibox"),    // Ctrl+L
        (false, 0x52) => Some("reload-tab"),       // Ctrl+R
        (false, 0x46) => Some("toggle-find"),      // Ctrl+F
        (false, 0x44) => Some("bookmark-page"),    // Ctrl+D
        (false, 0x4A) => Some("toggle-downloads"), // Ctrl+J
        (false, 0xBC) => Some("open-settings"),    // Ctrl+,
        (_, 0xBB) | (_, 0x6B) => Some("zoom-in"),  // Ctrl+= / +
        (_, 0xBD) | (_, 0x6D) => Some("zoom-out"), // Ctrl+-
        (false, 0x30) | (false, 0x60) => Some("zoom-reset"), // Ctrl+0
        _ => None,
    }
}

#[cfg(target_os = "windows")]
unsafe fn add_extension_to_core(
    app: &AppHandle,
    core: &webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2,
    ext_id: String,
    ext_path: String,
) {
    use webview2_com::Microsoft::Web::WebView2::Win32::{ICoreWebView2Profile7, ICoreWebView2_13};
    use webview2_com::{take_pwstr, ProfileAddBrowserExtensionCompletedHandler};
    use windows_core::{Interface, HSTRING, PWSTR};

    let Ok(core13) = core.cast::<ICoreWebView2_13>() else {
        return;
    };
    let Ok(profile) = core13.Profile() else {
        return;
    };
    let Ok(profile7) = profile.cast::<ICoreWebView2Profile7>() else {
        return;
    };

    let app_cb = app.clone();
    let _ = profile7.AddBrowserExtension(
        &HSTRING::from(ext_path),
        &ProfileAddBrowserExtensionCompletedHandler::create(Box::new(move |hr, ext_opt| {
            if hr.is_ok() {
                if let Some(ext) = ext_opt {
                    let mut id_pwstr = PWSTR::null();
                    if ext.Id(&mut id_pwstr).is_ok() {
                        let wv_ext_id = take_pwstr(id_pwstr);
                        if !wv_ext_id.is_empty() {
                            if let Some(state) = app_cb.try_state::<AppState>() {
                                if let Ok(db) = state.db.lock() {
                                    let _ = db.set_extension_webview_id(&ext_id, &wv_ext_id);
                                }
                            }
                        }
                    }
                }
            }
            Ok(())
        })),
    );
}

#[cfg(target_os = "windows")]
fn attach_native_webview2_hooks(
    app: &AppHandle,
    child: &tauri::Webview,
    tab_id: &str,
    initial_url: Option<String>,
) {
    use webview2_com::Microsoft::Web::WebView2::Win32::{
        ICoreWebView2_8, COREWEBVIEW2_KEY_EVENT_KIND, COREWEBVIEW2_KEY_EVENT_KIND_KEY_DOWN,
        COREWEBVIEW2_KEY_EVENT_KIND_SYSTEM_KEY_DOWN, COREWEBVIEW2_WEB_ERROR_STATUS,
        COREWEBVIEW2_WEB_RESOURCE_CONTEXT, COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL,
        COREWEBVIEW2_WEB_RESOURCE_CONTEXT_DOCUMENT,
    };
    use webview2_com::{
        take_pwstr, AcceleratorKeyPressedEventHandler,
        ContainsFullScreenElementChangedEventHandler, DocumentTitleChangedEventHandler,
        HistoryChangedEventHandler, IsDocumentPlayingAudioChangedEventHandler,
        NavigationCompletedEventHandler, SourceChangedEventHandler,
        WebMessageReceivedEventHandler, WebResourceRequestedEventHandler,
    };
    use windows::Win32::UI::Input::KeyboardAndMouse::{
        GetKeyState, VK_CONTROL, VK_MENU, VK_SHIFT,
    };
    use windows_core::{w, Interface, BOOL, HSTRING, PWSTR};

    let app_for_com = app.clone();
    let tab_id_for_com = tab_id.to_string();

    let _ = child.with_webview(move |platform_webview| {
        let controller = platform_webview.controller();
        let env = platform_webview.environment();

        // 1. Native Sub-Resource Network AdBlocker + Persistent YouTube/Web Cosmetic Killer
        if let Ok(core) = unsafe { controller.CoreWebView2() } {
            if let Some(state) = app_for_com.try_state::<AppState>() {
                if let Ok(db) = state.db.lock() {
                    if let Ok(exts) = db.get_extensions() {
                        for ext in exts {
                            if ext.enabled {
                                unsafe {
                                    add_extension_to_core(
                                        &app_for_com,
                                        &core,
                                        ext.id.clone(),
                                        ext.path.clone(),
                                    );
                                }
                            }
                        }
                    }
                }
            }

            unsafe {
                let _ = core.AddScriptToExecuteOnDocumentCreated(
                    &HSTRING::from(PERSISTENT_COSMETIC_ADBLOCK_JS),
                    None,
                );
            }

            let app_msg = app_for_com.clone();
            let tid_msg = tab_id_for_com.clone();
            let mut msg_token: i64 = 0;
            unsafe {
                let _ = core.add_WebMessageReceived(
                    &WebMessageReceivedEventHandler::create(Box::new(move |_sender, args| {
                        let Some(args) = args else {
                            return Ok(());
                        };
                        let mut raw_pwstr = PWSTR::null();
                        if args.TryGetWebMessageAsString(&mut raw_pwstr).is_err() {
                            return Ok(());
                        }
                        let raw = take_pwstr(raw_pwstr);
                        if let Ok(val) = serde_json::from_str::<serde_json::Value>(&raw) {
                            let msg_type = val.get("type").and_then(|v| v.as_str()).unwrap_or("");
                            if msg_type == "kova-selection-action" {
                                let action = val.get("action").and_then(|v| v.as_str()).unwrap_or("explain").to_string();
                                let text = val.get("text").and_then(|v| v.as_str()).unwrap_or("").trim().to_string();
                                if !text.is_empty() {
                                    let _ = app_msg.emit_to(
                                        "main",
                                        "kova-selection-action",
                                        SelectionActionPayload {
                                            tab_id: tid_msg.clone(),
                                            action,
                                            text,
                                        },
                                    );
                                }
                                return Ok(());
                            }
                        }
                        let Some(msg) = parse_eval_json::<CosmeticBlockedMsg>(&raw) else {
                            return Ok(());
                        };
                        if msg.msg_type != "sequoia-cosmetic-blocked" || msg.count == 0 {
                            return Ok(());
                        }
                        if let Some(state) = app_msg.try_state::<AppState>() {
                            if let Ok(mut tabs) = state.tabs.lock() {
                                if let Some(tab) = tabs.get_mut(&tid_msg) {
                                    tab.blocked_count += msg.count;
                                    emit_tab_updated(&app_msg, tab);
                                }
                            }
                            let domain = msg.domain.trim().trim_start_matches("www.").to_string();
                            if !domain.is_empty() {
                                if let Ok(db) = state.db.lock() {
                                    for _ in 0..msg.count.min(25) {
                                        let _ = db.increment_blocked_domain(&domain);
                                    }
                                }
                                let _ = app_msg.emit_to("main", "privacy-stats-updated", &domain);
                            }
                        }
                        Ok(())
                    })),
                    &mut msg_token,
                );
            }

            unsafe {
                let _ = core.AddWebResourceRequestedFilter(
                    w!("*"),
                    COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL,
                );
            }

            let app_res = app_for_com.clone();
            let tid_res = tab_id_for_com.clone();
            let env_res = env.clone();
            let core_res = core.clone();
            let mut req_token: i64 = 0;

            unsafe {
                let _ = core.add_WebResourceRequested(
                    &WebResourceRequestedEventHandler::create(Box::new(move |_sender, args| {
                        let Some(args) = args else {
                            return Ok(());
                        };
                        let mut ctx = COREWEBVIEW2_WEB_RESOURCE_CONTEXT::default();
                        args.ResourceContext(&mut ctx)?;

                        // NEVER intercept or block main HTML document loads or redirects
                        if ctx == COREWEBVIEW2_WEB_RESOURCE_CONTEXT_DOCUMENT {
                            return Ok(());
                        }

                        let req = args.Request()?;
                        let mut uri_pwstr = PWSTR::null();
                        req.Uri(&mut uri_pwstr)?;
                        let uri = take_pwstr(uri_pwstr);

                        if !(uri.starts_with("http://") || uri.starts_with("https://"))
                            || is_internal_or_error_url(&uri)
                        {
                            return Ok(());
                        }

                        let req_type = map_resource_context(ctx);

                        let Some(state) = app_res.try_state::<AppState>() else {
                            return Ok(());
                        };

                        let source_url = get_last_requested_url(&state, &tid_res)
                            .or_else(|| {
                                let mut src_pwstr = PWSTR::null();
                                if core_res.Source(&mut src_pwstr).is_ok() {
                                    let s = take_pwstr(src_pwstr);
                                    if s.starts_with("http://") || s.starts_with("https://") {
                                        return Some(s);
                                    }
                                }
                                None
                            })
                            .unwrap_or_else(|| "https://example.invalid/".to_string());

                        let blocked = state
                            .adblock
                            .read()
                            .ok()
                            .map(|engine| engine.should_block(&uri, &source_url, req_type))
                            .unwrap_or(false);

                        if blocked {
                            if let Ok(resp) = env_res.CreateWebResourceResponse(
                                None,
                                403,
                                w!("Blocked"),
                                w!(""),
                            ) {
                                let _ = args.SetResponse(&resp);
                            }

                            eprintln!("[kova-adblock] Blocked ({req_type}) {uri}");

                            if let Ok(mut tabs) = state.tabs.lock() {
                                if let Some(tab) = tabs.get_mut(&tid_res) {
                                    tab.blocked_count += 1;
                                    emit_tab_updated(&app_res, tab);
                                }
                            }
                            if let Some(domain) = AdblockEngine::extract_domain(&uri) {
                                if let Ok(db) = state.db.lock() {
                                    let _ = db.increment_blocked_domain(&domain);
                                }
                                let _ = app_res.emit_to("main", "privacy-stats-updated", &domain);
                            }
                        }

                        Ok(())
                    })),
                    &mut req_token,
                );
            }

            // 1B. HTML5 Video / Fullscreen Synchronization
            let app_fs = app_for_com.clone();
            let core_fs = core.clone();
            let mut fs_token: i64 = 0;
            unsafe {
                let _ = core.add_ContainsFullScreenElementChanged(
                    &ContainsFullScreenElementChangedEventHandler::create(Box::new(
                        move |_sender, _args| {
                            let mut is_fs = BOOL(0);
                            if core_fs.ContainsFullScreenElement(&mut is_fs).is_err() {
                                return Ok(());
                            }
                            let fs = is_fs.as_bool();
                            if let Some(state) = app_fs.try_state::<AppState>() {
                                if let Ok(mut g) = state.html_fullscreen.lock() {
                                    *g = fs;
                                }
                                if let Some(win) = app_fs.get_window("main") {
                                    let _ = win.set_fullscreen(fs);
                                }
                                let _ = app_fs.emit_to("main", "html-fullscreen-changed", fs);
                                let bounds = state.viewport.lock().map(|g| *g).unwrap_or_default();
                                let visible = state.viewport_visible.lock().map(|g| *g).unwrap_or(true);
                                apply_safe_viewport_bounds(&app_fs, &state, &bounds, visible);
                            }
                            Ok(())
                        },
                    )),
                    &mut fs_token,
                );
            }

            // 1C. SPA URL Sync (SourceChanged)
            let app_src = app_for_com.clone();
            let tid_src = tab_id_for_com.clone();
            let core_src = core.clone();
            let mut src_token: i64 = 0;
            unsafe {
                let _ = core.add_SourceChanged(
                    &SourceChangedEventHandler::create(Box::new(move |_sender, _args| {
                        let mut pwstr = PWSTR::null();
                        if core_src.Source(&mut pwstr).is_err() {
                            return Ok(());
                        }
                        let new_url = take_pwstr(pwstr);
                        if is_internal_or_error_url(&new_url)
                            || !(new_url.starts_with("http://") || new_url.starts_with("https://"))
                        {
                            return Ok(());
                        }
                        if let Some(state) = app_src.try_state::<AppState>() {
                            record_last_requested_url(&state, &tid_src, &new_url);
                            let (can_go_back, can_go_forward) =
                                update_tab_history(&state, &tid_src, &new_url, "");
                            if let Ok(mut tabs) = state.tabs.lock() {
                                if let Some(tab) = tabs.get_mut(&tid_src) {
                                    if tab.url != new_url {
                                        tab.url = new_url.clone();
                                        tab.is_secure = new_url.starts_with("https://");
                                        tab.can_go_back = can_go_back;
                                        tab.can_go_forward = can_go_forward;
                                        emit_tab_updated(&app_src, tab);
                                    }
                                }
                            }
                        }
                        Ok(())
                    })),
                    &mut src_token,
                );
            }

            // 1D. Native Back/Forward State Sync (HistoryChanged)
            let app_hist = app_for_com.clone();
            let tid_hist = tab_id_for_com.clone();
            let core_hist = core.clone();
            let mut hist_token: i64 = 0;
            unsafe {
                let _ = core.add_HistoryChanged(
                    &HistoryChangedEventHandler::create(Box::new(move |_sender, _args| {
                        let mut can_back = BOOL(0);
                        let mut can_fwd = BOOL(0);
                        let _ = core_hist.CanGoBack(&mut can_back);
                        let _ = core_hist.CanGoForward(&mut can_fwd);
                        if let Some(state) = app_hist.try_state::<AppState>() {
                            if let Ok(mut tabs) = state.tabs.lock() {
                                if let Some(tab) = tabs.get_mut(&tid_hist) {
                                    tab.can_go_back = can_back.as_bool();
                                    tab.can_go_forward = can_fwd.as_bool();
                                    emit_tab_updated(&app_hist, tab);
                                }
                            }
                        }
                        Ok(())
                    })),
                    &mut hist_token,
                );
            }

            // 1E. Live SPA Document Title Sync (DocumentTitleChanged)
            let app_title = app_for_com.clone();
            let tid_title = tab_id_for_com.clone();
            let core_title = core.clone();
            let mut title_token: i64 = 0;
            unsafe {
                let _ = core.add_DocumentTitleChanged(
                    &DocumentTitleChangedEventHandler::create(Box::new(move |_sender, _args| {
                        let mut pwstr = PWSTR::null();
                        if core_title.DocumentTitle(&mut pwstr).is_err() {
                            return Ok(());
                        }
                        let new_title = take_pwstr(pwstr).trim().to_string();
                        if new_title.is_empty() || new_title.eq_ignore_ascii_case("about:blank") {
                            return Ok(());
                        }
                        if let Some(state) = app_title.try_state::<AppState>() {
                            if let Ok(mut tabs) = state.tabs.lock() {
                                if let Some(tab) = tabs.get_mut(&tid_title) {
                                    if tab.title != new_title {
                                        tab.title = new_title;
                                        emit_tab_updated(&app_title, tab);
                                    }
                                }
                            }
                        }
                        Ok(())
                    })),
                    &mut title_token,
                );
            }

            // 2. Native Audio Playback Tracking for Tab Hibernator
            if let Ok(core8) = core.cast::<ICoreWebView2_8>() {
                let app_audio = app_for_com.clone();
                let tid_audio = tab_id_for_com.clone();
                let core8_cb = core8.clone();
                let mut audio_token: i64 = 0;

                unsafe {
                    let _ = core8.add_IsDocumentPlayingAudioChanged(
                        &IsDocumentPlayingAudioChangedEventHandler::create(Box::new(
                            move |_sender, _args| {
                                let mut playing = windows_core::BOOL(0);
                                if core8_cb.IsDocumentPlayingAudio(&mut playing).is_ok() {
                                    let is_playing = playing.as_bool();
                                    if let Some(state) = app_audio.try_state::<AppState>() {
                                        if let Ok(mut tabs) = state.tabs.lock() {
                                            if let Some(tab) = tabs.get_mut(&tid_audio) {
                                                tab.is_playing_audio = is_playing;
                                                emit_tab_updated(&app_audio, tab);
                                            }
                                        }
                                    }
                                }
                                Ok(())
                            },
                        )),
                        &mut audio_token,
                    );
                }
            }
            // 2B. Styled macOS Sequoia Offline / Error Page on Genuine Network Failure Only
            let app_nav_err = app_for_com.clone();
            let tid_nav_err = tab_id_for_com.clone();
            let core_nav = core.clone();
            let mut nav_done_token: i64 = 0;
            unsafe {
                let _ = core.add_NavigationCompleted(
                    &NavigationCompletedEventHandler::create(Box::new(move |_sender, args| {
                        let Some(args) = args else {
                            return Ok(());
                        };
                        let mut success = BOOL(1);
                        args.IsSuccess(&mut success)?;
                        if success.as_bool() {
                            return Ok(());
                        }
                        let mut status = COREWEBVIEW2_WEB_ERROR_STATUS::default();
                        args.WebErrorStatus(&mut status)?;
                        if !is_genuine_network_error(status) {
                            return Ok(());
                        }

                        let mut src_pwstr = PWSTR::null();
                        if core_nav.Source(&mut src_pwstr).is_ok() {
                            let current_src = take_pwstr(src_pwstr);
                            if is_internal_or_error_url(&current_src) {
                                return Ok(());
                            }
                        }

                        let Some(state) = app_nav_err.try_state::<AppState>() else {
                            return Ok(());
                        };
                        let Some(retry_url) = get_last_requested_url(&state, &tid_nav_err) else {
                            return Ok(());
                        };
                        if is_internal_or_error_url(&retry_url) {
                            return Ok(());
                        }

                        let display_host = Url::parse(&retry_url)
                            .ok()
                            .and_then(|u| u.host_str().map(str::to_string))
                            .filter(|h| !h.is_empty() && !h.eq_ignore_ascii_case("chromewebdata"))
                            .unwrap_or_else(|| retry_url.clone());
                        let escaped_host = escape_html(&display_host);
                        let retry_url_json = serde_json::to_string(&retry_url)
                            .unwrap_or_else(|_| "\"about:blank\"".to_string());

                        let theme_pref = state
                            .db
                            .lock()
                            .ok()
                            .and_then(|db| db.get_setting("theme").ok().flatten())
                            .unwrap_or_else(|| "system".to_string());
                        let theme_attr = match theme_pref.as_str() {
                            "dark" => "dark",
                            "light" => "light",
                            _ => "system",
                        };

                        let err_code = status.0;
                        let script = format!(
                            r#"(() => {{
  const retryUrl = {retry_url_json};
  document.documentElement.setAttribute('data-theme', '{theme_attr}');
  document.documentElement.innerHTML = `<head><meta charset="utf-8"><title>Kova Can\u2019t Open Page</title><style>
    :root {{ color-scheme: light dark; --bg-page: #ffffff; --bg-card: #f5f5f7; --text-title: #1d1d1f; --text-sub: #6e6e73; --border-card: rgba(0, 0, 0, 0.08); }}
    @media (prefers-color-scheme: dark) {{
      :root {{ --bg-page: #1c1c1e; --bg-card: #2c2c2e; --text-title: #ffffff; --text-sub: #aeaeb2; --border-card: rgba(255, 255, 255, 0.12); }}
    }}
    html[data-theme="light"] {{ --bg-page: #ffffff; --bg-card: #f5f5f7; --text-title: #1d1d1f; --text-sub: #6e6e73; --border-card: rgba(0, 0, 0, 0.08); }}
    html[data-theme="dark"] {{ --bg-page: #1c1c1e; --bg-card: #2c2c2e; --text-title: #ffffff; --text-sub: #aeaeb2; --border-card: rgba(255, 255, 255, 0.12); }}
    body {{ margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center; font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", sans-serif; background: var(--bg-page); color: var(--text-title); }}
    .card {{ max-width: 440px; padding: 32px; border-radius: 16px; background: var(--bg-card); border: 1px solid var(--border-card); box-shadow: 0 20px 50px rgba(0, 0, 0, 0.18); text-align: center; }}
    h1 {{ font-size: 19px; font-weight: 600; color: var(--text-title); margin: 0 0 8px; }}
    p {{ font-size: 13.5px; color: var(--text-sub); line-height: 1.5; margin: 0 0 20px; }}
    p strong {{ color: var(--text-title); font-weight: 600; }}
    button {{ background: #007AFF; color: #ffffff; border: none; border-radius: 8px; padding: 8px 20px; font-size: 13px; font-weight: 600; cursor: pointer; }}
    button:hover {{ opacity: 0.92; }}
  </style></head><body><div class="card"><h1>Kova Can\u2019t Connect to the Server</h1><p>Kova couldn\u2019t open <strong>{escaped_host}</strong> (network error {err_code}). Check your internet connection or try again.</p><button id="kova-retry-btn" type="button">Try Again</button></div></body>`;
  const btn = document.getElementById('kova-retry-btn');
  if (btn) {{ btn.addEventListener('click', () => {{ window.location.href = retryUrl; }}); }}
}})();"#
                        );
                        let hscript = HSTRING::from(script);
                        let _ = core_nav.ExecuteScript(&hscript, None);
                        Ok(())
                    })),
                    &mut nav_done_token,
                );
            }
        }

        // 3. Native AcceleratorKeyPressed Interceptor (Shortcuts work even inside YouTube/Discord)
        let app_key = app_for_com.clone();
        let mut key_token: i64 = 0;
        unsafe {
            let _ = controller.add_AcceleratorKeyPressed(
                &AcceleratorKeyPressedEventHandler::create(Box::new(move |_ctrl, args| {
                    let Some(args) = args else {
                        return Ok(());
                    };
                    let mut kind = COREWEBVIEW2_KEY_EVENT_KIND::default();
                    args.KeyEventKind(&mut kind)?;
                    if kind != COREWEBVIEW2_KEY_EVENT_KIND_KEY_DOWN
                        && kind != COREWEBVIEW2_KEY_EVENT_KIND_SYSTEM_KEY_DOWN
                    {
                        return Ok(());
                    }

                    let mut vk: u32 = 0;
                    args.VirtualKey(&mut vk)?;
                    let ctrl = GetKeyState(VK_CONTROL.0 as i32) < 0;
                    let shift = GetKeyState(VK_SHIFT.0 as i32) < 0;
                    let alt = GetKeyState(VK_MENU.0 as i32) < 0;

                    if let Some(action) = match_browser_shortcut(vk, ctrl, shift, alt) {
                        let _ = args.SetHandled(true);
                        let _ = app_key.emit_to("main", "native-shortcut", action);
                    }
                    Ok(())
                })),
                &mut key_token,
            );
        }

        // 4. Navigate AFTER every COM hook/filter/script is armed so zero initial subrequests escape
        if let Some(ref target) = initial_url {
            if let Ok(core) = unsafe { controller.CoreWebView2() } {
                unsafe {
                    let _ = core.Navigate(&HSTRING::from(target.as_str()));
                }
            }
        }
    });
}

pub fn spawn_tab_webview(
    app: &AppHandle,
    tab_id: &str,
    target_url: &str,
    bounds: &ViewportBounds,
    is_private: bool,
    profile_dir: PathBuf,
) -> Result<(), String> {
    if app.get_webview(tab_id).is_some() {
        return navigate_tab_webview(app, tab_id, target_url);
    }

    let window = app
        .get_window("main")
        .ok_or_else(|| "Main window not found".to_string())?;
    let _parsed_target =
        Url::parse(target_url).map_err(|e| format!("Invalid URL '{target_url}': {e}"))?;
    let blank_url = Url::parse("about:blank").map_err(|e| format!("Invalid blank URL: {e}"))?;

    if let Some(state) = app.try_state::<AppState>() {
        record_last_requested_url(&state, tab_id, target_url);
    }

    let app_nav = app.clone();
    let tab_id_nav = tab_id.to_string();

    let app_load = app.clone();
    let tab_id_load = tab_id.to_string();

    let app_dl = app.clone();
    let app_new_win = app.clone();

    let mut builder = WebviewBuilder::new(tab_id, WebviewUrl::External(blank_url))
        .incognito(is_private)
        .browser_extensions_enabled(true)
        .on_navigation(move |nav_url| {
            let nav_str = nav_url.as_str();
            if is_internal_or_error_url(nav_str) {
                return true;
            }
            if let Some(state) = app_nav.try_state::<AppState>() {
                record_last_requested_url(&state, &tab_id_nav, nav_str);
                if let Ok(mut tabs) = state.tabs.lock() {
                    if let Some(tab) = tabs.get_mut(&tab_id_nav) {
                        tab.url = nav_str.to_string();
                        tab.is_loading = true;
                        tab.is_sleeping = false;
                        tab.is_secure = nav_str.starts_with("https://");
                        tab.last_accessed = Utc::now().timestamp();
                        emit_tab_updated(&app_nav, tab);
                    }
                }
            }
            true
        })
        .on_page_load(move |webview, payload| {
            let page_url = payload.url().as_str().to_string();
            if is_internal_or_error_url(&page_url) {
                return;
            }
            let Some(state) = app_load.try_state::<AppState>() else {
                return;
            };

            match payload.event() {
                PageLoadEvent::Started => {
                    record_last_requested_url(&state, &tab_id_load, &page_url);
                    if let Ok(mut tabs) = state.tabs.lock() {
                        if let Some(tab) = tabs.get_mut(&tab_id_load) {
                            tab.url = page_url;
                            tab.is_loading = true;
                            tab.is_sleeping = false;
                            tab.is_secure = tab.url.starts_with("https://");
                            emit_tab_updated(&app_load, tab);
                        }
                    }
                }
                PageLoadEvent::Finished => {
                    let (can_go_back, can_go_forward) =
                        update_tab_history(&state, &tab_id_load, &page_url, "");

                    let (is_muted, zoom_level, restore_scroll_y) =
                        if let Ok(mut tabs) = state.tabs.lock() {
                            if let Some(tab) = tabs.get_mut(&tab_id_load) {
                                tab.url = page_url.clone();
                                tab.is_loading = false;
                                tab.is_sleeping = false;
                                tab.is_secure = page_url.starts_with("https://");
                                tab.can_go_back = can_go_back;
                                tab.can_go_forward = can_go_forward;
                                tab.last_accessed = Utc::now().timestamp();
                                let sy = tab.scroll_y;
                                tab.scroll_y = 0.0;
                                emit_tab_updated(&app_load, tab);
                                (tab.is_muted, tab.zoom_level, sy)
                            } else {
                                (false, 1.0, 0.0)
                            }
                        } else {
                            (false, 1.0, 0.0)
                        };

                    if let Ok(mut last_active) = state.tab_last_active.lock() {
                        last_active.insert(tab_id_load.clone(), Instant::now());
                    }

                    // Auto-apply per-site zoom (imported from Brave or saved per host)
                    let effective_zoom = if (zoom_level - 1.0).abs() <= 0.01 {
                        AdblockEngine::extract_domain(&page_url)
                            .and_then(|host| {
                                state
                                    .db
                                    .lock()
                                    .ok()
                                    .and_then(|db| db.get_site_zoom(&host).ok().flatten())
                            })
                            .unwrap_or(1.0)
                    } else {
                        zoom_level
                    };
                    if (effective_zoom - 1.0).abs() > 0.01 {
                        let _ = webview.set_zoom(effective_zoom);
                    }
                    if is_muted {
                        let _ = webview.eval(build_mute_script(true));
                    }
                    if restore_scroll_y > 1.0 {
                        let _ = webview.eval(format!(
                            "window.scrollTo({{ top: {restore_scroll_y}, behavior: 'instant' }});"
                        ));
                    }

                    // Sync per-domain cosmetic adblock CSS + YouTube state
                    if let Ok(engine) = state.adblock.read() {
                        let _ = webview.eval(engine.get_cosmetic_update_js(&page_url));
                    }

                    // Apply Streamer Privacy Blur CSS if currently active
                    let blur_on = state.privacy_blur_enabled.lock().map(|g| *g).unwrap_or(false);
                    if blur_on {
                        let _ = webview.eval(PRIVACY_BLUR_ON_JS);
                    }

                    // Inject matching enabled userscripts + content-script fallback extensions
                    if let Ok(db) = state.db.lock() {
                        if let Ok(all_scripts) = db.get_userscripts() {
                            for script in userscripts::matching_scripts(&all_scripts, &page_url) {
                                let _ = webview.eval(userscripts::build_injection_script(&script));
                            }
                        }
                        if let Ok(all_exts) = db.get_extensions() {
                            for ext in all_exts {
                                if ext.enabled
                                    && ext.webview_ext_id.is_none()
                                    && ext.has_content_scripts
                                {
                                    for js in extensions::build_content_scripts_for_url(&ext, &page_url)
                                    {
                                        let _ = webview.eval(js);
                                    }
                                }
                            }
                        }
                    }

                    // Extract title, favicon, theme-color & record history
                    let app_meta = app_load.clone();
                    let tab_id_meta = tab_id_load.clone();
                    let url_meta = page_url.clone();
                    let _ = webview.eval_with_callback(METADATA_EXTRACT_JS, move |raw| {
                        let Some(meta) = parse_eval_json::<ExtractedMetadata>(&raw) else {
                            return;
                        };
                        let Some(state) = app_meta.try_state::<AppState>() else {
                            return;
                        };

                        let resolved_title = if meta.title.is_empty() {
                            Url::parse(&url_meta)
                                .ok()
                                .and_then(|u| u.host_str().map(str::to_string))
                                .unwrap_or_else(|| url_meta.clone())
                        } else {
                            meta.title
                        };

                        if let Ok(mut history_map) = state.tab_history.lock() {
                            if let Some((entries, cursor)) = history_map.get_mut(&tab_id_meta) {
                                if let Some(entry) = entries.get_mut(*cursor) {
                                    entry.title = resolved_title.clone();
                                }
                            }
                        }

                        let updated_tab = state.tabs.lock().ok().and_then(|mut tabs| {
                            tabs.get_mut(&tab_id_meta).map(|tab| {
                                tab.title = resolved_title.clone();
                                if let Some(fav) = meta.favicon.clone() {
                                    tab.favicon = Some(fav);
                                }
                                tab.theme_color = meta.theme_color.clone();
                                tab.last_accessed = Utc::now().timestamp();
                                tab.clone()
                            })
                        });

                        if let Some(tab) = updated_tab {
                            if let Ok(db) = state.db.lock() {
                                let _ = db.upsert_tab(&tab);
                                if !tab.is_private {
                                    let _ = db.record_visit(
                                        &tab.profile_id,
                                        &tab.url,
                                        &tab.title,
                                        tab.favicon.as_deref(),
                                    );
                                }
                            }
                            emit_tab_updated(&app_meta, &tab);
                        }
                    });
                }
            }
        })
        .on_download(move |_webview, event| {
            match event {
                DownloadEvent::Requested { url, destination } => {
                    downloads::handle_webview_download_requested(&app_dl, &url, destination);
                }
                DownloadEvent::Finished { url, path, success } => {
                    downloads::handle_webview_download_finished(&app_dl, &url, path, success);
                }
                _ => {}
            }
            true
        })
        .on_new_window(move |url, _features| {
            let _ = app_new_win.emit_to("main", "open-url-in-new-tab", url.to_string());
            NewWindowResponse::Deny
        });

    if !is_private {
        builder = builder.data_directory(profile_dir);
    }

    let (safe_x, safe_y, safe_w, safe_h) = match app.try_state::<AppState>() {
        Some(state) => compute_safe_bounds(app, &state, bounds),
        None => compute_safe_bounds_with_min_y(app, 44.0, bounds),
    };
    eprintln!(
        "[kova-viewport] spawn_tab_webview tab={tab_id} bounds=({safe_x:.1}, {safe_y:.1}, {safe_w:.1}, {safe_h:.1})"
    );
    let child = window
        .add_child(
            builder,
            LogicalPosition::new(safe_x, safe_y),
            LogicalSize::new(safe_w, safe_h),
        )
        .map_err(|e| format!("Failed to attach child webview '{tab_id}': {e}"))?;

    #[cfg(target_os = "windows")]
    attach_native_webview2_hooks(app, &child, tab_id, Some(target_url.to_string()));

    #[cfg(not(target_os = "windows"))]
    let _ = navigate_tab_webview(app, tab_id, target_url);

    Ok(())
}

fn compute_safe_bounds_with_min_y(
    app: &AppHandle,
    min_y: f64,
    bounds: &ViewportBounds,
) -> (f64, f64, f64, f64) {
    let is_maximized = app
        .get_window("main")
        .and_then(|w| w.is_maximized().ok())
        .unwrap_or(false);

    let safe_y = bounds.y.max(min_y);
    let y_delta = (safe_y - bounds.y).max(0.0);

    if is_maximized {
        (
            bounds.x.max(0.0),
            safe_y,
            bounds.width.max(100.0),
            (bounds.height - y_delta).max(100.0),
        )
    } else {
        // Leave 4px logical inset on unmaximized left/right/bottom edges so window resize borders stay clickable
        let inset = 4.0;
        let x = bounds.x.max(inset);
        let x_delta = (x - bounds.x).max(0.0);
        let w = (bounds.width - x_delta - inset).max(100.0);
        let h = (bounds.height - y_delta - inset).max(100.0);
        (x, safe_y, w, h)
    }
}

fn compute_safe_bounds(
    app: &AppHandle,
    state: &AppState,
    bounds: &ViewportBounds,
) -> (f64, f64, f64, f64) {
    compute_safe_bounds_with_min_y(app, state.min_chrome_height(), bounds)
}

pub fn apply_safe_viewport_bounds(
    app: &AppHandle,
    state: &AppState,
    bounds: &ViewportBounds,
    visible: bool,
) {
    let overlay_active = state.is_overlay_active();
    let effective_visible = visible && !overlay_active;

    let min_y = state.min_chrome_height();
    let (safe_x, safe_y, safe_w, safe_h) = compute_safe_bounds(app, state, bounds);

    let active_tab_id = state.active_tab_id.lock().ok().and_then(|g| g.clone());
    let split_pair = state.split_view.lock().ok().and_then(|g| g.clone());

    if let Some((ref left_id, ref right_id, ratio)) = split_pair {
        let is_split_active = active_tab_id
            .as_deref()
            .map(|id| id == left_id || id == right_id)
            .unwrap_or(false);

        if is_split_active && effective_visible && safe_w >= 220.0 && safe_h >= 100.0 {
            let clamped_ratio = ratio.clamp(0.25, 0.75);
            let gap = 6.0;
            let left_w = ((safe_w - gap) * clamped_ratio).round().max(100.0);
            let right_x = safe_x + left_w + gap;
            let right_w = (safe_w - left_w - gap).max(100.0);

            for (label, webview) in app.webviews() {
                if label == "main" {
                    continue;
                }
                if label == *left_id {
                    let _ = webview.set_position(LogicalPosition::new(safe_x, safe_y));
                    let _ = webview.set_size(LogicalSize::new(left_w, safe_h));
                    let _ = webview.show();
                } else if label == *right_id {
                    let _ = webview.set_position(LogicalPosition::new(right_x, safe_y));
                    let _ = webview.set_size(LogicalSize::new(right_w, safe_h));
                    let _ = webview.show();
                } else {
                    let _ = webview.hide();
                }
            }
            return;
        }
    }

    for (label, webview) in app.webviews() {
        if label == "main" {
            continue;
        }
        let is_active = active_tab_id.as_deref() == Some(label.as_str());
        if is_active && effective_visible && safe_w >= 100.0 && safe_h >= 100.0 {
            eprintln!(
                "[kova-viewport] apply_bounds tab={label} min_y={min_y:.1} bounds=({safe_x:.1}, {safe_y:.1}, {safe_w:.1}, {safe_h:.1})"
            );
            let _ = webview.set_position(LogicalPosition::new(safe_x, safe_y));
            let _ = webview.set_size(LogicalSize::new(safe_w, safe_h));
            let _ = webview.show();
        } else {
            let _ = webview.hide();
        }
    }
}

pub fn handle_window_resized(app: &AppHandle, physical_w: u32, physical_h: u32) {
    let Some(window) = app.get_window("main") else {
        return;
    };
    let Some(state) = app.try_state::<AppState>() else {
        return;
    };

    let scale = window.scale_factor().unwrap_or(1.0).max(0.5);
    let lw = (physical_w as f64) / scale;
    let lh = (physical_h as f64) / scale;

    let is_html_fs = state.html_fullscreen.lock().map(|g| *g).unwrap_or(false);
    let (sidebar_w, ai_w) = if is_html_fs {
        (0.0, 0.0)
    } else {
        state
            .chrome_layout
            .lock()
            .ok()
            .map(|l| {
                (
                    if l.sidebar_open { 260.0 } else { 0.0 },
                    if l.ai_panel_open { 348.0 } else { 0.0 },
                )
            })
            .unwrap_or((0.0, 0.0))
    };
    let top_h = state.min_chrome_height();

    let bounds = ViewportBounds {
        x: sidebar_w,
        y: top_h,
        width: (lw - sidebar_w - ai_w).max(1.0),
        height: (lh - top_h).max(1.0),
    };

    if let Ok(mut vp) = state.viewport.lock() {
        *vp = bounds;
    }

    let visible = state.viewport_visible.lock().map(|g| *g).unwrap_or(true);
    let split_active = state.split_view.lock().ok().and_then(|g| g.clone()).is_some();
    let is_external = split_active
        || state
            .active_tab_id
            .lock()
            .ok()
            .and_then(|id| {
                id.as_ref().and_then(|tid| {
                    state
                        .tabs
                        .lock()
                        .ok()
                        .and_then(|tabs| tabs.get(tid).map(|t| t.url != "sequoia://start"))
                })
            })
            .unwrap_or(false);

    apply_safe_viewport_bounds(app, &state, &bounds, visible && is_external);
}

const PRIVACY_BLUR_ON_JS: &str = r#"(() => {
  try {
    let st = document.getElementById('kova-privacy-blur');
    if (!st) {
      st = document.createElement('style');
      st.id = 'kova-privacy-blur';
      st.textContent = `
        input[type="email"],
        [data-email],
        a[href^="mailto:"],
        a[aria-label*="Google Account"],
        button[aria-label*="Google Account"],
        img[aria-label*="Google Account"],
        [class*="avatar" i][aria-label*="@"],
        [class*="nameTag" i],
        [class*="accountDetails" i],
        [class*="subtext" i][title*="@"] {
          filter: blur(6px) !important;
          transition: filter 0.15s ease !important;
        }
      `;
      (document.head || document.documentElement).appendChild(st);
    }
  } catch (_) {}
})();"#;

const PRIVACY_BLUR_OFF_JS: &str = r#"(() => {
  try { document.getElementById('kova-privacy-blur')?.remove(); } catch (_) {}
})();"#;

pub fn apply_privacy_blur_to_webviews(app: &AppHandle, enabled: bool) {
    let script = if enabled { PRIVACY_BLUR_ON_JS } else { PRIVACY_BLUR_OFF_JS };
    for (label, webview) in app.webviews() {
        if label == "main" {
            continue;
        }
        let _ = webview.eval(script);
    }
}

pub fn attach_shell_mic_permission(app: &AppHandle) {
    #[cfg(target_os = "windows")]
    {
        use webview2_com::Microsoft::Web::WebView2::Win32::{
            COREWEBVIEW2_PERMISSION_KIND, COREWEBVIEW2_PERMISSION_KIND_MICROPHONE,
            COREWEBVIEW2_PERMISSION_STATE_ALLOW,
        };
        use webview2_com::{take_pwstr, PermissionRequestedEventHandler};
        use windows_core::PWSTR;

        let Some(main_wv) = app.get_webview("main") else {
            return;
        };
        let _ = main_wv.with_webview(|platform_webview| unsafe {
            let Ok(core) = platform_webview.controller().CoreWebView2() else {
                return;
            };
            let mut token: i64 = 0;
            let _ = core.add_PermissionRequested(
                &PermissionRequestedEventHandler::create(Box::new(|_sender, args| {
                    let Some(args) = args else {
                        return Ok(());
                    };
                    let mut kind = COREWEBVIEW2_PERMISSION_KIND::default();
                    if args.PermissionKind(&mut kind).is_err()
                        || kind != COREWEBVIEW2_PERMISSION_KIND_MICROPHONE
                    {
                        return Ok(());
                    }
                    let mut uri_pwstr = PWSTR::null();
                    if args.Uri(&mut uri_pwstr).is_err() {
                        return Ok(());
                    }
                    let uri = take_pwstr(uri_pwstr).to_ascii_lowercase();
                    if uri.starts_with("http://tauri.localhost")
                        || uri.starts_with("https://tauri.localhost")
                        || uri.starts_with("tauri://localhost")
                        || uri.starts_with("http://localhost:")
                    {
                        let _ = args.SetState(COREWEBVIEW2_PERMISSION_STATE_ALLOW);
                    }
                    Ok(())
                })),
                &mut token,
            );
        });
    }
    #[cfg(not(target_os = "windows"))]
    let _ = app;
}

pub fn close_tab_webview(app: &AppHandle, tab_id: &str) -> Result<(), String> {
    if let Some(webview) = app.get_webview(tab_id) {
        webview
            .close()
            .map_err(|e| format!("Failed to close child webview '{tab_id}': {e}"))?;
    }
    Ok(())
}

pub fn navigate_tab_webview(app: &AppHandle, tab_id: &str, target_url: &str) -> Result<(), String> {
    let webview = app
        .get_webview(tab_id)
        .ok_or_else(|| format!("WebView '{tab_id}' not found"))?;
    let parsed_url =
        Url::parse(target_url).map_err(|e| format!("Invalid URL '{target_url}': {e}"))?;
    if let Some(state) = app.try_state::<AppState>() {
        record_last_requested_url(&state, tab_id, target_url);
    }
    webview
        .navigate(parsed_url)
        .map_err(|e| format!("Failed to navigate webview '{tab_id}': {e}"))
}

pub fn reload_tab_webview(app: &AppHandle, tab_id: &str) -> Result<(), String> {
    if let Some(webview) = app.get_webview(tab_id) {
        webview.reload().map_err(|e| e.to_string())?;
    }
    Ok(())
}

pub fn stop_tab_webview(app: &AppHandle, tab_id: &str) -> Result<(), String> {
    if let Some(webview) = app.get_webview(tab_id) {
        webview.eval("window.stop();").map_err(|e| e.to_string())?;
    }
    Ok(())
}

pub fn go_back_webview(app: &AppHandle, tab_id: &str) -> Result<(), String> {
    if let Some(webview) = app.get_webview(tab_id) {
        #[cfg(target_os = "windows")]
        {
            webview
                .with_webview(|platform_webview| unsafe {
                    if let Ok(core) = platform_webview.controller().CoreWebView2() {
                        let _ = core.GoBack();
                    }
                })
                .map_err(|e| e.to_string())?;
        }
        #[cfg(not(target_os = "windows"))]
        {
            webview
                .eval("window.history.back();")
                .map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}

pub fn go_forward_webview(app: &AppHandle, tab_id: &str) -> Result<(), String> {
    if let Some(webview) = app.get_webview(tab_id) {
        #[cfg(target_os = "windows")]
        {
            webview
                .with_webview(|platform_webview| unsafe {
                    if let Ok(core) = platform_webview.controller().CoreWebView2() {
                        let _ = core.GoForward();
                    }
                })
                .map_err(|e| e.to_string())?;
        }
        #[cfg(not(target_os = "windows"))]
        {
            webview
                .eval("window.history.forward();")
                .map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}

pub fn zoom_tab_webview(app: &AppHandle, tab_id: &str, zoom_level: f64) -> Result<(), String> {
    if let Some(webview) = app.get_webview(tab_id) {
        webview
            .set_zoom(zoom_level.clamp(0.25, 3.0))
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

fn build_mute_script(muted: bool) -> String {
    let val = if muted { "true" } else { "false" };
    format!(
        r#"(() => {{
  window.__sequoiaMuted = {val};
  const applyMute = () => {{
    document.querySelectorAll('audio, video').forEach((el) => {{
      el.muted = Boolean(window.__sequoiaMuted);
    }});
  }};
  applyMute();
  if (!window.__sequoiaMuteObserver) {{
    window.__sequoiaMuteObserver = new MutationObserver(applyMute);
    if (document.documentElement) {{
      window.__sequoiaMuteObserver.observe(document.documentElement, {{ childList: true, subtree: true }});
    }}
  }}
}})();"#
    )
}

pub fn mute_tab_webview(app: &AppHandle, tab_id: &str, muted: bool) -> Result<(), String> {
    if let Some(webview) = app.get_webview(tab_id) {
        webview
            .eval(build_mute_script(muted))
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

pub fn open_devtools_webview(app: &AppHandle, tab_id: &str) -> Result<(), String> {
    let webview = app
        .get_webview(tab_id)
        .ok_or_else(|| format!("No active web content to inspect for tab '{tab_id}'"))?;
    webview.open_devtools();
    Ok(())
}

pub fn eval_in_tab_webview(app: &AppHandle, tab_id: &str, js: &str) -> Result<(), String> {
    let webview = app
        .get_webview(tab_id)
        .ok_or_else(|| format!("WebView '{tab_id}' not found"))?;
    webview.eval(js).map_err(|e| e.to_string())
}

pub async fn eval_tab_raw_async(
    app: &AppHandle,
    tab_id: &str,
    script: &str,
    timeout_ms: u64,
) -> Result<String, String> {
    let webview = app
        .get_webview(tab_id)
        .ok_or_else(|| format!("WebView '{tab_id}' is not materialized (Start Page or sleeping)"))?;
    let (tx, rx) = tokio::sync::oneshot::channel::<String>();
    let tx_slot = std::sync::Arc::new(std::sync::Mutex::new(Some(tx)));

    webview
        .eval_with_callback(script, move |raw| {
            if let Ok(mut guard) = tx_slot.lock() {
                if let Some(sender) = guard.take() {
                    let decoded = serde_json::from_str::<String>(&raw).unwrap_or(raw);
                    let _ = sender.send(decoded);
                }
            }
        })
        .map_err(|e| format!("Failed to evaluate script on tab '{tab_id}': {e}"))?;

    tokio::time::timeout(std::time::Duration::from_millis(timeout_ms), rx)
        .await
        .map_err(|_| "Timed out waiting for WebView response".to_string())?
        .map_err(|_| "WebView eval channel closed before returning".to_string())
}

pub fn load_extension_in_active_webviews(app: &AppHandle, ext: &ExtensionItem) {
    #[cfg(target_os = "windows")]
    {
        for (label, webview) in app.webviews() {
            if label == "main" {
                continue;
            }
            let app_cb = app.clone();
            let ext_id = ext.id.clone();
            let ext_path = ext.path.clone();
            let _ = webview.with_webview(move |platform_webview| {
                if let Ok(core) = unsafe { platform_webview.controller().CoreWebView2() } {
                    unsafe {
                        add_extension_to_core(&app_cb, &core, ext_id, ext_path);
                    }
                }
            });
            break;
        }
    }
    #[cfg(not(target_os = "windows"))]
    let _ = (app, ext);
}

pub fn set_extension_enabled_in_webviews(
    app: &AppHandle,
    webview_ext_id: &str,
    enabled: bool,
) {
    #[cfg(target_os = "windows")]
    {
        use webview2_com::Microsoft::Web::WebView2::Win32::{
            ICoreWebView2Profile7, ICoreWebView2_13,
        };
        use webview2_com::{
            take_pwstr, BrowserExtensionEnableCompletedHandler,
            ProfileGetBrowserExtensionsCompletedHandler,
        };
        use windows_core::{Interface, PWSTR};

        for (label, webview) in app.webviews() {
            if label == "main" {
                continue;
            }
            let target_id = webview_ext_id.to_string();
            let _ = webview.with_webview(move |platform_webview| unsafe {
                let Ok(core) = platform_webview.controller().CoreWebView2() else {
                    return;
                };
                let Ok(core13) = core.cast::<ICoreWebView2_13>() else {
                    return;
                };
                let Ok(profile) = core13.Profile() else {
                    return;
                };
                let Ok(profile7) = profile.cast::<ICoreWebView2Profile7>() else {
                    return;
                };
                let _ = profile7.GetBrowserExtensions(
                    &ProfileGetBrowserExtensionsCompletedHandler::create(Box::new(
                        move |hr, list_opt| {
                            if hr.is_err() {
                                return Ok(());
                            }
                            let Some(list) = list_opt else {
                                return Ok(());
                            };
                            let mut count: u32 = 0;
                            if list.Count(&mut count).is_err() {
                                return Ok(());
                            }
                            for idx in 0..count {
                                if let Ok(item) = list.GetValueAtIndex(idx) {
                                    let mut id_pwstr = PWSTR::null();
                                    if item.Id(&mut id_pwstr).is_ok() {
                                        let id_str = take_pwstr(id_pwstr);
                                        if id_str == target_id {
                                            let _ = item.Enable(
                                                enabled,
                                                &BrowserExtensionEnableCompletedHandler::create(
                                                    Box::new(|_| Ok(())),
                                                ),
                                            );
                                        }
                                    }
                                }
                            }
                            Ok(())
                        },
                    )),
                );
            });
            break;
        }
    }
    #[cfg(not(target_os = "windows"))]
    let _ = (app, webview_ext_id, enabled);
}

pub fn remove_extension_from_webviews(app: &AppHandle, webview_ext_id: &str) {
    #[cfg(target_os = "windows")]
    {
        use webview2_com::Microsoft::Web::WebView2::Win32::{
            ICoreWebView2Profile7, ICoreWebView2_13,
        };
        use webview2_com::{
            take_pwstr, BrowserExtensionRemoveCompletedHandler,
            ProfileGetBrowserExtensionsCompletedHandler,
        };
        use windows_core::{Interface, PWSTR};

        for (label, webview) in app.webviews() {
            if label == "main" {
                continue;
            }
            let target_id = webview_ext_id.to_string();
            let _ = webview.with_webview(move |platform_webview| unsafe {
                let Ok(core) = platform_webview.controller().CoreWebView2() else {
                    return;
                };
                let Ok(core13) = core.cast::<ICoreWebView2_13>() else {
                    return;
                };
                let Ok(profile) = core13.Profile() else {
                    return;
                };
                let Ok(profile7) = profile.cast::<ICoreWebView2Profile7>() else {
                    return;
                };
                let _ = profile7.GetBrowserExtensions(
                    &ProfileGetBrowserExtensionsCompletedHandler::create(Box::new(
                        move |hr, list_opt| {
                            if hr.is_err() {
                                return Ok(());
                            }
                            let Some(list) = list_opt else {
                                return Ok(());
                            };
                            let mut count: u32 = 0;
                            if list.Count(&mut count).is_err() {
                                return Ok(());
                            }
                            for idx in 0..count {
                                if let Ok(item) = list.GetValueAtIndex(idx) {
                                    let mut id_pwstr = PWSTR::null();
                                    if item.Id(&mut id_pwstr).is_ok() {
                                        let id_str = take_pwstr(id_pwstr);
                                        if id_str == target_id {
                                            let _ = item.Remove(
                                                &BrowserExtensionRemoveCompletedHandler::create(
                                                    Box::new(|_| Ok(())),
                                                ),
                                            );
                                        }
                                    }
                                }
                            }
                            Ok(())
                        },
                    )),
                );
            });
            break;
        }
    }
    #[cfg(not(target_os = "windows"))]
    let _ = (app, webview_ext_id);
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct FindEvalCounts {
    active_match: usize,
    total_matches: usize,
}

pub fn find_in_page_webview(
    app: &AppHandle,
    tab_id: &str,
    query: &str,
    forward: bool,
) -> Result<(), String> {
    let Some(webview) = app.get_webview(tab_id) else {
        let _ = app.emit_to(
            "main",
            "find-in-page-result",
            FindInPageResult {
                tab_id: tab_id.to_string(),
                query: query.to_string(),
                active_match: 0,
                total_matches: 0,
            },
        );
        return Ok(());
    };

    let query_json = serde_json::to_string(query).map_err(|e| e.to_string())?;
    let dir = if forward { 1 } else { -1 };

    let script = format!(
        r#"(() => {{
  const query = {query_json};
  const clearMarks = () => {{
    document.querySelectorAll('mark[data-sequoia-find]').forEach((m) => {{
      const parent = m.parentNode;
      if (parent) {{
        parent.replaceChild(document.createTextNode(m.textContent || ''), m);
        parent.normalize();
      }}
    }});
  }};

  if (!query) {{
    clearMarks();
    window.__sequoiaFindQuery = '';
    window.__sequoiaFindIdx = 0;
    return JSON.stringify({{ activeMatch: 0, totalMatches: 0 }});
  }}

  if (window.__sequoiaFindQuery !== query) {{
    clearMarks();
    window.__sequoiaFindQuery = query;
    window.__sequoiaFindIdx = 0;
    const lowerQ = query.toLowerCase();
    const walker = document.createTreeWalker(document.body || document.documentElement, NodeFilter.SHOW_TEXT);
    const textNodes = [];
    let node;
    while ((node = walker.nextNode())) {{
      const parentTag = node.parentElement ? node.parentElement.tagName : '';
      if (parentTag === 'SCRIPT' || parentTag === 'STYLE' || parentTag === 'NOSCRIPT') continue;
      if (node.nodeValue && node.nodeValue.toLowerCase().includes(lowerQ)) {{
        textNodes.push(node);
      }}
    }}
    for (const tn of textNodes) {{
      const text = tn.nodeValue;
      const lower = text.toLowerCase();
      let pos = 0;
      let idx = lower.indexOf(lowerQ, pos);
      if (idx === -1) continue;
      const frag = document.createDocumentFragment();
      while (idx !== -1) {{
        if (idx > pos) frag.appendChild(document.createTextNode(text.slice(pos, idx)));
        const mark = document.createElement('mark');
        mark.setAttribute('data-sequoia-find', '1');
        mark.style.cssText = 'background:#FFE066;color:#1D1D1F;border-radius:2px;padding:0 1px;';
        mark.textContent = text.slice(idx, idx + query.length);
        frag.appendChild(mark);
        pos = idx + query.length;
        idx = lower.indexOf(lowerQ, pos);
      }}
      if (pos < text.length) frag.appendChild(document.createTextNode(text.slice(pos)));
      tn.parentNode.replaceChild(frag, tn);
    }}
  }} else {{
    const marks = document.querySelectorAll('mark[data-sequoia-find]');
    if (marks.length > 0) {{
      window.__sequoiaFindIdx = (window.__sequoiaFindIdx + ({dir}) + marks.length) % marks.length;
    }}
  }}

  const marks = Array.from(document.querySelectorAll('mark[data-sequoia-find]'));
  if (marks.length === 0) {{
    return JSON.stringify({{ activeMatch: 0, totalMatches: 0 }});
  }}
  const idx = Math.max(0, Math.min(marks.length - 1, window.__sequoiaFindIdx || 0));
  marks.forEach((m, i) => {{
    m.style.background = i === idx ? '#FF9500' : '#FFE066';
    m.style.color = '#1D1D1F';
  }});
  marks[idx].scrollIntoView({{ behavior: 'smooth', block: 'center', inline: 'nearest' }});
  return JSON.stringify({{ activeMatch: idx + 1, totalMatches: marks.length }});
}})();"#
    );

    let app_cb = app.clone();
    let tab_id_cb = tab_id.to_string();
    let query_cb = query.to_string();
    webview
        .eval_with_callback(script, move |raw| {
            let counts = parse_eval_json::<FindEvalCounts>(&raw).unwrap_or(FindEvalCounts {
                active_match: 0,
                total_matches: 0,
            });
            let _ = app_cb.emit_to(
                "main",
                "find-in-page-result",
                FindInPageResult {
                    tab_id: tab_id_cb.clone(),
                    query: query_cb.clone(),
                    active_match: counts.active_match,
                    total_matches: counts.total_matches,
                },
            );
        })
        .map_err(|e| e.to_string())
}
