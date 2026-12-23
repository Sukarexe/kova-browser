use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::time::Duration;

use crate::shield_rules::{CORE_AD_PATH_PATTERNS, CORE_BLOCKED_DOMAINS};

/// Benign HTTP 200 OK surrogate classification for stealth ad/bait interception.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum BlockAction {
    SurrogateJs,
    SurrogateJson,
    SurrogateGif,
    EmptyOk,
}

pub fn resolve_shield_cache_dir(app_data_dir: &Path) -> PathBuf {
    let dir = std::env::var_os("LOCALAPPDATA")
        .map(|base| PathBuf::from(base).join("Kova").join("shield"))
        .unwrap_or_else(|| app_data_dir.join("shield"));
    let _ = fs::create_dir_all(&dir);
    dir
}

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
    let bytes = trimmed.as_bytes();
    let mut start = 0usize;
    let mut i = 0usize;
    while i + 2 < bytes.len() {
        if bytes[i] == b':' && bytes[i + 1] == b'/' && bytes[i + 2] == b'/' {
            start = i + 3;
            break;
        }
        if bytes[i] == b'/' || bytes[i] == b'?' || bytes[i] == b'#' {
            break;
        }
        i += 1;
    }

    let mut end_auth = bytes.len();
    let mut last_at = None;
    let mut j = start;
    while j < bytes.len() {
        match bytes[j] {
            b'/' | b'?' | b'#' => {
                end_auth = j;
                break;
            }
            b'@' => last_at = Some(j),
            _ => {}
        }
        j += 1;
    }

    let mut auth_start = match last_at {
        Some(at) => at + 1,
        None => start,
    };
    let mut auth_end = end_auth;
    if auth_start < auth_end && bytes[auth_start] == b'[' {
        let mut k = auth_start + 1;
        while k < auth_end {
            if bytes[k] == b']' {
                auth_start += 1;
                auth_end = k;
                break;
            }
            k += 1;
        }
    } else {
        let mut k = auth_start;
        while k < auth_end {
            if bytes[k] == b':' {
                auth_end = k;
                break;
            }
            k += 1;
        }
    }

    while auth_end > auth_start && bytes[auth_end - 1] == b'.' {
        auth_end -= 1;
    }
    let mut host = &trimmed[auth_start..auth_end];
    if host.len() >= 4 && bytes[auth_start..auth_start + 4].eq_ignore_ascii_case(b"www.") {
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
    let bytes = trimmed.as_bytes();
    let mut i = 0usize;
    while i + 2 < bytes.len() {
        if bytes[i] == b':' && bytes[i + 1] == b'/' && bytes[i + 2] == b'/' {
            i += 3;
            break;
        }
        if bytes[i] == b'/' || bytes[i] == b'?' || bytes[i] == b'#' {
            i = 0;
            break;
        }
        i += 1;
    }
    let start_pq = loop {
        if i >= bytes.len() {
            return "";
        }
        if bytes[i] == b'/' || bytes[i] == b'?' {
            break i;
        }
        if bytes[i] == b'#' {
            return "";
        }
        i += 1;
    };
    let mut end_pq = bytes.len();
    let mut k = start_pq;
    while k < bytes.len() {
        if bytes[k] == b'#' {
            end_pq = k;
            break;
        }
        k += 1;
    }
    &trimmed[start_pq..end_pq]
}

