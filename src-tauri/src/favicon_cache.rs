use std::fs;
use std::io::Cursor;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use base64::engine::general_purpose::STANDARD as BASE64;
use base64::Engine;
use chrono::Utc;
use image::imageops::FilterType;
use image::{DynamicImage, GenericImageView, ImageFormat, RgbaImage};
use url::Url;

use crate::db::Database;

const MAX_FAVICON_BYTES: usize = 512 * 1024;
const FAVICON_TTL_SECS: i64 = 14 * 86_400;
const TARGET_ICON_SIZE: u32 = 128;

pub fn resolve_favicon_cache_dir(app_data_dir: &Path) -> PathBuf {
    let dir = std::env::var_os("LOCALAPPDATA")
        .map(|base| PathBuf::from(base).join("Kova").join("favicons").join("v2"))
        .unwrap_or_else(|| app_data_dir.join("favicons").join("v2"));
    let _ = fs::create_dir_all(&dir);
    dir
}

fn fnv1a_hex(input: &str) -> String {
    let mut hash: u64 = 0xcbf29ce484222325;
    for &b in input.as_bytes() {
        hash ^= b as u64;
        hash = hash.wrapping_mul(0x100000001b3);
    }
    format!("{hash:016x}")
}

fn origin_and_candidates(raw: &str) -> Option<(String, Vec<String>)> {
    let parsed = Url::parse(raw.trim()).ok()?;
    if !matches!(parsed.scheme(), "http" | "https") {
        return None;
    }
    let host = parsed.host_str()?;
    let origin = match parsed.port() {
        Some(p) => format!("{}://{host}:{p}", parsed.scheme()),
        None => format!("{}://{host}", parsed.scheme()),
    };
    let clean_host = host.trim_start_matches("www.");
    let candidates = vec![
        format!("https://www.google.com/s2/favicons?domain={clean_host}&sz=256"),
        format!("{origin}/apple-touch-icon.png"),
        format!("https://icons.duckduckgo.com/ip3/{clean_host}.ico"),
        format!("{origin}/favicon.ico"),
    ];
    Some((origin, candidates))
}

fn is_svg_bytes(bytes: &[u8], header_ct: Option<&str>) -> bool {
    let ct = header_ct.unwrap_or("").to_ascii_lowercase();
    if ct.contains("image/svg+xml") {
        let head = std::str::from_utf8(&bytes[..bytes.len().min(320)])
            .unwrap_or("")
            .to_ascii_lowercase();
        return head.contains("<svg");
    }
    false
}

/// For multi-frame `.ico` files, tries to extract the largest embedded PNG/image frame directly.
fn extract_largest_ico_frame(bytes: &[u8]) -> Option<DynamicImage> {
    if bytes.len() < 6 || bytes[0..4] != [0x00, 0x00, 0x01, 0x00] {
        return None;
    }
    let count = u16::from_le_bytes([bytes[4], bytes[5]]) as usize;
    if count == 0 || bytes.len() < 6 + count * 16 {
        return None;
    }
    let mut best_score = 0u32;
    let mut best_img: Option<DynamicImage> = None;

    for i in 0..count {
        let off = 6 + i * 16;
        let w = if bytes[off] == 0 { 256u32 } else { bytes[off] as u32 };
        let h = if bytes[off + 1] == 0 { 256u32 } else { bytes[off + 1] as u32 };
        let img_size = u32::from_le_bytes([
            bytes[off + 8],
            bytes[off + 9],
            bytes[off + 10],
            bytes[off + 11],
        ]) as usize;
        let img_offset = u32::from_le_bytes([
            bytes[off + 12],
            bytes[off + 13],
            bytes[off + 14],
            bytes[off + 15],
        ]) as usize;

        if img_offset.saturating_add(img_size) > bytes.len() || img_size < 16 {
            continue;
        }
        let slice = &bytes[img_offset..img_offset + img_size];
        // Embedded PNG frame inside ICO
        if slice.len() >= 8 && slice[..8] == [0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A] {
            if let Ok(decoded) = image::load_from_memory(slice) {
                let (dw, dh) = decoded.dimensions();
                let score = dw.saturating_mul(dh);
                if score > best_score {
                    best_score = score;
                    best_img = Some(decoded);
                }
                continue;
            }
        }
        // Single-entry ICO wrapper for BMP/DIB frame
        let score = w.saturating_mul(h);
        if score > best_score {
            let mut single = Vec::with_capacity(22 + slice.len());
            single.extend_from_slice(&[0x00, 0x00, 0x01, 0x00, 0x01, 0x00]);
            single.extend_from_slice(&bytes[off..off + 12]);
            single.extend_from_slice(&22u32.to_le_bytes());
            single.extend_from_slice(slice);
            if let Ok(decoded) = image::load_from_memory(&single) {
                best_score = score;
                best_img = Some(decoded);
            }
        }
    }

    best_img
}

