use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};

use base64::{Engine as _, engine::general_purpose::STANDARD as BASE64};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use crate::storage::AppState;

static MEDIA_SEQ: AtomicU64 = AtomicU64::new(1);

fn default_image_size() -> String {
    "1024x1024".to_string()
}

fn default_tts_voice() -> String {
    "alloy".to_string()
}

fn default_tts_format() -> String {
    "mp3".to_string()
}

fn default_stt_language() -> String {
    "zh".to_string()
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct ImageSettings {
    #[serde(default)]
    pub base_url: String,
    #[serde(default)]
    pub model: String,
    #[serde(default = "default_image_size")]
    pub size: String,
}

impl Default for ImageSettings {
    fn default() -> Self {
        Self {
            base_url: String::new(),
            model: String::new(),
            size: default_image_size(),
        }
    }
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct TtsSettings {
    #[serde(default)]
    pub base_url: String,
    #[serde(default)]
    pub model: String,
    #[serde(default = "default_tts_voice")]
    pub voice: String,
    #[serde(default = "default_tts_format")]
    pub format: String,
}

impl Default for TtsSettings {
    fn default() -> Self {
        Self {
            base_url: String::new(),
            model: String::new(),
            voice: default_tts_voice(),
            format: default_tts_format(),
        }
    }
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct SttSettings {
    #[serde(default)]
    pub base_url: String,
    #[serde(default)]
    pub model: String,
    #[serde(default = "default_stt_language")]
    pub language: String,
}

impl Default for SttSettings {
    fn default() -> Self {
        Self {
            base_url: String::new(),
            model: String::new(),
            language: default_stt_language(),
        }
    }
}

#[derive(Clone, Debug, Serialize, Deserialize, Default)]
pub struct MediaSettings {
    #[serde(default)]
    pub image: ImageSettings,
    #[serde(default)]
    pub tts: TtsSettings,
    #[serde(default)]
    pub stt: SttSettings,
}

fn media_path(root: &Path) -> PathBuf {
    root.join("tavern-nsh").join("media.json")
}

pub async fn load(root: &Path) -> MediaSettings {
    match tokio::fs::read_to_string(media_path(root)).await {
        Ok(raw) => serde_json::from_str::<MediaSettings>(&raw).unwrap_or_default(),
        Err(_) => MediaSettings::default(),
    }
}

pub async fn save(root: &Path, settings: &MediaSettings) -> Result<(), String> {
    let path = media_path(root);
    if let Some(parent) = path.parent() {
        tokio::fs::create_dir_all(parent)
            .await
            .map_err(|error| error.to_string())?;
    }
    let raw = serde_json::to_string_pretty(settings).map_err(|error| error.to_string())?;
    tokio::fs::write(path, raw)
        .await
        .map_err(|error| error.to_string())
}

fn validate_endpoint(raw: &str, _label: &str) -> Result<String, String> {
    let value = raw.trim();
    if value.is_empty() {
        return Ok(String::new());
    }
    crate::provider::validate_endpoint_url(value)?;
    Ok(value.trim_end_matches('/').to_string())
}

fn patch_string(
    source: &serde_json::Map<String, Value>,
    key: &str,
    target: &mut String,
    label: &str,
) -> Result<(), String> {
    let Some(value) = source.get(key) else {
        return Ok(());
    };
    let text = value
        .as_str()
        .ok_or_else(|| format!("{label} 需要是字符串"))?
        .trim();
    *target = text.to_string();
    Ok(())
}

pub async fn apply_patch(
    state: &AppState,
    settings: &mut MediaSettings,
    patch: &Value,
) -> Result<(), String> {
    let source = patch
        .as_object()
        .ok_or_else(|| "媒体设置格式无效".to_string())?;
    if let Some(value) = source.get("image") {
        let section = value
            .as_object()
            .ok_or_else(|| "image 设置需要是对象".to_string())?;
        if section.contains_key("base_url") {
            let raw = section
                .get("base_url")
                .and_then(Value::as_str)
                .ok_or_else(|| "image.base_url 需要是字符串".to_string())?;
            settings.image.base_url = validate_endpoint(raw, "image.base_url")?;
        }
        patch_string(section, "model", &mut settings.image.model, "image.model")?;
        patch_string(section, "size", &mut settings.image.size, "image.size")?;
        if settings.image.size.trim().is_empty() {
            settings.image.size = default_image_size();
        }
        if let Some(key) = section.get("api_key").and_then(Value::as_str) {
            let key = key.trim();
            if !key.is_empty() {
                state.write_secret("media_image", key).await?;
            }
        }
    }
    if let Some(value) = source.get("tts") {
        let section = value
            .as_object()
            .ok_or_else(|| "tts 设置需要是对象".to_string())?;
        if section.contains_key("base_url") {
            let raw = section
                .get("base_url")
                .and_then(Value::as_str)
                .ok_or_else(|| "tts.base_url 需要是字符串".to_string())?;
            settings.tts.base_url = validate_endpoint(raw, "tts.base_url")?;
        }
        patch_string(section, "model", &mut settings.tts.model, "tts.model")?;
        patch_string(section, "voice", &mut settings.tts.voice, "tts.voice")?;
        patch_string(section, "format", &mut settings.tts.format, "tts.format")?;
        if settings.tts.voice.trim().is_empty() {
            settings.tts.voice = default_tts_voice();
        }
        if settings.tts.format.trim().is_empty() {
            settings.tts.format = default_tts_format();
        }
        if let Some(key) = section.get("api_key").and_then(Value::as_str) {
            let key = key.trim();
            if !key.is_empty() {
                state.write_secret("media_tts", key).await?;
            }
        }
    }
    if let Some(value) = source.get("stt") {
        let section = value
            .as_object()
            .ok_or_else(|| "stt 设置需要是对象".to_string())?;
        if section.contains_key("base_url") {
            let raw = section
                .get("base_url")
                .and_then(Value::as_str)
                .ok_or_else(|| "stt.base_url 需要是字符串".to_string())?;
            settings.stt.base_url = validate_endpoint(raw, "stt.base_url")?;
        }
        patch_string(section, "model", &mut settings.stt.model, "stt.model")?;
        patch_string(
            section,
            "language",
            &mut settings.stt.language,
            "stt.language",
        )?;
        if settings.stt.language.trim().is_empty() {
            settings.stt.language = default_stt_language();
        }
        if let Some(key) = section.get("api_key").and_then(Value::as_str) {
            let key = key.trim();
            if !key.is_empty() {
                state.write_secret("media_stt", key).await?;
            }
        }
    }
    Ok(())
}

async fn has_secret(state: &AppState, key: &str) -> bool {
    state
        .read_secret(key)
        .await
        .ok()
        .flatten()
        .is_some_and(|value| !value.trim().is_empty())
}

pub async fn settings_view(state: &AppState, settings: &MediaSettings) -> Value {
    json!({
        "image": {
            "base_url": settings.image.base_url,
            "model": settings.image.model,
            "size": settings.image.size,
            "has_key": has_secret(state, "media_image").await,
        },
        "tts": {
            "base_url": settings.tts.base_url,
            "model": settings.tts.model,
            "voice": settings.tts.voice,
            "format": settings.tts.format,
            "has_key": has_secret(state, "media_tts").await,
        },
        "stt": {
            "base_url": settings.stt.base_url,
            "model": settings.stt.model,
            "language": settings.stt.language,
            "has_key": has_secret(state, "media_stt").await,
        }
    })
}

pub fn defaults_view() -> Value {
    json!({
        "image": {
            "base_url": "",
            "model": "",
            "size": default_image_size(),
            "has_key": false,
        },
        "tts": {
            "base_url": "",
            "model": "",
            "voice": default_tts_voice(),
            "format": default_tts_format(),
            "has_key": false,
        },
        "stt": {
            "base_url": "",
            "model": "",
            "language": default_stt_language(),
            "has_key": false,
        }
    })
}

pub async fn settings_view_json(state: &AppState, settings: &MediaSettings) -> Result<String, String> {
    serde_json::to_string(&settings_view(state, settings).await).map_err(|error| error.to_string())
}

fn endpoint_url(base_url: &str, suffix: &str) -> Result<String, String> {
    let base = base_url.trim().trim_end_matches('/');
    if base.is_empty() {
        return Err("请先在设置中配置媒体接口 Base URL".to_string());
    }
    if !base.starts_with("http://") && !base.starts_with("https://") {
        return Err("Base URL 必须以 http:// 或 https:// 开头".to_string());
    }
    if base.ends_with(suffix) {
        Ok(base.to_string())
    } else {
        Ok(format!("{base}{suffix}"))
    }
}

fn auth_headers(api_key: &str) -> Vec<(String, String)> {
    let mut headers = vec![("content-type".to_string(), "application/json".to_string())];
    if !api_key.trim().is_empty() {
        headers.push((
            "authorization".to_string(),
            format!("Bearer {}", api_key.trim()),
        ));
    }
    headers
}

pub struct ImageRequest {
    pub url: String,
    pub headers: Vec<(String, String)>,
    pub body: Value,
}

pub fn build_image_request(
    settings: &ImageSettings,
    api_key: &str,
    prompt: &str,
    size_override: &str,
) -> Result<ImageRequest, String> {
    let prompt = prompt.trim();
    if prompt.is_empty() {
        return Err("生图提示词不能为空".to_string());
    }
    let model = settings.model.trim();
    if model.is_empty() {
        return Err("请先配置生图模型".to_string());
    }
    let url = endpoint_url(&settings.base_url, "/images/generations")?;
    let size = if size_override.trim().is_empty() {
        let configured = settings.size.trim();
        if configured.is_empty() {
            "1024x1024"
        } else {
            configured
        }
    } else {
        size_override.trim()
    };
    let body = json!({
        "model": model,
        "prompt": prompt,
        "n": 1,
        "size": size,
        "response_format": "b64_json"
    });
    Ok(ImageRequest {
        url,
        headers: auth_headers(api_key),
        body,
    })
}

pub struct SpeechRequest {
    pub url: String,
    pub headers: Vec<(String, String)>,
    pub body: Value,
}

pub fn build_speech_request(
    settings: &TtsSettings,
    api_key: &str,
    text: &str,
    voice_override: &str,
    format_override: &str,
) -> Result<SpeechRequest, String> {
    let text = text.trim();
    if text.is_empty() {
        return Err("语音文本不能为空".to_string());
    }
    let model = settings.model.trim();
    if model.is_empty() {
        return Err("请先配置 TTS 模型".to_string());
    }
    let url = endpoint_url(&settings.base_url, "/audio/speech")?;
    let voice = {
        let chosen = if voice_override.trim().is_empty() {
            settings.voice.trim()
        } else {
            voice_override.trim()
        };
        if chosen.is_empty() { "alloy" } else { chosen }
    };
    let format = {
        let chosen = if format_override.trim().is_empty() {
            settings.format.trim()
        } else {
            format_override.trim()
        };
        if chosen.is_empty() { "mp3" } else { chosen }
    };
    let body = json!({
        "model": model,
        "input": text,
        "voice": voice,
        "response_format": format
    });
    Ok(SpeechRequest {
        url,
        headers: auth_headers(api_key),
        body,
    })
}

pub struct TranscriptionRequest {
    pub url: String,
    pub headers: Vec<(String, String)>,
    pub body: Vec<u8>,
}

fn audio_mime(name: &str) -> &'static str {
    let lower = name.to_ascii_lowercase();
    if lower.ends_with(".wav") {
        "audio/wav"
    } else if lower.ends_with(".mp3") {
        "audio/mpeg"
    } else if lower.ends_with(".m4a") || lower.ends_with(".mp4") {
        "audio/mp4"
    } else if lower.ends_with(".ogg") || lower.ends_with(".oga") {
        "audio/ogg"
    } else if lower.ends_with(".flac") {
        "audio/flac"
    } else if lower.ends_with(".webm") {
        "audio/webm"
    } else {
        "application/octet-stream"
    }
}

fn sanitize_filename(name: &str) -> String {
    let cleaned: String = name
        .trim()
        .chars()
        .map(|ch| {
            if ch.is_control() || matches!(ch, '"' | '\r' | '\n' | '\\' | '/') {
                '_'
            } else {
                ch
            }
        })
        .collect();
    if cleaned.is_empty() {
        "audio.wav".to_string()
    } else {
        cleaned
    }
}

pub fn build_transcription_request(
    settings: &SttSettings,
    api_key: &str,
    file_name: &str,
    bytes: &[u8],
    language_override: &str,
) -> Result<TranscriptionRequest, String> {
    if bytes.is_empty() {
        return Err("音频内容为空".to_string());
    }
    let model = settings.model.trim();
    if model.is_empty() {
        return Err("请先配置 STT 模型".to_string());
    }
    let url = endpoint_url(&settings.base_url, "/audio/transcriptions")?;
    let boundary = format!(
        "----TavernNSH{:x}{:x}",
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|duration| duration.as_nanos())
            .unwrap_or(0),
        MEDIA_SEQ.fetch_add(1, Ordering::Relaxed)
    );
    let mut body: Vec<u8> = Vec::new();
    let mut push_field = |name: &str, value: &str| {
        body.extend_from_slice(format!("--{boundary}\r\n").as_bytes());
        body.extend_from_slice(
            format!("Content-Disposition: form-data; name=\"{name}\"\r\n\r\n").as_bytes(),
        );
        body.extend_from_slice(value.as_bytes());
        body.extend_from_slice(b"\r\n");
    };
    push_field("model", model);
    let language = if language_override.trim().is_empty() {
        settings.language.trim()
    } else {
        language_override.trim()
    };
    if !language.is_empty() {
        push_field("language", language);
    }
    push_field("response_format", "json");
    let filename = sanitize_filename(file_name);
    body.extend_from_slice(format!("--{boundary}\r\n").as_bytes());
    body.extend_from_slice(
        format!(
            "Content-Disposition: form-data; name=\"file\"; filename=\"{filename}\"\r\n"
        )
        .as_bytes(),
    );
    body.extend_from_slice(format!("Content-Type: {}\r\n\r\n", audio_mime(&filename)).as_bytes());
    body.extend_from_slice(bytes);
    body.extend_from_slice(b"\r\n");
    body.extend_from_slice(format!("--{boundary}--\r\n").as_bytes());
    let mut headers = vec![(
        "content-type".to_string(),
        format!("multipart/form-data; boundary={boundary}"),
    )];
    if !api_key.trim().is_empty() {
        headers.push((
            "authorization".to_string(),
            format!("Bearer {}", api_key.trim()),
        ));
    }
    Ok(TranscriptionRequest { url, headers, body })
}

fn generated_dir(root: &Path, subdir: &str) -> PathBuf {
    root.join("default-user")
        .join("generated")
        .join(subdir)
}

fn next_media_stamp() -> (u64, u64) {
    let millis = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|duration| duration.as_millis() as u64)
        .unwrap_or(0);
    (millis, MEDIA_SEQ.fetch_add(1, Ordering::Relaxed))
}

