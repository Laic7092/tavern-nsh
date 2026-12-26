use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value, json};

use crate::config::{delete_prompt_preset_from_config, upsert_prompt_preset};
use crate::preferences::{self, UserPreferences};
use crate::storage::{AppState, safe_stem};

const REGISTRY_VERSION: u32 = 1;

#[derive(Clone, Debug, Serialize, Deserialize, Default)]
pub struct ExtensionContent {
    #[serde(default)]
    pub quick_replies: Vec<Value>,
    #[serde(default)]
    pub regex_scripts: Vec<Value>,
    #[serde(default)]
    pub prompt_presets: Vec<Value>,
    #[serde(default)]
    pub world_books: Vec<Value>,
    #[serde(default)]
    pub theme: Option<Value>,
}

#[derive(Clone, Debug, Serialize, Deserialize, Default)]
pub struct AppliedRefs {
    #[serde(default)]
    pub quick_replies: Vec<String>,
    #[serde(default)]
    pub regex_scripts: Vec<String>,
    #[serde(default)]
    pub prompt_presets: Vec<String>,
    #[serde(default)]
    pub world_books: Vec<String>,
    #[serde(default)]
    pub theme: Option<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct ExtensionPackage {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub version: String,
    #[serde(default)]
    pub author: String,
    #[serde(default)]
    pub description: String,
    #[serde(default = "default_enabled")]
    pub enabled: bool,
    #[serde(default)]
    pub content: ExtensionContent,
    #[serde(default)]
    pub applied: AppliedRefs,
}

fn default_enabled() -> bool {
    true
}

#[derive(Clone, Debug, Serialize, Deserialize, Default)]
struct ExtensionRegistry {
    #[serde(default = "default_version")]
    version: u32,
    #[serde(default)]
    packages: Vec<ExtensionPackage>,
}

fn default_version() -> u32 {
    REGISTRY_VERSION
}

fn registry_path(root: &Path) -> PathBuf {
    root.join("tavern-nsh").join("extensions.json")
}

async fn load_registry(root: &Path) -> ExtensionRegistry {
    match tokio::fs::read_to_string(registry_path(root)).await {
        Ok(raw) => serde_json::from_str::<ExtensionRegistry>(&raw).unwrap_or_default(),
        Err(_) => ExtensionRegistry {
            version: REGISTRY_VERSION,
            packages: Vec::new(),
        },
    }
}

async fn save_registry(root: &Path, registry: &ExtensionRegistry) -> Result<(), String> {
    let path = registry_path(root);
    if let Some(parent) = path.parent() {
        tokio::fs::create_dir_all(parent)
            .await
            .map_err(|error| error.to_string())?;
    }
    let raw = serde_json::to_string_pretty(registry).map_err(|error| error.to_string())?;
    tokio::fs::write(path, raw)
        .await
        .map_err(|error| error.to_string())
}

fn package_view(package: &ExtensionPackage) -> Value {
    json!({
        "id": package.id,
        "name": package.name,
        "version": package.version,
        "author": package.author,
        "description": package.description,
        "enabled": package.enabled,
        "counts": {
            "quick_replies": package.content.quick_replies.len(),
            "regex_scripts": package.content.regex_scripts.len(),
            "prompt_presets": package.content.prompt_presets.len(),
            "world_books": package.content.world_books.len(),
            "has_theme": package.content.theme.is_some(),
        }
    })
}

fn registry_json(registry: &ExtensionRegistry) -> Result<String, String> {
    serde_json::to_string(
        &registry
            .packages
            .iter()
            .map(package_view)
            .collect::<Vec<_>>(),
    )
    .map_err(|error| error.to_string())
}

fn non_empty_string(value: Option<&Value>, name: &str) -> Result<String, String> {
    match value {
        None | Some(Value::Null) => Ok(String::new()),
        Some(Value::String(text)) => Ok(text.trim().to_string()),
        _ => Err(format!("{name} 需要是字符串")),
    }
}

fn required_name(value: Option<&Value>, name: &str) -> Result<String, String> {
    let text = non_empty_string(value, name)?;
    if text.is_empty() {
        return Err(format!("{name} 不能为空"));
    }
    Ok(text)
}

fn get_any<'a>(map: &'a Map<String, Value>, keys: &[&str]) -> Option<&'a Value> {
    for key in keys {
        if let Some(value) = map.get(*key)
            && !value.is_null()
        {
            return Some(value);
        }
    }
    None
}

