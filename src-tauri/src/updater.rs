use std::fs::{self, File};
use std::io::Write;
use std::path::PathBuf;
use std::time::Duration;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter};

const RELEASES_LATEST_URL: &str =
    "https://api.github.com/repos/Sukarexe/kova-browser/releases/latest";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateInfo {
    pub has_update: bool,
    pub current_version: String,
    pub latest_version: String,
    pub tag_name: String,
    pub release_url: String,
    pub notes_preview: String,
    pub download_url: Option<String>,
    pub asset_name: Option<String>,
    pub asset_size: u64,
    pub is_msi: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateProgressPayload {
    pub received_bytes: u64,
    pub total_bytes: u64,
    pub percent: u8,
    pub status: String, // "downloading" | "installing" | "error"
    pub error: Option<String>,
}

#[derive(Debug, Deserialize)]
struct GhAsset {
    name: String,
    size: u64,
    browser_download_url: String,
}

#[derive(Debug, Deserialize)]
struct GhRelease {
    tag_name: String,
    #[serde(default)]
    draft: bool,
    #[serde(default)]
    prerelease: bool,
    #[serde(default)]
    html_url: String,
    #[serde(default)]
    body: String,
    #[serde(default)]
    assets: Vec<GhAsset>,
}

pub fn parse_semver(raw: &str) -> Option<(u64, u64, u64)> {
    let cleaned = raw.trim().trim_start_matches(['v', 'V']);
    let core = cleaned.split(['-', '+']).next()?.trim();
    let mut parts = core.split('.');
    let major = parts.next()?.parse::<u64>().ok()?;
    let minor = parts.next().unwrap_or("0").parse::<u64>().ok()?;
    let patch = parts.next().unwrap_or("0").parse::<u64>().ok()?;
    Some((major, minor, patch))
}

pub fn is_newer_version(current: &str, latest: &str) -> bool {
    match (parse_semver(current), parse_semver(latest)) {
        (Some(cur), Some(lat)) => lat > cur,
        _ => false,
    }
}

fn summarize_release_notes(body: &str) -> String {
    let mut lines: Vec<String> = Vec::new();
    for raw in body.lines() {
        let trimmed = raw.trim();
        if trimmed.is_empty() || trimmed.starts_with('#') {
            continue;
        }
        let cleaned = trimmed
            .trim_start_matches(['-', '*', '•'])
            .trim()
            .replace("**", "")
            .replace('`', "");
        if cleaned.len() >= 6 {
            lines.push(format!("• {cleaned}"));
            if lines.len() >= 4 {
                break;
            }
        }
    }
    lines.join("\n")
}

pub async fn check_for_update() -> Result<UpdateInfo, String> {
    let current = env!("CARGO_PKG_VERSION").to_string();
    let client = reqwest::Client::builder()
        .user_agent(concat!("Kova-Updater/", env!("CARGO_PKG_VERSION")))
        .timeout(Duration::from_secs(8))
        .build()
        .map_err(|e| format!("Failed creating HTTP client: {e}"))?;

    let resp = client
        .get(RELEASES_LATEST_URL)
        .header("Accept", "application/vnd.github+json")
        .send()
        .await
        .map_err(|e| format!("Update check failed: {e}"))?;

    if !resp.status().is_success() {
        return Err(format!("GitHub API returned HTTP {}", resp.status().as_u16()));
    }

    let release: GhRelease = resp
        .json()
        .await
        .map_err(|e| format!("Failed parsing release JSON: {e}"))?;

    if release.draft || release.prerelease {
        return Ok(UpdateInfo {
            has_update: false,
            current_version: current.clone(),
            latest_version: current,
            tag_name: release.tag_name,
            release_url: release.html_url,
            notes_preview: String::new(),
            download_url: None,
            asset_name: None,
            asset_size: 0,
            is_msi: false,
        });
    }

    let latest_clean = release.tag_name.trim().trim_start_matches(['v', 'V']).to_string();
    let has_update = is_newer_version(&current, &release.tag_name);

    // Prefer .msi installer, fall back to .exe setup
    let chosen_msi = release
        .assets
        .iter()
        .find(|a| a.name.to_ascii_lowercase().ends_with(".msi"));
    let chosen_exe = release
        .assets
        .iter()
        .find(|a| a.name.to_ascii_lowercase().ends_with(".exe"));
    let chosen = chosen_msi.or(chosen_exe);
    let is_msi = chosen_msi.is_some();

    Ok(UpdateInfo {
        has_update,
        current_version: current,
        latest_version: latest_clean,
        tag_name: release.tag_name,
        release_url: if release.html_url.is_empty() {
            "https://github.com/Sukarexe/kova-browser/releases/latest".to_string()
        } else {
            release.html_url
        },
        notes_preview: summarize_release_notes(&release.body),
        download_url: chosen.map(|a| a.browser_download_url.clone()),
        asset_name: chosen.map(|a| a.name.clone()),
        asset_size: chosen.map(|a| a.size).unwrap_or(0),
        is_msi,
    })
}

pub async fn download_and_launch_update(
    app: &AppHandle,
    download_url: String,
    asset_name: String,
    is_msi: bool,
) -> Result<PathBuf, String> {
    if !download_url.starts_with("https://") {
        return Err("Refusing non-HTTPS update URL.".to_string());
    }
    let safe_name: String = PathBuf::from(&asset_name)
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or(if is_msi { "Kova-Update.msi" } else { "Kova-Update.exe" })
        .chars()
        .filter(|&c| !c.is_control() && !matches!(c, '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*'))
        .collect();

    let temp_dir = std::env::temp_dir().join("KovaUpdate");
    fs::create_dir_all(&temp_dir).map_err(|e| format!("Failed creating temp update dir: {e}"))?;
    let dest_path = temp_dir.join(&safe_name);

    let client = reqwest::Client::builder()
        .user_agent(concat!("Kova-Updater/", env!("CARGO_PKG_VERSION")))
        .timeout(Duration::from_secs(300))
        .build()
        .map_err(|e| format!("Failed creating download client: {e}"))?;

    let mut resp = client
        .get(&download_url)
        .send()
        .await
        .map_err(|e| format!("Failed starting update download: {e}"))?;

    if !resp.status().is_success() {
        return Err(format!("Download returned HTTP {}", resp.status().as_u16()));
    }

    let total_bytes = resp.content_length().unwrap_or(0);
    let mut file = File::create(&dest_path)
        .map_err(|e| format!("Failed creating installer file: {e}"))?;
    let mut received_bytes: u64 = 0;
    let mut last_percent: u8 = 255;

    while let Some(chunk) = resp
        .chunk()
        .await
        .map_err(|e| format!("Download interrupted: {e}"))?
    {
        file.write_all(&chunk)
            .map_err(|e| format!("Failed writing installer chunk: {e}"))?;
        received_bytes += chunk.len() as u64;
        let percent = if total_bytes > 0 {
            ((received_bytes as f64 / total_bytes as f64) * 100.0).round().clamp(0.0, 100.0) as u8
        } else {
            0
        };
        if percent != last_percent {
            last_percent = percent;
            let _ = app.emit_to(
                "main",
                "update-download-progress",
                UpdateProgressPayload {
                    received_bytes,
                    total_bytes,
                    percent,
                    status: "downloading".to_string(),
                    error: None,
                },
            );
        }
    }
    file.flush()
        .map_err(|e| format!("Failed flushing installer file: {e}"))?;
    drop(file);

    let meta = fs::metadata(&dest_path).map_err(|e| format!("Installer file missing: {e}"))?;
    if meta.len() == 0 {
        let _ = fs::remove_file(&dest_path);
        return Err("Downloaded installer file is empty.".to_string());
    }

    let _ = app.emit_to(
        "main",
        "update-download-progress",
        UpdateProgressPayload {
            received_bytes: meta.len(),
            total_bytes: meta.len(),
            percent: 100,
            status: "installing".to_string(),
            error: None,
        },
    );

    #[cfg(target_os = "windows")]
    {
        use windows::Win32::Foundation::HWND;
        use windows::Win32::UI::Shell::ShellExecuteW;
        use windows::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;
        use windows_core::{w, HSTRING, PCWSTR};

        let dest_str = dest_path.to_string_lossy().to_string();
        let res = if is_msi {
            let exe = HSTRING::from("msiexec.exe");
            let args = HSTRING::from(format!("/i \"{dest_str}\""));
            unsafe {
                ShellExecuteW(
                    Some(HWND::default()),
                    w!("open"),
                    &exe,
                    PCWSTR::from_raw(args.as_ptr()),
                    PCWSTR::null(),
                    SW_SHOWNORMAL,
                )
            }
        } else {
            let target = HSTRING::from(dest_str.as_str());
            unsafe {
                ShellExecuteW(
                    Some(HWND::default()),
                    w!("open"),
                    &target,
                    PCWSTR::null(),
                    PCWSTR::null(),
                    SW_SHOWNORMAL,
                )
            }
        };
        if (res.0 as isize) <= 32 {
            return Err(format!(
                "Failed launching installer (Windows code {})",
                res.0 as isize
            ));
        }
    }

    Ok(dest_path)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn compares_semver_versions_correctly() {
        assert!(is_newer_version("2.1.1", "v2.1.2"));
        assert!(is_newer_version("2.1.1", "2.2.0"));
        assert!(is_newer_version("2.2.0", "2.10.0"));
        assert!(is_newer_version("2.1.1", "v3.0.0"));
        assert!(!is_newer_version("2.1.1", "v2.1.1"));
        assert!(!is_newer_version("2.1.1", "2.1.0"));
        assert!(!is_newer_version("2.1.1", "1.9.9"));
        assert_eq!(parse_semver("v2.1.1-beta.1"), Some((2, 1, 1)));
    }
}