fn image_extension(mime: &str) -> &'static str {
    match mime.trim().to_ascii_lowercase().as_str() {
        "image/jpeg" | "image/jpg" => "jpg",
        "image/webp" => "webp",
        "image/gif" => "gif",
        _ => "png",
    }
}

fn parse_data_url(value: &str) -> Option<(String, Vec<u8>)> {
    let rest = value.strip_prefix("data:")?;
    let (meta, encoded) = rest.split_once(',')?;
    let mime = meta.split(';').next().unwrap_or("image/png").trim().to_string();
    if !meta.contains(";base64") {
        return None;
    }
    let bytes = BASE64.decode(encoded.trim()).ok()?;
    Some((mime, bytes))
}

fn client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .user_agent("TavernNSH/0.1")
        .connect_timeout(std::time::Duration::from_secs(20))
        .timeout(std::time::Duration::from_secs(120))
        .build()
        .map_err(|error| error.to_string())
}

fn response_error(status: reqwest::StatusCode, text: &str) -> String {
    let excerpt: String = text.chars().take(400).collect();
    format!("请求失败（{status}）：{excerpt}")
}

async fn fetch_url_bytes(url: &str) -> Result<(String, Vec<u8>), String> {
    let response = client()?
        .get(url)
        .send()
        .await
        .map_err(|error| error.to_string())?;
    let status = response.status();
    let mime = response
        .headers()
        .get("content-type")
        .and_then(|value| value.to_str().ok())
        .unwrap_or("image/png")
        .split(';')
        .next()
        .unwrap_or("image/png")
        .to_string();
    let bytes = response.bytes().await.map_err(|error| error.to_string())?;
    if !status.is_success() {
        let text = String::from_utf8_lossy(&bytes);
        return Err(response_error(status, &text));
    }
    Ok((mime, bytes.to_vec()))
}

