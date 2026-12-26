use std::path::{Path, PathBuf};

use regex::RegexBuilder;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct RegexScript {
    #[serde(default)]
    pub id: String,
    #[serde(default)]
    pub name: String,
    #[serde(default)]
    pub find: String,
    #[serde(default)]
    pub replace: String,
    #[serde(default = "default_flags")]
    pub flags: String,
    #[serde(default = "default_target")]
    pub target: String,
    #[serde(default = "default_enabled")]
    pub enabled: bool,
}

fn default_flags() -> String {
    "g".to_string()
}

fn default_target() -> String {
    "both".to_string()
}

fn default_enabled() -> bool {
    true
}

fn scripts_path(root: &Path) -> PathBuf {
    root.join("default-user").join("regex-scripts.json")
}

pub fn normalize_script(value: Value) -> Result<RegexScript, String> {
    let mut script: RegexScript =
        serde_json::from_value(value).map_err(|error| format!("正则脚本格式无效：{error}"))?;
    script.id = script.id.trim().to_string();
    script.name = script.name.trim().to_string();
    script.target = script.target.trim().to_ascii_lowercase();
    script.flags = script.flags.trim().to_string();
    if script.name.is_empty() {
        return Err("正则脚本名称不能为空".to_string());
    }
    if script.find.is_empty() {
        return Err("查找表达式不能为空".to_string());
    }
    validate_target(&script.target)?;
    validate_flags(&script.flags)?;
    compile_script(&script)?;
    Ok(script)
}

pub fn next_script_id(scripts: &[RegexScript]) -> String {
    let highest = scripts
        .iter()
        .filter_map(|script| {
            script
                .id
                .strip_prefix("regex-")
                .and_then(|value| value.parse::<u64>().ok())
        })
        .max()
        .unwrap_or(0);
    format!("regex-{}", highest + 1)
}

pub fn validate_target(target: &str) -> Result<(), String> {
    match target {
        "user" | "ai" | "both" => Ok(()),
        _ => Err("target 只能是 user、ai 或 both".to_string()),
    }
}

pub fn validate_flags(flags: &str) -> Result<(), String> {
    for flag in flags.chars() {
        if !matches!(flag, 'g' | 'i' | 'm' | 's' | 'x') {
            return Err(format!("flags 不支持字符 {flag}，可用 g/i/m/s/x"));
        }
    }
    Ok(())
}

pub fn compile_script(script: &RegexScript) -> Result<regex::Regex, String> {
    let flags = script.flags.as_str();
    RegexBuilder::new(&script.find)
        .case_insensitive(flags.contains('i'))
        .multi_line(flags.contains('m'))
        .dot_matches_new_line(flags.contains('s'))
        .ignore_whitespace(flags.contains('x'))
        .build()
        .map_err(|error| format!("正则表达式无效：{error}"))
}

pub fn apply_script(script: &RegexScript, text: &str) -> Result<String, String> {
    let regex = compile_script(script)?;
    let replacement = script.replace.as_str();
    if script.flags.contains('g') {
        Ok(regex.replace_all(text, replacement).into_owned())
    } else {
        Ok(regex.replace(text, replacement).into_owned())
    }
}

fn target_matches(script: &RegexScript, target: &str) -> bool {
    if !script.enabled {
        return false;
    }
    match target {
        "user" => script.target == "user" || script.target == "both",
        "ai" => script.target == "ai" || script.target == "both",
        _ => false,
    }
}

pub fn apply_scripts(scripts: &[RegexScript], text: &str, target: &str) -> String {
    let mut output = text.to_string();
    for script in scripts {
        if !target_matches(script, target) {
            continue;
        }
        if let Ok(next) = apply_script(script, &output) {
            output = next;
        }
    }
    output
}

pub async fn load_scripts(root: &Path) -> Result<Vec<RegexScript>, String> {
    let raw = match tokio::fs::read_to_string(scripts_path(root)).await {
        Ok(raw) => raw,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(Vec::new()),
        Err(error) => return Err(error.to_string()),
    };
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Ok(Vec::new());
    }
    let value: Value = serde_json::from_str(trimmed).map_err(|error| error.to_string())?;
    let items = match value {
        Value::Array(items) => items,
        Value::Object(mut object) => object
            .remove("scripts")
            .and_then(|scripts| scripts.as_array().cloned())
            .unwrap_or_default(),
        _ => Vec::new(),
    };
    let mut scripts = Vec::new();
    for item in items {
        if let Ok(script) = serde_json::from_value::<RegexScript>(item) {
            if !script.id.trim().is_empty() && !script.find.is_empty() {
                scripts.push(script);
            }
        }
    }
    Ok(scripts)
}

pub async fn write_scripts(root: &Path, scripts: &[RegexScript]) -> Result<(), String> {
    let path = scripts_path(root);
    if let Some(parent) = path.parent() {
        tokio::fs::create_dir_all(parent)
            .await
            .map_err(|error| error.to_string())?;
    }
    let document = json!({ "version": 1, "scripts": scripts });
    let raw = serde_json::to_string_pretty(&document).map_err(|error| error.to_string())?;
    tokio::fs::write(path, raw)
        .await
        .map_err(|error| error.to_string())
}

pub async fn list_scripts(root: &Path) -> Result<String, String> {
    let scripts = load_scripts(root).await?;
    serde_json::to_string(&scripts).map_err(|error| error.to_string())
}

