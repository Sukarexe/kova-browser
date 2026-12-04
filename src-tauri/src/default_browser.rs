use crate::models::DefaultBrowserStatus;

#[cfg(target_os = "windows")]
mod win_impl {
    use windows::{
        core::{w, HSTRING, PCWSTR},
        Win32::{
            Foundation::ERROR_SUCCESS,
            System::Registry::{
                RegCloseKey, RegCreateKeyExW, RegGetValueW, RegSetValueExW, HKEY,
                HKEY_CURRENT_USER, KEY_WRITE, REG_OPTION_NON_VOLATILE, REG_SZ, RRF_RT_REG_SZ,
            },
            UI::{
                Shell::{SHChangeNotify, ShellExecuteW, SHCNE_ASSOCCHANGED, SHCNF_IDLIST},
                WindowsAndMessaging::SW_SHOWNORMAL,
            },
        },
    };

    fn encode_wide_nul(s: &str) -> Vec<u8> {
        let mut wide: Vec<u16> = s.encode_utf16().collect();
        wide.push(0);
        wide.iter().flat_map(|u| u.to_le_bytes()).collect()
    }

    fn write_hkcu_sz(subkey: &str, value_name: Option<&str>, data: &str) -> Result<(), String> {
        unsafe {
            let mut hkey = HKEY::default();
            let subkey_h = HSTRING::from(subkey);
            let err = RegCreateKeyExW(
                HKEY_CURRENT_USER,
                &subkey_h,
                None,
                PCWSTR::null(),
                REG_OPTION_NON_VOLATILE,
                KEY_WRITE,
                None,
                &mut hkey,
                None,
            );
            if err != ERROR_SUCCESS {
                return Err(format!(
                    "Failed to open/create HKCU\\{subkey}: Win32 error {}",
                    err.0
                ));
            }
            let bytes = encode_wide_nul(data);
            let val_res = match value_name {
                Some(name) => {
                    let name_h = HSTRING::from(name);
                    RegSetValueExW(hkey, &name_h, None, REG_SZ, Some(&bytes))
                }
                None => RegSetValueExW(hkey, PCWSTR::null(), None, REG_SZ, Some(&bytes)),
            };
            let _ = RegCloseKey(hkey);
            if val_res != ERROR_SUCCESS {
                return Err(format!(
                    "Failed to set HKCU\\{subkey} value: Win32 error {}",
                    val_res.0
                ));
            }
        }
        Ok(())
    }

    pub fn read_hkcu_sz(subkey: &str, value_name: &str) -> Option<String> {
        unsafe {
            let subkey_h = HSTRING::from(subkey);
            let val_h = HSTRING::from(value_name);
            let mut size: u32 = 0;
            let err = RegGetValueW(
                HKEY_CURRENT_USER,
                &subkey_h,
                &val_h,
                RRF_RT_REG_SZ,
                None,
                None,
                Some(&mut size),
            );
            if err != ERROR_SUCCESS || size < 2 {
                return None;
            }
            let mut buf = vec![0u8; size as usize];
            let err2 = RegGetValueW(
                HKEY_CURRENT_USER,
                &subkey_h,
                &val_h,
                RRF_RT_REG_SZ,
                None,
                Some(buf.as_mut_ptr() as *mut core::ffi::c_void),
                Some(&mut size),
            );
            if err2 != ERROR_SUCCESS {
                return None;
            }
            let u16s: Vec<u16> = buf[..size as usize]
                .chunks_exact(2)
                .map(|c| u16::from_le_bytes([c[0], c[1]]))
                .collect();
            let trimmed: &[u16] = match u16s.iter().position(|&c| c == 0) {
                Some(idx) => &u16s[..idx],
                None => &u16s,
            };
            Some(String::from_utf16_lossy(trimmed))
        }
    }

