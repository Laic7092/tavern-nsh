use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use base64::{Engine as _, engine::general_purpose::STANDARD as BASE64};
use serde::{Deserialize, Serialize};
use serde_json::json;

use crate::storage::safe_stem;

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct SpriteRecord {
    pub file: String,
    #[serde(default)]
    pub name: String,
    #[serde(default)]
    pub mime: String,
    #[serde(default)]
    pub size: u64,
    #[serde(default)]
    pub updated_at: u64,
}

#[derive(Clone, Debug, Serialize, Deserialize, Default)]
pub struct SpriteLibrary {
    #[serde(default)]
    pub default: Option<SpriteRecord>,
    #[serde(default)]
    pub emotions: BTreeMap<String, SpriteRecord>,
}

#[derive(Clone, Debug, Serialize)]
pub struct SpriteAssetView {
    pub emotion: String,
    pub file: String,
    pub name: String,
    pub mime: String,
    pub size: u64,
    pub updated_at: u64,
    pub data_url: Option<String>,
}

fn now_millis() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_millis() as u64)
        .unwrap_or(0)
}

fn character_dir(root: &Path, character: &str) -> PathBuf {
    let stem = character
        .trim()
        .strip_suffix(".png")
        .or_else(|| character.trim().strip_suffix(".json"))
        .unwrap_or(character.trim());
    let safe = safe_stem(stem, "character");
    root.join("default-user")
        .join("character-assets")
        .join(safe)
}

fn library_path(root: &Path, character: &str) -> PathBuf {
    character_dir(root, character).join("sprites.json")
}

pub fn normalize_emotion(raw: &str) -> Result<String, String> {
    let emotion = raw.trim().to_lowercase();
    if emotion.is_empty() {
        return Err("表情标签不能为空".to_string());
    }
    if emotion.chars().count() > 64 {
        return Err("表情标签过长".to_string());
    }
    if emotion.contains('/') || emotion.contains('\\') || emotion.contains("..") {
        return Err("表情标签无效".to_string());
    }
    Ok(emotion)
}

fn sprite_mime(file_name: &str) -> Result<(&'static str, &'static str), String> {
    let lower = file_name.trim().to_ascii_lowercase();
    if lower.ends_with(".png") {
        Ok(("image/png", "png"))
    } else if lower.ends_with(".jpg") || lower.ends_with(".jpeg") {
        Ok(("image/jpeg", "jpg"))
    } else if lower.ends_with(".webp") {
        Ok(("image/webp", "webp"))
    } else if lower.ends_with(".gif") {
        Ok(("image/gif", "gif"))
    } else {
        Err("表情立绘仅支持 PNG / JPG / WebP / GIF".to_string())
    }
}

pub(crate) async fn load_library(root: &Path, character: &str) -> SpriteLibrary {
    match tokio::fs::read_to_string(library_path(root, character)).await {
        Ok(raw) => serde_json::from_str(&raw).unwrap_or_default(),
        Err(_) => SpriteLibrary::default(),
    }
}

async fn save_library(root: &Path, character: &str, library: &SpriteLibrary) -> Result<(), String> {
    let path = library_path(root, character);
    if let Some(parent) = path.parent() {
        tokio::fs::create_dir_all(parent)
            .await
            .map_err(|error| error.to_string())?;
    }
    let raw = serde_json::to_string_pretty(library).map_err(|error| error.to_string())?;
    tokio::fs::write(path, raw)
        .await
        .map_err(|error| error.to_string())
}

async fn view_for_record(
    root: &Path,
    character: &str,
    emotion: &str,
    record: &SpriteRecord,
) -> SpriteAssetView {
    let path = character_dir(root, character).join(&record.file);
    let data_url = match tokio::fs::read(&path).await {
        Ok(bytes) => Some(format!(
            "data:{};base64,{}",
            record.mime,
            BASE64.encode(&bytes)
        )),
        Err(_) => None,
    };
    SpriteAssetView {
        emotion: emotion.to_string(),
        file: record.file.clone(),
        name: record.name.clone(),
        mime: record.mime.clone(),
        size: record.size,
        updated_at: record.updated_at,
        data_url,
    }
}

pub async fn library_view_json(root: &Path, character: &str) -> Result<String, String> {
    let library = load_library(root, character).await;
    let default_view = match &library.default {
        Some(record) => Some(view_for_record(root, character, "default", record).await),
        None => None,
    };
    let mut emotions = BTreeMap::new();
    for (emotion, record) in &library.emotions {
        emotions.insert(
            emotion.clone(),
            view_for_record(root, character, emotion, record).await,
        );
    }
    serde_json::to_string(&json!({
        "character": character,
        "default": default_view,
        "emotions": emotions,
    }))
    .map_err(|error| error.to_string())
}