fn invalid_theme_color(raw: &str) -> bool {
    let text = raw.trim();
    text.len() != 7
        || !text.starts_with('#')
        || !text[1..].chars().all(|ch| ch.is_ascii_hexdigit())
}

fn parse_theme(value: &Value) -> Result<Value, String> {
    let object = value
        .as_object()
        .ok_or_else(|| "theme 需要是对象".to_string())?;
    let name = non_empty_string(object.get("name"), "theme.name")?;
    let accent_preset = non_empty_string(
        object.get("accent_preset").or_else(|| object.get("accentPreset")),
        "theme.accent_preset",
    )?
    .to_ascii_lowercase();
    if !accent_preset.is_empty()
        && !matches!(
            accent_preset.as_str(),
            "default" | "ocean" | "forest" | "rose" | "amber"
        )
    {
        return Err(
            "theme.accent_preset 仅支持 default / ocean / forest / rose / amber".to_string(),
        );
    }
    let accent = non_empty_string(object.get("accent"), "theme.accent")?;
    if !accent.is_empty() && invalid_theme_color(&accent) {
        return Err("theme.accent 需要是 #RRGGBB".to_string());
    }
    let css = non_empty_string(object.get("css"), "theme.css")?;
    if css.chars().count() > 16_384 {
        return Err("theme.css 过长".to_string());
    }
    if name.is_empty() && accent.is_empty() && accent_preset.is_empty() && css.is_empty() {
        return Err("theme 不包含可用主题数据".to_string());
    }
    let mut theme = Map::new();
    if !name.is_empty() {
        theme.insert("name".to_string(), json!(name));
    }
    if !accent.is_empty() {
        theme.insert("accent".to_string(), json!(accent.to_ascii_lowercase()));
    }
    if !accent_preset.is_empty() {
        theme.insert("accent_preset".to_string(), json!(accent_preset));
    }
    if !css.is_empty() {
        theme.insert("css".to_string(), json!(css));
    }
    Ok(Value::Object(theme))
}

fn parse_world_book(value: &Value) -> Result<Value, String> {
    let object = value
        .as_object()
        .ok_or_else(|| "worldBooks 的每一项需要是对象".to_string())?;
    let wrapper_document = object.get("document");
    let document = match wrapper_document {
        Some(document) => document
            .as_object()
            .ok_or_else(|| "worldBooks.document 需要是对象".to_string())?,
        None => object,
    };
    if !document.get("entries").is_some_and(|entries| entries.is_object() || entries.is_array())
    {
        return Err("世界书缺少 entries".to_string());
    }
    let raw_id = if let Some(text) = object
        .get("file_id")
        .or_else(|| object.get("id"))
        .and_then(Value::as_str)
    {
        text.to_string()
    } else if wrapper_document.is_some() {
        object
            .get("name")
            .and_then(Value::as_str)
            .unwrap_or("")
            .to_string()
    } else {
        document
            .get("name")
            .and_then(Value::as_str)
            .unwrap_or("")
            .to_string()
    };
    let file_id = safe_stem(&raw_id, "world");
    let document_value = Value::Object(document.clone());
    Ok(json!({
        "file_id": file_id,
        "document": document_value,
    }))
}

