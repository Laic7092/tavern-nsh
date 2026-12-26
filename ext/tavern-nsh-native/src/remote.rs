use std::time::Duration;

use futures_util::StreamExt;

const MAX_REMOTE_FILE_BYTES: usize = 64 * 1024 * 1024; // 64 MiB

#[derive(Debug, Clone)]
pub struct RemoteFile {
    pub name: String,
    pub content_type: String,
    pub bytes: Vec<u8>,
    pub final_url: String,
}

fn strip_prefix_ci<'a>(text: &'a str, prefix: &str) -> Option<&'a str> {
    let head = text.get(..prefix.len())?;
    if head.eq_ignore_ascii_case(prefix) {
        Some(&text[prefix.len()..])
    } else {
        None
    }
}

fn hex_value(byte: u8) -> Option<u8> {
    match byte {
        b'0'..=b'9' => Some(byte - b'0'),
        b'a'..=b'f' => Some(byte - b'a' + 10),
        b'A'..=b'F' => Some(byte - b'A' + 10),
        _ => None,
    }
}

fn percent_decode(raw: &str) -> String {
    let bytes = raw.as_bytes();
    let mut output = Vec::with_capacity(bytes.len());
    let mut index = 0usize;
    while index < bytes.len() {
        if bytes[index] == b'%' && index + 2 < bytes.len() {
            if let (Some(high), Some(low)) = (
                hex_value(bytes[index + 1]),
                hex_value(bytes[index + 2]),
            ) {
                output.push((high << 4) | low);
                index += 3;
                continue;
            }
        }
        output.push(bytes[index]);
        index += 1;
    }
    String::from_utf8_lossy(&output).to_string()
}

pub fn validate_import_url(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim().trim_matches('"').trim_matches('\'').trim();
    if trimmed.is_empty() {
        return Err("请输入网络链接".to_string());
    }
    if trimmed.chars().any(|c| c.is_whitespace() || c.is_control()) {
        return Err("链接中不能包含空白或控制字符".to_string());
    }
    let rest = strip_prefix_ci(trimmed, "http://")
        .or_else(|| strip_prefix_ci(trimmed, "https://"))
        .ok_or_else(|| "链接必须以 http:// 或 https:// 开头".to_string())?;
    if rest.is_empty() || rest.starts_with('/') || rest.starts_with('?') || rest.starts_with('#') {
        return Err("链接缺少主机名".to_string());
    }
    Ok(trimmed.to_string())
}

fn sanitize_file_name(raw: &str) -> Option<String> {
    let trimmed = raw.trim().trim_matches('"').trim_matches('\'').trim();
    if trimmed.is_empty() {
        return None;
    }
    let base = trimmed.rsplit(['/', '\\']).next().unwrap_or(trimmed).trim();
    if base.is_empty() || base == "." || base == ".." {
        return None;
    }
    let cleaned: String = base
        .chars()
        .filter(|c| !c.is_control())
        .collect::<String>()
        .trim()
        .trim_matches('\0')
        .to_string();
    if cleaned.is_empty() {
        return None;
    }
    let limited: String = cleaned.chars().take(120).collect();
    Some(limited)
}

pub fn file_name_from_url(url: &str) -> Option<String> {
    let without_fragment = url.split('#').next().unwrap_or(url);
    let without_query = without_fragment
        .split('?')
        .next()
        .unwrap_or(without_fragment);
    let after_scheme = without_query
        .split_once("://")
        .map(|(_, rest)| rest)
        .unwrap_or(without_query);
    let path = after_scheme
        .split_once('/')
        .map(|(_, path)| path)
        .unwrap_or("");
    let segment = path.rsplit('/').next().unwrap_or("");
    if segment.is_empty() {
        return None;
    }
    sanitize_file_name(&percent_decode(segment))
}

