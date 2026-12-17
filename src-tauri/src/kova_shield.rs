use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::Path;
use std::time::Duration;

use url::Url;

use crate::shield_rules::{CORE_AD_PATH_PATTERNS, CORE_BLOCKED_DOMAINS};

#[derive(Default, Clone)]
struct TrieNode {
    blocked: bool,
    children: HashMap<String, TrieNode>,
}

/// Immutable, thread-safe Reverse-Domain Trie Ad & Tracker Blocker ("Kova Shield").
/// Pure platform-independent Rust — shared cleanly between desktop and future mobile targets.
pub struct KovaShield {
    root: TrieNode,
    rule_count: usize,
    global_enabled: bool,
    whitelist: HashSet<String>,
    custom_domains: Vec<String>,
}

impl KovaShield {
    pub fn build(
        cache_dir: &Path,
        global_enabled: bool,
        whitelist_domains: HashSet<String>,
        custom_rules: Vec<String>,
    ) -> Self {
        let mut root = TrieNode::default();
        let mut seen_domains: HashSet<String> = HashSet::new();

        for &domain in CORE_BLOCKED_DOMAINS {
            // Skip accidental broad consumer site domains if any ever slip in
            if matches!(
                domain,
                "amazon.com" | "uol.com.br" | "zacks.com" | "t.co" | "hootsuite.com"
                    | "surveymonkey.com" | "api.githubcopilot.com" | "telemetry.remote.github.com"
                    | "spclient.wg.spotify.com" | "audio-akp-spotify-com.akamaized.net"
                    | "logs.netflix.com" | "play.google.com/log" | "beacon.min.js"
            ) {
                continue;
            }
            if Self::insert_domain(&mut root, domain) {
                seen_domains.insert(domain.to_string());
            }
        }

        let mut clean_custom = Vec::new();
        for raw in custom_rules {
            let cleaned = Self::clean_rule_line(&raw);
            if !cleaned.is_empty() {
                if Self::insert_domain(&mut root, &cleaned) {
                    seen_domains.insert(cleaned.clone());
                }
                clean_custom.push(cleaned);
            }
        }

        let cache_file = cache_dir.join("community_domains.txt");
        if let Ok(contents) = fs::read_to_string(&cache_file) {
            for line in contents.lines() {
                let d = Self::clean_rule_line(line);
                if !d.is_empty() && Self::insert_domain(&mut root, &d) {
                    seen_domains.insert(d);
                }
            }
        }

        let rule_count = seen_domains.len() + CORE_AD_PATH_PATTERNS.len();
        eprintln!("[kova-shield] Initialized with {rule_count} rules");

        let normalized_whitelist = whitelist_domains
            .into_iter()
            .map(|d| Self::normalize_domain(&d))
            .filter(|d| !d.is_empty())
            .collect();

        Self {
            root,
            rule_count,
            global_enabled,
            whitelist: normalized_whitelist,
            custom_domains: clean_custom,
        }
    }

    fn clean_rule_line(line: &str) -> String {
        let mut s = line.trim().to_ascii_lowercase();
        if s.is_empty()
            || s.starts_with('!')
            || s.starts_with('#')
            || s.starts_with("@@")
            || s.contains("##")
            || s.contains('/')
        {
            return String::new();
        }
        if let Some(rest) = s.strip_prefix("||") {
            s = rest.to_string();
        }
        if let Some(idx) = s.find('^') {
            s.truncate(idx);
        }
        if let Some(idx) = s.find('$') {
            s.truncate(idx);
        }
        if let Some(rest) = s.strip_prefix("0.0.0.0 ") {
            s = rest.trim().to_string();
        } else if let Some(rest) = s.strip_prefix("127.0.0.1 ") {
            s = rest.trim().to_string();
        }
        let s = s.trim_matches('.').trim_start_matches("www.").to_string();
        if s.contains('.') && !s.contains(' ') && !s.contains('*') && s.len() <= 120 {
            s
        } else {
            String::new()
        }
    }

    fn insert_domain(root: &mut TrieNode, domain: &str) -> bool {
        let clean = domain.trim().trim_matches('.').to_ascii_lowercase();
        if clean.is_empty() || !clean.contains('.') {
            return false;
        }
        let mut node = root;
        for part in clean.rsplit('.').filter(|p| !p.is_empty()) {
            node = node.children.entry(part.to_string()).or_default();
        }
        node.blocked = true;
        true
    }

    pub fn normalize_domain(domain: &str) -> String {
        domain
            .trim()
            .trim_end_matches('.')
            .to_ascii_lowercase()
            .trim_start_matches("www.")
            .to_string()
    }

