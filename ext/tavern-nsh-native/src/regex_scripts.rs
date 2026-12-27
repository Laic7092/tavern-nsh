use std::path::{Path, PathBuf};

use regex::{Captures, RegexBuilder};
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::{Map, Value, json};

pub const PLACEMENT_USER_INPUT: u32 = 1;
pub const PLACEMENT_AI_OUTPUT: u32 = 2;
#[allow(dead_code)]
pub const PLACEMENT_SLASH_COMMAND: u32 = 3;
pub const PLACEMENT_WORLD_INFO: u32 = 5;
#[allow(dead_code)]
pub const PLACEMENT_REASONING: u32 = 6;

/// Placement used when displaying/storing a chat message.
pub fn placement_for_is_user(is_user: bool) -> u32 {
    if is_user {
        PLACEMENT_USER_INPUT
    } else {
        PLACEMENT_AI_OUTPUT
    }
}

/// Distance from the end of the message list (latest message has depth 0).
pub fn depth_for_index(index: usize, total: usize) -> i64 {
    total.saturating_sub(index + 1) as i64
}

#[derive(Clone, Debug, Serialize)]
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
    #[serde(default)]
    pub placement: Vec<u32>,
    #[serde(rename = "markdownOnly", default)]
    pub markdown_only: bool,
    #[serde(rename = "promptOnly", default)]
    pub prompt_only: bool,
    #[serde(rename = "runOnEdit", default)]
    pub run_on_edit: bool,
    #[serde(rename = "trimStrings", default)]
    pub trim_strings: Vec<String>,
    #[serde(rename = "minDepth", default)]
    pub min_depth: Option<i64>,
    #[serde(rename = "maxDepth", default)]
    pub max_depth: Option<i64>,
    #[serde(flatten)]
    pub extra: Map<String, Value>,
}

