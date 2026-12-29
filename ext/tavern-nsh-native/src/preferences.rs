use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use serde_json::Value;

fn default_locale() -> String {
    "zh".to_string()
}

fn default_chat_width() -> String {
    "standard".to_string()
}

fn default_show_timestamps() -> bool {
    false
}

fn default_avatar_shape() -> String {
    "circle".to_string()
}

fn default_avatar_size() -> String {
    "md".to_string()
}

fn default_accent_preset() -> String {
    "default".to_string()
}

fn default_translation_language() -> String {
    "中文".to_string()
}

fn default_tag_folders() -> Vec<TagFolder> {
    Vec::new()
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq, Default)]
pub struct HotkeyBinding {
    #[serde(default)]
    pub id: String,
    #[serde(default)]
    pub keys: String,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq, Default)]
pub struct TagFolder {
    #[serde(default)]
    pub id: String,
    #[serde(default)]
    pub name: String,
    #[serde(default)]
    pub tags: Vec<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct UserPreferences {
    #[serde(default = "default_locale")]
    pub locale: String,
    #[serde(default = "default_chat_width")]
    pub chat_width: String,
    #[serde(default = "default_show_timestamps")]
    pub show_timestamps: bool,
    #[serde(default = "default_avatar_shape")]
    pub avatar_shape: String,
    #[serde(default = "default_avatar_size")]
    pub avatar_size: String,
    #[serde(default = "default_accent_preset")]
    pub accent_preset: String,
    #[serde(default)]
    pub custom_accent: Option<String>,
    #[serde(default)]
    pub active_theme_package: Option<String>,
    #[serde(default = "default_translation_language")]
    pub translation_target_language: String,
    /// Saved tag folders used to filter characters by a named tag group.
    #[serde(default = "default_tag_folders")]
    pub tag_folders: Vec<TagFolder>,
    /// Optional custom keyboard shortcut overrides (action id -> keystroke).
    #[serde(default)]
    pub hotkeys: Vec<HotkeyBinding>,
    /// Play short notification sounds for generation completion and notices.
    #[serde(default)]
    pub sound_effects: bool,
    /// Ask built-in assistants to prefix replies with emotion tags for sprites.
    #[serde(default)]
    pub assistant_emotion_tags: bool,
}

impl Default for UserPreferences {
    fn default() -> Self {
        Self {
            locale: default_locale(),
            chat_width: default_chat_width(),
            show_timestamps: default_show_timestamps(),
            avatar_shape: default_avatar_shape(),
            avatar_size: default_avatar_size(),
            accent_preset: default_accent_preset(),
            custom_accent: None,
            active_theme_package: None,
            translation_target_language: default_translation_language(),
            tag_folders: default_tag_folders(),
            hotkeys: Vec::new(),
            sound_effects: false,
            assistant_emotion_tags: false,
        }
    }
}

fn preferences_path(root: &Path) -> PathBuf {
    root.join("tavern-nsh").join("preferences.json")
}

fn valid_hex_color(value: &str) -> bool {
    let text = value.trim();
    if text.len() != 7 || !text.starts_with('#') {
        return false;
    }
    text[1..].chars().all(|ch| ch.is_ascii_hexdigit())
}

pub fn apply_patch(prefs: &mut UserPreferences, patch: &Value) -> Result<(), String> {
    let source = patch
        .as_object()
        .ok_or_else(|| "偏好设置格式无效".to_string())?;
    if let Some(value) = source.get("locale") {
        let locale = value
            .as_str()
            .ok_or_else(|| "locale 需要是字符串".to_string())?
            .trim()
            .to_ascii_lowercase();
        match locale.as_str() {
            "zh" | "zh-cn" => prefs.locale = "zh".to_string(),
            "en" | "en-us" => prefs.locale = "en".to_string(),
            _ => return Err("locale 仅支持 zh 或 en".to_string()),
        }
    }
    if let Some(value) = source.get("chat_width") {
        let width = value
            .as_str()
            .ok_or_else(|| "chat_width 需要是字符串".to_string())?
            .trim()
            .to_ascii_lowercase();
        match width.as_str() {
            "standard" | "wide" | "full" => prefs.chat_width = width,
            _ => return Err("chat_width 仅支持 standard / wide / full".to_string()),
        }
    }
    if let Some(value) = source.get("show_timestamps") {
        prefs.show_timestamps = value
            .as_bool()
            .ok_or_else(|| "show_timestamps 需要是布尔值".to_string())?;
    }
    if let Some(value) = source.get("avatar_shape") {
        let shape = value
            .as_str()
            .ok_or_else(|| "avatar_shape 需要是字符串".to_string())?
            .trim()
            .to_ascii_lowercase();
        match shape.as_str() {
            "circle" | "rounded" | "square" => prefs.avatar_shape = shape,
            _ => return Err("avatar_shape 仅支持 circle / rounded / square".to_string()),
        }
    }
    if let Some(value) = source.get("avatar_size") {
        let size = value
            .as_str()
            .ok_or_else(|| "avatar_size 需要是字符串".to_string())?
            .trim()
            .to_ascii_lowercase();
        match size.as_str() {
            "sm" | "md" | "lg" => prefs.avatar_size = size,
            _ => return Err("avatar_size 仅支持 sm / md / lg".to_string()),
        }
    }
    if let Some(value) = source.get("accent_preset") {
        let preset = value
            .as_str()
            .ok_or_else(|| "accent_preset 需要是字符串".to_string())?
            .trim()
            .to_ascii_lowercase();
        match preset.as_str() {
            "default" | "ocean" | "forest" | "rose" | "amber" | "custom" => {
                prefs.accent_preset = preset
            }
            _ => {
                return Err(
                    "accent_preset 仅支持 default / ocean / forest / rose / amber / custom"
                        .to_string(),
                );
            }
        }
    }
    if let Some(value) = source.get("custom_accent") {
        if value.is_null() {
            prefs.custom_accent = None;
        } else {
            let color = value
                .as_str()
                .ok_or_else(|| "custom_accent 需要是 #RRGGBB".to_string())?;
            if !valid_hex_color(color) {
                return Err("custom_accent 需要是 #RRGGBB".to_string());
            }
            prefs.custom_accent = Some(color.trim().to_ascii_lowercase());
        }
    }
    if let Some(value) = source.get("active_theme_package") {
        if value.is_null() {
            prefs.active_theme_package = None;
        } else {
            let id = value
                .as_str()
                .ok_or_else(|| "active_theme_package 需要是字符串".to_string())?
                .trim();
            prefs.active_theme_package = if id.is_empty() {
                None
            } else {
                Some(id.to_string())
            };
        }
    }
    if let Some(value) = source.get("translation_target_language") {
        let language = value
            .as_str()
            .ok_or_else(|| "translation_target_language 需要是字符串".to_string())?
            .trim();
        if language.is_empty() {
            return Err("翻译目标语言不能为空".to_string());
        }
        if language.chars().count() > 64 {
            return Err("翻译目标语言过长".to_string());
        }
        prefs.translation_target_language = language.to_string();
    }
    if let Some(value) = source.get("tag_folders") {
        let items = value
            .as_array()
            .ok_or_else(|| "tag_folders 需要是数组".to_string())?;
        if items.len() > 100 {
            return Err("标签文件夹数量不能超过 100".to_string());
        }
        let mut folders = Vec::new();
        let mut seen_ids = std::collections::HashSet::new();
        for (index, item) in items.iter().enumerate() {
            let object = item
                .as_object()
                .ok_or_else(|| "标签文件夹需要是对象".to_string())?;
            let name = object
                .get("name")
                .and_then(Value::as_str)
                .unwrap_or("")
                .trim()
                .to_string();
            if name.is_empty() {
                return Err("标签文件夹名称不能为空".to_string());
            }
            let id = object
                .get("id")
                .and_then(Value::as_str)
                .map(str::trim)
                .filter(|value| !value.is_empty())
                .map(str::to_string)
                .unwrap_or_else(|| format!("folder-{}", index + 1));
            if !seen_ids.insert(id.clone()) {
                return Err("标签文件夹 ID 不能重复".to_string());
            }
            let tags = object
                .get("tags")
                .and_then(Value::as_array)
                .map(|items| {
                    items
                        .iter()
                        .filter_map(Value::as_str)
                        .map(|tag| tag.trim().to_string())
                        .filter(|tag| !tag.is_empty())
                        .collect::<Vec<_>>()
                })
                .unwrap_or_default();
            folders.push(TagFolder { id, name, tags });
        }
        prefs.tag_folders = folders;
    }
    if let Some(value) = source.get("hotkeys") {
        let items = value
            .as_array()
            .ok_or_else(|| "hotkeys 需要是数组".to_string())?;
        if items.len() > 50 {
            return Err("快捷键数量不能超过 50".to_string());
        }
        let mut bindings = Vec::new();
        let mut seen = std::collections::HashSet::new();
        for item in items {
            let object = item
                .as_object()
                .ok_or_else(|| "快捷键需要是对象".to_string())?;
            let id = object
                .get("id")
                .and_then(Value::as_str)
                .map(str::trim)
                .unwrap_or("");
            let keys = object
                .get("keys")
                .and_then(Value::as_str)
                .map(str::trim)
                .unwrap_or("");
            if id.is_empty() {
                return Err("快捷键动作 ID 不能为空".to_string());
            }
            if keys.is_empty() || keys.len() > 64 {
                return Err("快捷键 keys 不能为空且不能超过 64 字符".to_string());
            }
            if !keys
                .chars()
                .all(|ch| ch.is_ascii_alphanumeric() || "+-/[].,;'".contains(ch))
            {
                return Err("快捷键 keys 含有不支持的字符".to_string());
            }
            if !seen.insert(id.to_string()) {
                return Err("快捷键动作 ID 不能重复".to_string());
            }
            bindings.push(HotkeyBinding {
                id: id.to_string(),
                keys: keys.to_ascii_lowercase(),
            });
        }
        prefs.hotkeys = bindings;
    }
    if let Some(value) = source.get("sound_effects") {
        prefs.sound_effects = value
            .as_bool()
            .ok_or_else(|| "sound_effects 需要是布尔值".to_string())?;
    }
    if let Some(value) = source.get("assistant_emotion_tags") {
        prefs.assistant_emotion_tags = value
            .as_bool()
            .ok_or_else(|| "assistant_emotion_tags 需要是布尔值".to_string())?;
    }
    Ok(())
}

pub async fn load(root: &Path) -> UserPreferences {
    match tokio::fs::read_to_string(preferences_path(root)).await {
        Ok(raw) => serde_json::from_str::<UserPreferences>(&raw).unwrap_or_default(),
        Err(_) => UserPreferences::default(),
    }
}

pub async fn save(root: &Path, prefs: &UserPreferences) -> Result<(), String> {
    let path = preferences_path(root);
    if let Some(parent) = path.parent() {
        tokio::fs::create_dir_all(parent)
            .await
            .map_err(|error| error.to_string())?;
    }
    let raw = serde_json::to_string_pretty(prefs).map_err(|error| error.to_string())?;
    tokio::fs::write(path, raw)
        .await
        .map_err(|error| error.to_string())
}

pub fn to_json(prefs: &UserPreferences) -> Result<String, String> {
    serde_json::to_string(prefs).map_err(|error| error.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[tokio::test]
    async fn preferences_validate_apply_and_persist() {
        let root = std::env::temp_dir().join(format!("tavern-prefs-{}", crate::next_id()));
        let mut prefs = UserPreferences::default();
        assert_eq!(prefs.locale, "zh");
        assert_eq!(prefs.chat_width, "standard");
        assert_eq!(prefs.translation_target_language, "中文");

        apply_patch(
            &mut prefs,
            &json!({
                "locale": "en",
                "chat_width": "wide",
                "show_timestamps": true,
                "assistant_emotion_tags": true,
                "avatar_shape": "rounded",
                "avatar_size": "lg",
                "accent_preset": "ocean",
                "translation_target_language": "English"
            }),
        )
        .expect("apply preferences");
        save(&root, &prefs).await.expect("save preferences");
        let loaded = load(&root).await;
        assert_eq!(loaded.locale, "en");
        assert_eq!(loaded.chat_width, "wide");
        assert!(loaded.show_timestamps);
        assert!(loaded.assistant_emotion_tags);
        assert_eq!(loaded.avatar_shape, "rounded");
        assert_eq!(loaded.avatar_size, "lg");
        assert_eq!(loaded.accent_preset, "ocean");
        assert_eq!(loaded.translation_target_language, "English");

        assert!(apply_patch(&mut prefs, &json!({ "locale": "fr" })).is_err());
        assert!(apply_patch(&mut prefs, &json!({ "avatar_shape": "oval" })).is_err());
        assert!(apply_patch(&mut prefs, &json!({ "custom_accent": "red" })).is_err());
        assert!(
            apply_patch(&mut prefs, &json!({ "translation_target_language": " " })).is_err()
        );
        apply_patch(
            &mut prefs,
            &json!({ "accent_preset": "custom", "custom_accent": "#12AB34" }),
        )
        .expect("custom accent");
        assert_eq!(prefs.custom_accent.as_deref(), Some("#12ab34"));

        // Shared preference file is part of the normal backup surface.
        let backup = crate::backup::export_bundle(&root).expect("backup");
        assert!(backup.contains("tavern-nsh/preferences.json"));
        let _ = std::fs::remove_dir_all(root);
    }
}
