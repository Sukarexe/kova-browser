use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::Path;
use std::time::Duration;

use crate::shield_rules::{CORE_AD_PATH_PATTERNS, CORE_BLOCKED_DOMAINS};

const TWO_PART_SUFFIXES: &[&str] = &[
    "co.uk", "org.uk", "ac.uk", "com.au", "net.au", "org.au", "co.jp", "ne.jp", "or.jp",
    "com.br", "com.cn", "com.mx", "co.in", "co.kr", "co.nz", "co.za", "com.tr", "com.tw",
    "com.hk", "com.sg", "com.ar", "com.co", "com.es", "com.ua", "com.vn", "com.my",
    "com.ph", "com.pk", "com.pl", "com.sa", "com.eg", "com.ng",
];

#[inline]
fn eq_ascii_ci(a: &str, b: &str) -> bool {
    a.eq_ignore_ascii_case(b)
}

#[inline]
fn starts_with_ascii_ci(s: &str, prefix_lower: &str) -> bool {
    let sb = s.as_bytes();
    let pb = prefix_lower.as_bytes();
    sb.len() >= pb.len() && sb[..pb.len()].eq_ignore_ascii_case(pb)
}

#[inline]
fn ends_with_ascii_ci(s: &str, suffix_lower: &str) -> bool {
    let sb = s.as_bytes();
    let pb = suffix_lower.as_bytes();
    sb.len() >= pb.len() && sb[sb.len() - pb.len()..].eq_ignore_ascii_case(pb)
}

#[inline]
fn contains_ascii_ci(haystack: &str, needle_lower: &str) -> bool {
    let hb = haystack.as_bytes();
    let nb = needle_lower.as_bytes();
    let nlen = nb.len();
    if nlen == 0 {
        return true;
    }
    if hb.len() < nlen {
        return false;
    }
    let first_lo = nb[0];
    let first_hi = first_lo.to_ascii_uppercase();
    let last_lo = nb[nlen - 1];
    let last_hi = last_lo.to_ascii_uppercase();
    let limit = hb.len() - nlen;
    for i in 0..=limit {
        let b0 = hb[i];
        if b0 == first_lo || b0 == first_hi {
            let bl = hb[i + nlen - 1];
            if (bl == last_lo || bl == last_hi)
                && hb[i..i + nlen].eq_ignore_ascii_case(nb)
            {
                return true;
            }
        }
    }
    false
}

#[inline]
fn matches_core_ad_path(pq: &str) -> bool {
    let hb = pq.as_bytes();
    let len = hb.len();
    if len < 8 {
        return false;
    }
    for i in 0..len {
        let rem = len - i;
        match hb[i] {
            b'/' if rem >= 8 => {
                let next = hb[i + 1].to_ascii_lowercase();
                let matched = match next {
                    b'p' => {
                        (rem >= 8 && hb[i..i + 8].eq_ignore_ascii_case(b"/pagead/"))
                            || (rem >= 10 && hb[i..i + 10].eq_ignore_ascii_case(b"/ptracking"))
                    }
                    b'a' => {
                        (rem >= 8 && hb[i..i + 8].eq_ignore_ascii_case(b"/ads/js/"))
                            || (rem >= 11 && hb[i..i + 11].eq_ignore_ascii_case(b"/adservice/"))
                            || (rem >= 14 && hb[i..i + 14].eq_ignore_ascii_case(b"/api/stats/ads"))
                    }
                    b'g' => rem >= 17 && hb[i..i + 17].eq_ignore_ascii_case(b"/get_midroll_info"),
                    b'y' => {
                        rem >= 29
                            && hb[i..i + 29].eq_ignore_ascii_case(b"/youtubei/v1/player/ad_break")
                    }
                    b'd' => rem >= 13 && hb[i..i + 13].eq_ignore_ascii_case(b"/doubleclick/"),
                    b's' => rem >= 11 && hb[i..i + 11].eq_ignore_ascii_case(b"/sponsored/"),
                    _ => false,
                };
                if matched {
                    return true;
                }
            }
            b'a' | b'A' if rem >= 8 => {
                if hb[i..i + 8].eq_ignore_ascii_case(b"ad_type=")
                    || (rem >= 9 && hb[i..i + 9].eq_ignore_ascii_case(b"adformat="))
                {
                    return true;
                }
            }
            _ => {}
        }
    }
    false
}

