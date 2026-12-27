use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};

use base64::{Engine as _, engine::general_purpose::STANDARD as BASE64};
use serde_json::{Value, json};

pub const MAX_ATTACHMENT_BYTES: usize = 20 * 1024 * 1024;

static ATTACHMENT_SEQ: AtomicU64 = AtomicU64::new(1);

pub fn mime_for_name(name: &str) -> &'static str {
    let Some(index) = name.rfind('.') else {
        return "application/octet-stream";
    };
    let ext = name[index + 1..].trim().to_ascii_lowercase();
    match ext.as_str() {
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "webp" => "image/webp",
        "gif" => "image/gif",
        "bmp" => "image/bmp",
        "txt" => "text/plain",
        "md" => "text/markdown",
        "json" => "application/json",
        "pdf" => "application/pdf",
        "mp3" => "audio/mpeg",
        "wav" => "audio/wav",
        "m4a" => "audio/mp4",
        "ogg" => "audio/ogg",
        "webm" => "audio/webm",
        _ => "application/octet-stream",
    }
}

/// Shared rule for deciding whether an attachment renders/sends as an image.
pub fn is_image_attachment(attachment: &Value) -> bool {
    let mime = attachment
        .get("mime")
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_ascii_lowercase();
    let data_url = attachment
        .get("data_url")
        .and_then(Value::as_str)
        .unwrap_or("")
        .trim();
    mime.starts_with("image/") || data_url.to_ascii_lowercase().starts_with("data:image/")
}

fn now_millis() -> u128 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_millis())
        .unwrap_or(0)
}

pub fn create_attachment_from_bytes(
    name: &str,
    bytes: &[u8],
    mime: &str,
) -> Result<Value, String> {
    if bytes.len() > MAX_ATTACHMENT_BYTES {
        return Err("附件过大（最多 20 MB）".to_string());
    }
    let seq = ATTACHMENT_SEQ.fetch_add(1, Ordering::Relaxed);
    let trimmed_name = name.trim();
    let resolved_name = if trimmed_name.is_empty() {
        format!("附件 {seq}")
    } else {
        trimmed_name.to_string()
    };
    let resolved_mime = mime.trim();
    let resolved_mime = if resolved_mime.is_empty() {
        mime_for_name(&resolved_name)
    } else {
        resolved_mime
    };
    let data_url = format!(
        "data:{resolved_mime};base64,{}",
        BASE64.encode(bytes)
    );
    Ok(json!({
        "id": format!("att-{}-{seq}", now_millis()),
        "name": resolved_name,
        "mime": resolved_mime,
        "size": bytes.len(),
        "data_url": data_url,
        "source": "local"
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn infers_mime_and_creates_attachment() {
        assert_eq!(mime_for_name("scene.PNG"), "image/png");
        assert_eq!(mime_for_name("unknown"), "application/octet-stream");
        let value = create_attachment_from_bytes("scene.png", &[1, 2, 3], "")
            .expect("attachment");
        assert_eq!(value["mime"], "image/png");
        assert_eq!(value["size"], 3);
        assert_eq!(value["source"], "local");
        assert!(value["data_url"]
            .as_str()
            .unwrap_or("")
            .starts_with("data:image/png;base64,"));
        assert!(is_image_attachment(&value));
        assert!(!is_image_attachment(&json!({
            "name": "notes.txt",
            "mime": "text/plain",
            "data_url": "data:text/plain;base64,QQ=="
        })));
        assert!(create_attachment_from_bytes("big.bin", &vec![0; MAX_ATTACHMENT_BYTES + 1], "").is_err());
    }
}