fn parse_manifest(value: &Value) -> Result<(Option<String>, String, String, String, String, bool, ExtensionContent), String> {
    let object = value
        .as_object()
        .ok_or_else(|| "扩展包清单需要是 JSON 对象".to_string())?;
    let name = required_name(object.get("name"), "扩展包名称")?;
    let id = non_empty_string(object.get("id"), "扩展包 id")?;
    if !id.is_empty()
        && (id.len() > 64
            || !id
                .chars()
                .all(|ch| ch.is_ascii_alphanumeric() || matches!(ch, '-' | '_' | '.')))
    {
        return Err("扩展包 id 只能包含字母、数字、-、_、.".to_string());
    }
    let version = {
        let raw = non_empty_string(object.get("version"), "version")?;
        if raw.is_empty() { "1.0.0".to_string() } else { raw }
    };
    let author = non_empty_string(object.get("author"), "author")?;
    let description = non_empty_string(object.get("description"), "description")?;
    let enabled = object
        .get("enabled")
        .map(|value| {
            value
                .as_bool()
                .ok_or_else(|| "enabled 需要是布尔值".to_string())
        })
        .transpose()?
        .unwrap_or(true);

    let content_source = match object.get("content") {
        Some(Value::Object(content)) => content,
        Some(_) => return Err("扩展包 content 需要是对象".to_string()),
        None => object,
    };

    let mut content = ExtensionContent::default();
    if let Some(value) = get_any(
        content_source,
        &["quickReplies", "quick_replies", "quickReplySets"],
    ) {
        let list = value
            .as_array()
            .ok_or_else(|| "quickReplies 需要是数组".to_string())?;
        for item in list {
            let (_, normalized) = crate::quick_replies::normalize_quick_reply_set(item)
                .map_err(|error| format!("快捷回复集无效：{error}"))?;
            content.quick_replies.push(normalized);
        }
    }
    if let Some(value) = get_any(content_source, &["regexScripts", "regex_scripts"]) {
        let list = value
            .as_array()
            .ok_or_else(|| "regexScripts 需要是数组".to_string())?;
        for item in list {
            let script = crate::regex_scripts::normalize_script(item.clone())
                .map_err(|error| format!("正则脚本无效：{error}"))?;
            content.regex_scripts.push(
                serde_json::to_value(script).map_err(|error| error.to_string())?,
            );
        }
    }
    if let Some(value) = get_any(content_source, &["promptPresets", "prompt_presets"]) {
        let list = value
            .as_array()
            .ok_or_else(|| "promptPresets 需要是数组".to_string())?;
        for (index, item) in list.iter().enumerate() {
            let fallback = format!("扩展预设 {}", index + 1);
            let preset = crate::prompt_import::import_prompt_preset_json(
                &item.to_string(),
                &fallback,
            )
            .map_err(|error| format!("提示词预设无效：{error}"))?;
            if preset.name.trim().is_empty() {
                return Err("提示词预设名称不能为空".to_string());
            }
            let mut normalized =
                serde_json::to_value(&preset).map_err(|error| error.to_string())?;
            if let Some(requested_id) = item
                .get("id")
                .and_then(Value::as_str)
                .map(str::trim)
                .filter(|id| !id.is_empty())
                && let Some(object) = normalized.as_object_mut()
            {
                object.insert("id".to_string(), json!(requested_id));
            }
            content.prompt_presets.push(normalized);
        }
    }
    if let Some(value) = get_any(content_source, &["worldBooks", "world_books"]) {
        let list = value
            .as_array()
            .ok_or_else(|| "worldBooks 需要是数组".to_string())?;
        for item in list {
            content.world_books.push(parse_world_book(item)?);
        }
    }
    if let Some(value) = get_any(content_source, &["theme", "themePreset"]) {
        content.theme = Some(parse_theme(value)?);
    }

    if content.quick_replies.is_empty()
        && content.regex_scripts.is_empty()
        && content.prompt_presets.is_empty()
        && content.world_books.is_empty()
        && content.theme.is_none()
    {
        return Err("扩展包不包含可导入内容".to_string());
    }
    Ok((Some(id).filter(|id| !id.is_empty()), name, version, author, description, enabled, content))
}

fn generate_package_id(name: &str) -> String {
    let slug: String = name
        .trim()
        .chars()
        .map(|ch| {
            if ch.is_ascii_alphanumeric() {
                ch.to_ascii_lowercase()
            } else {
                '-'
            }
        })
        .collect::<String>()
        .trim_matches('-')
        .to_string();
    if !slug.is_empty() {
        let trimmed: String = slug.chars().take(40).collect();
        return format!("pkg-{trimmed}");
    }
    let mut hash = 0xcbf29ce484222325u64;
    for byte in name.as_bytes() {
        hash ^= u64::from(*byte);
        hash = hash.wrapping_mul(0x100000001b3);
    }
    format!("pkg-{hash:016x}")
}

async fn apply_theme(
    state: &AppState,
    package_id: &str,
    theme: &Value,
) -> Result<Option<String>, String> {
    let root = &state.root;
    let mut prefs = preferences::load(root).await;
    let mut changed = false;
    if let Some(accent) = theme.get("accent").and_then(Value::as_str) {
        prefs.accent_preset = "custom".to_string();
        prefs.custom_accent = Some(accent.to_ascii_lowercase());
        prefs.active_theme_package = Some(package_id.to_string());
        changed = true;
    } else if let Some(preset) = theme.get("accent_preset").and_then(Value::as_str) {
        prefs.accent_preset = preset.to_string();
        prefs.custom_accent = None;
        prefs.active_theme_package = Some(package_id.to_string());
        changed = true;
    }
    if changed {
        preferences::save(root, &prefs).await?;
    }
    Ok(Some(
        theme
            .get("name")
            .and_then(Value::as_str)
            .unwrap_or(package_id)
            .to_string(),
    ))
}