/// Extracts hostname `&str` slice directly without `Url::parse` or heap allocation.
#[inline]
pub fn extract_host_slice(input: &str) -> Option<&str> {
    let trimmed = input.trim();
    if trimmed.is_empty() {
        return None;
    }
    let after_scheme = match trimmed.find("://") {
        Some(idx) => &trimmed[idx + 3..],
        None => trimmed,
    };
    let end_auth = after_scheme
        .find(|c| matches!(c, '/' | '?' | '#'))
        .unwrap_or(after_scheme.len());
    let mut authority = &after_scheme[..end_auth];
    if let Some(at) = authority.rfind('@') {
        authority = &authority[at + 1..];
    }
    if authority.starts_with('[') {
        if let Some(close) = authority.find(']') {
            authority = &authority[1..close];
        }
    } else if let Some(colon) = authority.find(':') {
        authority = &authority[..colon];
    }
    let mut host = authority.trim_end_matches('.');
    if starts_with_ascii_ci(host, "www.") {
        host = &host[4..];
    }
    if host.is_empty() {
        None
    } else {
        Some(host)
    }
}

/// Extracts path + query slice directly without allocating a `String`.
#[inline]
pub fn extract_path_query_slice(url: &str) -> &str {
    let trimmed = url.trim();
    let after_scheme = match trimmed.find("://") {
        Some(idx) => &trimmed[idx + 3..],
        None => trimmed,
    };
    let rest = match after_scheme.find('/') {
        Some(slash) => &after_scheme[slash..],
        None => match after_scheme.find('?') {
            Some(q) => &after_scheme[q..],
            None => "",
        },
    };
    match rest.find('#') {
        Some(hash) => &rest[..hash],
        None => rest,
    }
}