    pub fn register_hkcu(exe_path: &str) -> Result<(), String> {
        let open_cmd = format!("\"{exe_path}\" \"%1\"");
        let icon_val = format!("\"{exe_path}\",0");

        write_hkcu_sz(r"Software\Classes\KovaHTML", None, "Kova HTML Document")?;
        write_hkcu_sz(r"Software\Classes\KovaHTML\DefaultIcon", None, &icon_val)?;
        write_hkcu_sz(
            r"Software\Classes\KovaHTML\shell\open\command",
            None,
            &open_cmd,
        )?;

        write_hkcu_sz(r"Software\Clients\StartMenuInternet\Kova", None, "Kova")?;
        write_hkcu_sz(
            r"Software\Clients\StartMenuInternet\Kova\DefaultIcon",
            None,
            &icon_val,
        )?;
        write_hkcu_sz(
            r"Software\Clients\StartMenuInternet\Kova\shell\open\command",
            None,
            &open_cmd,
        )?;
        write_hkcu_sz(
            r"Software\Clients\StartMenuInternet\Kova\Capabilities",
            Some("ApplicationName"),
            "Kova",
        )?;
        write_hkcu_sz(
            r"Software\Clients\StartMenuInternet\Kova\Capabilities",
            Some("ApplicationDescription"),
            "Fast Rust & AI Browser",
        )?;
        write_hkcu_sz(
            r"Software\Clients\StartMenuInternet\Kova\Capabilities",
            Some("ApplicationIcon"),
            &icon_val,
        )?;

        for scheme in ["http", "https"] {
            write_hkcu_sz(
                r"Software\Clients\StartMenuInternet\Kova\Capabilities\URLAssociations",
                Some(scheme),
                "KovaHTML",
            )?;
        }

        for ext in [".htm", ".html", ".xhtml", ".webp", ".svg", ".pdf"] {
            write_hkcu_sz(
                r"Software\Clients\StartMenuInternet\Kova\Capabilities\FileAssociations",
                Some(ext),
                "KovaHTML",
            )?;
        }

        write_hkcu_sz(
            r"Software\RegisteredApplications",
            Some("Kova"),
            r"Software\Clients\StartMenuInternet\Kova\Capabilities",
        )?;

        unsafe {
            SHChangeNotify(SHCNE_ASSOCCHANGED, SHCNF_IDLIST, None, None);
            let _ = ShellExecuteW(
                None,
                w!("open"),
                w!("ms-settings:defaultapps"),
                PCWSTR::null(),
                PCWSTR::null(),
                SW_SHOWNORMAL,
            );
        }
        Ok(())
    }
}

fn current_exe_info() -> (String, bool) {
    let exe_str = std::env::current_exe()
        .map(|p| p.to_string_lossy().to_string())
        .unwrap_or_default();
    let lower = exe_str.to_ascii_lowercase();
    let is_debug = lower.contains(r"\target\debug\") || lower.contains("/target/debug/");
    (exe_str, is_debug)
}

pub fn check_is_default_browser() -> DefaultBrowserStatus {
    let (exe_path, is_debug_build) = current_exe_info();

    #[cfg(target_os = "windows")]
    let is_default = {
        let https_prog = win_impl::read_hkcu_sz(
            r"Software\Microsoft\Windows\Shell\Associations\UrlAssociations\https\UserChoice",
            "ProgId",
        );
        let http_prog = win_impl::read_hkcu_sz(
            r"Software\Microsoft\Windows\Shell\Associations\UrlAssociations\http\UserChoice",
            "ProgId",
        );
        https_prog
            .as_deref()
            .map(|p| p.eq_ignore_ascii_case("KovaHTML"))
            .unwrap_or(false)
            && http_prog
                .as_deref()
                .map(|p| p.eq_ignore_ascii_case("KovaHTML"))
                .unwrap_or(false)
    };
    #[cfg(not(target_os = "windows"))]
    let is_default = false;

    let message = if is_default {
        "Kova is currently your default Windows HTTP/HTTPS browser.".to_string()
    } else if is_debug_build {
        "Registered for Windows Default Apps; debug builds point to target\\debug\\kova-browser.exe."
            .to_string()
    } else {
        "Kova is not yet set as your default Windows browser.".to_string()
    };

    DefaultBrowserStatus {
        is_default,
        exe_path,
        is_debug_build,
        message,
    }
}

pub fn set_as_default_browser() -> Result<DefaultBrowserStatus, String> {
    let (exe_path, _is_debug) = current_exe_info();
    if exe_path.is_empty() {
        return Err("Unable to resolve current executable path".to_string());
    }

    #[cfg(target_os = "windows")]
    win_impl::register_hkcu(&exe_path)?;

    let mut status = check_is_default_browser();
    if !status.is_default {
        status.message =
            "HKCU browser handlers registered and Windows Default Apps opened — select Kova under Web browser, then click Recheck Status."
                .to_string();
    }
    Ok(status)
}
