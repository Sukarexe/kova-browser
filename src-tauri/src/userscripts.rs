use url::Url;

use crate::models::UserscriptItem;

pub fn matches_url(pattern: &str, url_str: &str) -> bool {
    let trimmed = pattern.trim();
    if trimmed.is_empty() {
        return false;
    }
    if trimmed == "*" || trimmed == "<all_urls>" {
        return url_str.starts_with("http://") || url_str.starts_with("https://");
    }

    let Ok(parsed) = Url::parse(url_str) else {
        return false;
    };
    let scheme = parsed.scheme();
    if scheme != "http" && scheme != "https" {
        return false;
    }
    let Some(host) = parsed.host_str() else {
        return false;
    };

    let Some((pat_scheme, rest)) = trimmed.split_once("://") else {
        return glob_match(trimmed, url_str);
    };

    if pat_scheme != "*" && !pat_scheme.eq_ignore_ascii_case(scheme) {
        return false;
    }

    let (pat_host, pat_path) = match rest.split_once('/') {
        Some((h, p)) => (h, format!("/{p}")),
        None => (rest, "/*".to_string()),
    };

    let host_matches = if pat_host == "*" {
        true
    } else if let Some(suffix) = pat_host.strip_prefix("*.") {
        host.eq_ignore_ascii_case(suffix)
            || host
                .to_ascii_lowercase()
                .ends_with(&format!(".{}", suffix.to_ascii_lowercase()))
    } else {
        host.eq_ignore_ascii_case(pat_host)
    };

    if !host_matches {
        return false;
    }

    let mut target_path = parsed.path().to_string();
    if let Some(q) = parsed.query() {
        target_path.push('?');
        target_path.push_str(q);
    }

    glob_match(&pat_path, &target_path)
}

fn glob_match(pattern: &str, text: &str) -> bool {
    let p: Vec<char> = pattern.chars().collect();
    let t: Vec<char> = text.chars().collect();
    let (mut pi, mut ti) = (0usize, 0usize);
    let (mut star_pi, mut star_ti) = (None, 0usize);

    while ti < t.len() {
        if pi < p.len() && (p[pi] == '?' || p[pi] == t[ti]) {
            pi += 1;
            ti += 1;
        } else if pi < p.len() && p[pi] == '*' {
            star_pi = Some(pi);
            star_ti = ti;
            pi += 1;
        } else if let Some(sp) = star_pi {
            pi = sp + 1;
            star_ti += 1;
            ti = star_ti;
        } else {
            return false;
        }
    }

    while pi < p.len() && p[pi] == '*' {
        pi += 1;
    }

    pi == p.len()
}

pub fn matching_scripts(scripts: &[UserscriptItem], url: &str) -> Vec<UserscriptItem> {
    scripts
        .iter()
        .filter(|s| s.enabled && matches_url(&s.match_pattern, url))
        .cloned()
        .collect()
}

pub fn build_injection_script(script: &UserscriptItem) -> String {
    let id_json = serde_json::to_string(&script.id).unwrap_or_else(|_| "\"script\"".to_string());
    let name_json = serde_json::to_string(&script.name).unwrap_or_else(|_| "\"Userscript\"".to_string());
    let code = &script.code;

    format!(
        r#"(() => {{
  const __scriptId = {id_json};
  const __scriptName = {name_json};
  const __prefix = 'sequoia_gm_' + __scriptId + '_';
  const GM_info = {{ script: {{ id: __scriptId, name: __scriptName }}, scriptHandler: 'Kova Browser' }};
  const GM_addStyle = (css) => {{
    const s = document.createElement('style');
    s.textContent = String(css || '');
    (document.head || document.documentElement).appendChild(s);
    return s;
  }};
  const GM_getValue = (key, defaultValue) => {{
    try {{
      const raw = localStorage.getItem(__prefix + key);
      return raw === null ? defaultValue : JSON.parse(raw);
    }} catch (_) {{
      return defaultValue;
    }}
  }};
  const GM_setValue = (key, value) => {{
    try {{
      localStorage.setItem(__prefix + key, JSON.stringify(value));
    }} catch (_) {{}}
  }};
  const GM_deleteValue = (key) => {{
    try {{
      localStorage.removeItem(__prefix + key);
    }} catch (_) {{}}
  }};
  try {{
    {code}
  }} catch (err) {{
    console.error('[Kova Userscript Error]', __scriptName, err);
  }}
}})();"#
    )
}