/// Decodes PNG/ICO/JPEG/WebP bytes, picks highest-res frame for ICO, upscales to crisp 128x128
/// using Lanczos3 + subtle unsharpen (preserving aspect ratio), and encodes as lossless PNG.
pub fn upscale_favicon_bytes_to_png128(bytes: &[u8]) -> Option<Vec<u8>> {
    if bytes.is_empty() {
        return None;
    }
    let decoded = extract_largest_ico_frame(bytes)
        .or_else(|| image::load_from_memory(bytes).ok())?;
    let rgba = decoded.to_rgba8();
    let (orig_w, orig_h) = rgba.dimensions();
    if orig_w == 0 || orig_h == 0 {
        return None;
    }

    let scale = (TARGET_ICON_SIZE as f32 / orig_w as f32)
        .min(TARGET_ICON_SIZE as f32 / orig_h as f32);
    let new_w = ((orig_w as f32 * scale).round() as u32).clamp(1, TARGET_ICON_SIZE);
    let new_h = ((orig_h as f32 * scale).round() as u32).clamp(1, TARGET_ICON_SIZE);

    let resized = if orig_w == new_w && orig_h == new_h {
        rgba
    } else {
        image::imageops::resize(&rgba, new_w, new_h, FilterType::Lanczos3)
    };

    let mut canvas = RgbaImage::new(TARGET_ICON_SIZE, TARGET_ICON_SIZE);
    let offset_x = ((TARGET_ICON_SIZE - new_w) / 2) as i64;
    let offset_y = ((TARGET_ICON_SIZE - new_h) / 2) as i64;
    image::imageops::overlay(&mut canvas, &resized, offset_x, offset_y);

    let final_img = if orig_w < TARGET_ICON_SIZE || orig_h < TARGET_ICON_SIZE {
        image::imageops::unsharpen(&canvas, 0.9, 4)
    } else {
        canvas
    };

    let mut out = Cursor::new(Vec::new());
    DynamicImage::ImageRgba8(final_img)
        .write_to(&mut out, ImageFormat::Png)
        .ok()?;
    Some(out.into_inner())
}

pub async fn get_or_fetch_favicon_data_uri(
    app_data_dir: &Path,
    db: &Arc<Mutex<Database>>,
    raw_url: &str,
) -> Result<Option<String>, String> {
    let Some((origin, candidates)) = origin_and_candidates(raw_url) else {
        return Ok(None);
    };
    let now = Utc::now().timestamp();

    let cached_hit = db
        .lock()
        .ok()
        .and_then(|d| d.get_favicon_cache_entry(&origin).ok().flatten());
    if let Some((path_str, mime, fetched_at)) = cached_hit {
        let is_v2 = path_str.contains("\\v2\\") || path_str.contains("/v2/");
        if is_v2 && now - fetched_at < FAVICON_TTL_SECS {
            let path = PathBuf::from(&path_str);
            if let Ok(bytes) = fs::read(&path) {
                if !bytes.is_empty() && bytes.len() <= MAX_FAVICON_BYTES {
                    return Ok(Some(format!("data:{mime};base64,{}", BASE64.encode(&bytes))));
                }
            }
        }
    }

    let client = reqwest::Client::builder()
        .user_agent(concat!("Kova/", env!("CARGO_PKG_VERSION")))
        .timeout(Duration::from_secs(7))
        .build()
        .map_err(|e| e.to_string())?;

    for candidate in candidates {
        let resp = match client.get(&candidate).send().await {
            Ok(r) if r.status().is_success() => r,
            _ => continue,
        };
        if resp.content_length().unwrap_or(0) > MAX_FAVICON_BYTES as u64 {
            continue;
        }
        let header_ct = resp
            .headers()
            .get(reqwest::header::CONTENT_TYPE)
            .and_then(|v| v.to_str().ok())
            .map(str::to_string);
        let Ok(bytes) = resp.bytes().await else {
            continue;
        };
        if bytes.is_empty() || bytes.len() > MAX_FAVICON_BYTES {
            continue;
        }

        let (stored_bytes, mime, ext) = if is_svg_bytes(&bytes, header_ct.as_deref()) {
            (bytes.to_vec(), "image/svg+xml", "svg")
        } else if let Some(png128) = upscale_favicon_bytes_to_png128(&bytes) {
            (png128, "image/png", "png")
        } else {
            continue;
        };

        let cache_dir = resolve_favicon_cache_dir(app_data_dir);
        let file_path = cache_dir.join(format!("{}.{ext}", fnv1a_hex(&origin)));
        if let Err(err) = fs::write(&file_path, &stored_bytes) {
            eprintln!("[Kova][favicon] Failed writing cache file: {err}");
            return Ok(None);
        }

        if let Ok(d) = db.lock() {
            let _ = d.upsert_favicon_cache_entry(
                &origin,
                &file_path.to_string_lossy(),
                mime,
                now,
            );
        }
        return Ok(Some(format!(
            "data:{mime};base64,{}",
            BASE64.encode(&stored_bytes)
        )));
    }

    Ok(None)
}

pub fn clear_all_cached_favicons(
    app_data_dir: &Path,
    db: &Arc<Mutex<Database>>,
) -> Result<(), String> {
    let dir = resolve_favicon_cache_dir(app_data_dir);
    if dir.is_dir() {
        if let Ok(entries) = fs::read_dir(&dir) {
            for entry in entries.flatten() {
                let _ = fs::remove_file(entry.path());
            }
        }
    }
    let d = db.lock().map_err(|e| e.to_string())?;
    d.clear_favicon_cache()
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::Rgba;

    #[test]
    fn upscales_16x16_png_to_128x128_png() {
        let mut tiny = RgbaImage::new(16, 16);
        for y in 0..16 {
            for x in 0..16 {
                tiny.put_pixel(x, y, Rgba([56, 189, 248, 255]));
            }
        }
        let mut raw = Cursor::new(Vec::new());
        DynamicImage::ImageRgba8(tiny)
            .write_to(&mut raw, ImageFormat::Png)
            .unwrap();

        let upscaled = upscale_favicon_bytes_to_png128(&raw.into_inner())
            .expect("should upscale 16x16 PNG");
        let decoded = image::load_from_memory(&upscaled).expect("valid output PNG");
        assert_eq!(decoded.dimensions(), (128, 128));
    }
}
