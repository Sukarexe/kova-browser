use tauri::{window::Color, Window};

#[cfg(target_os = "windows")]
use windows::{
    core::{s, w, PCSTR},
    Win32::{
        Foundation::{HWND, LPARAM, WPARAM},
        Graphics::Dwm::{
            DwmSetWindowAttribute, DWMWA_SYSTEMBACKDROP_TYPE, DWMWA_USE_IMMERSIVE_DARK_MODE,
            DWMWA_WINDOW_CORNER_PREFERENCE, DWMWCP_ROUND,
        },
        System::{
            Diagnostics::ToolHelp::{
                CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W,
                TH32CS_SNAPPROCESS,
            },
            LibraryLoader::{GetModuleHandleW, GetProcAddress},
            ProcessStatus::{EmptyWorkingSet, GetProcessMemoryInfo, PROCESS_MEMORY_COUNTERS},
            Registry::{RegGetValueW, HKEY_CURRENT_USER, RRF_RT_REG_DWORD},
            SystemInformation::{GlobalMemoryStatusEx, MEMORYSTATUSEX, OSVERSIONINFOW},
            Threading::{
                GetCurrentProcess, GetCurrentProcessId, OpenProcess, SetProcessWorkingSetSize,
                PROCESS_QUERY_LIMITED_INFORMATION, PROCESS_SET_QUOTA, PROCESS_VM_READ,
            },
        },
        UI::{
            Input::KeyboardAndMouse::ReleaseCapture,
            WindowsAndMessaging::{PostMessageW, HTCAPTION, WM_NCLBUTTONDOWN},
        },
    },
};

#[cfg(target_os = "windows")]
const ACCENT_DISABLED: i32 = 0;
#[cfg(target_os = "windows")]
const ACCENT_ENABLE_BLURBEHIND: i32 = 3;

#[cfg(target_os = "windows")]
#[repr(C)]
struct AccentPolicy {
    accent_state: i32,
    accent_flags: i32,
    gradient_color: u32,
    animation_id: i32,
}

#[cfg(target_os = "windows")]
#[repr(C)]
struct WindowCompositionAttribData {
    attrib: i32,
    pv_data: *mut core::ffi::c_void,
    cb_data: usize,
}

#[cfg(target_os = "windows")]
unsafe fn set_win10_accent(hwnd: HWND, accent_state: i32, abgr_color: u32) {
    let Ok(user32) = GetModuleHandleW(w!("user32.dll")) else {
        return;
    };
    let Some(proc_addr) = GetProcAddress(user32, s!("SetWindowCompositionAttribute")) else {
        return;
    };
    type FnSetWca = unsafe extern "system" fn(HWND, *mut WindowCompositionAttribData) -> i32;
    let func: FnSetWca = std::mem::transmute(proc_addr);

    let mut policy = AccentPolicy {
        accent_state,
        accent_flags: if accent_state == ACCENT_DISABLED { 0 } else { 2 },
        gradient_color: abgr_color,
        animation_id: 0,
    };
    let mut data = WindowCompositionAttribData {
        attrib: 19,
        pv_data: &mut policy as *mut _ as *mut core::ffi::c_void,
        cb_data: std::mem::size_of::<AccentPolicy>(),
    };
    let _ = func(hwnd, &mut data);
}

pub fn system_prefers_dark_mode() -> bool {
    #[cfg(target_os = "windows")]
    unsafe {
        let mut val: u32 = 0;
        let mut size: u32 = std::mem::size_of::<u32>() as u32;
        let status = RegGetValueW(
            HKEY_CURRENT_USER,
            w!(r"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize"),
            w!("AppsUseLightTheme"),
            RRF_RT_REG_DWORD,
            None,
            Some(&mut val as *mut _ as *mut core::ffi::c_void),
            Some(&mut size),
        );
        if status.is_ok() {
            return val == 0;
        }
    }
    true
}