pub async fn generate_image(
    state: &AppState,
    prompt: &str,
    size_override: &str,
) -> Result<String, String> {
    let settings = load(&state.root).await;
    let api_key = state
        .read_secret("media_image")
        .await?
        .unwrap_or_default();
    let request = build_image_request(&settings.image, &api_key, prompt, size_override)?;
    let mut builder = client()?.post(&request.url);
    for (name, value) in &request.headers {
        builder = builder.header(name, value);
    }
    let response = builder
        .json(&request.body)
        .send()
        .await
        .map_err(|error| format!("生图请求失败：{error}"))?;
    let status = response.status();
    let text = response.text().await.map_err(|error| error.to_string())?;
    if !status.is_success() {
        return Err(format!(
            "生图失败：{}",
            response_error(status, &text)
        ));
    }
    let payload: Value =
        serde_json::from_str(&text).map_err(|error| format!("生图响应无效：{error}"))?;
    let first = payload
        .get("data")
        .and_then(Value::as_array)
        .and_then(|items| items.first())
        .ok_or_else(|| "生图响应缺少图片数据".to_string())?;
    let (mime, bytes) = if let Some(encoded) = first.get("b64_json").and_then(Value::as_str) {
        let trimmed = encoded.trim();
        if let Some((mime, bytes)) = parse_data_url(trimmed) {
            (mime, bytes)
        } else {
            let bytes = BASE64
                .decode(trimmed)
                .map_err(|_| "生图响应 base64 无效".to_string())?;
            ("image/png".to_string(), bytes)
        }
    } else if let Some(url) = first.get("url").and_then(Value::as_str) {
        if let Some(parsed) = parse_data_url(url) {
            parsed
        } else {
            fetch_url_bytes(url).await?
        }
    } else {
        return Err("生图响应不包含 b64_json 或 url".to_string());
    };
    if bytes.is_empty() {
        return Err("生图响应返回了空图片".to_string());
    }
    let (millis, seq) = next_media_stamp();
    let ext = image_extension(&mime);
    let file_name = format!("generated-{millis}-{seq}.{ext}");
    let dir = generated_dir(&state.root, "images");
    tokio::fs::create_dir_all(&dir)
        .await
        .map_err(|error| error.to_string())?;
    let path = dir.join(&file_name);
    tokio::fs::write(&path, &bytes)
        .await
        .map_err(|error| error.to_string())?;
    let attachment = json!({
        "id": format!("generated-{millis}-{seq}"),
        "name": file_name,
        "mime": mime,
        "size": bytes.len(),
        "path": path.to_string_lossy(),
        "data_url": format!("data:{mime};base64,{}", BASE64.encode(&bytes)),
        "source": "generated",
        "prompt": prompt.trim(),
        "model": settings.image.model,
    });
    serde_json::to_string(&json!({
        "attachment": attachment,
        "model": settings.image.model,
        "prompt": prompt.trim(),
    }))
    .map_err(|error| error.to_string())
}

