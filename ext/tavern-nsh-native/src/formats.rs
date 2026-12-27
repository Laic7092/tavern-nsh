use std::path::Path;

use serde_json::{Value, json};

const CHAT: (&str, &[&str]) = ("聊天记录", &["jsonl", "json"]);
const CHARACTER: (&str, &[&str]) = ("角色卡", &["png", "json"]);
const CHARACTER_AVATAR: (&str, &[&str]) = ("PNG 图片", &["png"]);
const WORLD_BOOK: (&str, &[&str]) = ("世界书", &["json"]);
const GROUP: (&str, &[&str]) = ("群聊", &["json"]);
const PROMPT_PRESET: (&str, &[&str]) = ("提示词预设", &["json"]);
const BACKUP: (&str, &[&str]) = ("Tavern NSH 备份", &["json"]);
const ATTACHMENT: (&str, &[&str]) = (
    "图片与文件",
    &[
        "png", "jpg", "jpeg", "webp", "gif", "txt", "md", "json", "csv", "pdf", "mp3", "wav",
        "m4a", "ogg",
    ],
);
const CHARACTER_SPRITE: (&str, &[&str]) = ("表情立绘", &["png", "jpg", "jpeg", "webp", "gif"]);
const AUDIO: (&str, &[&str]) = ("音频文件", &["mp3", "wav", "m4a", "ogg", "webm", "flac"]);
const EXTENSION_PACKAGE: (&str, &[&str]) = ("扩展包清单", &["json"]);

fn kind_spec(kind: &str) -> Result<(&'static str, &'static [&'static str]), String> {
    Ok(match kind {
        "chat" => CHAT,
        "character" => CHARACTER,
        "character_avatar" => CHARACTER_AVATAR,
        "world_book" => WORLD_BOOK,
        "group" => GROUP,
        "prompt_preset" => PROMPT_PRESET,
        "backup" => BACKUP,
        "attachment" => ATTACHMENT,
        "character_sprite" => CHARACTER_SPRITE,
        "audio" => AUDIO,
        "extension_package" => EXTENSION_PACKAGE,
        other => return Err(format!("未知文件类型：{other}")),
    })
}

/// Returns the picker filter for a domain file kind.
pub fn file_filter(kind: &str) -> Result<Value, String> {
    let (name, extensions) = kind_spec(kind)?;
    Ok(json!({ "name": name, "extensions": extensions }))
}

/// Lower-case extension without the leading dot.
pub fn extension_of(name: &str) -> String {
    Path::new(name)
        .extension()
        .and_then(|value| value.to_str())
        .unwrap_or("")
        .to_ascii_lowercase()
}

/// File name without its final extension, matching how the app names chat/avatar files.
pub fn file_stem(name: &str) -> String {
    Path::new(name)
        .file_stem()
        .and_then(|value| value.to_str())
        .unwrap_or(name)
        .to_string()
}

pub fn has_extension(name: &str, kind: &str) -> bool {
    let Ok((_, extensions)) = kind_spec(kind) else {
        return false;
    };
    let extension = extension_of(name);
    extensions.iter().any(|allowed| *allowed == extension)
}

pub fn matches_extensions(name: &str, extensions: &[String]) -> bool {
    if extensions.is_empty() {
        return true;
    }
    let lower = name.to_ascii_lowercase();
    extensions.iter().any(|extension| {
        let normalized = extension
            .trim()
            .trim_start_matches('.')
            .to_ascii_lowercase();
        !normalized.is_empty() && lower.ends_with(&format!(".{normalized}"))
    })
}

pub fn normalize_extensions(value: &Value) -> Result<Vec<String>, String> {
    let items = value
        .as_array()
        .ok_or_else(|| "扩展名列表需要是数组".to_string())?;
    let mut output = Vec::new();
    for item in items {
        let text = item
            .as_str()
            .ok_or_else(|| "扩展名需要是字符串".to_string())?
            .trim()
            .trim_start_matches('.')
            .to_ascii_lowercase();
        if !text.is_empty() && !output.contains(&text) {
            output.push(text);
        }
    }
    Ok(output)
}

pub fn is_png_bytes(bytes: &[u8]) -> bool {
    bytes.starts_with(&[0x89, 0x50, 0x4e, 0x47])
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn filters_and_matching_follow_domain_registry() {
        assert_eq!(file_filter("chat").unwrap()["name"], "聊天记录");
        assert!(has_extension("card.PNG", "character"));
        assert!(has_extension("notes.json", "world_book"));
        assert!(!has_extension("notes.txt", "world_book"));
        assert_eq!(file_stem("root.branch.jsonl"), "root.branch");
        assert_eq!(file_stem("Seraphina.png"), "Seraphina");
        assert!(matches_extensions("Test.JSONL", &["jsonl".to_string()]));
        assert!(!matches_extensions("Test.json", &["jsonl".to_string()]));
        assert_eq!(
            normalize_extensions(&json!([".PNG", "png", " jpg "])).unwrap(),
            vec!["png".to_string(), "jpg".to_string()]
        );
        assert!(is_png_bytes(&[0x89, 0x50, 0x4e, 0x47, 0]));
        assert!(!is_png_bytes(b"not png"));
    }
}