async fn apply_content(
    state: &AppState,
    package_id: &str,
    content: &ExtensionContent,
) -> Result<AppliedRefs, String> {
    let root = &state.root;
    let mut applied = AppliedRefs::default();
    for item in &content.quick_replies {
        let (name, _) = crate::quick_replies::normalize_quick_reply_set(item)?;
        crate::quick_replies::save_set(root, item.clone()).await?;
        applied.quick_replies.push(name);
    }
    for item in &content.regex_scripts {
        let mut scripts = crate::regex_scripts::load_scripts(root).await?;
        let requested = item
            .get("id")
            .and_then(Value::as_str)
            .map(str::trim)
            .unwrap_or("")
            .to_string();
        let id = if requested.is_empty() || scripts.iter().any(|script| script.id == requested) {
            crate::regex_scripts::next_script_id(&scripts)
        } else {
            requested
        };
        let mut next = item.clone();
        if let Some(object) = next.as_object_mut() {
            object.insert("id".to_string(), json!(id));
        }
        crate::regex_scripts::save_script(root, next).await?;
        applied.regex_scripts.push(id);
        scripts.clear();
    }
    if !content.prompt_presets.is_empty() {
        let mut file_config = state.read_config().await;
        let original_active = file_config.active_prompt_preset_id.clone();
        for (index, item) in content.prompt_presets.iter().enumerate() {
            let fallback = format!("扩展预设 {}", index + 1);
            let preset =
                crate::prompt_import::import_prompt_preset_json(&item.to_string(), &fallback)?;
            let requested = item
                .get("id")
                .and_then(Value::as_str)
                .map(str::trim)
                .unwrap_or("");
            let requested = if !requested.is_empty()
                && !file_config
                    .prompt_presets
                    .iter()
                    .any(|record| record.id == requested)
            {
                requested.to_string()
            } else {
                String::new()
            };
            let record = upsert_prompt_preset(&mut file_config, preset, &requested);
            applied.prompt_presets.push(record.id);
        }
        file_config.active_prompt_preset_id = original_active;
        state.write_config(&file_config).await?;
    }
    for item in &content.world_books {
        let file_id = item
            .get("file_id")
            .and_then(Value::as_str)
            .ok_or_else(|| "世界书缺少 file_id".to_string())?;
        let document = item
            .get("document")
            .ok_or_else(|| "世界书缺少文档".to_string())?;
        let path = crate::world_info::world_book_path(root, file_id)?;
        if let Some(parent) = path.parent() {
            tokio::fs::create_dir_all(parent)
                .await
                .map_err(|error| error.to_string())?;
        }
        let raw = serde_json::to_string_pretty(document).map_err(|error| error.to_string())?;
        tokio::fs::write(&path, raw)
            .await
            .map_err(|error| error.to_string())?;
        applied.world_books.push(file_id.to_string());
    }
    if let Some(theme) = &content.theme {
        applied.theme = apply_theme(state, package_id, theme).await?;
    }
    Ok(applied)
}

async fn rollback_content(
    state: &AppState,
    package_id: &str,
    applied: &AppliedRefs,
) -> Result<(), String> {
    let root = &state.root;
    for name in &applied.quick_replies {
        let _ = crate::quick_replies::delete_set(root, name).await;
    }
    for id in &applied.regex_scripts {
        let _ = crate::regex_scripts::delete_script(root, id).await;
    }
    if !applied.prompt_presets.is_empty() {
        let mut config = state.read_config().await;
        for id in &applied.prompt_presets {
            let _ = delete_prompt_preset_from_config(&mut config, id);
        }
        state.write_config(&config).await?;
    }
    for file_id in &applied.world_books {
        if let Ok(path) = crate::world_info::world_book_path(root, file_id) {
            let _ = tokio::fs::remove_file(path).await;
        }
    }
    if applied.theme.is_some() {
        let mut prefs: UserPreferences = preferences::load(root).await;
        if prefs.active_theme_package.as_deref() == Some(package_id) {
            prefs.accent_preset = "default".to_string();
            prefs.custom_accent = None;
            prefs.active_theme_package = None;
            preferences::save(root, &prefs).await?;
        }
    }
    Ok(())
}

