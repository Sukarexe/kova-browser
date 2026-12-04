use base64::engine::general_purpose::STANDARD as BASE64;
use base64::Engine;

pub fn mask_api_key(key: &str) -> String {
    let trimmed = key.trim();
    if trimmed.is_empty() {
        return String::new();
    }
    if trimmed.len() <= 8 {
        return "****".to_string();
    }
    format!("{}...{}", &trimmed[..4], &trimmed[trimmed.len() - 4..])
}

pub fn encrypt_secret(plaintext: &str) -> Result<String, String> {
    if plaintext.is_empty() {
        return Ok(String::new());
    }

    #[cfg(target_os = "windows")]
    unsafe {
        use windows::core::w;
        use windows::Win32::Foundation::{LocalFree, HLOCAL};
        use windows::Win32::Security::Cryptography::{CryptProtectData, CRYPT_INTEGER_BLOB};

        const CRYPTPROTECT_UI_FORBIDDEN: u32 = 0x1;

        let mut bytes = plaintext.as_bytes().to_vec();
        let in_blob = CRYPT_INTEGER_BLOB {
            cbData: bytes.len() as u32,
            pbData: bytes.as_mut_ptr(),
        };
        let mut out_blob = CRYPT_INTEGER_BLOB::default();

        CryptProtectData(
            &in_blob,
            w!("KovaBrowserSecret"),
            None,
            None,
            None,
            CRYPTPROTECT_UI_FORBIDDEN,
            &mut out_blob,
        )
        .map_err(|e| format!("DPAPI CryptProtectData failed: {e}"))?;

        if out_blob.pbData.is_null() || out_blob.cbData == 0 {
            return Err("DPAPI CryptProtectData returned empty buffer".to_string());
        }

        let encrypted =
            std::slice::from_raw_parts(out_blob.pbData, out_blob.cbData as usize).to_vec();
        let _ = LocalFree(Some(HLOCAL(out_blob.pbData as *mut core::ffi::c_void)));

        Ok(BASE64.encode(encrypted))
    }

    #[cfg(not(target_os = "windows"))]
    {
        Ok(BASE64.encode(plaintext.as_bytes()))
    }
}

pub fn decrypt_secret(encoded: &str) -> Result<String, String> {
    let trimmed = encoded.trim();
    if trimmed.is_empty() {
        return Ok(String::new());
    }

    let mut cipher = BASE64
        .decode(trimmed)
        .map_err(|e| format!("Invalid encrypted secret encoding: {e}"))?;
    if cipher.is_empty() {
        return Ok(String::new());
    }

    #[cfg(target_os = "windows")]
    unsafe {
        use windows::Win32::Foundation::{LocalFree, HLOCAL};
        use windows::Win32::Security::Cryptography::{CryptUnprotectData, CRYPT_INTEGER_BLOB};

        const CRYPTPROTECT_UI_FORBIDDEN: u32 = 0x1;

        let in_blob = CRYPT_INTEGER_BLOB {
            cbData: cipher.len() as u32,
            pbData: cipher.as_mut_ptr(),
        };
        let mut out_blob = CRYPT_INTEGER_BLOB::default();

        CryptUnprotectData(
            &in_blob,
            None,
            None,
            None,
            None,
            CRYPTPROTECT_UI_FORBIDDEN,
            &mut out_blob,
        )
        .map_err(|e| format!("DPAPI CryptUnprotectData failed: {e}"))?;

        if out_blob.pbData.is_null() {
            return Err("DPAPI CryptUnprotectData returned null buffer".to_string());
        }

        let plain_bytes =
            std::slice::from_raw_parts(out_blob.pbData, out_blob.cbData as usize).to_vec();
        let _ = LocalFree(Some(HLOCAL(out_blob.pbData as *mut core::ffi::c_void)));

        String::from_utf8(plain_bytes).map_err(|e| format!("Decrypted secret is not UTF-8: {e}"))
    }

    #[cfg(not(target_os = "windows"))]
    {
        String::from_utf8(cipher).map_err(|e| format!("Secret is not UTF-8: {e}"))
    }
}