pub fn file_name_from_content_disposition(header: &str) -> Option<String> {
    for part in header.split(';') {
        let part = part.trim();
        if let Some(value) = strip_prefix_ci(part, "filename*=") {
            let value = value.trim().trim_matches('"');
            let encoded = value
                .split_once("''")
                .map(|(_, encoded)| encoded)
                .unwrap_or(value);
            if let Some(name) = sanitize_file_name(&percent_decode(encoded)) {
                return Some(name);
            }
        }
    }
    for part in header.split(';') {
        let part = part.trim();
        if let Some(value) = strip_prefix_ci(part, "filename=") {
            let value = value.trim().trim_matches('"');
            if let Some(name) = sanitize_file_name(&percent_decode(value)) {
                return Some(name);
            }
        }
    }
    None
}

fn has_extension(name: &str) -> bool {
    let Some((stem, extension)) = name.rsplit_once('.') else {
        return false;
    };
    !stem.trim().is_empty()
        && !extension.is_empty()
        && extension.len() <= 10
        && extension.chars().all(|c| c.is_ascii_alphanumeric())
}

fn is_png_bytes(bytes: &[u8]) -> bool {
    bytes.starts_with(&[0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A])
}

fn looks_like_json(bytes: &[u8]) -> bool {
    matches!(
        bytes
            .iter()
            .copied()
            .skip_while(u8::is_ascii_whitespace)
            .next(),
        Some(b'{') | Some(b'[')
    )
}

fn with_inferred_extension(mut name: String, content_type: &str, bytes: &[u8]) -> String {
    if has_extension(&name) {
        return name;
    }
    let lowered = content_type.to_ascii_lowercase();
    if lowered.contains("image/png") || is_png_bytes(bytes) {
        name.push_str(".png");
    } else if lowered.contains("json") || looks_like_json(bytes) {
        name.push_str(".json");
    }
    name
}

