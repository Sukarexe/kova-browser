use std::fs;
use std::path::{Path, PathBuf};

use chrono::Utc;
use serde::Deserialize;
use uuid::Uuid;

use crate::models::ExtensionItem;
use crate::userscripts;

#[derive(Debug, Deserialize)]
struct ChromeManifest {
    name: Option<String>,
    version: Option<String>,
    description: Option<String>,
    default_locale: Option<String>,
    #[serde(default)]
    content_scripts: Vec<ManifestContentScript>,
}

#[derive(Debug, Deserialize)]
struct ManifestContentScript {
    #[serde(default)]
    matches: Vec<String>,
    #[serde(default)]
    exclude_matches: Vec<String>,
    #[serde(default)]
    js: Vec<String>,
    #[serde(default)]
    css: Vec<String>,
}

fn copy_dir_recursive(src: &Path, dst: &Path) -> Result<(), String> {
    fs::create_dir_all(dst)
        .map_err(|e| format!("Failed to create directory '{}': {e}", dst.display()))?;
    let entries = fs::read_dir(src)
        .map_err(|e| format!("Failed to read directory '{}': {e}", src.display()))?;
    for entry in entries.flatten() {
        let path = entry.path();
        let dest = dst.join(entry.file_name());
        if path.is_dir() {
            copy_dir_recursive(&path, &dest)?;
        } else if path.is_file() {
            fs::copy(&path, &dest)
                .map_err(|e| format!("Failed to copy '{}': {e}", path.display()))?;
        }
    }
    Ok(())
}

fn resolve_i18n_field(ext_dir: &Path, default_locale: Option<&str>, raw: &str) -> String {
    let trimmed = raw.trim();
    if let Some(inner) = trimmed
        .strip_prefix("__MSG_")
        .and_then(|s| s.strip_suffix("__"))
    {
        let mut locales = Vec::new();
        if let Some(loc) = default_locale {
            locales.push(loc.to_string());
        }
        locales.push("en".to_string());
        locales.push("en_US".to_string());
        for loc in locales {
            let msg_path = ext_dir.join("_locales").join(loc).join("messages.json");
            if let Ok(content) = fs::read_to_string(&msg_path) {
                if let Ok(json) = serde_json::from_str::<serde_json::Value>(&content) {
                    let key_lower = inner.to_ascii_lowercase();
                    if let Some(obj) = json.as_object() {
                        for (k, v) in obj {
                            if k.to_ascii_lowercase() == key_lower {
                                if let Some(msg) = v.get("message").and_then(|m| m.as_str()) {
                                    if !msg.trim().is_empty() {
                                        return msg.trim().to_string();
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
    trimmed.to_string()
}

pub fn install_unpacked_folder(
    app_data_dir: &Path,
    source_folder: &Path,
) -> Result<ExtensionItem, String> {
    if !source_folder.is_dir() {
        return Err(format!(
            "'{}' is not a folder",
            source_folder.display()
        ));
    }

    let manifest_path = source_folder.join("manifest.json");
    if !manifest_path.is_file() {
        return Err(format!(
            "No manifest.json found in '{}'",
            source_folder.display()
        ));
    }

    let raw_manifest = fs::read_to_string(&manifest_path)
        .map_err(|e| format!("Failed to read manifest.json: {e}"))?;
    let manifest: ChromeManifest = serde_json::from_str(&raw_manifest)
        .map_err(|e| format!("Invalid manifest.json: {e}"))?;

    let id = Uuid::new_v4().to_string();
    let dest_dir = app_data_dir.join("extensions").join(&id);
    copy_dir_recursive(source_folder, &dest_dir)?;

    let fallback_name = source_folder
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("Chrome Extension")
        .to_string();
    let default_locale = manifest.default_locale.as_deref();
    let name = manifest
        .name
        .as_deref()
        .map(|s| resolve_i18n_field(&dest_dir, default_locale, s))
        .filter(|s| !s.is_empty() && !s.starts_with("__MSG_"))
        .unwrap_or(fallback_name);
    let version = manifest
        .version
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| "1.0.0".to_string());
    let description = manifest
        .description
        .as_deref()
        .map(|s| resolve_i18n_field(&dest_dir, default_locale, s))
        .unwrap_or_default();
    let has_content_scripts = !manifest.content_scripts.is_empty();

    Ok(ExtensionItem {
        id,
        name,
        version,
        description,
        path: dest_dir.to_string_lossy().to_string(),
        enabled: true,
        webview_ext_id: None,
        has_content_scripts,
        installed_at: Utc::now().timestamp(),
    })
}

pub fn remove_extension_files(path_str: &str) {
    let path = PathBuf::from(path_str);
    if path.exists() && path.is_dir() {
        let _ = fs::remove_dir_all(path);
    }
}

pub fn build_content_scripts_for_url(ext: &ExtensionItem, page_url: &str) -> Vec<String> {
    if !ext.enabled || !ext.has_content_scripts {
        return Vec::new();
    }
    let ext_dir = Path::new(&ext.path);
    let manifest_path = ext_dir.join("manifest.json");
    let Ok(raw) = fs::read_to_string(&manifest_path) else {
        return Vec::new();
    };
    let Ok(manifest) = serde_json::from_str::<ChromeManifest>(&raw) else {
        return Vec::new();
    };

    let mut scripts = Vec::new();
    for entry in manifest.content_scripts {
        let matches = entry
            .matches
            .iter()
            .any(|pat| userscripts::matches_url(pat, page_url));
        if !matches {
            continue;
        }
        let excluded = entry
            .exclude_matches
            .iter()
            .any(|pat| userscripts::matches_url(pat, page_url));
        if excluded {
            continue;
        }

        for css_rel in &entry.css {
            let css_path = ext_dir.join(css_rel.trim_start_matches('/'));
            if let Ok(css) = fs::read_to_string(&css_path) {
                if let Ok(css_json) = serde_json::to_string(&css) {
                    scripts.push(format!(
                        "(() => {{ try {{ const s = document.createElement('style'); s.textContent = {css_json}; (document.head || document.documentElement).appendChild(s); }} catch (_) {{}} }})();"
                    ));
                }
            }
        }

        for js_rel in &entry.js {
            let js_path = ext_dir.join(js_rel.trim_start_matches('/'));
            if let Ok(code) = fs::read_to_string(&js_path) {
                let name_json =
                    serde_json::to_string(&ext.name).unwrap_or_else(|_| "\"Extension\"".to_string());
                scripts.push(format!(
                    "(() => {{ try {{ {code} }} catch (err) {{ console.error('[Kova Extension]', {name_json}, err); }} }})();"
                ));
            }
        }
    }
    scripts
}