pub async fn list_packages(state: &AppState) -> Result<String, String> {
    let registry = load_registry(&state.root).await;
    registry_json(&registry)
}

pub async fn import_package(state: &AppState, manifest_json: &str) -> Result<String, String> {
    let root = &state.root;
    let value: Value =
        serde_json::from_str(manifest_json).map_err(|error| format!("扩展包不是有效 JSON：{error}"))?;
    let (requested_id, name, version, author, description, enabled, content) =
        parse_manifest(&value)?;
    let mut registry = load_registry(root).await;
    let id = match requested_id {
        Some(id) => {
            if registry.packages.iter().any(|package| package.id == id) {
                return Err(format!("扩展包已存在：{id}"));
            }
            id
        }
        None => {
            let base = generate_package_id(&name);
            let mut candidate = base.clone();
            let mut suffix = 2usize;
            while registry
                .packages
                .iter()
                .any(|package| package.id == candidate)
            {
                candidate = format!("{base}-{suffix}");
                suffix += 1;
            }
            candidate
        }
    };
    let mut package = ExtensionPackage {
        id: id.clone(),
        name,
        version,
        author,
        description,
        enabled,
        content,
        applied: AppliedRefs::default(),
    };
    if package.enabled {
        package.applied = apply_content(state, &id, &package.content).await?;
    }
    registry.packages.push(package);
    save_registry(root, &registry).await?;
    registry_json(&registry)
}

pub async fn set_package_enabled(
    state: &AppState,
    id: &str,
    enabled: bool,
) -> Result<String, String> {
    let root = &state.root;
    let mut registry = load_registry(root).await;
    let Some(index) = registry
        .packages
        .iter()
        .position(|package| package.id == id)
    else {
        return Err("找不到该扩展包".to_string());
    };
    if registry.packages[index].enabled == enabled {
        return registry_json(&registry);
    }
    if enabled {
        let package = &mut registry.packages[index];
        package.enabled = true;
        package.applied = apply_content(state, id, &package.content).await?;
    } else {
        let package = &mut registry.packages[index];
        package.enabled = false;
        rollback_content(state, id, &package.applied).await?;
        package.applied = AppliedRefs::default();
    }
    save_registry(root, &registry).await?;
    registry_json(&registry)
}