pub fn windows_build_number() -> u32 {
    #[cfg(target_os = "windows")]
    unsafe {
        let Ok(ntdll) = GetModuleHandleW(w!("ntdll.dll")) else {
            return 0;
        };
        let Some(proc_addr) = GetProcAddress(ntdll, PCSTR(c"RtlGetVersion".as_ptr() as *const u8))
        else {
            return 0;
        };
        type FnRtlGetVersion = unsafe extern "system" fn(*mut OSVERSIONINFOW) -> i32;
        let func: FnRtlGetVersion = std::mem::transmute(proc_addr);
        let mut info = OSVERSIONINFOW {
            dwOSVersionInfoSize: std::mem::size_of::<OSVERSIONINFOW>() as u32,
            ..Default::default()
        };
        if func(&mut info) == 0 {
            return info.dwBuildNumber;
        }
    }
    0
}

#[allow(unused_variables)]
pub fn start_window_drag_win32(window: &Window) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        let hwnd_val = window.hwnd().map_err(|e| e.to_string())?.0 as isize;
        return window
            .run_on_main_thread(move || unsafe {
                let hwnd = HWND(hwnd_val as *mut core::ffi::c_void);
                let _ = ReleaseCapture();
                let _ = PostMessageW(
                    Some(hwnd),
                    WM_NCLBUTTONDOWN,
                    WPARAM(HTCAPTION as usize),
                    LPARAM(0),
                );
            })
            .map_err(|e| e.to_string());
    }
    #[cfg(not(target_os = "windows"))]
    {
        window.start_dragging().map_err(|e| e.to_string())
    }
}

/// Applies Solid (100% Opaque — default) or optional Subtle Glass backdrop without Win10 drag lag.
#[allow(unused_variables)]
pub fn apply_window_surface(window: &Window, is_dark: bool, surface_mode: &str) {
    #[cfg(target_os = "windows")]
    {
        let build = windows_build_number();
        let Ok(hwnd_raw) = window.hwnd() else {
            return;
        };
        let hwnd = HWND(hwnd_raw.0);

        unsafe {
            let dark_val: u32 = if is_dark { 1 } else { 0 };
            let _ = DwmSetWindowAttribute(
                hwnd,
                DWMWA_USE_IMMERSIVE_DARK_MODE,
                &dark_val as *const _ as *const _,
                std::mem::size_of::<u32>() as u32,
            );
            if build >= 22000 {
                let corner_pref = DWMWCP_ROUND.0 as u32;
                let _ = DwmSetWindowAttribute(
                    hwnd,
                    DWMWA_WINDOW_CORNER_PREFERENCE,
                    &corner_pref as *const _ as *const _,
                    std::mem::size_of::<u32>() as u32,
                );
            }
        }

        let _ = window_vibrancy::clear_blur(window);
        let _ = window_vibrancy::clear_acrylic(window);
        let _ = window_vibrancy::clear_mica(window);

        if surface_mode != "glass" {
            // Solid 100% Opaque Obsidian (#101114) or Porcelain (#f0f1f4)
            unsafe {
                if build >= 22621 {
                    let backdrop_none: u32 = 1; // DWMSBT_NONE
                    let _ = DwmSetWindowAttribute(
                        hwnd,
                        DWMWA_SYSTEMBACKDROP_TYPE,
                        &backdrop_none as *const _ as *const _,
                        std::mem::size_of::<u32>() as u32,
                    );
                }
                set_win10_accent(hwnd, ACCENT_DISABLED, 0);
            }
            let bg = if is_dark {
                Color(16, 17, 20, 255)
            } else {
                Color(240, 241, 244, 255)
            };
            let _ = window.set_background_color(Some(bg));
            return;
        }

        // Subtle zero-lag glass mode (Mica on Win11, BlurBehind on Win10 — never laggy Acrylic)
        let _ = window.set_background_color(Some(Color(0, 0, 0, 0)));
        if build >= 22621 {
            unsafe {
                let mica: u32 = 2;
                let _ = DwmSetWindowAttribute(
                    hwnd,
                    DWMWA_SYSTEMBACKDROP_TYPE,
                    &mica as *const _ as *const _,
                    std::mem::size_of::<u32>() as u32,
                );
            }
        } else if build >= 22000 {
            let _ = window_vibrancy::apply_mica(window, Some(is_dark));
        } else {
            unsafe {
                set_win10_accent(hwnd, ACCENT_ENABLE_BLURBEHIND, 0);
            }
        }
    }
}

