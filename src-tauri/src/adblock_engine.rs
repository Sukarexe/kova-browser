use std::collections::HashSet;
use std::fs;
use std::path::PathBuf;
use std::time::Duration;

use adblock::lists::ParseOptions;
use adblock::request::Request;
use adblock::{Engine, FilterSet};
use url::Url;

const DEFAULT_CORE_RULES: &str = r#"
! Kova Browser Built-in Core Ad & Tracker Rules
||doubleclick.net^
||g.doubleclick.net^
||googleads.g.doubleclick.net^
||pubads.g.doubleclick.net^
||stats.g.doubleclick.net^
||cm.g.doubleclick.net^
||googlesyndication.com^
||pagead2.googlesyndication.com^
||tpc.googlesyndication.com^
||googleadservices.com^
||www.googleadservices.com^
||adservice.google.com^
||adservice.google.*^
||ads.google.com^
||googletagservices.com^
||www.googletagservices.com^
||google-analytics.com^
||www.google-analytics.com^
||ssl.google-analytics.com^
||googletagmanager.com^
||www.googletagmanager.com^
||youtube.com/api/stats/ads^
||youtube.com/pagead/^
||youtube.com/ptracking^
||youtube.com/get_midroll_info^
||youtube.com/youtubei/v1/player/ad_break^
||ads.youtube.com^
||facebook.net/en_US/fbevents.js^
||connect.facebook.net/signals/^
||connect.facebook.net/en_US/fbevents.js^
||pixel.facebook.com^
||an.facebook.com^
||ads.twitter.com^
||ads-api.twitter.com^
||static.ads-twitter.com^
||analytics.twitter.com^
||analytics.tiktok.com^
||ads-sg.tiktok.com^
||ads.tiktok.com^
||ads.reddit.com^
||events.redditmedia.com^
||ads.pinterest.com^
||log.pinterest.com^
||ads.yahoo.com^
||adtech.yahooinc.com^
||bat.bing.com^
||ads.linkedin.com^
||px.ads.linkedin.com^
||clarity.ms^
||taboola.com^
||cdn.taboola.com^
||trc.taboola.com^
||outbrain.com^
||widgets.outbrain.com^
||amazon-adsystem.com^
||aax.amazon-adsystem.com^
||c.amazon-adsystem.com^
||adnxs.com^
||ib.adnxs.com^
||criteo.com^
||criteo.net^
||static.criteo.net^
||popads.net^
||propellerads.com^
||scorecardresearch.com^
||sb.scorecardresearch.com^
||quantserve.com^
||hotjar.com^
||static.hotjar.com^
||mixpanel.com^
||api-js.mixpanel.com^
||segment.io^
||segment.com^
||cdn.segment.com^
||sentry.io^
||browser.sentry-cdn.com^
||pubmatic.com^
||ads.pubmatic.com^
||rubiconproject.com^
||fastlane.rubiconproject.com^
||openx.net^
||casalemedia.com^
||adroll.com^
||media.net^
||mgid.com^
||revcontent.com^
||adform.net^
||track.adform.net^
||moatads.com^
||doubleverify.com^
||adsafeprotected.com^
||smartadserver.com^
||teads.tv^
||exoclick.com^
||adsterra.com^
||a-ads.com^
||ezoic.net^
||mediavine.com^
||adthrive.com^
||yieldmo.com^
||indexww.com^
||sovrn.com^
||gumgum.com^
||chartbeat.com^
||newrelic.com^
||js-agent.newrelic.com^
||amplitude.com^
||api.amplitude.com^
||fullstory.com^
||demdex.net^
||omtrdc.net^
||krxd.net^
||bluekai.com^
||rlcdn.com^
||tapad.com^
||ads.*^
||adserver.*^
||adservice.*^
/pagead/*
/doubleclick/*
##.ad-banner
##.ad-container
##.ad-slot
##.ad-wrapper
##.sponsored-content
##[id^="google_ads_iframe"]
##ins.adsbygoogle
##.adsbygoogle
##[data-ad-slot]
##iframe[src*="doubleclick.net"]
##iframe[src*="googlesyndication.com"]
"#;

const GENERIC_HIDE_SELECTORS: &[&str] = &[
    ".ad-banner",
    ".ad-container",
    ".ad-slot",
    ".ad-wrapper",
    ".sponsored-content",
    "[id^=\"google_ads_iframe\"]",
    "ins.adsbygoogle",
    ".adsbygoogle",
    "[data-ad-slot]",
    "iframe[src*=\"doubleclick.net\"]",
    "iframe[src*=\"googlesyndication.com\"]",
];

pub struct AdblockEngine {
    engine: Engine,
    global_enabled: bool,
    whitelisted_domains: HashSet<String>,
    filters_dir: PathBuf,
    rule_count: usize,
}

impl AdblockEngine {
    pub fn new(
        filters_dir: PathBuf,
        global_enabled: bool,
        whitelisted_domains: HashSet<String>,
    ) -> Self {
        let (engine, rule_count) = Self::build_engine(&filters_dir);
        Self {
            engine,
            global_enabled,
            whitelisted_domains: whitelisted_domains
                .into_iter()
                .map(|d| Self::normalize_domain(&d))
                .collect(),
            filters_dir,
            rule_count,
        }
    }

    pub fn rule_count(&self) -> usize {
        self.rule_count
    }

    fn count_active_rules(list_text: &str) -> usize {
        list_text
            .lines()
            .filter(|line| {
                let t = line.trim();
                !t.is_empty() && !t.starts_with('!') && !t.starts_with('[')
            })
            .count()
    }

    fn normalize_domain(domain: &str) -> String {
        domain
            .trim()
            .to_ascii_lowercase()
            .trim_start_matches("www.")
            .to_string()
    }

    pub fn extract_domain(url_str: &str) -> Option<String> {
        let parsed = Url::parse(url_str).ok()?;
        let host = parsed.host_str()?;
        Some(Self::normalize_domain(host))
    }

    pub fn root_domain(url_str: &str) -> Option<String> {
        let parsed = Url::parse(url_str).ok()?;
        let host = parsed.host_str()?.trim().trim_end_matches('.').to_ascii_lowercase();
        if host.is_empty() {
            return None;
        }
        // Keep IP literals and localhost intact
        if host == "localhost"
            || host.contains(':')
            || host.bytes().all(|b| b.is_ascii_digit() || b == b'.')
        {
            return Some(host);
        }
        let parts: Vec<&str> = host.split('.').filter(|s| !s.is_empty()).collect();
        if parts.len() <= 2 {
            return Some(parts.join("."));
        }
        let last_two = format!("{}.{}", parts[parts.len() - 2], parts[parts.len() - 1]);
        const TWO_PART_SUFFIXES: &[&str] = &[
            "co.uk", "org.uk", "ac.uk", "com.au", "net.au", "org.au", "co.jp", "ne.jp", "or.jp",
            "com.br", "com.cn", "com.mx", "co.in", "co.kr", "co.nz", "co.za", "com.tr", "com.tw",
            "com.hk", "com.sg", "com.ar", "com.co", "com.es", "com.ua", "com.vn", "com.my",
            "com.ph", "com.pk", "com.pl", "com.sa", "com.eg", "com.ng",
        ];
        if parts.len() >= 3 && TWO_PART_SUFFIXES.contains(&last_two.as_str()) {
            Some(format!("{}.{}", parts[parts.len() - 3], last_two))
        } else {
            Some(last_two)
        }
    }

    pub fn is_first_party(url: &str, source_url: &str) -> bool {
        matches!(
            (Self::root_domain(url), Self::root_domain(source_url)),
            (Some(req_root), Some(src_root)) if req_root == src_root
        )
    }

    pub fn is_explicit_ad_url(url: &str) -> bool {
        let lower = url.to_ascii_lowercase();
        if let Ok(parsed) = Url::parse(&lower) {
            let host = parsed.host_str().unwrap_or("");
            let path = parsed.path();
            let query = parsed.query().unwrap_or("");

            // First-party YouTube ad telemetry, ad breaks, and ad-flagged video playback
            if host == "youtube.com" || host.ends_with(".youtube.com") {
                if path.starts_with("/api/stats/ads")
                    || path.starts_with("/pagead/")
                    || path.starts_with("/ptracking")
                    || path.starts_with("/get_midroll_info")
                    || path.starts_with("/youtubei/v1/player/ad_break")
                    || host.starts_with("ads.")
                {
                    return true;
                }
            }
            if (host == "googlevideo.com" || host.ends_with(".googlevideo.com"))
                && (query.contains("ctier=l")
                    || query.contains("oad=")
                    || query.contains("adformat="))
            {
                return true;
            }
            if host.starts_with("ads.")
                || host.starts_with("adserver.")
                || host.starts_with("adservice.google.")
            {
                return true;
            }
            if path.contains("/pagead/") || path.contains("/doubleclick/") {
                return true;
            }
        }
        false
    }

    fn build_engine(filters_dir: &PathBuf) -> (Engine, usize) {
        let mut filter_set = FilterSet::new(false);
        let mut total_rules = Self::count_active_rules(DEFAULT_CORE_RULES);
        filter_set.add_filter_list(DEFAULT_CORE_RULES.to_string(), ParseOptions::default());

        if let Ok(entries) = fs::read_dir(filters_dir) {
            for entry in entries.flatten() {
                let path = entry.path();
                if path.extension().and_then(|s| s.to_str()) == Some("txt") {
                    if let Ok(contents) = fs::read_to_string(&path) {
                        total_rules += Self::count_active_rules(&contents);
                        filter_set.add_filter_list(contents, ParseOptions::default());
                    }
                }
            }
        }

        eprintln!("[kova-adblock] Loaded {total_rules} filter rules");
        (Engine::new_with_filter_set(filter_set), total_rules)
    }

    pub fn is_global_enabled(&self) -> bool {
        self.global_enabled
    }

    pub fn is_domain_enabled(&self, domain: &str) -> bool {
        if !self.global_enabled {
            return false;
        }
        let normalized = Self::normalize_domain(domain);
        !self.whitelisted_domains.contains(&normalized)
    }

    pub fn is_url_enabled(&self, url: &str) -> bool {
        if !self.global_enabled {
            return false;
        }
        if let Some(domain) = Self::extract_domain(url) {
            if self.whitelisted_domains.contains(&domain) {
                return false;
            }
        }
        if let Some(root) = Self::root_domain(url) {
            if self.whitelisted_domains.contains(&root) {
                return false;
            }
        }
        true
    }

    pub fn whitelisted_domains_list(&self) -> Vec<String> {
        let mut list: Vec<String> = self.whitelisted_domains.iter().cloned().collect();
        list.sort();
        list
    }

    pub fn toggle_global(&mut self) -> bool {
        self.global_enabled = !self.global_enabled;
        self.global_enabled
    }

    pub fn toggle_domain(&mut self, domain: &str) -> bool {
        let normalized = Self::normalize_domain(domain);
        if self.whitelisted_domains.contains(&normalized) {
            self.whitelisted_domains.remove(&normalized);
        } else {
            self.whitelisted_domains.insert(normalized.clone());
        }
        self.is_domain_enabled(&normalized)
    }

    pub fn should_block(&self, url: &str, source_url: &str, request_type: &str) -> bool {
        if !self.global_enabled {
            return false;
        }

        let effective_source = if source_url.starts_with("http://") || source_url.starts_with("https://") {
            if source_url.to_ascii_lowercase().contains("chromewebdata") {
                return false;
            }
            source_url
        } else {
            "https://example.invalid/"
        };

        if let Some(source_domain) = Self::extract_domain(effective_source) {
            if self.whitelisted_domains.contains(&source_domain) {
                return false;
            }
        }
        if let Some(source_root) = Self::root_domain(effective_source) {
            if self.whitelisted_domains.contains(&source_root) {
                return false;
            }
        }

        // Always block explicit ad/telemetry endpoints even when served under first-party root
        if Self::is_explicit_ad_url(url) {
            return true;
        }

        // Protect genuine first-party site scripts/styles/assets from over-blocking
        if Self::is_first_party(url, effective_source) {
            return false;
        }

        let Ok(request) = Request::new(url, effective_source, request_type, "get") else {
            return false;
        };
        let result = self.engine.check_network_request(&request);
        result.should_block()
    }

    pub fn get_cosmetic_css(&self, url: &str) -> String {
        if !self.is_url_enabled(url) {
            return String::new();
        }

        let resources = self.engine.url_cosmetic_resources(url);
        let mut selectors: Vec<String> = resources.hide_selectors.into_iter().collect();
        if !resources.generichide {
            for sel in GENERIC_HIDE_SELECTORS {
                let s = (*sel).to_string();
                if !selectors.contains(&s) {
                    selectors.push(s);
                }
            }
        }

        if selectors.is_empty() {
            String::new()
        } else {
            format!("{} {{ display: none !important; }}", selectors.join(", "))
        }
    }

    pub fn get_cosmetic_injection_js(&self, url: &str) -> Option<String> {
        let css = self.get_cosmetic_css(url);
        if css.is_empty() {
            return None;
        }
        let css_json = serde_json::to_string(&css).ok()?;
        Some(format!(
            r#"(() => {{
  try {{
    if (window.__sequoiaAdblockEnabled === false) return;
    const css = {css_json};
    let style = document.getElementById('sequoia-cosmetic-adblock');
    if (!style) {{
      style = document.createElement('style');
      style.id = 'sequoia-cosmetic-adblock';
      (document.head || document.documentElement).appendChild(style);
    }}
    if (style.textContent !== css) {{
      style.textContent = css;
    }}
  }} catch (_) {{}}
}})();"#
        ))
    }

    pub fn get_cosmetic_update_js(&self, url: &str) -> String {
        let enabled = self.is_url_enabled(url);
        if !enabled {
            return r#"(() => {
  try {
    window.__sequoiaAdblockEnabled = false;
    document.getElementById('sequoia-cosmetic-adblock')?.remove();
    document.getElementById('sequoia-yt-adblock')?.remove();
  } catch (_) {}
})();"#
                .to_string();
        }
        let css_injection = self.get_cosmetic_injection_js(url).unwrap_or_default();
        format!(
            "(() => {{ try {{ window.__sequoiaAdblockEnabled = true; }} catch (_) {{}} }})();\n{css_injection}"
        )
    }

    pub fn reload_from_disk(&mut self) {
        let (engine, rule_count) = Self::build_engine(&self.filters_dir);
        self.engine = engine;
        self.rule_count = rule_count;
    }

    pub async fn download_filter_lists(filters_dir: PathBuf) -> Result<usize, String> {
        fs::create_dir_all(&filters_dir)
            .map_err(|e| format!("Failed to create filters directory: {e}"))?;

        let client = reqwest::Client::builder()
            .user_agent("Kova/1.0.1")
            .timeout(Duration::from_secs(20))
            .build()
            .map_err(|e| format!("Failed to build HTTP client: {e}"))?;

        let lists = [
            ("easylist.txt", "https://easylist.to/easylist/easylist.txt"),
            ("easyprivacy.txt", "https://easylist.to/easylist/easyprivacy.txt"),
        ];

        let mut total_lines = 0usize;
        for (filename, url) in lists {
            let resp = client
                .get(url)
                .send()
                .await
                .map_err(|e| format!("Failed to fetch {url}: {e}"))?;
            if !resp.status().is_success() {
                return Err(format!("Filter list server returned {} for {url}", resp.status()));
            }
            let text = resp
                .text()
                .await
                .map_err(|e| format!("Failed to read response for {url}: {e}"))?;
            total_lines += Self::count_active_rules(&text);
            let dest = filters_dir.join(filename);
            fs::write(&dest, text)
                .map_err(|e| format!("Failed to write {}: {e}", dest.display()))?;
        }

        Ok(total_lines)
    }
}

#[cfg(test)]
mod tests {
    use super::AdblockEngine;
    use std::collections::HashSet;
    use std::path::PathBuf;

    fn test_engine() -> AdblockEngine {
        AdblockEngine::new(
            PathBuf::from("__nonexistent_test_filters__"),
            true,
            HashSet::new(),
        )
    }

    #[test]
    fn loads_non_empty_core_rules_offline() {
        let eng = test_engine();
        assert!(eng.rule_count() > 50);
    }

    #[test]
    fn blocks_third_party_ads_and_first_party_youtube_ads() {
        let eng = test_engine();
        assert!(eng.should_block(
            "https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js",
            "https://example.com/",
            "script"
        ));
        assert!(eng.should_block(
            "https://securepubads.g.doubleclick.net/tag/js/gpt.js",
            "https://news.ycombinator.com/",
            "script"
        ));
        assert!(eng.should_block(
            "https://www.google-analytics.com/analytics.js",
            "https://example.com/",
            "script"
        ));
        assert!(eng.should_block(
            "https://cdn.taboola.com/libtrc/impl.js",
            "https://example.com/",
            "script"
        ));
        // First-party YouTube ad endpoints must still be blocked
        assert!(eng.should_block(
            "https://www.youtube.com/api/stats/ads?ns=yt",
            "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
            "xmlhttprequest"
        ));
        assert!(eng.should_block(
            "https://www.youtube.com/pagead/interaction/?ai=123",
            "https://www.youtube.com/",
            "ping"
        ));
        // Core site content must NOT be blocked
        assert!(!eng.should_block(
            "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
            "https://www.youtube.com/",
            "xmlhttprequest"
        ));
        assert!(!eng.should_block(
            "https://github.com/assets/main.js",
            "https://github.com/Sukarexe/kova-browser",
            "script"
        ));
    }

    #[test]
    fn respects_domain_whitelist_and_global_toggle() {
        let mut eng = test_engine();
        assert!(!eng.toggle_domain("example.com"));
        assert!(!eng.should_block(
            "https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js",
            "https://www.example.com/article",
            "script"
        ));
        assert!(eng.toggle_domain("example.com"));
        assert!(eng.should_block(
            "https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js",
            "https://www.example.com/article",
            "script"
        ));
        assert!(!eng.toggle_global());
        assert!(!eng.should_block(
            "https://doubleclick.net/pixel",
            "https://example.org/",
            "image"
        ));
    }
}