impl Default for RegexScript {
    fn default() -> Self {
        Self {
            id: String::new(),
            name: String::new(),
            find: String::new(),
            replace: String::new(),
            flags: default_flags(),
            target: default_target(),
            enabled: default_enabled(),
            placement: Vec::new(),
            markdown_only: false,
            prompt_only: false,
            run_on_edit: false,
            trim_strings: Vec::new(),
            min_depth: None,
            max_depth: None,
            extra: Map::new(),
        }
    }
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

fn string_value(value: &Value) -> Option<String> {
    match value {
        Value::String(text) => Some(text.clone()),
        Value::Number(number) => Some(number.to_string()),
        _ => None,
    }
}

fn bool_value(value: &Value) -> Option<bool> {
    match value {
        Value::Bool(flag) => Some(*flag),
        Value::String(text) => match text.trim().to_ascii_lowercase().as_str() {
            "true" | "1" | "yes" | "on" => Some(true),
            "false" | "0" | "no" | "off" => Some(false),
            _ => None,
        },
        Value::Number(number) => number.as_i64().map(|value| value != 0),
        _ => None,
    }
}

fn integer_value(value: &Value) -> Option<i64> {
    match value {
        Value::Number(number) => number
            .as_i64()
            .or_else(|| number.as_f64().map(|value| value.round() as i64)),
        Value::String(text) => text.trim().parse::<i64>().ok(),
        _ => None,
    }
}

fn take_first(map: &mut Map<String, Value>, keys: &[&str]) -> Option<Value> {
    let mut selected = None;
    for key in keys {
        if let Some(value) = map.remove(*key)
            && selected.is_none()
        {
            selected = Some(value);
        }
    }
    selected
}

fn placement_values(value: &Value) -> Vec<u32> {
    let list = match value {
        Value::Array(items) => items.clone(),
        Value::Number(_) | Value::String(_) => vec![value.clone()],
        _ => Vec::new(),
    };
    let mut output = Vec::new();
    for item in list {
        let Some(number) = integer_value(&item) else {
            continue;
        };
        if number < 0 {
            continue;
        }
        let number = number as u32;
        if !output.contains(&number) {
            output.push(number);
        }
    }
    output
}

fn string_list(value: &Value) -> Vec<String> {
    match value {
        Value::Array(items) => items
            .iter()
            .filter_map(|item| item.as_str().map(str::to_string))
            .collect(),
        Value::String(text) if !text.is_empty() => vec![text.clone()],
        _ => Vec::new(),
    }
}

impl RegexScript {
    /// Parses either Tavern NSH global regex script JSON or a SillyTavern
    /// regex script object, preserving unrecognized fields in `extra`.
    pub fn from_value(value: Value) -> Result<Self, String> {
        let mut map = match value {
            Value::Object(map) => map,
            _ => return Err("正则脚本内容必须是 JSON 对象".to_string()),
        };

        let id = take_first(&mut map, &["id"])
            .as_ref()
            .and_then(string_value)
            .unwrap_or_default();
        let name = take_first(&mut map, &["name", "scriptName", "script_name"])
            .as_ref()
            .and_then(string_value)
            .unwrap_or_default();
        let find = take_first(&mut map, &["find", "findRegex", "find_regex"])
            .as_ref()
            .and_then(string_value)
            .unwrap_or_default();
        let replace = take_first(&mut map, &["replace", "replaceString", "replace_string"])
            .as_ref()
            .and_then(string_value)
            .unwrap_or_default();
        let flags = take_first(&mut map, &["flags"])
            .as_ref()
            .and_then(string_value)
            .unwrap_or_else(default_flags);
        let raw_target = take_first(&mut map, &["target"])
            .as_ref()
            .and_then(string_value);
        let enabled_value = take_first(&mut map, &["enabled"])
            .as_ref()
            .and_then(bool_value);
        let disabled_value = take_first(&mut map, &["disabled"])
            .as_ref()
            .and_then(bool_value);
        let placement = take_first(&mut map, &["placement"])
            .map(|value| placement_values(&value))
            .unwrap_or_default();
        let markdown_only = take_first(&mut map, &["markdownOnly", "markdown_only"])
            .as_ref()
            .and_then(bool_value)
            .unwrap_or(false);
        let prompt_only = take_first(&mut map, &["promptOnly", "prompt_only"])
            .as_ref()
            .and_then(bool_value)
            .unwrap_or(false);
        let run_on_edit = take_first(&mut map, &["runOnEdit", "run_on_edit"])
            .as_ref()
            .and_then(bool_value)
            .unwrap_or(false);
        let trim_strings = take_first(&mut map, &["trimStrings", "trim_strings"])
            .map(|value| string_list(&value))
            .unwrap_or_default();
        let min_depth = take_first(&mut map, &["minDepth", "min_depth"])
            .as_ref()
            .and_then(integer_value);
        let max_depth = take_first(&mut map, &["maxDepth", "max_depth"])
            .as_ref()
            .and_then(integer_value);

        let target = raw_target
            .map(|value| value.trim().to_ascii_lowercase())
            .filter(|value| !value.is_empty())
            .unwrap_or_else(|| {
                let has_user = placement.contains(&PLACEMENT_USER_INPUT);
                let has_ai = placement.contains(&PLACEMENT_AI_OUTPUT);
                match (has_user, has_ai) {
                    (true, false) => "user".to_string(),
                    (false, true) => "ai".to_string(),
                    _ => default_target(),
                }
            });
        let enabled = enabled_value
            .or_else(|| disabled_value.map(|disabled| !disabled))
            .unwrap_or_else(default_enabled);

        Ok(Self {
            id,
            name,
            find,
            replace,
            flags,
            target,
            enabled,
            placement,
            markdown_only,
            prompt_only,
            run_on_edit,
            trim_strings,
            min_depth,
            max_depth,
            extra: map,
        })
    }
}

impl<'de> Deserialize<'de> for RegexScript {
    fn deserialize<D>(deserializer: D) -> Result<Self, D::Error>
    where
        D: Deserializer<'de>,
    {
        let value = Value::deserialize(deserializer)?;
        RegexScript::from_value(value).map_err(serde::de::Error::custom)
    }
}

fn scripts_path(root: &Path) -> PathBuf {
    root.join("default-user").join("regex-scripts.json")
}

pub fn normalize_script(value: Value) -> Result<RegexScript, String> {
    let mut script = RegexScript::from_value(value)?;
    script.id = script.id.trim().to_string();
    script.name = script.name.trim().to_string();
    script.target = script.target.trim().to_ascii_lowercase();
    script.flags = script.flags.trim().to_string();
    if script.flags.is_empty() {
        script.flags = default_flags();
    }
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

/// Parses a JavaScript-like `/pattern/flags` literal, handling escaped slashes.
pub fn parse_regex_literal(input: &str) -> Option<(String, String)> {
    if !input.starts_with('/') {
        return None;
    }
    let chars: Vec<char> = input.chars().collect();
    let mut pattern = String::new();
    let mut index = 1usize;
    let mut closed = false;
    while index < chars.len() {
        let ch = chars[index];
        if ch == '\\' && index + 1 < chars.len() {
            let next = chars[index + 1];
            if next == '/' {
                pattern.push('/');
            } else {
                pattern.push('\\');
                pattern.push(next);
            }
            index += 2;
            continue;
        }
        if ch == '/' {
            closed = true;
            index += 1;
            break;
        }
        pattern.push(ch);
        index += 1;
    }
    if !closed {
        return None;
    }
    let flags: String = chars[index..].iter().collect();
    if !flags
        .chars()
        .all(|flag| matches!(flag, 'g' | 'i' | 'm' | 's' | 'u' | 'y' | 'd' | 'x'))
    {
        return None;
    }
    Some((pattern, flags))
}

fn effective_pattern_and_flags(script: &RegexScript) -> (String, String) {
    match parse_regex_literal(&script.find) {
        Some((pattern, flags)) => (pattern, flags),
        None => (script.find.clone(), script.flags.clone()),
    }
}

pub fn compile_script(script: &RegexScript) -> Result<regex::Regex, String> {
    let (pattern, flags) = effective_pattern_and_flags(script);
    RegexBuilder::new(&pattern)
        .case_insensitive(flags.contains('i'))
        .multi_line(flags.contains('m'))
        .dot_matches_new_line(flags.contains('s'))
        .ignore_whitespace(flags.contains('x'))
        .build()
        .map_err(|error| format!("正则表达式无效：{error}"))
}

fn apply_trim_strings(text: &str, trim_strings: &[String]) -> String {
    let mut output = text.to_string();
    for trim in trim_strings {
        if trim.is_empty() {
            continue;
        }
        if let Some(rest) = output.strip_prefix(trim.as_str()) {
            output = rest.to_string();
        }
        if let Some(rest) = output.strip_suffix(trim.as_str()) {
            output = rest.to_string();
        }
    }
    output
}

fn capture_text(captures: &Captures<'_>, index: usize) -> Option<String> {
    captures.get(index).map(|matched| matched.as_str().to_string())
}

fn named_capture(captures: &Captures<'_>, name: &str) -> Option<String> {
    captures.name(name).map(|matched| matched.as_str().to_string())
}

/// Expands JavaScript-style replacement tokens: `$1`, `$<name>`, `$&`, `$$`,
/// `$`` (prefix) and `$'` (suffix).
fn expand_replacement(template: &str, captures: &Captures<'_>, text: &str) -> String {
    let Some(whole) = captures.get(0) else {
        return template.to_string();
    };
    let chars: Vec<char> = template.chars().collect();
    let mut output = String::new();
    let mut index = 0usize;
    while index < chars.len() {
        let ch = chars[index];
        if ch != '$' {
            output.push(ch);
            index += 1;
            continue;
        }
        if index + 1 >= chars.len() {
            output.push('$');
            break;
        }
        let next = chars[index + 1];
        match next {
            '$' => {
                output.push('$');
                index += 2;
            }
            '&' => {
                output.push_str(whole.as_str());
                index += 2;
            }
            '`' => {
                output.push_str(&text[..whole.start()]);
                index += 2;
            }
            '\'' => {
                output.push_str(&text[whole.end()..]);
                index += 2;
            }
            '<' => {
                let mut end = index + 2;
                while end < chars.len() && chars[end] != '>' {
                    end += 1;
                }
                if end < chars.len() {
                    let name: String = chars[index + 2..end].iter().collect();
                    output.push_str(&named_capture(captures, &name).unwrap_or_default());
                    index = end + 1;
                } else {
                    output.push('$');
                    index += 1;
                }
            }
            '{' => {
                let mut end = index + 2;
                while end < chars.len() && chars[end] != '}' {
                    end += 1;
                }
                if end < chars.len() {
                    let token: String = chars[index + 2..end].iter().collect();
                    let value = if token.chars().all(|ch| ch.is_ascii_digit()) {
                        token
                            .parse::<usize>()
                            .ok()
                            .and_then(|group| capture_text(captures, group))
                    } else {
                        named_capture(captures, &token)
                    };
                    output.push_str(&value.unwrap_or_default());
                    index = end + 1;
                } else {
                    output.push('$');
                    index += 1;
                }
            }
            '0'..='9' => {
                let first = next.to_digit(10).unwrap_or(0) as usize;
                let has_second = index + 2 < chars.len() && chars[index + 2].is_ascii_digit();
                let mut group = first;
                let mut consumed = 2usize;
                if has_second {
                    let second = chars[index + 2].to_digit(10).unwrap_or(0) as usize;
                    let combined = first * 10 + second;
                    if combined < captures.len() {
                        group = combined;
                        consumed = 3;
                    }
                }
                if group < captures.len() {
                    output.push_str(&capture_text(captures, group).unwrap_or_default());
                    index += consumed;
                } else {
                    output.push('$');
                    index += 1;
                }
            }
            _ => {
                output.push('$');
                index += 1;
            }
        }
    }
    output
}

fn replace_with_captures(
    regex: &regex::Regex,
    text: &str,
    replacement: &str,
    global: bool,
) -> String {
    let mut output = String::new();
    let mut last_end = 0usize;
    for captures in regex.captures_iter(text) {
        let Some(whole) = captures.get(0) else {
            continue;
        };
        output.push_str(&text[last_end..whole.start()]);
        output.push_str(&expand_replacement(replacement, &captures, text));
        last_end = whole.end();
        if !global {
            break;
        }
    }
    output.push_str(&text[last_end..]);
    output
}

pub fn apply_script(script: &RegexScript, text: &str) -> Result<String, String> {
    let regex = compile_script(script)?;
    let input = apply_trim_strings(text, &script.trim_strings);
    let (_, flags) = effective_pattern_and_flags(script);
    Ok(replace_with_captures(
        &regex,
        &input,
        script.replace.as_str(),
        flags.contains('g'),
    ))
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

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum RegexPurpose {
    Prompt,
    Display,
}

fn effective_placements(script: &RegexScript) -> Vec<u32> {
    if !script.placement.is_empty() {
        return script.placement.clone();
    }
    match script.target.as_str() {
        "user" => vec![PLACEMENT_USER_INPUT],
        "ai" => vec![PLACEMENT_AI_OUTPUT],
        _ => vec![PLACEMENT_USER_INPUT, PLACEMENT_AI_OUTPUT],
    }
}

fn purpose_allows(script: &RegexScript, purpose: RegexPurpose) -> bool {
    match purpose {
        RegexPurpose::Prompt => !script.markdown_only,
        RegexPurpose::Display => !script.prompt_only,
    }
}

fn depth_allows(script: &RegexScript, depth: Option<i64>) -> bool {
    let Some(depth) = depth else {
        return true;
    };
    if let Some(min) = script.min_depth
        && depth < min
    {
        return false;
    }
    if let Some(max) = script.max_depth
        && depth > max
    {
        return false;
    }
    true
}

pub fn apply_scripts_at(
    scripts: &[RegexScript],
    text: &str,
    placement: u32,
    depth: Option<i64>,
    purpose: RegexPurpose,
) -> String {
    let mut output = text.to_string();
    for script in scripts {
        if !script.enabled
            || !purpose_allows(script, purpose)
            || !depth_allows(script, depth)
            || !effective_placements(script).contains(&placement)
        {
            continue;
        }
        if let Ok(next) = apply_script(script, &output) {
            output = next;
        }
    }
    output
}

pub fn apply_prompt_scripts(
    scripts: &[RegexScript],
    text: &str,
    placement: u32,
    depth: Option<i64>,
) -> String {
    apply_scripts_at(scripts, text, placement, depth, RegexPurpose::Prompt)
}

pub fn apply_display_scripts(
    scripts: &[RegexScript],
    text: &str,
    placement: u32,
    depth: Option<i64>,
) -> String {
    apply_scripts_at(scripts, text, placement, depth, RegexPurpose::Display)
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
        if let Ok(script) = RegexScript::from_value(item) {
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
            ..Default::default()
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
    fn javascript_replacement_tokens_work() {
        let named = script(
            "1",
            r"(?<word>[a-z]+)-(\d+)",
            "$<word>/$2/[$&]/$$",
            "g",
            "ai",
        );
        assert_eq!(
            apply_script(&named, "abc-12").unwrap(),
            "abc/12/[abc-12]/$"
        );
        let prefix_suffix = script("2", "bc", "<$`|$'>", "g", "both");
        assert_eq!(
            apply_script(&prefix_suffix, "abcd").unwrap(),
            "a<a|d>d"
        );
    }

    #[test]
    fn regex_literals_parse_flags_and_escaped_slashes() {
        assert_eq!(
            parse_regex_literal(r"/a\/b/gi"),
            Some(("a/b".to_string(), "gi".to_string()))
        );
        assert_eq!(
            parse_regex_literal("/plain/i"),
            Some(("plain".to_string(), "i".to_string()))
        );
        assert_eq!(parse_regex_literal("plain"), None);
        let literal = script("1", r"/a\/b/gi", "X", "g", "both");
        assert_eq!(apply_script(&literal, "A/b a/B").unwrap(), "X X");
    }

    #[test]
    fn trim_strings_are_applied_before_matching() {
        let mut trimmed = script("1", "^hello", "hi", "g", "both");
        trimmed.trim_strings = vec!["[".to_string(), "]".to_string()];
        assert_eq!(apply_script(&trimmed, "[hello]").unwrap(), "hi");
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
    fn placements_and_prompt_display_flags_are_respected() {
        let mut prompt_only = script("1", "cat", "dog", "g", "both");
        prompt_only.placement = vec![PLACEMENT_USER_INPUT, PLACEMENT_WORLD_INFO];
        prompt_only.prompt_only = true;
        let mut display_only = script("2", "dog", "fox", "g", "both");
        display_only.placement = vec![PLACEMENT_AI_OUTPUT];
        display_only.markdown_only = true;
        let scripts = vec![prompt_only, display_only];

        assert_eq!(
            apply_prompt_scripts(&scripts, "cat dog", PLACEMENT_USER_INPUT, Some(0)),
            "dog dog"
        );
        assert_eq!(
            apply_prompt_scripts(&scripts, "cat dog", PLACEMENT_AI_OUTPUT, Some(0)),
            "cat dog"
        );
        assert_eq!(
            apply_prompt_scripts(&scripts, "cat dog", PLACEMENT_WORLD_INFO, None),
            "dog dog"
        );
        assert_eq!(
            apply_display_scripts(&scripts, "dog", PLACEMENT_AI_OUTPUT, Some(0)),
            "fox"
        );
        assert_eq!(
            apply_display_scripts(&scripts, "cat", PLACEMENT_USER_INPUT, Some(0)),
            "cat"
        );
    }

    #[test]
    fn reasoning_placement_applies_to_prompt_and_display() {
        let mut reasoning = script("r", "think", "THINK", "g", "both");
        reasoning.placement = vec![PLACEMENT_REASONING];
        let scripts = vec![reasoning];
        assert_eq!(
            apply_prompt_scripts(&scripts, "think", PLACEMENT_REASONING, Some(0)),
            "THINK"
        );
        assert_eq!(
            apply_display_scripts(&scripts, "think", PLACEMENT_REASONING, Some(0)),
            "THINK"
        );
        assert_eq!(
            apply_prompt_scripts(&scripts, "think", PLACEMENT_AI_OUTPUT, Some(0)),
            "think"
        );
        let mut hidden_reasoning = script("r2", "secret", "PUBLIC", "g", "both");
        hidden_reasoning.placement = vec![PLACEMENT_REASONING];
        hidden_reasoning.prompt_only = true;
        assert_eq!(
            apply_display_scripts(&[hidden_reasoning], "secret", PLACEMENT_REASONING, None),
            "secret"
        );
    }

    #[test]
    fn depth_bounds_filter_scripts() {
        let mut deep = script("1", "x", "y", "g", "ai");
        deep.placement = vec![PLACEMENT_AI_OUTPUT];
        deep.min_depth = Some(2);
        deep.max_depth = Some(4);
        let scripts = vec![deep];
        assert_eq!(
            apply_prompt_scripts(&scripts, "x", PLACEMENT_AI_OUTPUT, Some(1)),
            "x"
        );
        assert_eq!(
            apply_prompt_scripts(&scripts, "x", PLACEMENT_AI_OUTPUT, Some(2)),
            "y"
        );
        assert_eq!(
            apply_prompt_scripts(&scripts, "x", PLACEMENT_AI_OUTPUT, Some(5)),
            "x"
        );
    }

    #[test]
    fn st_aliases_and_extra_fields_are_preserved() {
        let parsed = RegexScript::from_value(json!({
            "id": "st-1",
            "scriptName": "ST 脚本",
            "findRegex": "/foo/gi",
            "replaceString": "bar",
            "placement": [1, 2],
            "disabled": true,
            "markdownOnly": true,
            "promptOnly": false,
            "runOnEdit": true,
            "trimStrings": ["["],
            "minDepth": 1,
            "maxDepth": 3,
            "substituteRegex": 2,
            "customField": { "keep": true }
        }))
        .expect("parsed");
        assert_eq!(parsed.id, "st-1");
        assert_eq!(parsed.name, "ST 脚本");
        assert_eq!(parsed.find, "/foo/gi");
        assert_eq!(parsed.replace, "bar");
        assert_eq!(parsed.placement, vec![1, 2]);
        assert!(!parsed.enabled);
        assert!(parsed.markdown_only);
        assert!(parsed.run_on_edit);
        assert_eq!(parsed.trim_strings, vec!["["]);
        assert_eq!(parsed.min_depth, Some(1));
        assert_eq!(parsed.max_depth, Some(3));
        assert_eq!(parsed.extra.get("substituteRegex"), Some(&json!(2)));
        let serialized = serde_json::to_value(&parsed).expect("serialized");
        assert_eq!(serialized["customField"]["keep"], json!(true));
        assert_eq!(serialized["substituteRegex"], json!(2));
        assert_eq!(serialized["markdownOnly"], json!(true));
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