pub fn total_system_ram_mb() -> u64 {
    #[cfg(target_os = "windows")]
    unsafe {
        let mut status = MEMORYSTATUSEX {
            dwLength: std::mem::size_of::<MEMORYSTATUSEX>() as u32,
            ..Default::default()
        };
        if GlobalMemoryStatusEx(&mut status).is_ok() {
            return status.ullTotalPhys / (1024 * 1024);
        }
    }
    8192
}

pub fn get_kova_ram_mb() -> f64 {
    #[cfg(target_os = "windows")]
    unsafe {
        let root_pid = GetCurrentProcessId();
        let Ok(snapshot) = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) else {
            return 0.0;
        };

        let mut entries: Vec<(u32, u32)> = Vec::new();
        let mut entry = PROCESSENTRY32W {
            dwSize: std::mem::size_of::<PROCESSENTRY32W>() as u32,
            ..Default::default()
        };

        if Process32FirstW(snapshot, &mut entry).is_ok() {
            loop {
                entries.push((entry.th32ProcessID, entry.th32ParentProcessID));
                if Process32NextW(snapshot, &mut entry).is_err() {
                    break;
                }
            }
        }
        let _ = windows::Win32::Foundation::CloseHandle(snapshot);

        let mut pids = vec![root_pid];
        let mut idx = 0;
        while idx < pids.len() {
            let parent = pids[idx];
            idx += 1;
            for &(pid, ppid) in &entries {
                if ppid == parent && !pids.contains(&pid) {
                    pids.push(pid);
                }
            }
        }

        let mut total_bytes: usize = 0;
        for pid in pids {
            if let Ok(handle) =
                OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION | PROCESS_VM_READ, false, pid)
            {
                let mut pmc = PROCESS_MEMORY_COUNTERS {
                    cb: std::mem::size_of::<PROCESS_MEMORY_COUNTERS>() as u32,
                    ..Default::default()
                };
                if GetProcessMemoryInfo(
                    handle,
                    &mut pmc,
                    std::mem::size_of::<PROCESS_MEMORY_COUNTERS>() as u32,
                )
                .is_ok()
                {
                    total_bytes += pmc.WorkingSetSize;
                }
                let _ = windows::Win32::Foundation::CloseHandle(handle);
            }
        }

        return (total_bytes as f64) / (1024.0 * 1024.0);
    }
    #[cfg(not(target_os = "windows"))]
    0.0
}

pub fn purge_working_set() {
    #[cfg(target_os = "windows")]
    unsafe {
        let current = GetCurrentProcess();
        let _ = EmptyWorkingSet(current);
        let _ = SetProcessWorkingSetSize(current, usize::MAX, usize::MAX);

        let root_pid = GetCurrentProcessId();
        let Ok(snapshot) = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) else {
            return;
        };
        let mut entries: Vec<(u32, u32)> = Vec::new();
        let mut entry = PROCESSENTRY32W {
            dwSize: std::mem::size_of::<PROCESSENTRY32W>() as u32,
            ..Default::default()
        };
        if Process32FirstW(snapshot, &mut entry).is_ok() {
            loop {
                entries.push((entry.th32ProcessID, entry.th32ParentProcessID));
                if Process32NextW(snapshot, &mut entry).is_err() {
                    break;
                }
            }
        }
        let _ = windows::Win32::Foundation::CloseHandle(snapshot);

        let mut pids = vec![root_pid];
        let mut idx = 0;
        while idx < pids.len() {
            let parent = pids[idx];
            idx += 1;
            for &(pid, ppid) in &entries {
                if ppid == parent && !pids.contains(&pid) {
                    pids.push(pid);
                }
            }
        }

        for pid in pids {
            if pid == root_pid {
                continue;
            }
            if let Ok(handle) =
                OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION | PROCESS_SET_QUOTA, false, pid)
            {
                let _ = EmptyWorkingSet(handle);
                let _ = windows::Win32::Foundation::CloseHandle(handle);
            }
        }
    }
}