pub async fn fetch_remote_file(raw_url: &str) -> Result<RemoteFile, String> {
    let url = validate_import_url(raw_url)?;
    let client = reqwest::Client::builder()
        .user_agent("TavernNSH/0.1")
        .connect_timeout(Duration::from_secs(15))
        .timeout(Duration::from_secs(90))
        .redirect(reqwest::redirect::Policy::limited(5))
        .build()
        .map_err(|error| format!("无法创建下载客户端：{error}"))?;
    let response = client
        .get(&url)
        .header("accept", "*/*")
        .send()
        .await
        .map_err(|error| format!("无法访问链接：{error}"))?;
    let status = response.status();
    if !status.is_success() {
        let text = response.text().await.unwrap_or_default();
        let excerpt: String = text.chars().take(300).collect();
        let excerpt = excerpt.trim();
        return Err(if excerpt.is_empty() {
            format!("链接返回错误状态 {}", status.as_u16())
        } else {
            format!("链接返回错误状态 {}：{excerpt}", status.as_u16())
        });
    }
    let final_url = response.url().to_string();
    let content_type = response
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|value| value.to_str().ok())
        .unwrap_or("")
        .to_string();
    let disposition = response
        .headers()
        .get(reqwest::header::CONTENT_DISPOSITION)
        .and_then(|value| value.to_str().ok())
        .map(str::to_string);
    if let Some(length) = response.content_length()
        && length > MAX_REMOTE_FILE_BYTES as u64
    {
        return Err(format!(
            "文件太大（超过 {} MiB）",
            MAX_REMOTE_FILE_BYTES / (1024 * 1024)
        ));
    }
    let mut bytes = Vec::new();
    let mut stream = response.bytes_stream();
    while let Some(chunk) = stream.next().await {
        let chunk = chunk.map_err(|error| format!("下载中断：{error}"))?;
        if bytes.len().saturating_add(chunk.len()) > MAX_REMOTE_FILE_BYTES {
            return Err(format!(
                "文件太大（超过 {} MiB）",
                MAX_REMOTE_FILE_BYTES / (1024 * 1024)
            ));
        }
        bytes.extend_from_slice(&chunk);
    }
    let base_name = disposition
        .as_deref()
        .and_then(file_name_from_content_disposition)
        .or_else(|| file_name_from_url(&final_url))
        .or_else(|| file_name_from_url(&url))
        .unwrap_or_else(|| "download".to_string());
    let name = with_inferred_extension(base_name, &content_type, &bytes);
    Ok(RemoteFile {
        name,
        content_type,
        bytes,
        final_url,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validates_http_urls_only() {
        assert_eq!(
            validate_import_url(" https://example.com/card.png ").unwrap(),
            "https://example.com/card.png"
        );
        assert!(validate_import_url("ftp://example.com/card.png").is_err());
        assert!(validate_import_url("file:///tmp/card.png").is_err());
        assert!(validate_import_url("").is_err());
        assert!(validate_import_url("https:///card.png").is_err());
        assert!(validate_import_url("https://example.com/a b.png").is_err());
    }

    #[test]
    fn extracts_names_from_urls_and_headers() {
        assert_eq!(
            file_name_from_url("https://example.com/a/%E8%A7%92%E8%89%B2.png?x=1"),
            Some("角色.png".to_string())
        );
        assert_eq!(
            file_name_from_url("https://example.com/path/"),
            None
        );
        assert_eq!(
            file_name_from_content_disposition(
                "attachment; filename=\"fallback.json\"; filename*=UTF-8''%E5%8D%A1%E7%89%87.png"
            ),
            Some("卡片.png".to_string())
        );
        assert_eq!(
            file_name_from_content_disposition("attachment; filename=card.json"),
            Some("card.json".to_string())
        );
    }

    #[test]
    fn infers_extension_from_content_type_or_bytes() {
        assert_eq!(
            with_inferred_extension("card".to_string(), "image/png", b""),
            "card.png"
        );
        assert_eq!(
            with_inferred_extension("card".to_string(), "application/json", b"{}"),
            "card.json"
        );
        assert_eq!(
            with_inferred_extension("card".to_string(), "", b"  {\"name\":\"A\"}"),
            "card.json"
        );
        assert_eq!(
            with_inferred_extension("card.png".to_string(), "application/json", b"{}"),
            "card.png"
        );
    }

    #[tokio::test]
    async fn downloads_file_and_uses_content_type_for_name() {
        use std::io::{Read, Write};

        let listener = std::net::TcpListener::bind("127.0.0.1:0").expect("listener");
        let address = listener.local_addr().expect("address");
        let server = std::thread::spawn(move || {
            let (mut socket, _) = listener.accept().expect("accept");
            let mut buffer = [0_u8; 4096];
            let count = socket.read(&mut buffer).expect("read");
            let request = String::from_utf8_lossy(&buffer[..count]).to_string();
            let body = r#"{"spec":"chara_card_v2","data":{"name":"Remote"}}"#;
            let response = format!(
                "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                body.len(),
                body
            );
            socket.write_all(response.as_bytes()).expect("write");
            request
        });
        let fetched = fetch_remote_file(&format!("http://{address}/cards/remote"))
            .await
            .expect("download");
        assert_eq!(fetched.name, "remote.json");
        assert!(fetched.content_type.contains("application/json"));
        assert!(String::from_utf8_lossy(&fetched.bytes).contains("Remote"));
        let request = server.join().expect("server");
        assert!(request.starts_with("GET /cards/remote "), "{request}");
    }

    #[tokio::test]
    async fn reports_non_success_status() {
        use std::io::{Read, Write};

        let listener = std::net::TcpListener::bind("127.0.0.1:0").expect("listener");
        let address = listener.local_addr().expect("address");
        let server = std::thread::spawn(move || {
            let (mut socket, _) = listener.accept().expect("accept");
            let mut buffer = [0_u8; 4096];
            let _ = socket.read(&mut buffer);
            let body = "not found";
            let response = format!(
                "HTTP/1.1 404 Not Found\r\nContent-Type: text/plain\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                body.len(),
                body
            );
            socket.write_all(response.as_bytes()).expect("write");
        });
        let error = fetch_remote_file(&format!("http://{address}/missing"))
            .await
            .expect_err("should fail");
        assert!(error.contains("404"), "{error}");
        server.join().expect("server");
    }
}