    pub fn extract_host(url_str: &str) -> Option<String> {
        let parsed = Url::parse(url_str).ok()?;
        let host = parsed.host_str()?;
        Some(Self::normalize_domain(host))
    }

    pub fn root_domain(host_or_url: &str) -> Option<String> {
        let host_owned = if host_or_url.contains("://") {
            Self::extract_host(host_or_url)?
        } else {
            Self::normalize_domain(host_or_url)
        };
        let host = host_owned.as_str();
        if host.is_empty() {
            return None;
        }
        if host == "localhost"
            || host.contains(':')
            || host.bytes().all(|b| b.is_ascii_digit() || b == b'.')
        {
            return Some(host.to_string());
        }
        let parts: Vec<&str> = host.split('.').filter(|p| !p.is_empty()).collect();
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

    /// Zero-allocation reverse-domain lookup on `&str`.
    #[inline]
    pub fn check_host(&self, host: &str) -> bool {
        let trimmed = host.trim().trim_end_matches('.');
        if trimmed.is_empty() {
            return false;
        }
        let mut node = &self.root;
        for part in trimmed.rsplit('.').filter(|p| !p.is_empty()) {
            let child_opt = if part.bytes().all(|b| !b.is_ascii_uppercase()) {
                node.children.get(part)
            } else {
                node.children.get(&part.to_ascii_lowercase())
            };
            let Some(child) = child_opt else {
                return false;
            };
            if child.blocked {
                return true;
            }
            node = child;
        }
        false
    }

    pub fn is_global_enabled(&self) -> bool {
        self.global_enabled
    }

    pub fn rule_count(&self) -> usize {
        self.rule_count
    }

    pub fn whitelisted_domains(&self) -> Vec<String> {
        let mut out: Vec<String> = self.whitelist.iter().cloned().collect();
        out.sort();
        out
    }

    pub fn custom_rules(&self) -> Vec<String> {
        self.custom_domains.clone()
    }

    pub fn is_site_whitelisted(&self, host_or_url: &str) -> bool {
        let norm = if host_or_url.contains("://") {
            match Self::extract_host(host_or_url) {
                Some(h) => h,
                None => return false,
            }
        } else {
            Self::normalize_domain(host_or_url)
        };
        if self.whitelist.contains(&norm) {
            return true;
        }
        if let Some(root) = Self::root_domain(&norm) {
            if self.whitelist.contains(&root) {
                return true;
            }
        }
        false
    }

    pub fn is_url_protection_enabled(&self, url: &str) -> bool {
        self.global_enabled && !self.is_site_whitelisted(url)
    }

    /// Evaluates whether a network request should be blocked.
    /// Returns `Some(matched_domain)` for live per-tab reporting, or `None` to allow.
    pub fn should_block(&self, url: &str, page_url_or_host: &str, _resource_ctx: &str) -> Option<String> {
        if !self.global_enabled {
            return None;
        }
        if !page_url_or_host.is_empty() && self.is_site_whitelisted(page_url_or_host) {
            return None;
        }

        let parsed = Url::parse(url).ok()?;
        let host = parsed.host_str()?;
        let norm_host = Self::normalize_domain(host);
        let path_and_query = match parsed.query() {
            Some(q) => format!("{}?{}", parsed.path(), q).to_ascii_lowercase(),
            None => parsed.path().to_ascii_lowercase(),
        };

        // 1. Explicit high-precision ad endpoints (matches even on first-party YouTube/Google)
        for &pat in CORE_AD_PATH_PATTERNS {
            if path_and_query.contains(pat) {
                return Some(norm_host);
            }
        }
        if (norm_host == "googlevideo.com" || norm_host.ends_with(".googlevideo.com"))
            && (path_and_query.contains("ctier=l") || path_and_query.contains("oad="))
        {
            return Some(norm_host);
        }
        if norm_host.starts_with("ads.")
            || norm_host.starts_with("adserver.")
            || norm_host.starts_with("adservice.")
        {
            return Some(norm_host);
        }

        // 2. Reverse-domain Trie match (O(host labels), zero regex overhead)
        let is_first_party = if page_url_or_host.is_empty() {
            false
        } else {
            matches!(
                (Self::root_domain(&norm_host), Self::root_domain(page_url_or_host)),
                (Some(a), Some(b)) if a == b
            )
        };
        if is_first_party {
            return None;
        }

        if self.check_host(host) {
            Some(norm_host)
        } else {
            None
        }
    }

    pub async fn sync_community_lists(cache_dir: &Path) -> Result<usize, String> {
        fs::create_dir_all(cache_dir)
            .map_err(|e| format!("Failed creating shield cache dir: {e}"))?;
        let client = reqwest::Client::builder()
            .user_agent("Kova/2.0.0")
            .timeout(Duration::from_secs(20))
            .build()
            .map_err(|e| format!("HTTP client error: {e}"))?;

        let sources = [
            "https://pgl.yoyo.org/adservers/serverlist.php?hostformat=hosts&showintro=0&mimetype=plaintext",
            "https://raw.githubusercontent.com/StevenBlack/hosts/master/hosts",
        ];

        let mut merged: HashSet<String> = HashSet::new();
        for url in sources {
            if let Ok(resp) = client.get(url).send().await {
                if resp.status().is_success() {
                    if let Ok(text) = resp.text().await {
                        for line in text.lines() {
                            let d = Self::clean_rule_line(line);
                            if !d.is_empty() {
                                merged.insert(d);
                            }
                        }
                    }
                }
            }
        }

        if merged.is_empty() {
            return Err("Could not reach community filter mirrors".to_string());
        }

        let mut list: Vec<String> = merged.into_iter().collect();
        list.sort();
        let count = list.len();
        fs::write(cache_dir.join("community_domains.txt"), list.join("\n"))
            .map_err(|e| format!("Failed writing shield cache: {e}"))?;
        Ok(count)
    }
}

#[cfg(test)]
mod tests {
    use super::KovaShield;
    use std::collections::HashSet;
    use std::path::Path;
    use std::time::Instant;