pub async fn remove_package(state: &AppState, id: &str) -> Result<String, String> {
    let root = &state.root;
    let mut registry = load_registry(root).await;
    let Some(index) = registry
        .packages
        .iter()
        .position(|package| package.id == id)
    else {
        return Err("找不到该扩展包".to_string());
    };
    let package = registry.packages.remove(index);
    if package.enabled || package.applied.theme.is_some() {
        rollback_content(state, id, &package.applied).await?;
    }
    save_registry(root, &registry).await?;
    registry_json(&registry)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::storage::AppState;

    fn sample_manifest() -> Value {
        json!({
            "id": "demo-pack",
            "name": "示例扩展",
            "version": "1.2.0",
            "author": "tester",
            "description": "快捷回复、正则、预设、世界书与主题",
            "content": {
                "quickReplies": [{
                    "name": "扩展快捷",
                    "items": [{ "label": "问候", "message": "你好，旅人", "enabled": true }]
                }],
                "regexScripts": [{
                    "id": "ext-regex",
                    "name": "扩展正则",
                    "find": "foo",
                    "replace": "bar",
                    "flags": "g",
                    "target": "both",
                    "enabled": true
                }],
                "promptPresets": [{
                    "name": "扩展预设",
                    "layers": [{ "id": "system_prompt", "enabled": true, "role": "system", "content": "Hi {{char}}", "section": "prefix" }],
                    "disabled_layers": [],
                    "post_history_instructions": null
                }],
                "worldBooks": [{
                    "file_id": "扩展世界",
                    "document": {
                        "name": "扩展世界",
                        "entries": {
                            "0": { "uid": 0, "key": ["遗迹"], "comment": "扩展条目", "content": "扩展世界内容" }
                        }
                    }
                }],
                "theme": { "name": "扩展海蓝", "accent": "#0ea5e9" }
            }
        })
    }

    async fn state() -> (AppState, PathBuf) {
        let root = std::env::temp_dir().join(format!("tavern-ext-{}", crate::next_id()));
        let state = AppState::new(root.clone());
        state.initialize().await.expect("initialize");
        (state, root)
    }

    #[tokio::test]
    async fn imports_applies_disables_and_removes_package_content() {
        let (state, root) = state().await;
        let list = import_package(&state, &sample_manifest().to_string())
            .await
            .expect("import package");
        let packages: Value = serde_json::from_str(&list).expect("packages");
        assert_eq!(packages[0]["id"], "demo-pack");
        assert_eq!(packages[0]["enabled"], true);
        assert_eq!(packages[0]["counts"]["quick_replies"], 1);
        assert_eq!(packages[0]["counts"]["has_theme"], true);

        let quick = crate::quick_replies::list_sets(&root).await.expect("quick");
        assert!(quick.contains("扩展快捷"));
        let regex = crate::regex_scripts::list_scripts(&root).await.expect("regex");
        assert!(regex.contains("ext-regex"));
        let config = state.read_config().await;
        assert!(config.prompt_presets.iter().any(|p| p.preset.name == "扩展预设"));
        assert!(
            root.join("default-user/worlds/扩展世界.json").is_file(),
            "world book saved"
        );
        let prefs = preferences::load(&root).await;
        assert_eq!(prefs.accent_preset, "custom");
        assert_eq!(prefs.custom_accent.as_deref(), Some("#0ea5e9"));
        assert_eq!(prefs.active_theme_package.as_deref(), Some("demo-pack"));

        let disabled = set_package_enabled(&state, "demo-pack", false)
            .await
            .expect("disable");
        let disabled_packages: Value = serde_json::from_str(&disabled).expect("disabled");
        assert_eq!(disabled_packages[0]["enabled"], false);
        assert!(!crate::quick_replies::list_sets(&root).await.expect("quick").contains("扩展快捷"));
        assert!(!crate::regex_scripts::list_scripts(&root).await.expect("regex").contains("ext-regex"));
        let config_after = state.read_config().await;
        assert!(!config_after.prompt_presets.iter().any(|p| p.preset.name == "扩展预设"));
        assert!(!root.join("default-user/worlds/扩展世界.json").exists());
        let prefs_after = preferences::load(&root).await;
        assert_eq!(prefs_after.accent_preset, "default");
        assert_eq!(prefs_after.active_theme_package, None);

        let enabled = set_package_enabled(&state, "demo-pack", true)
            .await
            .expect("enable");
        let enabled_packages: Value = serde_json::from_str(&enabled).expect("enabled");
        assert_eq!(enabled_packages[0]["enabled"], true);
        assert!(crate::quick_replies::list_sets(&root).await.expect("quick").contains("扩展快捷"));

        let removed = remove_package(&state, "demo-pack").await.expect("remove");
        assert_eq!(removed, "[]");
        assert!(!crate::quick_replies::list_sets(&root).await.expect("quick").contains("扩展快捷"));
        assert!(remove_package(&state, "demo-pack").await.is_err());
        let _ = &state;
        let _ = tokio::fs::remove_dir_all(root).await;
    }

    #[tokio::test]
    async fn validates_manifest_shapes_and_duplicates() {
        let (_state, root) = state().await;
        assert!(import_package(&_state, "not json").await.is_err());
        assert!(import_package(&_state, r#"{"name":"空包"}"#).await.is_err());
        assert!(import_package(&_state, r#"{"name":"坏主题","content":{"theme":{"accent":"red"}}}"#).await.is_err());
        assert!(import_package(&_state, r#"{"name":"坏正则","content":{"regexScripts":[{"name":"x","find":"(","replace":"","flags":"g","target":"both"}]}}"#).await.is_err());
        assert!(import_package(&_state, r#"{"name":"坏快捷","content":{"quickReplies":[{"name":"","items":[]}]}}"#).await.is_err());
        assert!(import_package(&_state, r#"{"name":"坏世界","content":{"worldBooks":[{"file_id":"x","document":{"name":"x"}}]}}"#).await.is_err());
        import_package(&_state, &sample_manifest().to_string()).await.expect("import");
        assert!(import_package(&_state, &sample_manifest().to_string()).await.is_err());
        let _ = tokio::fs::remove_dir_all(root).await;
    }
}