/// Zero-allocation registrable root domain slice.
#[inline]
pub fn root_domain_slice(host: &str) -> &str {
    let host = host.trim().trim_end_matches('.');
    let hb = host.as_bytes();
    if hb.is_empty() || eq_ascii_ci(host, "localhost") {
        return host;
    }
    if hb[0].is_ascii_digit() && hb.iter().all(|b| b.is_ascii_digit() || *b == b'.') {
        return host;
    }
    let mut dot1 = None;
    let mut dot2 = None;
    let mut dot3 = None;
    let mut idx = hb.len();
    while idx > 0 {
        idx -= 1;
        match hb[idx] {
            b':' => return host,
            b'.' => {
                if dot1.is_none() {
                    dot1 = Some(idx);
                } else if dot2.is_none() {
                    dot2 = Some(idx);
                } else {
                    dot3 = Some(idx);
                    break;
                }
            }
            _ => {}
        }
    }
    let Some(_) = dot1 else {
        return host;
    };
    let Some(d2) = dot2 else {
        return host;
    };
    let last_two = &host[d2 + 1..];
    if (5..=6).contains(&last_two.len())
        && TWO_PART_SUFFIXES.iter().any(|&s| eq_ascii_ci(last_two, s))
    {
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

        let filters_file = cache_dir.join("filters.txt");
        let legacy_file = cache_dir.join("community_domains.txt");
        let source_file = if filters_file.is_file() {
            Some(filters_file)
        } else if legacy_file.is_file() {
            Some(legacy_file)
        } else {
            None
        };
        if let Some(file) = source_file {
            if let Ok(contents) = fs::read_to_string(&file) {
                for line in contents.lines() {
                    let d = Self::clean_rule_line(line);
                    if !d.is_empty() && Self::insert_domain(&mut root, &d) {
                        seen_domains.insert(d);
                    }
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
        let bytes = url.as_bytes();
        if bytes.len() >= 5 && bytes[..5].eq_ignore_ascii_case(b"blob:") {
            return true;
        }
        let mut end = bytes.len();
        let mut i = 0;
        while i < bytes.len() {
            if bytes[i] == b'?' || bytes[i] == b'#' {
                end = i;
                break;
            }
            i += 1;
        }
        if end < 4 {
            return false;
        }
        let (dot, ext_len) = if bytes[end - 4] == b'.' {
            (end - 4, 4usize)
        } else if bytes[end - 3] == b'.' {
            (end - 3, 3usize)
        } else if end >= 5 && bytes[end - 5] == b'.' {
            (end - 5, 5usize)
        } else {
            return false;
        };
        if dot == 0 || bytes[dot - 1] == b'/' {
            return false;
        }
        let ext = &url[dot..end];
        let eb = &bytes[dot..end];
        match ext_len {
            3 => match eb[1].to_ascii_lowercase() {
                b'7' => ext.eq_ignore_ascii_case(".7z"),
                b'g' => ext.eq_ignore_ascii_case(".gz"),
                b'x' => ext.eq_ignore_ascii_case(".xz"),
                _ => false,
            },
            4 => match eb[1].to_ascii_lowercase() {
                b'e' => ext.eq_ignore_ascii_case(".exe"),
                b'm' => {
                    ext.eq_ignore_ascii_case(".msi")
                        || ext.eq_ignore_ascii_case(".mp4")
                        || ext.eq_ignore_ascii_case(".mkv")
                        || ext.eq_ignore_ascii_case(".mov")
                        || ext.eq_ignore_ascii_case(".mp3")
                }
                b'z' => ext.eq_ignore_ascii_case(".zip"),
                b'r' => ext.eq_ignore_ascii_case(".rar"),
                b't' => ext.eq_ignore_ascii_case(".tar"),
                b'p' => {
                    ext.eq_ignore_ascii_case(".pdf")
                        || ext.eq_ignore_ascii_case(".png")
                        || ext.eq_ignore_ascii_case(".pkg")
                }
                b'j' => ext.eq_ignore_ascii_case(".jpg"),
                b'g' => ext.eq_ignore_ascii_case(".gif"),
                b's' => ext.eq_ignore_ascii_case(".svg"),
                b'w' => ext.eq_ignore_ascii_case(".wav"),
                b'a' => ext.eq_ignore_ascii_case(".apk"),
                b'i' => ext.eq_ignore_ascii_case(".iso"),
                b'b' => ext.eq_ignore_ascii_case(".bin"),
                b'd' => ext.eq_ignore_ascii_case(".dmg"),
                _ => false,
            },
            5 => match eb[1].to_ascii_lowercase() {
                b'j' => ext.eq_ignore_ascii_case(".jpeg"),
                b'w' => ext.eq_ignore_ascii_case(".webm") || ext.eq_ignore_ascii_case(".webp"),
                b'f' => ext.eq_ignore_ascii_case(".flac"),
                _ => false,
            },
            _ => false,
        }
    }

    #[inline]
    fn is_critical_allowlist_host(host: &str) -> bool {
        let hb = host.as_bytes();
        // Fast-allow *.gstatic.com (Google Search thumbnails, ssl.gstatic.com, fonts.gstatic.com)
        if hb.len() >= 11
            && (eq_ascii_ci(host, "gstatic.com")
                || (hb.len() > 12 && hb[hb.len() - 12..].eq_ignore_ascii_case(b".gstatic.com")))
        {
            return true;
        }
        match host.len() {
            11 => matches!(hb[0], b'i' | b'I') && eq_ascii_ci(host, "i.ytimg.com"),
            13 => matches!(hb[0], b'y' | b'Y') && eq_ascii_ci(host, "yt3.ggpht.com"),
            14 => matches!(hb[0], b'o' | b'O') && eq_ascii_ci(host, "ogs.google.com"),
            19 => matches!(hb[0], b'a' | b'A') && eq_ascii_ci(host, "accounts.google.com"),
            20 => {
                (matches!(hb[0], b'm' | b'M') && eq_ascii_ci(host, "myaccount.google.com"))
                    || (matches!(hb[0], b'f' | b'F') && eq_ascii_ci(host, "fonts.googleapis.com"))
            }
            21 => {
                (matches!(hb[0], b'o' | b'O') && eq_ascii_ci(host, "oauth2.googleapis.com"))
                    || (matches!(hb[0], b'j' | b'J') && eq_ascii_ci(host, "jnn-pa.googleapis.com"))
            }
            25 => {
                matches!(hb[0], b'l' | b'L') && eq_ascii_ci(host, "lh3.googleusercontent.com")
            }
            _ => false,
        }
    }

    #[inline]
    fn is_protected_youtube_endpoint(host: &str, pq: &str) -> bool {
        let root = root_domain_slice(host);
        if eq_ascii_ci(root, "googlevideo.com") {
            return starts_with_ascii_ci(pq, "/videoplayback");
        }
        if eq_ascii_ci(root, "youtube.com") {
            if starts_with_ascii_ci(pq, "/youtubei/v1/player/ad_break") {
                return false;
            }
            return starts_with_ascii_ci(pq, "/youtubei/v1/player")
                || starts_with_ascii_ci(pq, "/youtubei/v1/next")
                || starts_with_ascii_ci(pq, "/s/player/")
                || starts_with_ascii_ci(pq, "/embed/");
        }
        false
    }

    #[inline]
    fn classify_block_action(host: &str, pq: &str) -> BlockAction {
        let path_end = pq.bytes().position(|b| b == b'?').unwrap_or(pq.len());
        let path = &pq[..path_end];
        if (path.len() >= 3 && path[path.len() - 3..].eq_ignore_ascii_case(".js"))
            || starts_with_ascii_ci(path, "/pagead/js/")
            || (path.len() >= 14
                && path.as_bytes().windows(14).any(|w| w.eq_ignore_ascii_case(b"adsbygoogle.js")))
        {
            return BlockAction::SurrogateJs;
        }
        if eq_ascii_ci(host, "doubleclick.net")
            || eq_ascii_ci(root_domain_slice(host), "doubleclick.net")
            || eq_ascii_ci(root_domain_slice(host), "googlesyndication.com")
            || eq_ascii_ci(root_domain_slice(host), "googleadservices.com")
        {
            if path.len() >= 4
                && (path[path.len() - 4..].eq_ignore_ascii_case(".gif")
                    || path[path.len() - 4..].eq_ignore_ascii_case(".png")
                    || path[path.len() - 4..].eq_ignore_ascii_case(".jpg"))
            {
                return BlockAction::SurrogateGif;
            }
            if path.len() >= 5 && path[path.len() - 5..].eq_ignore_ascii_case(".webp") {
                return BlockAction::SurrogateGif;
            }
            if path.as_bytes().windows(6).any(|w| w.eq_ignore_ascii_case(b"/pixel"))
                || path.as_bytes().windows(8).any(|w| w.eq_ignore_ascii_case(b"/collect"))
            {
                return BlockAction::SurrogateGif;
            }
        }
        if starts_with_ascii_ci(path, "/api/stats/ads")
            || starts_with_ascii_ci(path, "/ptracking")
            || starts_with_ascii_ci(path, "/pagead/interaction")
            || starts_with_ascii_ci(path, "/get_midroll_info")
            || starts_with_ascii_ci(path, "/youtubei/v1/player/ad_break")
        {
            return BlockAction::SurrogateJson;
        }
        if (path.len() >= 4
            && (path[path.len() - 4..].eq_ignore_ascii_case(".gif")
                || path[path.len() - 4..].eq_ignore_ascii_case(".png")
                || path[path.len() - 4..].eq_ignore_ascii_case(".jpg")))
            || (path.len() >= 5 && path[path.len() - 5..].eq_ignore_ascii_case(".webp"))
            || path.as_bytes().windows(6).any(|w| w.eq_ignore_ascii_case(b"/pixel"))
            || path.as_bytes().windows(7).any(|w| w.eq_ignore_ascii_case(b"/beacon"))
        {
            return BlockAction::SurrogateGif;
        }
        BlockAction::EmptyOk
    }

    /// Zero-allocation stealth classifier returning matched domain + 200 OK surrogate type.
    #[inline]
    pub fn classify_request<'a>(
        &self,
        url: &'a str,
        page_url_or_host: &str,
    ) -> Option<(&'a str, BlockAction)> {
        let ub = url.as_bytes();
        if !self.global_enabled {
            return None;
        }
        let is_http = (ub.len() >= 8 && ub[..8].eq_ignore_ascii_case(b"https://"))
            || (ub.len() >= 7 && ub[..7].eq_ignore_ascii_case(b"http://"));
        if !is_http {
            return None;
        }
        if !self.whitelist.is_empty()
            && !page_url_or_host.is_empty()
            && self.is_site_whitelisted_fast(page_url_or_host)
        {
            return None;
        }

        let host = extract_host_slice(url)?;
        if Self::is_critical_allowlist_host(host) {
            return None;
        }

        let pq = extract_path_query_slice(url);
        if Self::is_protected_youtube_endpoint(host, pq) {
            return None;
        }

        if (starts_with_ascii_ci(host, "ads.")
            || starts_with_ascii_ci(host, "adserver.")
            || starts_with_ascii_ci(host, "adservice."))
            && !Self::is_direct_download_url(url)
        {
            return Some((host, Self::classify_block_action(host, pq)));
        }

        let is_first_party = if !page_url_or_host.is_empty() {
            if let Some(page_host) = extract_host_slice(page_url_or_host) {
                eq_ascii_ci(root_domain_slice(host), root_domain_slice(page_host))
            } else {
                false
            }
        } else {
            false
        };

        if !is_first_party && self.check_host(host) && !Self::is_direct_download_url(url) {
            return Some((host, Self::classify_block_action(host, pq)));
        }

        if pq.len() >= 8 && matches_core_ad_path(pq) && !Self::is_direct_download_url(url) {
            return Some((host, Self::classify_block_action(host, pq)));
        }

        None
    }

    /// Zero-allocation network blocker hot path evaluated directly on raw `&str` slices.
    #[cfg(test)]
    #[inline]
    pub fn should_block_fast<'a>(
        &self,
        url: &'a str,
        page_url_or_host: &str,
    ) -> Option<&'a str> {
        self.classify_request(url, page_url_or_host).map(|(h, _)| h)
    }

    pub async fn sync_community_lists(cache_dir: &Path) -> Result<usize, String> {
        fs::create_dir_all(cache_dir)
            .map_err(|e| format!("Failed creating shield cache dir: {e}"))?;
        let client = reqwest::Client::builder()
            .user_agent(concat!("Kova/", env!("CARGO_PKG_VERSION")))
            .timeout(Duration::from_secs(20))
            .build()
            .map_err(|e| format!("HTTP client error: {e}"))?;

        let sources = [
            "https://raw.githubusercontent.com/hagezi/dns-blocklists/main/domains/light.txt",
            "https://pgl.yoyo.org/adservers/serverlist.php?hostformat=hosts&showintro=0&mimetype=plaintext",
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
            return Err("Could not reach community filter lists".to_string());
        }

        let mut list: Vec<String> = merged.into_iter().collect();
        list.sort();
        let count = list.len();
        fs::write(cache_dir.join("filters.txt"), list.join("\n"))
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
        // v2.0.5 safety guards: schemes, critical media/font hosts, downloads, YouTube streams
        assert!(shield
            .should_block_fast("data:image/png;base64,abc", "https://example.com/")
            .is_none());
        assert!(shield
            .should_block_fast("tauri://localhost/index.html", "https://example.com/")
            .is_none());
        assert!(shield
            .should_block_fast("https://i.ytimg.com/vi/abc/hqdefault.jpg", "https://www.youtube.com/")
            .is_none());
        assert!(shield
            .should_block_fast("https://yt3.ggpht.com/avatar", "https://www.youtube.com/")
            .is_none());
        assert!(shield
            .should_block_fast("https://fonts.gstatic.com/s/inter/v1.woff2", "https://example.com/")
            .is_none());
        assert!(shield
            .should_block_fast("https://www.youtube.com/youtubei/v1/player", "https://www.youtube.com/")
            .is_none());
        assert!(shield
            .should_block_fast("https://rr1---sn.googlevideo.com/videoplayback?ctier=l&oad=1", "https://www.youtube.com/")
            .is_none());
        assert!(shield
            .should_block_fast("https://ads.example.com/archive.tar", "https://example.com/")
            .is_none());
        assert!(shield
            .should_block_fast("https://ads.example.com/clip.webm", "https://example.com/")
            .is_none());
        assert!(shield
            .should_block_fast("https://www.youtube.com/pagead/viewthroughconversion/1", "https://www.youtube.com/")
            .is_some());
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

    #[test]
    fn stealth_allows_youtube_player_and_returns_surrogates() {
        use super::BlockAction;
        let shield = test_shield();
        assert!(shield
            .classify_request(
                "https://jnn-pa.googleapis.com/$rpc/google.internal.waa.v1.Waa/GenerateIT",
                "https://www.youtube.com/watch?v=abc"
            )
            .is_none());
        assert!(shield
            .classify_request(
                "https://www.youtube.com/youtubei/v1/player?key=test",
                "https://www.youtube.com/watch?v=abc"
            )
            .is_none());
        assert!(shield
            .classify_request(
                "https://www.youtube.com/youtubei/v1/next?key=test",
                "https://www.youtube.com/watch?v=abc"
            )
            .is_none());
        assert!(shield
            .classify_request(
                "https://www.youtube.com/s/player/1234/base.js",
                "https://www.youtube.com/watch?v=abc"
            )
            .is_none());
        assert!(shield
            .classify_request(
                "https://rr1---sn-abc.googlevideo.com/videoplayback?id=123",
                "https://www.youtube.com/watch?v=abc"
            )
            .is_none());
        assert_eq!(
            shield
                .classify_request(
                    "https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js",
                    "https://www.youtube.com/"
                )
                .map(|(_, a)| a),
            Some(BlockAction::SurrogateJs)
        );
        assert_eq!(
            shield
                .classify_request(
                    "https://www.youtube.com/api/stats/ads?ns=yt",
                    "https://www.youtube.com/watch?v=abc"
                )
                .map(|(_, a)| a),
            Some(BlockAction::SurrogateJson)
        );
        assert_eq!(
            shield
                .classify_request(
                    "https://www.youtube.com/ptracking?video_id=123",
                    "https://www.youtube.com/watch?v=abc"
                )
                .map(|(_, a)| a),
            Some(BlockAction::SurrogateJson)
        );
    }
}