pub async fn import_sprite(
    root: &Path,
    character: &str,
    emotion: &str,
    file_name: &str,
    bytes: &[u8],
) -> Result<String, String> {
    let emotion = normalize_emotion(emotion)?;
    if bytes.is_empty() {
        return Err("立绘图片内容为空".to_string());
    }
    if bytes.len() > 16 * 1024 * 1024 {
        return Err("立绘图片过大（最多 16 MB）".to_string());
    }
    let (mime, ext) = sprite_mime(file_name)?;
    let dir = character_dir(root, character);
    tokio::fs::create_dir_all(&dir)
        .await
        .map_err(|error| error.to_string())?;
    let mut library = load_library(root, character).await;
    let old_record = if emotion == "default" {
        library.default.clone()
    } else {
        library.emotions.get(&emotion).cloned()
    };
    let file = format!("{}.{}", safe_stem(&emotion, "emotion"), ext);
    let path = dir.join(&file);
    tokio::fs::write(&path, bytes)
        .await
        .map_err(|error| error.to_string())?;
    if let Some(old) = old_record
        && old.file != file
    {
        let _ = tokio::fs::remove_file(dir.join(old.file)).await;
    }
    let record = SpriteRecord {
        file,
        name: file_name.trim().to_string(),
        mime: mime.to_string(),
        size: bytes.len() as u64,
        updated_at: now_millis(),
    };
    if emotion == "default" {
        library.default = Some(record);
    } else {
        library.emotions.insert(emotion, record);
    }
    save_library(root, character, &library).await?;
    library_view_json(root, character).await
}

pub async fn remove_sprite(root: &Path, character: &str, emotion: &str) -> Result<String, String> {
    let emotion = normalize_emotion(emotion)?;
    let mut library = load_library(root, character).await;
    let record = if emotion == "default" {
        library.default.take()
    } else {
        library.emotions.remove(&emotion)
    };
    let Some(record) = record else {
        return Err("找不到该表情立绘".to_string());
    };
    let dir = character_dir(root, character);
    let path = dir.join(&record.file);
    let _ = tokio::fs::remove_file(path).await;
    save_library(root, character, &library).await?;
    library_view_json(root, character).await
}


/// Lightweight local emotion hint used when a message has no explicit
/// `extra.emotion`, `{{emotion:...}}` marker or `[tag]` marker. This is a
/// keyword-based fallback, not a full sentiment model.
pub fn detect_emotion(text: &str) -> Option<String> {
    let lower = text.to_lowercase();
    let groups: [(&str, &[&str]); 7] = [
        (
            "angry",
            &[
                "angry", "furious", "rage", "mad", "生气", "愤怒", "恼火", "暴怒", "怒吼",
                "可恶",
            ],
        ),
        (
            "sad",
            &[
                "sad", "cry", "crying", "tears", "sorrow", "难过", "悲伤", "伤心", "哭",
                "流泪", "失落", "委屈",
            ],
        ),
        (
            "fear",
            &[
                "afraid", "fear", "scared", "terrified", "害怕", "恐惧", "惊恐", "颤抖",
            ],
        ),
        (
            "surprised",
            &[
                "surprised", "shocked", "amazed", "惊讶", "震惊", "吃惊", "难以置信",
            ],
        ),
        (
            "shy",
            &[
                "shy", "blush", "blushing", "embarrassed", "害羞", "脸红", "羞涩", "腼腆",
            ],
        ),
        (
            "happy",
            &[
                "happy", "smile", "smiling", "laugh", "laughing", "joy", "开心", "高兴",
                "微笑", "笑", "喜悦", "愉快", "欢呼",
            ],
        ),
        (
            "calm",
            &[
                "calm", "peaceful", "neutral", "平静", "冷静", "淡然", "温和",
            ],
        ),
    ];
    for (emotion, keywords) in groups {
        if keywords.iter().any(|keyword| lower.contains(keyword)) {
            return Some(emotion.to_string());
        }
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::Value;

    #[tokio::test]
    async fn sprite_mapping_persists_views_and_removes_png() {
        let root = std::env::temp_dir().join(format!("tavern-sprites-{}", crate::next_id()));
        let png = [137, 80, 78, 71, 13, 10, 26, 10];
        let json = import_sprite(&root, "default_Seraphina", " Happy ", "smile.png", &png)
            .await
            .expect("import sprite");
        let view: Value = serde_json::from_str(&json).expect("view json");
        assert_eq!(view["character"], "default_Seraphina");
        assert!(view["emotions"]["happy"]["data_url"]
            .as_str()
            .unwrap_or("")
            .starts_with("data:image/png;base64,"));
        assert_eq!(view["emotions"]["happy"]["mime"], "image/png");
        assert_eq!(view["emotions"]["happy"]["size"], 8);
        assert!(
            root.join("default-user/character-assets/default_Seraphina/sprites.json")
                .is_file()
        );

        let reloaded: Value = serde_json::from_str(
            &library_view_json(&root, "default_Seraphina")
                .await
                .expect("reload"),
        )
        .expect("reloaded json");
        assert_eq!(reloaded["emotions"]["happy"]["name"], "smile.png");

        let default_json = import_sprite(&root, "default_Seraphina", "default", "base.webp", &png)
            .await
            .expect("default sprite");
        let default_view: Value = serde_json::from_str(&default_json).expect("default json");
        assert_eq!(default_view["default"]["mime"], "image/webp");

        assert!(
            import_sprite(&root, "default_Seraphina", "angry", "bad.txt", &png)
                .await
                .is_err()
        );
        assert!(
            import_sprite(&root, "default_Seraphina", "  ", "a.png", &png)
                .await
                .is_err()
        );

        let after_remove = remove_sprite(&root, "default_Seraphina", "happy")
            .await
            .expect("remove");
        let removed_view: Value = serde_json::from_str(&after_remove).expect("removed json");
        assert!(removed_view["emotions"].get("happy").is_none());
        assert!(remove_sprite(&root, "default_Seraphina", "happy").await.is_err());
        let _ = tokio::fs::remove_dir_all(root).await;
    }
}