pub async fn synthesize_speech(
    state: &AppState,
    text: &str,
    voice_override: &str,
    format_override: &str,
) -> Result<String, String> {
    let settings = load(&state.root).await;
    let api_key = state.read_secret("media_tts").await?.unwrap_or_default();
    let request =
        build_speech_request(&settings.tts, &api_key, text, voice_override, format_override)?;
    let mut builder = client()?.post(&request.url);
    for (name, value) in &request.headers {
        builder = builder.header(name, value);
    }
    let response = builder
        .json(&request.body)
        .send()
        .await
        .map_err(|error| format!("语音请求失败：{error}"))?;
    let status = response.status();
    if !status.is_success() {
        let body = response.text().await.unwrap_or_default();
        return Err(format!(
            "语音合成失败：{}",
            response_error(status, &body)
        ));
    }
    let mime = response
        .headers()
        .get("content-type")
        .and_then(|value| value.to_str().ok())
        .unwrap_or("audio/mpeg")
        .split(';')
        .next()
        .unwrap_or("audio/mpeg")
        .to_string();
    let bytes = response
        .bytes()
        .await
        .map_err(|error| error.to_string())?
        .to_vec();
    if bytes.is_empty() {
        return Err("语音合成返回了空音频".to_string());
    }
    let format = {
        let chosen = if format_override.trim().is_empty() {
            settings.tts.format.trim()
        } else {
            format_override.trim()
        };
        if chosen.is_empty() { "mp3" } else { chosen }
    };
    let (millis, seq) = next_media_stamp();
    let extension = match format.to_ascii_lowercase().as_str() {
        "wav" => "wav",
        "opus" => "opus",
        "aac" => "aac",
        "flac" => "flac",
        _ => "mp3",
    };
    let dir = generated_dir(&state.root, "audio");
    tokio::fs::create_dir_all(&dir)
        .await
        .map_err(|error| error.to_string())?;
    let file_name = format!("speech-{millis}-{seq}.{extension}");
    let path = dir.join(&file_name);
    tokio::fs::write(&path, &bytes)
        .await
        .map_err(|error| error.to_string())?;
    let voice = {
        let chosen = if voice_override.trim().is_empty() {
            settings.tts.voice.trim()
        } else {
            voice_override.trim()
        };
        if chosen.is_empty() { "alloy" } else { chosen }
    };
    serde_json::to_string(&json!({
        "path": path.to_string_lossy(),
        "data_url": format!("data:{mime};base64,{}", BASE64.encode(&bytes)),
        "mime": mime,
        "size": bytes.len(),
        "format": format,
        "voice": voice,
        "model": settings.tts.model,
        "file_name": file_name,
    }))
    .map_err(|error| error.to_string())
}