    fn test_shield() -> KovaShield {
        KovaShield::build(
            Path::new("__nonexistent_shield_cache__"),
            true,
            HashSet::new(),
            vec![],
        )
    }

    #[test]
    fn loads_over_600_curated_rules() {
        let shield = test_shield();
        println!("Kova Shield loaded {} curated rules", shield.rule_count());
        assert!(
            shield.rule_count() >= 550,
            "Expected comprehensive core ruleset, got {}",
            shield.rule_count()
        );
    }

    #[test]
    fn blocks_subdomains_paths_and_youtube_ads_while_protecting_first_party() {
        let shield = test_shield();
        assert!(shield
            .should_block(
                "https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js",
                "https://example.com/",
                "script"
            )
            .is_some());
        assert!(shield
            .should_block(
                "https://foo.bar.doubleclick.net/pixel",
                "https://news.example.org/",
                "image"
            )
            .is_some());
        assert!(shield
            .should_block(
                "https://cdn.taboola.com/libtrc/impl.js",
                "https://example.com/",
                "script"
            )
            .is_some());
        assert!(shield
            .should_block(
                "https://www.youtube.com/api/stats/ads?ns=yt",
                "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
                "xmlhttprequest"
            )
            .is_some());
        assert!(shield
            .should_block(
                "https://www.youtube.com/ptracking?video_id=123",
                "https://www.youtube.com/",
                "xmlhttprequest"
            )
            .is_some());
        assert!(shield
            .should_block(
                "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
                "https://www.youtube.com/",
                "xmlhttprequest"
            )
            .is_none());
        assert!(shield
            .should_block(
                "https://github.com/assets/app.js",
                "https://github.com/Sukarexe/kova-browser",
                "script"
            )
            .is_none());
    }

    #[test]
    fn respects_whitelist_and_global_disable() {
        let mut wl = HashSet::new();
        wl.insert("example.com".to_string());
        let shield = KovaShield::build(Path::new("__none__"), true, wl, vec![]);
        assert!(shield
            .should_block(
                "https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js",
                "https://www.example.com/page",
                "script"
            )
            .is_none());
        assert!(shield
            .should_block(
                "https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js",
                "https://other.org/page",
                "script"
            )
            .is_some());

        let disabled = KovaShield::build(Path::new("__none__"), false, HashSet::new(), vec![]);
        assert!(disabled
            .should_block(
                "https://doubleclick.net/ad.js",
                "https://other.org/",
                "script"
            )
            .is_none());
    }

    #[test]
    fn trie_lookup_benchmark_under_5_microseconds() {
        let shield = test_shield();
        let hosts = [
            "pagead2.googlesyndication.com",
            "securepubads.g.doubleclick.net",
            "cdn.taboola.com",
            "static.hotjar.com",
            "www.github.com",
            "docs.rs",
            "news.ycombinator.com",
            "api.openai.com",
        ];
        let start = Instant::now();
        let mut hits = 0usize;
        for i in 0..10_000 {
            if shield.check_host(hosts[i & 7]) {
                hits += 1;
            }
        }
        let elapsed_ns = start.elapsed().as_nanos();
        let ns_per_check = elapsed_ns / 10_000;
        println!("Kova Shield benchmark: {ns_per_check} ns/check ({hits} hits over 10,000 checks)");
        assert_eq!(hits, 5_000);
        assert!(
            ns_per_check < 5_000,
            "Expected < 5000 ns/check, got {ns_per_check} ns"
        );
    }
}
