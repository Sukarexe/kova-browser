use std::fs;
use std::path::{Path, PathBuf};

use chrono::Utc;
use serde::Deserialize;
use uuid::Uuid;

use crate::models::ExtensionItem;

#[derive(Debug, Deserialize)]
struct ChromeManifest {
    name: Option<String>,
    version: Option<String>,
    description: Option<String>,
    #[serde(default)]
    content_scripts: Vec<ManifestContentScript>,
}

#[derive(Debug, Deserialize)]
struct ManifestContentScript {
    #[serde(default)]
    matches: Vec<String>,
    #[serde(default)]
    js: Vec<String>,
    #[serde(default)]
    css: Vec<String>,
}

fn copy_dir_recursive(src: &Path, dst: &Path) -> Result<(), String> {
    fs::create_dir_all(dst).map_err(|e| format!("Failed creating {}: {e}", dst.display()))?;
    for entry in fs::read_dir(src).map_err(|e| e.to_string())? {
        let entry = entry.map_err(|e| e.to_string())?;
        let path = entry.path();
        let target = dst.join(entry.file_name());
        if path.is_dir() {
            copy_dir_recursive(&path, &target)?;
        } else if path.is_file() {
            fs::copy(&path, &target)
                .map_err(|e| format!("Failed copying {}: {e}", path.display()))?;
        }
    }
    Ok(())
}

pub fn install_unpacked_folder(
    app_data_dir: &Path,
    source_folder: &Path,
) -> Result<ExtensionItem, String> {
    if !source_folder.is_dir() {
        return Err("Selected path is not a folder.".to_string());
    }
    let manifest_path = source_folder.join("manifest.json");
    if !manifest_path.is_file() {
        return Err("Selected folder does not contain manifest.json.".to_string());
    }

    let raw = fs::read_to_string(&manifest_path)
        .map_err(|e| format!("Failed reading manifest.json: {e}"))?;
    let manifest: ChromeManifest =
        serde_json::from_str(&raw).map_err(|e| format!("Invalid manifest.json: {e}"))?;

    let id = Uuid::new_v4().to_string();
    let dest_dir = app_data_dir.join("extensions").join(&id);
    copy_dir_recursive(source_folder, &dest_dir)?;

    let name = manifest
        .name
        .filter(|s| !s.trim().is_empty() && !s.starts_with("__MSG_"))
        .unwrap_or_else(|| {
            source_folder
                .file_name()
                .and_then(|s| s.to_str())
                .unwrap_or("Chrome Extension")
                .to_string()
        });

    Ok(ExtensionItem {
        id,
        name,
        version: manifest.version.unwrap_or_else(|| "1.0.0".to_string()),
        description: manifest
            .description
            .filter(|s| !s.starts_with("__MSG_"))
            .unwrap_or_default(),
        path: dest_dir.to_string_lossy().to_string(),
        enabled: true,
        webview_ext_id: None,
        has_content_scripts: !manifest.content_scripts.is_empty(),
        installed_at: Utc::now().timestamp(),
    })
}

pub fn remove_extension_files(ext_path: &str) {
    let p = Path::new(ext_path);
    if p.is_dir() {
        let _ = fs::remove_dir_all(p);
    }
}

fn match_pattern_matches(pattern: &str, url: &str) -> bool {
    if pattern == "<all_urls>" || pattern == "*" {
        return url.starts_with("http://") || url.starts_with("https://");
    }
    let parts: Vec<&str> = pattern.split('*').collect();
    if parts.len() == 1 {
        return url == pattern;
    }
    let mut pos = 0usize;
    for (idx, part) in parts.iter().enumerate() {
        if part.is_empty() {
            continue;
        }
        if idx == 0 {
            if !url.starts_with(part) {
                return false;
            }
            pos = part.len();
        } else if idx == parts.len() - 1 {
            return url[pos..].ends_with(part);
        } else if let Some(found) = url[pos..].find(part) {
            pos += found + part.len();
        } else {
            return false;
        }
    }
    true
}

pub fn build_content_scripts_for_url(ext: &ExtensionItem, page_url: &str) -> Vec<String> {
    let ext_root = PathBuf::from(&ext.path);
    let Ok(raw) = fs::read_to_string(ext_root.join("manifest.json")) else {
        return Vec::new();
    };
    let Ok(manifest) = serde_json::from_str::<ChromeManifest>(&raw) else {
        return Vec::new();
    };

    let mut scripts = Vec::new();
    for cs in manifest.content_scripts {
        if !cs.matches.iter().any(|m| match_pattern_matches(m, page_url)) {
            continue;
        }
        for css_rel in cs.css {
            if let Ok(css_code) = fs::read_to_string(ext_root.join(css_rel.trim_start_matches('/')))
            {
                if let Ok(css_json) = serde_json::to_string(&css_code) {
                    scripts.push(format!(
                        "(() => {{ try {{ const s = document.createElement('style'); s.textContent = {css_json}; (document.head || document.documentElement).appendChild(s); }} catch (_) {{}} }})();"
                    ));
                }
            }
        }
        for js_rel in cs.js {
            if let Ok(js_code) = fs::read_to_string(ext_root.join(js_rel.trim_start_matches('/'))) {
                scripts.push(format!("(() => {{ try {{ {js_code} }} catch (_) {{}} }})();"));
            }
        }
    }
    scripts
}

pub fn userscript_matches(pattern: &str, url: &str) -> bool {
    match_pattern_matches(pattern.trim(), url)
}