pub fn get_window_client_rect(window: &Window) -> Option<(i32, i32)> {
    #[cfg(target_os = "windows")]
    {
        use windows::Win32::Foundation::RECT;
        use windows::Win32::UI::WindowsAndMessaging::GetClientRect;
        let hwnd = window.hwnd().ok()?;
        let mut rect = RECT::default();
        unsafe {
            if GetClientRect(hwnd, &mut rect).is_ok() {
                let w = rect.right - rect.left;
                let h = rect.bottom - rect.top;
                if w > 0 && h > 0 {
                    return Some((w, h));
                }
            }
        }
    }
    #[cfg(not(target_os = "windows"))]
    let _ = window;
    None
}

pub fn read_clipboard_text() -> Result<String, String> {
    #[cfg(target_os = "windows")]
    unsafe {
        use windows::Win32::Foundation::HGLOBAL;
        use windows::Win32::System::DataExchange::{
            CloseClipboard, GetClipboardData, IsClipboardFormatAvailable, OpenClipboard,
        };
        use windows::Win32::System::Memory::{GlobalLock, GlobalUnlock};
        const CF_UNICODETEXT: u32 = 13;

        if IsClipboardFormatAvailable(CF_UNICODETEXT).is_err() {
            return Ok(String::new());
        }
        OpenClipboard(None).map_err(|e| format!("Failed opening clipboard: {e}"))?;
        let result = (|| -> Result<String, String> {
            let handle = GetClipboardData(CF_UNICODETEXT)
                .map_err(|e| format!("Failed reading clipboard: {e}"))?;
            if handle.0.is_null() {
                return Ok(String::new());
            }
            let hglobal = HGLOBAL(handle.0);
            let ptr = GlobalLock(hglobal) as *const u16;
            if ptr.is_null() {
                return Ok(String::new());
            }
            let mut len = 0usize;
            while *ptr.add(len) != 0 {
                len += 1;
            }
            let slice = std::slice::from_raw_parts(ptr, len);
            let text = String::from_utf16_lossy(slice);
            let _ = GlobalUnlock(hglobal);
            Ok(text)
        })();
        let _ = CloseClipboard();
        return result;
    }
    #[cfg(not(target_os = "windows"))]
    Ok(String::new())
}

pub fn write_clipboard_text(text: &str) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    unsafe {
        use windows::Win32::Foundation::{GlobalFree, HANDLE};
        use windows::Win32::System::DataExchange::{
            CloseClipboard, EmptyClipboard, OpenClipboard, SetClipboardData,
        };
        use windows::Win32::System::Memory::{
            GlobalAlloc, GlobalLock, GlobalUnlock, GMEM_MOVEABLE,
        };
        const CF_UNICODETEXT: u32 = 13;

        let mut wide: Vec<u16> = text.encode_utf16().collect();
        wide.push(0);
        let byte_len = wide.len() * std::mem::size_of::<u16>();

        OpenClipboard(None).map_err(|e| format!("Failed opening clipboard: {e}"))?;
        let result = (|| -> Result<(), String> {
            EmptyClipboard().map_err(|e| format!("Failed emptying clipboard: {e}"))?;
            let hmem = GlobalAlloc(GMEM_MOVEABLE, byte_len)
                .map_err(|e| format!("GlobalAlloc failed: {e}"))?;
            let dest = GlobalLock(hmem) as *mut u16;
            if dest.is_null() {
                let _ = GlobalFree(Some(hmem));
                return Err("GlobalLock failed".to_string());
            }
            std::ptr::copy_nonoverlapping(wide.as_ptr(), dest, wide.len());
            let _ = GlobalUnlock(hmem);
            if let Err(e) = SetClipboardData(CF_UNICODETEXT, Some(HANDLE(hmem.0))) {
                let _ = GlobalFree(Some(hmem));
                return Err(format!("SetClipboardData failed: {e}"));
            }
            Ok(())
        })();
        let _ = CloseClipboard();
        return result;
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = text;
        Ok(())
    }
}
