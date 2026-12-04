use std::collections::HashSet;
use std::fs;
use std::path::PathBuf;

use adblock::lists::ParseOptions;
use adblock::request::Request;
use adblock::{Engine, FilterSet};
use url::Url;

const DEFAULT_CORE_RULES: &str = r#"
! Kova Browser Built-in Core Ad & Tracker Rules
||doubleclick.net^
||googlesyndication.com^
||googleadservices.com^
||google-analytics.com^
||googletagmanager.com^
||facebook.net/en_US/fbevents.js
||connect.facebook.net^
||ads.twitter.com^
||analytics.tiktok.com^
||amazon-adsystem.com^
||adnxs.com^
||taboola.com^
||outbrain.com^
||criteo.com^
||scorecardresearch.com^
||quantserve.com^
||hotjar.com^
||mixpanel.com^
||segment.io^
||sentry.io^
||adservice.google.com^
||pagead2.googlesyndication.com^
##.ad-banner
##.ad-container
##.sponsored-content
##[id^="google_ads_iframe"]
##ins.adsbygoogle
"#;

const GENERIC_HIDE_SELECTORS: &[&str] = &[
    ".ad-banner",
    ".ad-container",
    ".sponsored-content",
    "[id^=\"google_ads_iframe\"]",
    "ins.adsbygoogle",
];

pub struct AdblockEngine {
    engine: Engine,
    global_enabled: bool,
    whitelisted_domains: HashSet<String>,
    filters_dir: PathBuf,
}

impl AdblockEngine {
    pub fn new(
        filters_dir: PathBuf,
        global_enabled: bool,
        whitelisted_domains: HashSet<String>,
    ) -> Self {
        let engine = Self::build_engine(&filters_dir);
        Self {
            engine,
            global_enabled,
            whitelisted_domains: whitelisted_domains
                .into_iter()
                .map(|d| Self::normalize_domain(&d))
                .collect(),
            filters_dir,
        }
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

    fn build_engine(filters_dir: &PathBuf) -> Engine {
        let mut filter_set = FilterSet::new(false);
        filter_set.add_filter_list(DEFAULT_CORE_RULES.to_string(), ParseOptions::default());

        if let Ok(entries) = fs::read_dir(filters_dir) {
            for entry in entries.flatten() {
                let path = entry.path();
                if path.extension().and_then(|s| s.to_str()) == Some("txt") {
                    if let Ok(contents) = fs::read_to_string(&path) {
                        filter_set.add_filter_list(contents, ParseOptions::default());
                    }
                }
            }
        }

        Engine::new_with_filter_set(filter_set)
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
        if !(source_url.starts_with("http://") || source_url.starts_with("https://"))
            || source_url.to_ascii_lowercase().contains("chromewebdata")
        {
            return false;
        }
        if Self::is_first_party(url, source_url) {
            return false;
        }
        if let Some(source_domain) = Self::extract_domain(source_url) {
            if self.whitelisted_domains.contains(&source_domain) {
                return false;
            }
        }
        if let Some(source_root) = Self::root_domain(source_url) {
            if self.whitelisted_domains.contains(&source_root) {
                return false;
            }
        }
        let Ok(request) = Request::new(url, source_url, request_type, "get") else {
            return false;
        };
        let result = self.engine.check_network_request(&request);
        result.should_block()
    }

    pub fn get_cosmetic_css(&self, url: &str) -> String {
        if !self.global_enabled {
            return String::new();
        }
        if let Some(domain) = Self::extract_domain(url) {
            if self.whitelisted_domains.contains(&domain) {
                return String::new();
            }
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
        self.engine = Self::build_engine(&self.filters_dir);
    }

    pub async fn download_filter_lists(filters_dir: PathBuf) -> Result<usize, String> {
        fs::create_dir_all(&filters_dir)
            .map_err(|e| format!("Failed to create filters directory: {e}"))?;

        let client = reqwest::Client::builder()
            .user_agent("Kova/3.0")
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
            total_lines += text.lines().count();
            let dest = filters_dir.join(filename);
            fs::write(&dest, text)
                .map_err(|e| format!("Failed to write {}: {e}", dest.display()))?;
        }

        Ok(total_lines)
    }
}