pub async fn transcribe_audio(
    state: &AppState,
    file_name: &str,
    bytes: &[u8],
    language_override: &str,
) -> Result<String, String> {
    let settings = load(&state.root).await;
    let api_key = state.read_secret("media_stt").await?.unwrap_or_default();
    let request = build_transcription_request(
        &settings.stt,
        &api_key,
        file_name,
        bytes,
        language_override,
    )?;
    let mut builder = client()?.post(&request.url);
    for (name, value) in &request.headers {
        builder = builder.header(name, value);
    }
    let response = builder
        .body(request.body)
        .send()
        .await
        .map_err(|error| format!("语音转写请求失败：{error}"))?;
    let status = response.status();
    let text = response.text().await.map_err(|error| error.to_string())?;
    if !status.is_success() {
        return Err(format!(
            "语音转写失败：{}",
            response_error(status, &text)
        ));
    }
    let transcript = match serde_json::from_str::<Value>(&text) {
        Ok(value) => value
            .get("text")
            .and_then(Value::as_str)
            .map(str::to_string)
            .unwrap_or(text.trim().to_string()),
        Err(_) => text.trim().to_string(),
    };
    serde_json::to_string(&json!({ "text": transcript })).map_err(|error| error.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::storage::AppState;

    #[test]
    fn image_speech_and_transcription_requests_are_shaped_for_openai_compatible_apis() {
        let image = build_image_request(
            &ImageSettings {
                base_url: "https://api.example.com/v1".to_string(),
                model: "gpt-image-1".to_string(),
                size: "1024x1024".to_string(),
            },
            "sk-image",
            "  a quiet library  ",
            "",
        )
        .expect("image request");
        assert_eq!(image.url, "https://api.example.com/v1/images/generations");
        assert!(
            image
                .headers
                .iter()
                .any(|(name, value)| name == "authorization" && value == "Bearer sk-image")
        );
        assert_eq!(image.body["model"], "gpt-image-1");
        assert_eq!(image.body["prompt"], "a quiet library");
        assert_eq!(image.body["size"], "1024x1024");
        assert_eq!(image.body["response_format"], "b64_json");
        assert!(build_image_request(&ImageSettings::default(), "", "x", "").is_err());
        assert!(
            build_image_request(
                &ImageSettings {
                    base_url: "https://api.example.com/v1".to_string(),
                    model: "m".to_string(),
                    size: "".to_string(),
                },
                "",
                "   ",
                "",
            )
            .is_err()
        );

        let speech = build_speech_request(
            &TtsSettings {
                base_url: "https://api.example.com/v1/audio/speech".to_string(),
                model: "tts-1".to_string(),
                voice: "nova".to_string(),
                format: "wav".to_string(),
            },
            "sk-tts",
            "你好",
            "",
            "",
        )
        .expect("speech request");
        assert_eq!(speech.url, "https://api.example.com/v1/audio/speech");
        assert_eq!(speech.body["model"], "tts-1");
        assert_eq!(speech.body["voice"], "nova");
        assert_eq!(speech.body["response_format"], "wav");
        assert_eq!(speech.body["input"], "你好");

        let transcription = build_transcription_request(
            &SttSettings {
                base_url: "https://api.example.com/v1".to_string(),
                model: "whisper-1".to_string(),
                language: "zh".to_string(),
            },
            "sk-stt",
            "voice.wav",
            b"RIFFdata",
            "",
        )
        .expect("transcription request");
        assert_eq!(
            transcription.url,
            "https://api.example.com/v1/audio/transcriptions"
        );
        let content_type = transcription
            .headers
            .iter()
            .find(|(name, _)| name == "content-type")
            .map(|(_, value)| value.clone())
            .expect("multipart header");
        assert!(content_type.starts_with("multipart/form-data; boundary="));
        let body = String::from_utf8_lossy(&transcription.body);
        assert!(body.contains("name=\"model\"\r\n\r\nwhisper-1"));
        assert!(body.contains("name=\"language\"\r\n\r\nzh"));
        assert!(body.contains("filename=\"voice.wav\""));
        assert!(body.contains("Content-Type: audio/wav"));
        assert!(body.contains("RIFFdata"));
    }

    #[tokio::test]
    async fn media_settings_persist_secrets_and_validate_urls() {
        let root = std::env::temp_dir().join(format!("tavern-media-{}", crate::next_id()));
        let state = AppState::new(root.clone());
        state.initialize().await.expect("initialize");
        let mut settings = MediaSettings::default();
        apply_patch(
            &state,
            &mut settings,
            &json!({
                "image": { "base_url": "https://img.example/v1/", "model": "gpt-image-1", "size": "512x512", "api_key": "sk-img" },
                "tts": { "base_url": "https://audio.example/v1", "model": "tts-1", "voice": "alloy", "format": "mp3", "api_key": "sk-tts" },
                "stt": { "base_url": "https://audio.example/v1", "model": "whisper-1", "language": "zh", "api_key": "sk-stt" }
            }),
        )
        .await
        .expect("apply media patch");
        save(&root, &settings).await.expect("save media");
        let loaded = load(&root).await;
        assert_eq!(loaded.image.base_url, "https://img.example/v1");
        assert_eq!(loaded.image.size, "512x512");
        assert_eq!(loaded.tts.voice, "alloy");
        assert_eq!(loaded.stt.model, "whisper-1");
        let view: Value = serde_json::from_str(
            &settings_view_json(&state, &loaded)
                .await
                .expect("view"),
        )
        .expect("view json");
        assert_eq!(view["image"]["has_key"], true);
        assert_eq!(view["tts"]["has_key"], true);
        assert_eq!(view["stt"]["has_key"], true);
        assert!(view["image"].get("api_key").is_none());

        // Blank API key preserves the stored secret.
        apply_patch(
            &state,
            &mut settings,
            &json!({ "image": { "base_url": "http://127.0.0.1:9/v1", "api_key": "" } }),
        )
        .await
        .expect("blank key");
        assert_eq!(state.read_secret("media_image").await.unwrap().as_deref(), Some("sk-img"));
        assert!(apply_patch(&state, &mut settings, &json!({ "image": { "base_url": "ftp://bad" } })).await.is_err());
        apply_patch(&state, &mut settings, &json!({ "image": { "base_url": "" } }))
            .await
            .expect("clear url");
        assert!(generate_image(&state, "x", "").await.is_err());
        let _ = tokio::fs::remove_dir_all(root).await;
    }
    #[test]
    fn media_defaults_expose_canonical_values() {
        let defaults = defaults_view();
        assert_eq!(defaults["image"]["size"], "1024x1024");
        assert_eq!(defaults["tts"]["voice"], "alloy");
        assert_eq!(defaults["tts"]["format"], "mp3");
        assert_eq!(defaults["stt"]["language"], "zh");
        assert_eq!(defaults["image"]["has_key"], false);
    }

}