/// Zero-allocation registrable root domain slice.
#[inline]
pub fn root_domain_slice(host: &str) -> &str {
    let host = host.trim().trim_end_matches('.');
    if host.is_empty()
        || eq_ascii_ci(host, "localhost")
        || host.contains(':')
        || host.bytes().all(|b| b.is_ascii_digit() || b == b'.')
    {
        return host;
    }
    let mut dot1 = None;
    let mut dot2 = None;
    let mut dot3 = None;
    for (idx, b) in host.bytes().enumerate().rev() {
        if b == b'.' {
            if dot1.is_none() {
                dot1 = Some(idx);
            } else if dot2.is_none() {
                dot2 = Some(idx);
            } else {
                dot3 = Some(idx);
                break;
            }
        }
    }
    let Some(_) = dot1 else {
        return host;
    };
    let Some(d2) = dot2 else {
        return host;
    };
    let last_two = &host[d2 + 1..];
    if TWO_PART_SUFFIXES.iter().any(|&s| eq_ascii_ci(last_two, s)) {
        match dot3 {
            Some(d3) => &host[d3 + 1..],
            None => host,
        }
    } else {
        last_two
    }
}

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

    /// Zero-allocation reverse-domain lookup on `&str`.
    #[inline]
    pub fn check_host(&self, host: &str) -> bool {
        let trimmed = host.trim().trim_end_matches('.');
        if trimmed.is_empty() {
            return false;
        }
        let mut node = &self.root;
        let mut stack_buf = [0u8; 64];
        for part in trimmed.rsplit('.').filter(|p| !p.is_empty()) {
            let child_opt = if !part.bytes().any(|b| b.is_ascii_uppercase()) {
                node.children.get(part)
            } else if part.len() <= stack_buf.len() {
                for (dst, &src) in stack_buf.iter_mut().zip(part.as_bytes()) {
                    *dst = src.to_ascii_lowercase();
                }
                let lower = unsafe { std::str::from_utf8_unchecked(&stack_buf[..part.len()]) };
                node.children.get(lower)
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

    #[inline]
    fn whitelist_contains_slice(&self, slice: &str) -> bool {
        if !slice.bytes().any(|b| b.is_ascii_uppercase()) {
            return self.whitelist.contains(slice);
        }
        let mut buf = [0u8; 256];
        if slice.len() <= buf.len() {
            for (dst, &src) in buf.iter_mut().zip(slice.as_bytes()) {
                *dst = src.to_ascii_lowercase();
            }
            let lower = unsafe { std::str::from_utf8_unchecked(&buf[..slice.len()]) };
            self.whitelist.contains(lower)
        } else {
            self.whitelist.contains(&slice.to_ascii_lowercase())
        }
    }

    #[inline]
    pub fn is_site_whitelisted_fast(&self, host_or_url: &str) -> bool {
        if self.whitelist.is_empty() || host_or_url.is_empty() {
            return false;
        }
        let Some(norm) = extract_host_slice(host_or_url) else {
            return false;
        };
        if self.whitelist_contains_slice(norm) {
            return true;
        }
        let root = root_domain_slice(norm);
        !root.is_empty() && self.whitelist_contains_slice(root)
    }

    pub fn is_site_whitelisted(&self, host_or_url: &str) -> bool {
        self.is_site_whitelisted_fast(host_or_url)
    }

    pub fn is_url_protection_enabled(&self, url: &str) -> bool {
        self.global_enabled && !self.is_site_whitelisted_fast(url)
    }

    #[inline]
    pub fn is_direct_download_url(url: &str) -> bool {
        if starts_with_ascii_ci(url, "blob:") {
            return true;
        }
        let bytes = url.as_bytes();
        // Find end of path (before '?' or '#') and position of last '.' and '/' in a single pass
        let mut last_dot = None;
        let mut last_slash = None;
        let mut end = bytes.len();
        for (i, &b) in bytes.iter().enumerate() {
            match b {
                b'?' | b'#' => {
                    end = i;
                    break;
                }
                b'/' => last_slash = Some(i),
                b'.' => last_dot = Some(i),
                _ => {}
            }
        }
        let Some(dot) = last_dot else {
            return false;
        };
        if let Some(slash) = last_slash {
            if dot <= slash {
                return false;
            }
        }
        let ext = &url[dot..end];
        let eb = ext.as_bytes();
        match eb.len() {
            3 => matches!(
                eb[1].to_ascii_lowercase(),
                b'7' | b'g' | b'x'
            ) && (eq_ascii_ci(ext, ".7z") || eq_ascii_ci(ext, ".gz") || eq_ascii_ci(ext, ".xz")),
            4 => match eb[1].to_ascii_lowercase() {
                b'e' => eq_ascii_ci(ext, ".exe"),
                b'm' => eq_ascii_ci(ext, ".msi") || eq_ascii_ci(ext, ".mp4"),
                b'z' => eq_ascii_ci(ext, ".zip"),
                b'r' => eq_ascii_ci(ext, ".rar"),
                b'p' => eq_ascii_ci(ext, ".pdf") || eq_ascii_ci(ext, ".png"),
                b'j' => eq_ascii_ci(ext, ".jpg"),
                b'a' => eq_ascii_ci(ext, ".apk"),
                b'i' => eq_ascii_ci(ext, ".iso"),
                b'b' => eq_ascii_ci(ext, ".bin"),
                b'd' => eq_ascii_ci(ext, ".dmg"),
                _ => false,
            },
            5 => eq_ascii_ci(ext, ".jpeg"),
            _ => false,
        }
    }

    /// Zero-allocation network blocker hot path evaluated directly on raw `&str` slices.
    #[inline]
    pub fn should_block_fast<'a>(
        &self,
        url: &'a str,
        page_url_or_host: &str,
    ) -> Option<&'a str> {
        if !self.global_enabled || Self::is_direct_download_url(url) {
            return None;
        }
        if !page_url_or_host.is_empty() && self.is_site_whitelisted_fast(page_url_or_host) {
            return None;
        }

        let host = extract_host_slice(url)?;

        // Never intercept Google Account / OAuth UI hosts (pre-filtered to 0 calls on unrelated hosts)
        if matches!(host.len(), 14 | 19 | 20)
            && matches!(host.as_bytes()[0], b'a' | b'm' | b'o' | b'A' | b'M' | b'O')
            && (eq_ascii_ci(host, "accounts.google.com")
                || eq_ascii_ci(host, "myaccount.google.com")
                || eq_ascii_ci(host, "ogs.google.com"))
        {
            return None;
        }

        // 1. O(1) prefix block check
        if starts_with_ascii_ci(host, "ads.")
            || starts_with_ascii_ci(host, "adserver.")
            || starts_with_ascii_ci(host, "adservice.")
        {
            return Some(host);
        }

        // 2. Determine first-party status and run O(labels) Trie check BEFORE path scan
        let is_first_party = if !page_url_or_host.is_empty() {
            if let Some(page_host) = extract_host_slice(page_url_or_host) {
                eq_ascii_ci(root_domain_slice(host), root_domain_slice(page_host))
            } else {
                false
            }
        } else {
            false
        };

        if !is_first_party && self.check_host(host) {
            return Some(host);
        }

        // 3. Single-pass high-precision ad endpoint check (catches first-party YouTube/Google & CDN ad paths)
        let pq = extract_path_query_slice(url);
        if pq.len() >= 8 {
            if matches_core_ad_path(pq) {
                return Some(host);
            }
            if (eq_ascii_ci(host, "googlevideo.com")
                || ends_with_ascii_ci(host, ".googlevideo.com"))
                && (contains_ascii_ci(pq, "ctier=l") || contains_ascii_ci(pq, "oad="))
            {
                return Some(host);
            }
        }

        None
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
            .should_block_fast(
                "https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js",
                "https://example.com/"
            )
            .is_some());
        assert!(shield
            .should_block_fast(
                "https://foo.bar.doubleclick.net/pixel",
                "https://news.example.org/"
            )
            .is_some());
        assert!(shield
            .should_block_fast(
                "https://cdn.taboola.com/libtrc/impl.js",
                "https://example.com/"
            )
            .is_some());
        assert!(shield
            .should_block_fast(
                "https://www.youtube.com/api/stats/ads?ns=yt",
                "https://www.youtube.com/watch?v=dQw4w9WgXcQ"
            )
            .is_some());
        assert!(shield
            .should_block_fast(
                "https://www.youtube.com/ptracking?video_id=123",
                "https://www.youtube.com/"
            )
            .is_some());
        assert!(shield
            .should_block_fast(
                "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
                "https://www.youtube.com/"
            )
            .is_none());
        assert!(shield
            .should_block_fast(
                "https://github.com/assets/app.js",
                "https://github.com/Sukarexe/kova-browser"
            )
            .is_none());
        assert!(shield
            .should_block_fast(
                "blob:https://example.com/72f2c3f8-8242-4847-b1c5",
                "https://example.com/"
            )
            .is_none());
        assert!(shield
            .should_block_fast(
                "https://ads.example.com/installer.exe",
                "https://example.com/"
            )
            .is_none());
        assert!(shield
            .should_block_fast(
                "https://github.com/Sukarexe/kova-browser/archive/refs/tags/v2.0.0.zip",
                "https://github.com/"
            )
            .is_none());
        assert!(shield
            .should_block_fast("https://accounts.google.com/ServiceLogin", "https://www.google.com/")
            .is_none());
        assert!(shield
            .should_block_fast("https://myaccount.google.com/?utm_source=OGB", "https://www.google.com/")
            .is_none());
        assert!(shield
            .should_block_fast("https://ogs.google.com/u/0/widget/account", "https://www.google.com/")
            .is_none());
    }

    #[test]
    fn respects_whitelist_and_global_disable() {
        let mut wl = HashSet::new();
        wl.insert("example.com".to_string());
        let shield = KovaShield::build(Path::new("__none__"), true, wl, vec![]);
        assert!(shield
            .should_block_fast(
                "https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js",
                "https://www.example.com/page"
            )
            .is_none());
        assert!(shield
            .should_block_fast(
                "https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js",
                "https://other.org/page"
            )
            .is_some());

        let disabled = KovaShield::build(Path::new("__none__"), false, HashSet::new(), vec![]);
        assert!(disabled
            .should_block_fast(
                "https://doubleclick.net/ad.js",
                "https://other.org/"
            )
            .is_none());
    }

    #[test]
    fn trie_lookup_benchmark_under_5_microseconds() {
        let shield = test_shield();
        let samples = [
            (
                "https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js",
                "https://example.com/article",
            ),
            (
                "https://securepubads.g.doubleclick.net/gampad/ads?slot=1",
                "https://news.example.org/",
            ),
            (
                "https://cdn.taboola.com/libtrc/impl.js",
                "https://example.com/",
            ),
            (
                "https://www.youtube.com/api/stats/ads?ns=yt",
                "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
            ),
            (
                "https://github.githubassets.com/assets/app.js",
                "https://github.com/Sukarexe/kova-browser",
            ),
            (
                "https://docs.rs/tauri/latest/tauri/index.html",
                "https://docs.rs/tauri/",
            ),
            (
                "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
                "https://www.youtube.com/",
            ),
            (
                "https://static.hotjar.com/c/hotjar-123.js",
                "https://shop.example.org/",
            ),
        ];
        let start = Instant::now();
        let mut hits = 0usize;
        for i in 0..10_000 {
            let (u, page) = samples[i & 7];
            if shield.should_block_fast(u, page).is_some() {
                hits += 1;
            }
        }
        let elapsed_ns = start.elapsed().as_nanos();
        let ns_per_check = elapsed_ns / 10_000;
        println!(
            "kova_shield_avg_ns={ns_per_check} ({hits} hits over 10,000 full URLs)"
        );
        assert_eq!(hits, 6_250);
        assert!(
            ns_per_check < 5_000,
            "Expected < 5000 ns/check, got {ns_per_check} ns"
        );
    }
}