pub async fn save_script(root: &Path, value: Value) -> Result<String, String> {
    let mut scripts = load_scripts(root).await?;
    let mut script = normalize_script(value)?;
    if script.id.is_empty() {
        script.id = next_script_id(&scripts);
    }
    if let Some(existing) = scripts.iter_mut().find(|item| item.id == script.id) {
        *existing = script;
    } else {
        scripts.push(script);
    }
    write_scripts(root, &scripts).await?;
    serde_json::to_string(&scripts).map_err(|error| error.to_string())
}

pub async fn delete_script(root: &Path, id: &str) -> Result<String, String> {
    let mut scripts = load_scripts(root).await?;
    let before = scripts.len();
    scripts.retain(|item| item.id != id);
    if scripts.len() == before {
        return Err("找不到该正则脚本".to_string());
    }
    write_scripts(root, &scripts).await?;
    serde_json::to_string(&scripts).map_err(|error| error.to_string())
}

pub async fn preview_script(value: Value, text: &str) -> Result<String, String> {
    let script = normalize_script(value)?;
    apply_script(&script, text)
}

pub async fn apply_for_target(root: &Path, text: &str, target: &str) -> String {
    match load_scripts(root).await {
        Ok(scripts) => apply_scripts(&scripts, text, target),
        Err(_) => text.to_string(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn script(id: &str, find: &str, replace: &str, flags: &str, target: &str) -> RegexScript {
        RegexScript {
            id: id.to_string(),
            name: "test".to_string(),
            find: find.to_string(),
            replace: replace.to_string(),
            flags: flags.to_string(),
            target: target.to_string(),
            enabled: true,
        }
    }

    #[test]
    fn global_and_case_insensitive_replacement_works() {
        let first = script("1", "cat", "dog", "gi", "both");
        assert_eq!(
            apply_script(&first, "Cat and cat and CAT").unwrap(),
            "dog and dog and dog"
        );
        let single = script("2", "cat", "dog", "i", "user");
        assert_eq!(apply_script(&single, "Cat and cat").unwrap(), "dog and cat");
    }

    #[test]
    fn capture_groups_and_missing_match_work() {
        let script = script("1", r"(\w+)-(\d+)", "$2:$1", "g", "ai");
        assert_eq!(apply_script(&script, "a-1 b-2").unwrap(), "1:a 2:b");
        assert_eq!(apply_script(&script, "nothing").unwrap(), "nothing");
    }

    #[test]
    fn disabled_and_target_scopes_are_respected() {
        let mut disabled = script("1", "x", "y", "g", "both");
        disabled.enabled = false;
        let user_only = script("2", "foo", "bar", "g", "user");
        let scripts = vec![disabled, user_only];
        assert_eq!(apply_scripts(&scripts, "x foo", "user"), "x bar");
        assert_eq!(apply_scripts(&scripts, "x foo", "ai"), "x foo");
    }

    #[test]
    fn normalization_validates_expression_and_flags() {
        assert!(
            normalize_script(json!({
                "id": "a",
                "name": "bad",
                "find": "(",
                "replace": "x",
                "flags": "g",
                "target": "user"
            }))
            .is_err()
        );
        assert!(
            normalize_script(json!({
                "id": "a",
                "name": "bad",
                "find": "x",
                "replace": "x",
                "flags": "q",
                "target": "user"
            }))
            .is_err()
        );
        let normalized = normalize_script(json!({
            "id": "",
            "name": "ok",
            "find": "x",
            "replace": "y",
            "flags": "g",
            "target": "BOTH"
        }))
        .expect("normalized");
        assert!(normalized.id.is_empty());
        assert_eq!(normalized.target, "both");
        let scripts = vec![
            script("regex-1", "a", "b", "g", "both"),
            script("regex-7", "a", "b", "g", "both"),
            script("custom", "a", "b", "g", "both"),
        ];
        assert_eq!(next_script_id(&scripts), "regex-8");
        assert_eq!(next_script_id(&[]), "regex-1");
    }

    #[tokio::test]
    async fn scripts_persist_in_data_root() {
        let root = std::env::temp_dir().join(format!("tavern-regex-{}", crate::next_id()));
        let saved = save_script(
            &root,
            json!({
                "id": "r1",
                "name": "替换",
                "find": "你好",
                "replace": "您好",
                "flags": "g",
                "target": "user",
                "enabled": true
            }),
        )
        .await
        .expect("save");
        assert!(saved.contains("r1"));
        let text = apply_for_target(&root, "你好，你好", "user").await;
        assert_eq!(text, "您好，您好");
        assert_eq!(apply_for_target(&root, "你好", "ai").await, "你好");
        let updated = save_script(
            &root,
            json!({
                "id": "r1",
                "name": "替换",
                "find": "你好",
                "replace": "您好",
                "flags": "g",
                "target": "user",
                "enabled": false
            }),
        )
        .await
        .expect("update");
        assert!(updated.contains("\"enabled\":false"));
        assert_eq!(apply_for_target(&root, "你好", "user").await, "你好");
        let preview = preview_script(
            json!({
                "id": "p",
                "name": "预览",
                "find": "(\\d+)",
                "replace": "[$1]",
                "flags": "g",
                "target": "ai"
            }),
            "第 12 章",
        )
        .await
        .expect("preview");
        assert_eq!(preview, "第 [12] 章");
        let remaining = delete_script(&root, "r1").await.expect("delete");
        assert_eq!(remaining, "[]");
        let _ = tokio::fs::remove_dir_all(root).await;
    }
}
