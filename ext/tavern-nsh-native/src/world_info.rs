use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};

use regex::RegexBuilder;
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value, json};

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct WorldInfoSettings {
    #[serde(default = "default_activation")]
    pub activation: String,
    #[serde(default = "default_scan_depth")]
    pub scan_depth: usize,
    #[serde(default = "default_true")]
    pub include_names: bool,
    #[serde(default = "default_true")]
    pub recursive: bool,
    #[serde(default = "default_max_recursion")]
    pub max_recursion: usize,
    #[serde(default)]
    pub case_sensitive: bool,
    #[serde(default)]
    pub match_whole_words: bool,
    #[serde(default)]
    pub budget_chars: Option<usize>,
    #[serde(default)]
    pub seed: Option<u64>,
    #[serde(default)]
    pub entry_format: Option<String>,
    #[serde(default = "default_separator")]
    pub separator: String,
}

fn default_activation() -> String {
    "static".to_string()
}

fn default_scan_depth() -> usize {
    4
}

fn default_true() -> bool {
    true
}

fn default_max_recursion() -> usize {
    10
}

fn default_separator() -> String {
    "\n\n".to_string()
}

impl Default for WorldInfoSettings {
    fn default() -> Self {
        Self {
            activation: default_activation(),
            scan_depth: default_scan_depth(),
            include_names: true,
            recursive: true,
            max_recursion: default_max_recursion(),
            case_sensitive: false,
            match_whole_words: false,
            budget_chars: None,
            seed: None,
            entry_format: None,
            separator: default_separator(),
        }
    }
}

impl WorldInfoSettings {
    pub fn apply_patch(&mut self, patch: &Value) -> Result<(), String> {
        let source = patch
            .as_object()
            .ok_or_else(|| "world_info 设置需要是对象".to_string())?;
        if let Some(value) = source.get("activation") {
            let activation = value
                .as_str()
                .ok_or_else(|| "world_info.activation 需要是字符串".to_string())?
                .trim();
            match activation {
                "static" | "keyword" => self.activation = activation.to_string(),
                _ => {
                    return Err("world_info.activation 只能是 static 或 keyword".to_string());
                }
            }
        }
        if let Some(value) = source.get("scan_depth") {
            self.scan_depth = parse_usize(value, "world_info.scan_depth", 0, 1000)?;
        }
        if let Some(value) = source.get("include_names") {
            self.include_names = parse_bool(value, "world_info.include_names")?;
        }
        if let Some(value) = source.get("recursive") {
            self.recursive = parse_bool(value, "world_info.recursive")?;
        }
        if let Some(value) = source.get("max_recursion") {
            self.max_recursion = parse_usize(value, "world_info.max_recursion", 0, 64)?;
        }
        if let Some(value) = source.get("case_sensitive") {
            self.case_sensitive = parse_bool(value, "world_info.case_sensitive")?;
        }
        if let Some(value) = source.get("match_whole_words") {
            self.match_whole_words = parse_bool(value, "world_info.match_whole_words")?;
        }
        if let Some(value) = source.get("budget_chars") {
            self.budget_chars = match value {
                Value::Null => None,
                _ => Some(parse_usize(value, "world_info.budget_chars", 1, 1_000_000)?),
            };
        }
        if let Some(value) = source.get("seed") {
            self.seed = match value {
                Value::Null => None,
                _ => Some(parse_u64(value, "world_info.seed")?),
            };
        }
        if let Some(value) = source.get("entry_format") {
            self.entry_format = match value {
                Value::Null => None,
                Value::String(text) => {
                    let trimmed = text.trim();
                    if trimmed.is_empty() {
                        None
                    } else {
                        Some(text.clone())
                    }
                }
                _ => return Err("world_info.entry_format 需要是字符串或 null".to_string()),
            };
        }
        if let Some(value) = source.get("separator") {
            let text = value
                .as_str()
                .ok_or_else(|| "world_info.separator 需要是字符串".to_string())?;
            self.separator = text.to_string();
        }
        Ok(())
    }
}

fn parse_bool(value: &Value, name: &str) -> Result<bool, String> {
    match value {
        Value::Bool(value) => Ok(*value),
        Value::String(text) => match text.trim().to_ascii_lowercase().as_str() {
            "true" | "1" | "yes" | "on" => Ok(true),
            "false" | "0" | "no" | "off" => Ok(false),
            _ => Err(format!("{name} 需要是布尔值")),
        },
        _ => Err(format!("{name} 需要是布尔值")),
    }
}

fn parse_usize(value: &Value, name: &str, minimum: usize, maximum: usize) -> Result<usize, String> {
    let parsed = match value {
        Value::Number(number) => number
            .as_f64()
            .ok_or_else(|| format!("{name} 不是有效数字"))?,
        Value::String(text) => text
            .trim()
            .parse::<f64>()
            .map_err(|_| format!("{name} 不是有效数字"))?,
        _ => return Err(format!("{name} 不是有效数字")),
    };
    if !parsed.is_finite() || parsed < minimum as f64 || parsed > maximum as f64 {
        return Err(format!("{name} 需要在 {minimum} 到 {maximum} 之间"));
    }
    Ok(parsed as usize)
}

fn parse_u64(value: &Value, name: &str) -> Result<u64, String> {
    match value {
        Value::Number(number) => number
            .as_u64()
            .ok_or_else(|| format!("{name} 需要是非负整数")),
        Value::String(text) => text
            .trim()
            .parse::<u64>()
            .map_err(|_| format!("{name} 需要是非负整数")),
        _ => Err(format!("{name} 需要是非负整数")),
    }
}

#[derive(Clone, Debug, Serialize)]
pub struct WorldEntry {
    pub book: String,
    pub book_index: usize,
    pub uid: String,
    pub comment: String,
    pub content: String,
    pub keys: Vec<String>,
    pub secondary_keys: Vec<String>,
    pub constant: bool,
    pub disabled: bool,
    pub order: f64,
    pub position: i32,
    pub depth: i32,
    pub position_explicit: bool,
    pub probability: f64,
    pub use_probability: bool,
    pub selective: bool,
    pub selective_logic: i32,
    pub case_sensitive: Option<bool>,
    pub match_whole_words: Option<bool>,
    pub use_regex: bool,
    pub exclude_recursion: bool,
    pub prevent_recursion: bool,
    pub delay_until_recursion: bool,
    pub sticky: i32,
    pub cooldown: i32,
    pub delay: i32,
    pub scan_depth: Option<usize>,
    pub group: String,
    pub group_override: bool,
    pub group_weight: f64,
    pub role: Option<String>,
    pub ignore_budget: bool,
    pub outlet: String,
    pub match_character_description: bool,
    pub match_character_personality: bool,
    pub match_character_scenario: bool,
    pub match_persona_description: bool,
    pub match_creator_notes: bool,
    pub match_character_depth_prompt: bool,
}

#[derive(Clone, Debug, Serialize)]
pub struct LoadedBook {
    pub file_id: String,
    pub entries: Vec<WorldEntry>,
}

#[derive(Clone, Debug)]
pub struct ActivationMessage<'a> {
    pub name: &'a str,
    pub is_user: bool,
    pub is_system: bool,
    pub text: &'a str,
}

#[derive(Clone, Debug, Default)]
pub struct ActivationContext<'a> {
    pub messages: &'a [ActivationMessage<'a>],
    pub persona: &'a str,
    pub character_description: &'a str,
    pub character_personality: &'a str,
    pub character_scenario: &'a str,
    pub character_creator_notes: &'a str,
    pub character_depth_prompt: &'a str,
}

#[derive(Clone, Debug, Serialize)]
pub struct ActivatedEntry {
    pub book: String,
    pub uid: String,
    pub comment: String,
    pub content: String,
    pub keys: Vec<String>,
    pub order: f64,
    pub position: i32,
    pub depth: i32,
    pub role: String,
    pub reason: String,
    pub recursion_depth: usize,
    pub probability: f64,
    pub outlet: String,
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub legacy_tail: bool,
}

#[derive(Clone, Debug, Serialize)]
pub struct InactiveEntry {
    pub book: String,
    pub uid: String,
    pub comment: String,
    pub reason: String,
}

#[derive(Clone, Debug, Default, Serialize)]
pub struct WorldActivation {
    pub mode: String,
    pub static_entries: Vec<ActivatedEntry>,
    pub dynamic_entries: Vec<ActivatedEntry>,
    pub inactive_entries: Vec<InactiveEntry>,
}

fn value_as_bool(value: &Value) -> Option<bool> {
    match value {
        Value::Bool(value) => Some(*value),
        Value::String(text) => match text.trim().to_ascii_lowercase().as_str() {
            "true" | "1" | "yes" | "on" => Some(true),
            "false" | "0" | "no" | "off" => Some(false),
            _ => None,
        },
        _ => None,
    }
}

fn value_as_f64(value: &Value) -> Option<f64> {
    match value {
        Value::Number(number) => number.as_f64(),
        Value::String(text) => text.trim().parse::<f64>().ok(),
        _ => None,
    }
}

fn field<'a>(object: &'a Map<String, Value>, names: &[&str]) -> Option<&'a Value> {
    for name in names {
        if let Some(value) = object.get(*name)
            && !value.is_null()
        {
            return Some(value);
        }
    }
    if let Some(extensions) = object.get("extensions").and_then(Value::as_object) {
        for name in names {
            if let Some(value) = extensions.get(*name)
                && !value.is_null()
            {
                return Some(value);
            }
        }
    }
    None
}

fn field_bool(object: &Map<String, Value>, names: &[&str]) -> Option<bool> {
    field(object, names).and_then(value_as_bool)
}

fn field_f64(object: &Map<String, Value>, names: &[&str]) -> Option<f64> {
    field(object, names).and_then(value_as_f64)
}

fn string_list(value: Option<&Value>) -> Vec<String> {
    match value {
        Some(Value::Array(items)) => items
            .iter()
            .filter_map(|item| match item {
                Value::String(text) => Some(text.trim().to_string()),
                Value::Number(number) => Some(number.to_string()),
                _ => None,
            })
            .filter(|item| !item.is_empty())
            .collect(),
        Some(Value::String(text)) => text
            .split([',', '，', '\n'])
            .map(str::trim)
            .filter(|item| !item.is_empty())
            .map(str::to_string)
            .collect(),
        Some(Value::Number(number)) => vec![number.to_string()],
        _ => Vec::new(),
    }
}

fn uid_from_value(value: Option<&Value>) -> Option<String> {
    match value {
        Some(Value::String(text)) => {
            let trimmed = text.trim();
            (!trimmed.is_empty()).then(|| trimmed.to_string())
        }
        Some(Value::Number(number)) => Some(number.to_string()),
        _ => None,
    }
}

fn parse_position(value: Option<&Value>) -> i32 {
    match value {
        Some(Value::Number(number)) => number.as_f64().map(|value| value as i32).unwrap_or(0),
        Some(Value::String(text)) => match text.trim().to_ascii_lowercase().as_str() {
            "before_char" | "before" => 0,
            "after_char" | "after" => 1,
            "before_an" | "author_note_top" | "top" => 2,
            "after_an" | "author_note_bottom" | "bottom" => 3,
            "at_depth" | "depth" => 4,
            "before_examples" | "em_top" | "example_top" => 5,
            "after_examples" | "em_bottom" | "example_bottom" => 6,
            "outlet" => 7,
            other => other.parse::<f64>().map(|value| value as i32).unwrap_or(0),
        },
        _ => 0,
    }
}

fn parse_selective_logic(value: Option<&Value>) -> i32 {
    match value {
        Some(Value::Number(number)) => number.as_f64().map(|value| value as i32).unwrap_or(0),
        Some(Value::String(text)) => {
            let normalized = text.trim().to_ascii_uppercase();
            match normalized.as_str() {
                "AND_ANY" | "ANDANY" | "0" => 0,
                "NOT_ALL" | "NOTALL" | "1" => 1,
                "NOT_ANY" | "NOTANY" | "2" => 2,
                "AND_ALL" | "ANDALL" | "3" => 3,
                _ => normalized.parse::<i32>().unwrap_or(0),
            }
        }
        _ => 0,
    }
}

pub fn parse_world_entries(document: &Value, file_id: &str) -> Vec<WorldEntry> {
    let Some(entries_value) = document.get("entries") else {
        return Vec::new();
    };
    let mut raw_entries: Vec<(String, &Value)> = Vec::new();
    match entries_value {
        Value::Array(items) => {
            for (index, item) in items.iter().enumerate() {
                if item.is_object() {
                    raw_entries.push((index.to_string(), item));
                }
            }
        }
        Value::Object(map) => {
            for (key, item) in map {
                if item.is_object() {
                    raw_entries.push((key.clone(), item));
                }
            }
        }
        _ => {}
    }
    let mut output = Vec::new();
    for (fallback_id, value) in raw_entries {
        let Some(object) = value.as_object() else {
            continue;
        };
        let uid = uid_from_value(field(object, &["uid", "id"])).unwrap_or(fallback_id);
        let comment = field(object, &["comment", "name"])
            .and_then(Value::as_str)
            .unwrap_or("")
            .trim()
            .to_string();
        let content = field(object, &["content"])
            .and_then(Value::as_str)
            .unwrap_or("")
            .trim()
            .to_string();
        let disabled = field_bool(object, &["disable", "disabled"]).unwrap_or(false)
            || field_bool(object, &["enabled"]).is_some_and(|enabled| !enabled);
        let constant = field_bool(object, &["constant"]).unwrap_or(false);
        let order =
            field_f64(object, &["order", "insertion_order", "insertionOrder"]).unwrap_or(0.0);
        let position_field = field(object, &["position"]);
        let position_explicit = position_field.is_some();
        let position = parse_position(position_field);
        let depth = field_f64(object, &["depth"]).unwrap_or(4.0).round() as i32;
        let probability = field_f64(object, &["probability"])
            .unwrap_or(100.0)
            .clamp(0.0, 100.0);
        let use_probability =
            field_bool(object, &["useProbability", "use_probability"]).unwrap_or(true);
        let selective = field_bool(object, &["selective"]).unwrap_or(false);
        let selective_logic = parse_selective_logic(field(
            object,
            &["selectiveLogic", "selective_logic", "secondary_logic"],
        ));
        let case_sensitive = field_bool(object, &["caseSensitive", "case_sensitive"]);
        let match_whole_words = field_bool(object, &["matchWholeWords", "match_whole_words"]);
        let use_regex = field_bool(object, &["useRegex", "use_regex"]).unwrap_or(false);
        let exclude_recursion =
            field_bool(object, &["excludeRecursion", "exclude_recursion"]).unwrap_or(false);
        let prevent_recursion =
            field_bool(object, &["preventRecursion", "prevent_recursion"]).unwrap_or(false);
        let delay_until_recursion =
            field_bool(object, &["delayUntilRecursion", "delay_until_recursion"]).unwrap_or(false);
        let sticky = field_f64(object, &["sticky"])
            .unwrap_or(0.0)
            .max(0.0)
            .round() as i32;
        let cooldown = field_f64(object, &["cooldown"])
            .unwrap_or(0.0)
            .max(0.0)
            .round() as i32;
        let delay = field_f64(object, &["delay"])
            .unwrap_or(0.0)
            .max(0.0)
            .round() as i32;
        let scan_depth = field_f64(object, &["scanDepth", "scan_depth"])
            .filter(|value| *value >= 0.0)
            .map(|value| value as usize);
        let group = field(object, &["group"])
            .and_then(Value::as_str)
            .unwrap_or("")
            .trim()
            .to_string();
        let group_override =
            field_bool(object, &["groupOverride", "group_override"]).unwrap_or(false);
        let group_weight = field_f64(object, &["groupWeight", "group_weight"]).unwrap_or(100.0);
        let role = field(object, &["role"]).and_then(|value| match value {
            Value::String(text) => {
                let trimmed = text.trim();
                (!trimmed.is_empty()).then(|| trimmed.to_string())
            }
            Value::Number(number) => Some(number.to_string()),
            _ => None,
        });
        let ignore_budget = field_bool(object, &["ignoreBudget", "ignore_budget"]).unwrap_or(false);
        let outlet = field(object, &["outlet_name", "outletName", "outlet"])
            .and_then(Value::as_str)
            .unwrap_or("")
            .trim()
            .to_string();
        let match_character_description = field_bool(
            object,
            &["match_character_description", "matchCharacterDescription"],
        )
        .unwrap_or(false);
        let match_character_personality = field_bool(
            object,
            &["match_character_personality", "matchCharacterPersonality"],
        )
        .unwrap_or(false);
        let match_character_scenario = field_bool(
            object,
            &["match_character_scenario", "matchCharacterScenario"],
        )
        .unwrap_or(false);
        let match_persona_description = field_bool(
            object,
            &["match_persona_description", "matchPersonaDescription"],
        )
        .unwrap_or(false);
        let match_creator_notes =
            field_bool(object, &["match_creator_notes", "matchCreatorNotes"]).unwrap_or(false);
        let match_character_depth_prompt = field_bool(
            object,
            &["match_character_depth_prompt", "matchCharacterDepthPrompt"],
        )
        .unwrap_or(false);
        output.push(WorldEntry {
            book: file_id.to_string(),
            book_index: 0,
            uid,
            comment,
            content,
            keys: string_list(field(object, &["key", "keys"])),
            secondary_keys: string_list(field(
                object,
                &["keysecondary", "secondary_keys", "secondaryKeys"],
            )),
            constant,
            disabled,
            order,
            position,
            depth,
            position_explicit,
            probability,
            use_probability,
            selective,
            selective_logic,
            case_sensitive,
            match_whole_words,
            use_regex,
            exclude_recursion,
            prevent_recursion,
            delay_until_recursion,
            sticky,
            cooldown,
            delay,
            scan_depth,
            group,
            group_override,
            group_weight,
            role,
            ignore_budget,
            outlet,
            match_character_description,
            match_character_personality,
            match_character_scenario,
            match_persona_description,
            match_creator_notes,
            match_character_depth_prompt,
        });
    }
    output
}

#[derive(Clone, Debug, Serialize)]
pub struct WorldEntryItemView {
    pub id: String,
    pub comment: String,
    pub keys: Vec<String>,
    pub content: String,
    pub disabled: bool,
    pub constant: bool,
    pub order: f64,
    pub position: i32,
    pub depth: i32,
    pub position_explicit: bool,
    pub probability: f64,
    pub secondary_keys: Vec<String>,
    pub selective: bool,
    pub selective_logic: i32,
    pub case_sensitive: Option<bool>,
    pub match_whole_words: Option<bool>,
    pub use_regex: bool,
    pub exclude_recursion: bool,
    pub prevent_recursion: bool,
    pub delay_until_recursion: bool,
    pub sticky: i32,
    pub cooldown: i32,
    pub delay: i32,
    pub outlet: String,
    pub scan_depth: Option<i64>,
    pub group: String,
    pub group_override: bool,
    pub group_weight: f64,
    pub role: String,
    pub ignore_budget: bool,
    pub use_probability: bool,
}

fn item_scalar_text(value: &Value) -> Option<String> {
    match value {
        Value::String(text) => Some(text.clone()),
        Value::Number(number) => Some(number.to_string()),
        Value::Bool(value) => Some(value.to_string()),
        _ => None,
    }
}

fn item_text(value: Option<&Value>) -> String {
    value.and_then(item_scalar_text).unwrap_or_default()
}

fn item_optional_number(value: Option<&Value>) -> Option<f64> {
    match value {
        Some(Value::Number(number)) => number.as_f64().filter(|value| value.is_finite()),
        Some(Value::String(text)) if !text.trim().is_empty() => text
            .trim()
            .parse::<f64>()
            .ok()
            .filter(|value| value.is_finite()),
        _ => None,
    }
}

fn item_number(value: Option<&Value>, fallback: f64) -> f64 {
    item_optional_number(value).unwrap_or(fallback)
}

fn item_optional_bool(value: Option<&Value>) -> Option<bool> {
    match value {
        Some(Value::Bool(value)) => Some(*value),
        Some(Value::Number(number)) => number.as_f64().map(|value| value != 0.0),
        Some(Value::String(text)) => match text.trim().to_ascii_lowercase().as_str() {
            "true" | "1" | "yes" | "on" => Some(true),
            "false" | "0" | "no" | "off" => Some(false),
            _ => None,
        },
        _ => None,
    }
}

fn item_bool(value: Option<&Value>, fallback: bool) -> bool {
    item_optional_bool(value).unwrap_or(fallback)
}

fn item_keys(value: Option<&Value>) -> Vec<String> {
    match value {
        Some(Value::Array(items)) => items
            .iter()
            .filter_map(item_scalar_text)
            .map(|item| item.trim().to_string())
            .filter(|item| !item.is_empty())
            .collect(),
        Some(Value::String(text)) => text
            .split([',', '，', '\n'])
            .map(str::trim)
            .filter(|item| !item.is_empty())
            .map(ToString::to_string)
            .collect(),
        Some(Value::Number(number)) => vec![number.to_string()],
        _ => Vec::new(),
    }
}

fn item_role(value: Option<&Value>) -> String {
    match value {
        Some(Value::String(text)) => match text.trim().to_ascii_lowercase().as_str() {
            "1" | "user" => "user".to_string(),
            "2" | "assistant" => "assistant".to_string(),
            _ => "system".to_string(),
        },
        Some(Value::Number(number)) => match number.as_f64() {
            Some(value) if value == 1.0 => "user".to_string(),
            Some(value) if value == 2.0 => "assistant".to_string(),
            _ => "system".to_string(),
        },
        _ => "system".to_string(),
    }
}

/// Parses a SillyTavern world-book document into the flat UI-facing entry list.
/// Invalid JSON or missing entries yield an empty list, matching the old TS parser.
pub fn parse_world_entry_items(raw: &str) -> Vec<WorldEntryItemView> {
    let Ok(document) = serde_json::from_str::<Value>(raw) else {
        return Vec::new();
    };
    let Some(entries) = document.get("entries") else {
        return Vec::new();
    };
    let mut raw_entries: Vec<(String, &Value)> = Vec::new();
    match entries {
        Value::Array(items) => {
            for (index, value) in items.iter().enumerate() {
                raw_entries.push((index.to_string(), value));
            }
        }
        Value::Object(map) => {
            for (key, value) in map {
                raw_entries.push((key.clone(), value));
            }
        }
        _ => return Vec::new(),
    }
    let mut output = Vec::new();
    for (fallback, value) in raw_entries {
        let Some(entry) = value.as_object() else {
            continue;
        };
        let id = field(entry, &["uid", "id"])
            .and_then(item_scalar_text)
            .filter(|value| !value.is_empty())
            .unwrap_or(fallback);
        let secondary = field(entry, &["keysecondary", "secondary_keys", "secondaryKeys"]);
        let enabled = match field(entry, &["enabled"]) {
            Some(value) => item_bool(Some(value), true),
            None => true,
        };
        let disabled = item_bool(field(entry, &["disable", "disabled"]), false) || !enabled;
        let probability = item_number(field(entry, &["probability"]), 100.0).clamp(0.0, 100.0);
        let scan_depth = item_optional_number(field(entry, &["scanDepth", "scan_depth"]))
            .filter(|value| *value >= 0.0)
            .map(|value| value.trunc() as i64);
        let position_field = field(entry, &["position"]);
        output.push(WorldEntryItemView {
            id,
            comment: item_text(field(entry, &["comment", "name"])),
            keys: item_keys(field(entry, &["key", "keys"])),
            content: item_text(field(entry, &["content"])),
            disabled,
            constant: item_bool(field(entry, &["constant"]), false),
            order: item_number(
                field(entry, &["order", "insertion_order", "insertionOrder"]),
                0.0,
            ),
            position: parse_position(position_field),
            depth: item_number(field(entry, &["depth"]), 4.0).trunc() as i32,
            position_explicit: position_field.is_some(),
            probability,
            secondary_keys: item_keys(secondary),
            selective: item_bool(field(entry, &["selective"]), false),
            selective_logic: parse_selective_logic(field(
                entry,
                &["selectiveLogic", "selective_logic", "secondary_logic"],
            )),
            case_sensitive: item_optional_bool(field(entry, &["caseSensitive", "case_sensitive"])),
            match_whole_words: item_optional_bool(field(
                entry,
                &["matchWholeWords", "match_whole_words"],
            )),
            use_regex: item_bool(field(entry, &["useRegex", "use_regex"]), false),
            exclude_recursion: item_bool(
                field(entry, &["excludeRecursion", "exclude_recursion"]),
                false,
            ),
            prevent_recursion: item_bool(
                field(entry, &["preventRecursion", "prevent_recursion"]),
                false,
            ),
            delay_until_recursion: item_bool(
                field(entry, &["delayUntilRecursion", "delay_until_recursion"]),
                false,
            ),
            sticky: item_number(field(entry, &["sticky"]), 0.0).max(0.0) as i32,
            cooldown: item_number(field(entry, &["cooldown"]), 0.0).max(0.0) as i32,
            delay: item_number(field(entry, &["delay"]), 0.0).max(0.0) as i32,
            outlet: item_text(field(entry, &["outlet_name", "outletName", "outlet"])),
            scan_depth,
            group: item_text(field(entry, &["group"])),
            group_override: item_bool(field(entry, &["groupOverride", "group_override"]), false),
            group_weight: item_number(field(entry, &["groupWeight", "group_weight"]), 100.0),
            role: item_role(field(entry, &["role"])),
            ignore_budget: item_bool(field(entry, &["ignoreBudget", "ignore_budget"]), false),
            use_probability: item_bool(field(entry, &["useProbability", "use_probability"]), true),
        });
    }
    output.sort_by(|left, right| {
        left.order
            .partial_cmp(&right.order)
            .unwrap_or(std::cmp::Ordering::Equal)
            .then_with(|| match (left.id.parse::<f64>(), right.id.parse::<f64>()) {
                (Ok(left_id), Ok(right_id)) => left_id
                    .partial_cmp(&right_id)
                    .unwrap_or(std::cmp::Ordering::Equal),
                _ => left.id.cmp(&right.id),
            })
    });
    output
}

pub fn world_book_path(root: &Path, file_id: &str) -> Result<PathBuf, String> {
    let raw = file_id.trim();
    if raw.is_empty() || raw.contains('/') || raw.contains('\\') || raw.contains("..") {
        return Err("世界书名称无效".to_string());
    }
    let file_name = if raw.ends_with(".json") {
        raw.to_string()
    } else {
        format!("{raw}.json")
    };
    Ok(root.join("default-user").join("worlds").join(file_name))
}

pub async fn load_books(root: &Path, books: &[String]) -> Vec<LoadedBook> {
    let mut output = Vec::new();
    for file_id in books {
        let Ok(path) = world_book_path(root, file_id) else {
            continue;
        };
        let Ok(raw) = tokio::fs::read_to_string(&path).await else {
            continue;
        };
        let Ok(document) = serde_json::from_str::<Value>(&raw) else {
            continue;
        };
        let mut entries = parse_world_entries(&document, file_id);
        let book_index = output.len();
        for entry in &mut entries {
            entry.book_index = book_index;
        }
        output.push(LoadedBook {
            file_id: file_id.clone(),
            entries,
        });
    }
    output
}

fn hash64(bytes: &[u8]) -> u64 {
    let mut hash = 1469598103934665603_u64;
    for byte in bytes {
        hash ^= *byte as u64;
        hash = hash.wrapping_mul(1099511628211_u64);
    }
    hash
}

fn roll10k(seed: u64, key: &str) -> u64 {
    hash64(key.as_bytes()) ^ seed.wrapping_mul(0x9e3779b97f4a7c15_u64)
}

fn probability_passes(entry: &WorldEntry, settings: &WorldInfoSettings, index: usize) -> bool {
    if !entry.use_probability || entry.probability >= 100.0 {
        return true;
    }
    if entry.probability <= 0.0 {
        return false;
    }
    let seed = settings.seed.unwrap_or(0);
    let key = format!("{}:{}:{}", entry.book, entry.uid, index);
    let roll = (roll10k(seed, &key) % 10_000) as f64 / 100.0;
    roll < entry.probability
}

fn is_word_char(character: char) -> bool {
    character.is_ascii_alphanumeric() || character == '_'
}

fn contains_whole_word(haystack: &str, needle: &str) -> bool {
    let mut start = 0;
    while let Some(offset) = haystack[start..].find(needle) {
        let index = start + offset;
        let before = haystack[..index].chars().next_back();
        let after = haystack[index + needle.len()..].chars().next();
        let first = needle.chars().next();
        let last = needle.chars().next_back();
        let left_ok = match (first, before) {
            (Some(first), Some(before)) if is_word_char(first) => !is_word_char(before),
            _ => true,
        };
        let right_ok = match (last, after) {
            (Some(last), Some(after)) if is_word_char(last) => !is_word_char(after),
            _ => true,
        };
        if left_ok && right_ok {
            return true;
        }
        start = index + needle.len().max(1);
        if start >= haystack.len() {
            break;
        }
        while start < haystack.len() && !haystack.is_char_boundary(start) {
            start += 1;
        }
    }
    false
}

fn key_matches(
    key: &str,
    haystack: &str,
    case_sensitive: bool,
    whole_words: bool,
    use_regex: bool,
) -> bool {
    let trimmed = key.trim();
    if trimmed.is_empty() {
        return false;
    }
    if use_regex || (trimmed.starts_with('/') && trimmed.len() >= 2) {
        let (pattern, flags) = if trimmed.starts_with('/') {
            let Some(last) = trimmed.rfind('/') else {
                return false;
            };
            if last == 0 {
                (trimmed, "")
            } else {
                (&trimmed[1..last], &trimmed[last + 1..])
            }
        } else {
            (trimmed, "")
        };
        let mut builder = RegexBuilder::new(pattern);
        let mut case_insensitive = !case_sensitive;
        let mut multi_line = false;
        let mut dot_matches_new_line = false;
        for flag in flags.chars() {
            match flag {
                'i' => case_insensitive = true,
                'm' => multi_line = true,
                's' => dot_matches_new_line = true,
                'u' | 'g' => {}
                _ => return false,
            }
        }
        builder
            .case_insensitive(case_insensitive)
            .multi_line(multi_line)
            .dot_matches_new_line(dot_matches_new_line);
        let Ok(regex) = builder.build() else {
            return false;
        };
        if whole_words && !trimmed.starts_with('/') {
            let Ok(wrapped) = RegexBuilder::new(&format!(r"\b(?:{pattern})\b"))
                .case_insensitive(case_insensitive)
                .multi_line(multi_line)
                .dot_matches_new_line(dot_matches_new_line)
                .build()
            else {
                return false;
            };
            return wrapped.is_match(haystack);
        }
        return regex.is_match(haystack);
    }
    if case_sensitive {
        if whole_words {
            contains_whole_word(haystack, trimmed)
        } else {
            haystack.contains(trimmed)
        }
    } else {
        let needle = trimmed.to_lowercase();
        let lowered = haystack.to_lowercase();
        if whole_words {
            contains_whole_word(&lowered, &needle)
        } else {
            lowered.contains(&needle)
        }
    }
}

fn selective_allows(entry: &WorldEntry, text: &str, settings: &WorldInfoSettings) -> bool {
    if !entry.selective || entry.secondary_keys.is_empty() {
        return true;
    }
    let case_sensitive = entry.case_sensitive.unwrap_or(settings.case_sensitive);
    let whole_words = entry
        .match_whole_words
        .unwrap_or(settings.match_whole_words);
    let matches: Vec<bool> = entry
        .secondary_keys
        .iter()
        .map(|key| key_matches(key, text, case_sensitive, whole_words, entry.use_regex))
        .collect();
    match entry.selective_logic {
        1 => !matches.iter().all(|value| *value),
        2 => !matches.iter().any(|value| *value),
        3 => matches.iter().all(|value| *value),
        _ => matches.iter().any(|value| *value),
    }
}

fn entry_matches(
    entry: &WorldEntry,
    text: &str,
    settings: &WorldInfoSettings,
) -> Option<Vec<String>> {
    if entry.keys.is_empty() {
        return None;
    }
    let case_sensitive = entry.case_sensitive.unwrap_or(settings.case_sensitive);
    let whole_words = entry
        .match_whole_words
        .unwrap_or(settings.match_whole_words);
    let matched: Vec<String> = entry
        .keys
        .iter()
        .filter(|key| key_matches(key, text, case_sensitive, whole_words, entry.use_regex))
        .cloned()
        .collect();
    if matched.is_empty() {
        return None;
    }
    if !selective_allows(entry, text, settings) {
        return None;
    }
    Some(matched)
}

fn append_context_field(text: &mut String, value: &str) {
    if value.trim().is_empty() {
        return;
    }
    if !text.is_empty() {
        text.push('\n');
    }
    text.push_str(value);
}

fn build_scan_text(
    entry: &WorldEntry,
    context: &ActivationContext,
    settings: &WorldInfoSettings,
    extra: &str,
) -> String {
    let depth = entry.scan_depth.unwrap_or(settings.scan_depth);
    let messages = if depth == 0 || depth >= context.messages.len() {
        context.messages
    } else {
        &context.messages[context.messages.len() - depth..]
    };
    let mut text = String::new();
    for message in messages {
        if message.text.trim().is_empty() {
            continue;
        }
        if !text.is_empty() {
            text.push('\n');
        }
        if settings.include_names && !message.name.trim().is_empty() {
            text.push_str(message.name);
            text.push_str(": ");
        }
        text.push_str(message.text);
        if message.is_system && !message.is_user {
            continue;
        }
    }
    if entry.match_character_description {
        append_context_field(&mut text, context.character_description);
    }
    if entry.match_character_personality {
        append_context_field(&mut text, context.character_personality);
    }
    if entry.match_character_scenario {
        append_context_field(&mut text, context.character_scenario);
    }
    if entry.match_persona_description {
        append_context_field(&mut text, context.persona);
    }
    if entry.match_creator_notes {
        append_context_field(&mut text, context.character_creator_notes);
    }
    if entry.match_character_depth_prompt {
        append_context_field(&mut text, context.character_depth_prompt);
    }
    if !extra.trim().is_empty() {
        if !text.is_empty() {
            text.push('\n');
        }
        text.push_str(extra);
    }
    text
}

fn entry_role(entry: &WorldEntry) -> String {
    match entry.role.as_deref().map(str::trim).unwrap_or("") {
        "0" | "system" | "" => "system".to_string(),
        "1" | "user" => "user".to_string(),
        "2" | "assistant" => "assistant".to_string(),
        _ => "system".to_string(),
    }
}

fn activated_entry(
    entry: &WorldEntry,
    reason: &str,
    recursion_depth: usize,
    legacy_tail: bool,
) -> ActivatedEntry {
    ActivatedEntry {
        book: entry.book.clone(),
        uid: entry.uid.clone(),
        comment: entry.comment.clone(),
        content: entry.content.clone(),
        keys: entry.keys.clone(),
        order: entry.order,
        position: entry.position,
        depth: entry.depth,
        role: entry_role(entry),
        reason: reason.to_string(),
        recursion_depth,
        probability: entry.probability,
        outlet: entry.outlet.clone(),
        legacy_tail,
    }
}


/// Distance in messages from the latest message to the most recent trigger of
/// the entry across the full visible history (0 = latest message triggered).
/// Used by timed effects (sticky / cooldown / delay) so they remain stable
/// across prompt previews and generations without mutating chat metadata.
fn entry_trigger_distance(
    entry: &WorldEntry,
    context: &ActivationContext,
    settings: &WorldInfoSettings,
) -> Option<usize> {
    let len = context.messages.len();
    for (index, message) in context.messages.iter().enumerate().rev() {
        if message.text.trim().is_empty() {
            continue;
        }
        let mut text = String::new();
        if settings.include_names && !message.name.trim().is_empty() {
            text.push_str(message.name);
            text.push_str(": ");
        }
        text.push_str(message.text);
        if entry_matches(entry, &text, settings).is_some() {
            return Some(len - 1 - index);
        }
    }
    None
}

pub fn activate(
    books: &[LoadedBook],
    context: &ActivationContext,
    settings: &WorldInfoSettings,
) -> WorldActivation {
    let mut entries: Vec<&WorldEntry> = Vec::new();
    for book in books {
        for entry in &book.entries {
            entries.push(entry);
        }
    }
    let mode = if settings.activation == "keyword" {
        "keyword"
    } else {
        "static"
    };
    let mut active = vec![false; entries.len()];
    let mut reasons: Vec<String> = vec![String::new(); entries.len()];
    let mut reasons_depth: Vec<usize> = vec![0; entries.len()];
    let mut inactive: Vec<InactiveEntry> = Vec::new();
    let mut tried = vec![false; entries.len()];

    let mut mark_inactive = |index: usize, reason: &str, active: &[bool]| {
        if active[index] {
            return;
        }
        inactive.push(InactiveEntry {
            book: entries[index].book.clone(),
            uid: entries[index].uid.clone(),
            comment: entries[index].comment.clone(),
            reason: reason.to_string(),
        });
    };

    for (index, entry) in entries.iter().enumerate() {
        if entry.disabled {
            mark_inactive(index, "disabled", &active);
            continue;
        }
        if entry.content.trim().is_empty() {
            mark_inactive(index, "empty", &active);
        }
    }

    if mode == "static" {
        for (index, entry) in entries.iter().enumerate() {
            if entry.disabled || entry.content.trim().is_empty() {
                continue;
            }
            if probability_passes(entry, settings, index) {
                active[index] = true;
                reasons[index] = "static".to_string();
            } else {
                mark_inactive(index, "probability", &active);
            }
        }
    } else {
        for (index, entry) in entries.iter().enumerate() {
            if entry.disabled || entry.content.trim().is_empty() || !entry.constant {
                continue;
            }
            if probability_passes(entry, settings, index) {
                active[index] = true;
                reasons[index] = "constant".to_string();
            } else {
                mark_inactive(index, "probability", &active);
            }
        }
        for pass in 0..=settings.max_recursion {
            if pass > 0 && !settings.recursive {
                break;
            }
            let extra = if pass == 0 {
                String::new()
            } else {
                let mut extra = String::new();
                for (index, entry) in entries.iter().enumerate() {
                    if active[index] && !entry.prevent_recursion && !entry.content.trim().is_empty()
                    {
                        if !extra.is_empty() {
                            extra.push('\n');
                        }
                        extra.push_str(&entry.content);
                    }
                }
                extra
            };
            let mut newly = 0_usize;
            for (index, entry) in entries.iter().enumerate() {
                if active[index]
                    || tried[index]
                    || entry.disabled
                    || entry.content.trim().is_empty()
                    || entry.constant
                {
                    continue;
                }
                if pass == 0 && entry.delay_until_recursion {
                    continue;
                }
                if pass > 0 && entry.exclude_recursion {
                    continue;
                }
                if pass == 0 && (entry.sticky > 0 || entry.cooldown > 0 || entry.delay > 0) {
                    if entry.delay > 0 && context.messages.len() < entry.delay as usize {
                        mark_inactive(index, "delay", &active);
                        continue;
                    }
                    let distance = entry_trigger_distance(entry, context, settings);
                    if let Some(distance) = distance {
                        let sticky = entry.sticky.max(0) as usize;
                        if entry.sticky > 0 && distance <= sticky {
                            active[index] = true;
                            reasons[index] = "sticky".to_string();
                            newly += 1;
                            continue;
                        }
                        let cooldown = entry.cooldown.max(0) as usize;
                        if entry.cooldown > 0
                            && distance > sticky
                            && distance <= sticky + cooldown
                        {
                            mark_inactive(index, "cooldown", &active);
                            continue;
                        }
                    }
                }
                let scan = build_scan_text(entry, context, settings, &extra);
                if entry_matches(entry, &scan, settings).is_none() {
                    continue;
                }
                tried[index] = true;
                if probability_passes(entry, settings, index) {
                    active[index] = true;
                    reasons[index] = if pass == 0 {
                        "keyword".to_string()
                    } else {
                        "recursion".to_string()
                    };
                    reasons_depth[index] = pass;
                    newly += 1;
                } else {
                    mark_inactive(index, "probability", &active);
                }
            }
            if pass > 0 && newly == 0 {
                break;
            }
            if pass == 0 && !settings.recursive {
                break;
            }
        }
    }

    let mut groups: HashMap<String, Vec<usize>> = HashMap::new();
    if mode != "static" {
        for (index, entry) in entries.iter().enumerate() {
            if active[index] && !entry.group.trim().is_empty() {
                groups.entry(entry.group.clone()).or_default().push(index);
            }
        }
    }
    let mut group_names: Vec<String> = groups.keys().cloned().collect();
    group_names.sort();
    for group in group_names {
        let members = groups.remove(&group).unwrap_or_default();
        if members.len() <= 1 {
            continue;
        }
        let mut ordered = members.clone();
        ordered.sort_by(|left, right| {
            let a = entries[*left];
            let b = entries[*right];
            a.order
                .partial_cmp(&b.order)
                .unwrap_or(std::cmp::Ordering::Equal)
                .then_with(|| a.book_index.cmp(&b.book_index))
                .then_with(|| a.uid.cmp(&b.uid))
                .then_with(|| left.cmp(right))
        });
        let override_members: Vec<usize> = ordered
            .iter()
            .copied()
            .filter(|index| entries[*index].group_override)
            .collect();
        let chosen = if !override_members.is_empty() {
            override_members[0]
        } else {
            let seed = settings.seed.unwrap_or(0);
            let key = format!("group:{}", group);
            let mut total = 0.0_f64;
            for index in &ordered {
                total += entries[*index].group_weight.max(0.0);
            }
            if total <= 0.0 {
                ordered[0]
            } else {
                let target = (roll10k(seed, &key) % 10_000) as f64 / 10_000.0 * total;
                let mut cumulative = 0.0_f64;
                let mut selected = *ordered.last().unwrap_or(&ordered[0]);
                for index in &ordered {
                    cumulative += entries[*index].group_weight.max(0.0);
                    if target < cumulative {
                        selected = *index;
                        break;
                    }
                }
                selected
            }
        };
        for index in ordered {
            if index != chosen && active[index] {
                active[index] = false;
                mark_inactive(index, "group", &active);
            }
        }
    }

    let mut active_indices: Vec<usize> =
        (0..entries.len()).filter(|index| active[*index]).collect();
    active_indices.sort_by(|left, right| {
        let a = entries[*left];
        let b = entries[*right];
        a.order
            .partial_cmp(&b.order)
            .unwrap_or(std::cmp::Ordering::Equal)
            .then_with(|| a.book_index.cmp(&b.book_index))
            .then_with(|| a.uid.cmp(&b.uid))
            .then_with(|| left.cmp(right))
    });

    let mut static_entries = Vec::new();
    let mut dynamic_entries = Vec::new();
    let mut used_chars = 0_usize;
    for index in active_indices {
        let entry = entries[index];
        let is_static = mode == "static" || entry.constant;
        let estimated = entry.content.chars().count() + entry.comment.chars().count() + 4;
        if let Some(limit) = settings.budget_chars
            && !entry.ignore_budget
        {
            if used_chars + estimated > limit {
                mark_inactive(index, "budget", &active);
                continue;
            }
        }
        used_chars += estimated;
        let reason = if reasons[index].is_empty() {
            if is_static { "static" } else { "keyword" }
        } else {
            reasons[index].as_str()
        };
        let legacy_tail = !entry.position_explicit && !is_static;
        let activated = activated_entry(entry, reason, reasons_depth[index], legacy_tail);
        if is_static {
            static_entries.push(activated);
        } else {
            dynamic_entries.push(activated);
        }
    }
    inactive.retain(|item| {
        !static_entries
            .iter()
            .chain(dynamic_entries.iter())
            .any(|active| active.book == item.book && active.uid == item.uid)
    });
    let mut seen_inactive: HashSet<(String, String)> = HashSet::new();
    inactive.retain(|item| seen_inactive.insert((item.book.clone(), item.uid.clone())));
    WorldActivation {
        mode: mode.to_string(),
        static_entries,
        dynamic_entries,
        inactive_entries: inactive,
    }
}

pub fn format_entry(entry: &ActivatedEntry, content: &str, settings: &WorldInfoSettings) -> String {
    let content = content.trim();
    if let Some(format) = &settings.entry_format {
        return format
            .replace("{comment}", entry.comment.trim())
            .replace("{content}", content)
            .replace("{uid}", &entry.uid)
            .replace("{book}", &entry.book)
            .replace("{keys}", &entry.keys.join(", "))
            .trim()
            .to_string();
    }
    if entry.comment.trim().is_empty() {
        content.to_string()
    } else {
        format!("[{}]\n{}", entry.comment.trim(), content)
    }
}

fn uid_text(value: &Value) -> Option<String> {
    match value {
        Value::String(text) => Some(text.clone()),
        Value::Number(number) => Some(number.to_string()),
        _ => None,
    }
}

fn patch_bool_value(value: &Value) -> Value {
    JsonBool::parse(value)
        .map(Value::Bool)
        .unwrap_or(Value::Bool(false))
}

struct JsonBool;

impl JsonBool {
    fn parse(value: &Value) -> Option<bool> {
        match value {
            Value::Bool(value) => Some(*value),
            Value::String(text) => match text.trim().to_ascii_lowercase().as_str() {
                "true" | "1" | "yes" | "on" => Some(true),
                "false" | "0" | "no" | "off" => Some(false),
                _ => None,
            },
            Value::Number(number) => number.as_i64().map(|value| value != 0),
            _ => None,
        }
    }
}

fn patch_number(value: &Value, fallback: f64) -> f64 {
    value_as_f64(value).unwrap_or(fallback)
}

fn patch_i64(value: &Value, fallback: i64) -> i64 {
    value_as_f64(value)
        .map(|number| number as i64)
        .unwrap_or(fallback)
}

fn draft_number_value(value: Option<&Value>) -> Option<f64> {
    match value {
        Some(Value::Number(number)) => number.as_f64().filter(|value| value.is_finite()),
        Some(Value::String(text)) => {
            let trimmed = text.trim();
            if trimmed.is_empty() {
                Some(0.0)
            } else {
                trimmed.parse::<f64>().ok().filter(|value| value.is_finite())
            }
        }
        _ => None,
    }
}

fn draft_int(value: Option<&Value>, fallback: i64) -> i64 {
    draft_number_value(value)
        .map(|value| value.trunc() as i64)
        .unwrap_or(fallback)
}

fn draft_optional_nonneg_int(value: Option<&Value>) -> Option<i64> {
    let parsed = match value {
        Some(Value::Number(number)) => number.as_f64(),
        Some(Value::String(text)) => {
            let trimmed = text.trim();
            if trimmed.is_empty() {
                None
            } else {
                trimmed.parse::<f64>().ok()
            }
        }
        _ => None,
    }?;
    (parsed.is_finite() && parsed >= 0.0).then(|| parsed.trunc() as i64)
}

fn draft_bool(value: Option<&Value>, fallback: bool) -> bool {
    value.and_then(value_as_bool).unwrap_or(fallback)
}

fn draft_optional_bool(value: Option<&Value>) -> Option<bool> {
    match value {
        Some(Value::Null) | None => None,
        Some(value) => value_as_bool(value),
    }
}

/// Normalizes the world-entry editor draft (which carries text inputs) into a
/// typed patch before persistence. Rust owns parsing, fallbacks and clamping.
pub fn normalize_world_entry_draft(value: &Value) -> Result<Value, String> {
    let source = value
        .as_object()
        .ok_or_else(|| "世界书条目草稿需要是对象".to_string())?;
    let text = |key: &str| -> String {
        source
            .get(key)
            .and_then(Value::as_str)
            .unwrap_or("")
            .to_string()
    };
    let keys = string_list(source.get("keys").or_else(|| source.get("key")));
    let secondary = string_list(
        source
            .get("secondary_keys")
            .or_else(|| source.get("secondaryKeys"))
            .or_else(|| source.get("keysecondary")),
    );
    let role = item_role(source.get("role"));
    Ok(json!({
        "comment": text("comment").trim(),
        "keys": keys,
        "content": text("content").trim(),
        "disabled": draft_bool(
            source.get("disabled").or_else(|| source.get("disable")),
            false
        ),
        "constant": draft_bool(source.get("constant"), false),
        "order": draft_int(source.get("order"), 0),
        "probability": draft_number_value(source.get("probability")).unwrap_or(100.0),
        "depth": draft_int(source.get("depth"), 4),
        "position": parse_position(source.get("position")),
        "secondary_keys": secondary,
        "selective": draft_bool(source.get("selective"), false),
        "selective_logic": parse_selective_logic(
            source
                .get("selective_logic")
                .or_else(|| source.get("selectiveLogic"))
        ),
        "case_sensitive": draft_optional_bool(
            source
                .get("case_sensitive")
                .or_else(|| source.get("caseSensitive"))
        ),
        "match_whole_words": draft_optional_bool(
            source
                .get("match_whole_words")
                .or_else(|| source.get("matchWholeWords"))
        ),
        "use_regex": draft_bool(
            source.get("use_regex").or_else(|| source.get("useRegex")),
            false
        ),
        "exclude_recursion": draft_bool(
            source
                .get("exclude_recursion")
                .or_else(|| source.get("excludeRecursion")),
            false
        ),
        "prevent_recursion": draft_bool(
            source
                .get("prevent_recursion")
                .or_else(|| source.get("preventRecursion")),
            false
        ),
        "delay_until_recursion": draft_bool(
            source
                .get("delay_until_recursion")
                .or_else(|| source.get("delayUntilRecursion")),
            false
        ),
        "sticky": draft_int(source.get("sticky"), 0).max(0),
        "cooldown": draft_int(source.get("cooldown"), 0).max(0),
        "delay": draft_int(source.get("delay"), 0).max(0),
        "outlet_name": text("outlet_name").trim(),
        "scan_depth": draft_optional_nonneg_int(
            source
                .get("scan_depth")
                .or_else(|| source.get("scanDepth"))
        ),
        "group": text("group").trim(),
        "group_override": draft_bool(
            source
                .get("group_override")
                .or_else(|| source.get("groupOverride")),
            false
        ),
        "group_weight": draft_number_value(
            source
                .get("group_weight")
                .or_else(|| source.get("groupWeight"))
        )
        .unwrap_or(100.0),
        "role": role,
        "ignore_budget": draft_bool(
            source
                .get("ignore_budget")
                .or_else(|| source.get("ignoreBudget")),
            false
        ),
        "use_probability": draft_bool(
            source
                .get("use_probability")
                .or_else(|| source.get("useProbability")),
            true
        ),
    }))
}

/// The canonical defaults used when opening a blank world-entry editor.
/// Parses an optional non-negative integer text input (used by optional
/// depth/budget/seed fields across editors).
pub fn parse_optional_nonnegative_int_text(raw: &str) -> Option<i64> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return None;
    }
    trimmed
        .parse::<f64>()
        .ok()
        .filter(|value| value.is_finite() && *value >= 0.0)
        .map(|value| value.trunc() as i64)
}

pub fn world_info_editor_defaults() -> Value {
    json!({
        "entry": {
            "comment": "",
            "keys": [],
            "content": "",
            "order": 100,
            "probability": 100,
            "constant": false,
            "disabled": false,
            "depth": 4,
            "position": 0,
            "secondary_keys": [],
            "selective": false,
            "selective_logic": 0,
            "case_sensitive": null,
            "match_whole_words": null,
            "use_regex": false,
            "exclude_recursion": false,
            "prevent_recursion": false,
            "delay_until_recursion": false,
            "sticky": 0,
            "cooldown": 0,
            "delay": 0,
            "outlet_name": "",
            "scan_depth": null,
            "group": "",
            "group_override": false,
            "group_weight": 100,
            "role": "system",
            "ignore_budget": false,
            "use_probability": true,
        },
        "settings": WorldInfoSettings::default(),
    })
}

/// Normalizes the world-info settings editor draft (text inputs and empty
/// optional fields) into a partial `WorldInfoSettings` patch.
pub fn normalize_world_info_settings_draft(value: &Value) -> Result<Value, String> {
    let source = value
        .as_object()
        .ok_or_else(|| "世界书设置草稿需要是对象".to_string())?;
    let activation = source
        .get("activation")
        .and_then(Value::as_str)
        .map(str::trim)
        .map(|value| {
            if value == "keyword" {
                "keyword"
            } else {
                "static"
            }
        })
        .unwrap_or("static");
    let scan_depth = draft_int(
        source
            .get("scan_depth")
            .or_else(|| source.get("scanDepth")),
        4,
    )
    .max(0) as usize;
    let max_recursion = draft_int(
        source
            .get("max_recursion")
            .or_else(|| source.get("maxRecursion")),
        10,
    )
    .max(0) as usize;
    let budget_chars = draft_optional_nonneg_int(
        source
            .get("budget_chars")
            .or_else(|| source.get("budgetChars")),
    );
    let seed = draft_optional_nonneg_int(source.get("seed"));
    let entry_format = source
        .get("entry_format")
        .or_else(|| source.get("entryFormat"))
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(ToString::to_string);
    let separator = source
        .get("separator")
        .and_then(Value::as_str)
        .unwrap_or("\n\n")
        .to_string();
    Ok(json!({
        "activation": activation,
        "scan_depth": scan_depth,
        "include_names": draft_bool(
            source
                .get("include_names")
                .or_else(|| source.get("includeNames")),
            true
        ),
        "recursive": draft_bool(source.get("recursive"), true),
        "max_recursion": max_recursion,
        "case_sensitive": draft_bool(
            source
                .get("case_sensitive")
                .or_else(|| source.get("caseSensitive")),
            false
        ),
        "match_whole_words": draft_bool(
            source
                .get("match_whole_words")
                .or_else(|| source.get("matchWholeWords")),
            false
        ),
        "budget_chars": budget_chars,
        "seed": seed,
        "entry_format": entry_format,
        "separator": separator,
    }))
}

pub fn apply_entry_patch(entry: &mut Value, patch: &Value) -> Result<(), String> {
    let target = entry
        .as_object_mut()
        .ok_or_else(|| "条目数据无效".to_string())?;
    let source = patch
        .as_object()
        .ok_or_else(|| "条目更新数据无效".to_string())?;
    if let Some(value) = source.get("comment") {
        target.insert(
            "comment".to_string(),
            json!(value.as_str().unwrap_or("").trim()),
        );
    }
    if let Some(value) = source.get("content") {
        target.insert(
            "content".to_string(),
            json!(value.as_str().unwrap_or("").trim()),
        );
    }
    if let Some(value) = source.get("keys").or_else(|| source.get("key")) {
        let keys = string_list(Some(value));
        target.insert("key".to_string(), json!(keys));
        if target.contains_key("keys") {
            target.insert("keys".to_string(), json!(keys));
        }
    }
    if let Some(value) = source
        .get("secondary_keys")
        .or_else(|| source.get("keysecondary"))
        .or_else(|| source.get("secondaryKeys"))
    {
        let keys = string_list(Some(value));
        target.insert("keysecondary".to_string(), json!(keys));
        if target.contains_key("secondary_keys") {
            target.insert("secondary_keys".to_string(), json!(keys));
        }
    }
    for field_name in [
        "constant",
        "selective",
        "useProbability",
        "useRegex",
        "excludeRecursion",
        "preventRecursion",
        "delayUntilRecursion",
        "groupOverride",
        "ignoreBudget",
    ] {
        if let Some(value) = source.get(field_name) {
            target.insert(field_name.to_string(), patch_bool_value(value));
        }
    }
    if let Some(value) = source.get("use_probability") {
        target.insert("useProbability".to_string(), patch_bool_value(value));
    }
    if let Some(value) = source.get("use_regex") {
        target.insert("useRegex".to_string(), patch_bool_value(value));
    }
    if let Some(value) = source.get("exclude_recursion") {
        target.insert("excludeRecursion".to_string(), patch_bool_value(value));
    }
    if let Some(value) = source.get("prevent_recursion") {
        target.insert("preventRecursion".to_string(), patch_bool_value(value));
    }
    if let Some(value) = source.get("delay_until_recursion") {
        target.insert("delayUntilRecursion".to_string(), patch_bool_value(value));
    }
    if let Some(value) = source.get("group_override") {
        target.insert("groupOverride".to_string(), patch_bool_value(value));
    }
    if let Some(value) = source.get("ignore_budget") {
        target.insert("ignoreBudget".to_string(), patch_bool_value(value));
    }
    if let Some(value) = source
        .get("caseSensitive")
        .or_else(|| source.get("case_sensitive"))
    {
        if value.is_null() {
            target.insert("caseSensitive".to_string(), Value::Null);
        } else {
            target.insert("caseSensitive".to_string(), patch_bool_value(value));
        }
    }
    if let Some(value) = source
        .get("matchWholeWords")
        .or_else(|| source.get("match_whole_words"))
    {
        if value.is_null() {
            target.insert("matchWholeWords".to_string(), Value::Null);
        } else {
            target.insert("matchWholeWords".to_string(), patch_bool_value(value));
        }
    }
    if let Some(value) = source.get("disabled").or_else(|| source.get("disable")) {
        target.insert("disable".to_string(), patch_bool_value(value));
    }
    if let Some(value) = source
        .get("order")
        .or_else(|| source.get("insertion_order"))
    {
        target.insert("order".to_string(), json!(patch_i64(value, 0)));
        if target.contains_key("insertion_order") {
            target.insert("insertion_order".to_string(), json!(patch_i64(value, 0)));
        }
    }
    if let Some(value) = source.get("position") {
        target.insert("position".to_string(), json!(parse_position(Some(value))));
    }
    if let Some(value) = source.get("depth") {
        target.insert("depth".to_string(), json!(patch_i64(value, 4)));
    }
    if let Some(value) = source.get("probability") {
        let probability = patch_number(value, 100.0).clamp(0.0, 100.0);
        target.insert("probability".to_string(), json!(probability));
    }
    if let Some(value) = source
        .get("selectiveLogic")
        .or_else(|| source.get("selective_logic"))
    {
        target.insert(
            "selectiveLogic".to_string(),
            json!(parse_selective_logic(Some(value))),
        );
    }
    if let Some(value) = source.get("group") {
        target.insert(
            "group".to_string(),
            json!(value.as_str().unwrap_or("").trim()),
        );
    }
    if let Some(value) = source
        .get("groupWeight")
        .or_else(|| source.get("group_weight"))
    {
        target.insert("groupWeight".to_string(), json!(patch_number(value, 100.0)));
    }
    if let Some(value) = source.get("scanDepth").or_else(|| source.get("scan_depth")) {
        if value.is_null() {
            target.insert("scanDepth".to_string(), Value::Null);
        } else {
            target.insert(
                "scanDepth".to_string(),
                json!(value_as_f64(value).map(|number| number as i64).unwrap_or(0)),
            );
        }
    }
    if let Some(value) = source.get("role") {
        if value.is_null() {
            target.insert("role".to_string(), Value::Null);
        } else if let Some(text) = value.as_str() {
            target.insert("role".to_string(), json!(text));
        } else {
            target.insert("role".to_string(), json!(patch_i64(value, 0)));
        }
    }
    if let Some(value) = source.get("sticky") {
        target.insert("sticky".to_string(), json!(patch_i64(value, 0).max(0)));
    }
    if let Some(value) = source.get("cooldown") {
        target.insert("cooldown".to_string(), json!(patch_i64(value, 0).max(0)));
    }
    if let Some(value) = source.get("delay") {
        target.insert("delay".to_string(), json!(patch_i64(value, 0).max(0)));
    }
    if let Some(value) = source
        .get("outlet_name")
        .or_else(|| source.get("outletName"))
        .or_else(|| source.get("outlet"))
    {
        target.insert(
            "outlet_name".to_string(),
            json!(value.as_str().unwrap_or("").trim()),
        );
    }
    Ok(())
}

pub fn update_world_entry_doc(
    document: &mut Value,
    entry_id: &str,
    patch: &Value,
) -> Result<(), String> {
    let entries = document
        .get_mut("entries")
        .ok_or_else(|| "世界书缺少 entries 字段".to_string())?;
    match entries {
        Value::Object(map) => {
            let mut found = None;
            for (key, entry) in map.iter_mut() {
                let uid_match = entry
                    .get("uid")
                    .and_then(uid_text)
                    .is_some_and(|uid| uid == entry_id);
                if key == entry_id || uid_match {
                    found = Some(entry);
                    break;
                }
            }
            let target = found.ok_or_else(|| "找不到该条目".to_string())?;
            apply_entry_patch(target, patch)
        }
        Value::Array(list) => {
            let found = list
                .iter()
                .position(|entry| {
                    entry
                        .get("uid")
                        .and_then(uid_text)
                        .is_some_and(|uid| uid == entry_id)
                })
                .or_else(|| {
                    entry_id
                        .parse::<usize>()
                        .ok()
                        .filter(|index| *index < list.len())
                })
                .ok_or_else(|| "找不到该条目".to_string())?;
            apply_entry_patch(&mut list[found], patch)
        }
        _ => Err("世界书 entries 格式无效".to_string()),
    }
}

pub fn append_world_entry_doc(document: &mut Value, patch: &Value) -> Result<String, String> {
    if !document.is_object() {
        return Err("世界书格式无效".to_string());
    }
    if document.get("entries").is_none() {
        document["entries"] = json!({});
    }
    let entries = document
        .get_mut("entries")
        .ok_or_else(|| "世界书缺少 entries 字段".to_string())?;
    let mut max_uid: i64 = 0;
    match entries {
        Value::Object(map) => {
            for (key, entry) in map.iter() {
                if let Ok(parsed) = key.parse::<i64>() {
                    max_uid = max_uid.max(parsed);
                }
                if let Some(uid) = entry.get("uid").and_then(Value::as_i64) {
                    max_uid = max_uid.max(uid);
                }
            }
        }
        Value::Array(list) => {
            for entry in list.iter() {
                if let Some(uid) = entry.get("uid").and_then(Value::as_i64) {
                    max_uid = max_uid.max(uid);
                }
            }
        }
        _ => return Err("世界书 entries 格式无效".to_string()),
    }
    let next_uid = max_uid + 1;
    let mut entry = json!({
        "uid": next_uid,
        "key": [],
        "keysecondary": [],
        "comment": "",
        "content": "",
        "constant": false,
        "selective": false,
        "selectiveLogic": 0,
        "disable": false,
        "order": 100,
        "position": 0,
        "depth": 4,
        "probability": 100,
        "useProbability": true,
        "useRegex": false,
        "excludeRecursion": false,
        "preventRecursion": false,
        "delayUntilRecursion": false,
        "sticky": 0,
        "cooldown": 0,
        "delay": 0,
        "outlet_name": "",
        "group": "",
        "groupOverride": false,
        "groupWeight": 100,
        "role": 0,
        "ignoreBudget": false
    });
    apply_entry_patch(&mut entry, patch)?;
    match entries {
        Value::Object(map) => {
            map.insert(next_uid.to_string(), entry);
        }
        Value::Array(list) => {
            list.push(entry);
        }
        _ => return Err("世界书 entries 格式无效".to_string()),
    }
    Ok(next_uid.to_string())
}

pub fn remove_world_entry_doc(document: &mut Value, entry_id: &str) -> Result<(), String> {
    let entries = document
        .get_mut("entries")
        .ok_or_else(|| "世界书缺少 entries 字段".to_string())?;
    match entries {
        Value::Object(map) => {
            let key = map
                .iter()
                .find(|(key, entry)| {
                    key.as_str() == entry_id
                        || entry
                            .get("uid")
                            .and_then(uid_text)
                            .is_some_and(|uid| uid == entry_id)
                })
                .map(|(key, _)| key.clone())
                .ok_or_else(|| "找不到该条目".to_string())?;
            map.remove(&key);
            Ok(())
        }
        Value::Array(list) => {
            let index = list
                .iter()
                .position(|entry| {
                    entry
                        .get("uid")
                        .and_then(uid_text)
                        .is_some_and(|uid| uid == entry_id)
                })
                .or_else(|| {
                    entry_id
                        .parse::<usize>()
                        .ok()
                        .filter(|index| *index < list.len())
                })
                .ok_or_else(|| "找不到该条目".to_string())?;
            list.remove(index);
            Ok(())
        }
        _ => Err("世界书 entries 格式无效".to_string()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn document(entries: Value) -> Value {
        json!({ "entries": entries })
    }

    fn book(entries: Value) -> Vec<LoadedBook> {
        let mut parsed = parse_world_entries(&document(entries), "Lore");
        for entry in &mut parsed {
            entry.book_index = 0;
        }
        vec![LoadedBook {
            file_id: "Lore".to_string(),
            entries: parsed,
        }]
    }

    fn message(text: &str) -> ActivationMessage<'_> {
        ActivationMessage {
            name: "User",
            is_user: true,
            is_system: false,
            text,
        }
    }

    fn keyword_settings() -> WorldInfoSettings {
        WorldInfoSettings {
            activation: "keyword".to_string(),
            ..Default::default()
        }
    }

    #[test]
    fn keyword_matching_supports_case_whole_word_and_regex() {
        let books = book(json!({
            "0": { "uid": 0, "comment": "case", "key": ["Cat"], "content": "A", "constant": false },
            "1": { "uid": 1, "comment": "whole", "key": ["cat"], "content": "B", "matchWholeWords": true },
            "2": { "uid": 2, "comment": "regex", "key": ["/dra(gon|ke)s?/i"], "content": "C", "useRegex": true },
            "3": { "uid": 3, "comment": "disabled", "key": ["cat"], "content": "D", "disable": true }
        }));
        let settings = keyword_settings();
        let context = ActivationContext {
            messages: &[message("A cat and DRAGONS")],
            ..Default::default()
        };
        let activation = activate(&books, &context, &settings);
        let comments: Vec<&str> = activation
            .dynamic_entries
            .iter()
            .map(|entry| entry.comment.as_str())
            .collect();
        assert_eq!(comments, vec!["case", "whole", "regex"]);
        let context2 = ActivationContext {
            messages: &[message("concatenate")],
            ..Default::default()
        };
        let activation2 = activate(&books, &context2, &settings);
        let comments2: Vec<&str> = activation2
            .dynamic_entries
            .iter()
            .map(|entry| entry.comment.as_str())
            .collect();
        assert_eq!(comments2, vec!["case"]);
        let context3 = ActivationContext {
            messages: &[message("nothing here")],
            ..Default::default()
        };
        let activation3 = activate(&books, &context3, &settings);
        assert!(activation3.dynamic_entries.is_empty());
    }

    #[test]
    fn secondary_logic_and_constant_entries_work() {
        let books = book(json!({
            "0": {
                "uid": 0,
                "comment": "and_any",
                "key": ["alpha"],
                "keysecondary": ["beta"],
                "selective": true,
                "selectiveLogic": 0,
                "content": "A"
            },
            "1": {
                "uid": 1,
                "comment": "not_any",
                "key": ["alpha"],
                "keysecondary": ["beta"],
                "selective": true,
                "selectiveLogic": 2,
                "content": "B"
            },
            "2": {
                "uid": 2,
                "comment": "all",
                "key": ["alpha"],
                "keysecondary": ["beta", "gamma"],
                "selective": true,
                "selectiveLogic": 3,
                "content": "C"
            },
            "3": {
                "uid": 3,
                "comment": "constant",
                "key": [],
                "constant": true,
                "content": "D"
            }
        }));
        let settings = keyword_settings();
        let context = ActivationContext {
            messages: &[message("alpha beta")],
            ..Default::default()
        };
        let activation = activate(&books, &context, &settings);
        let static_comments: Vec<&str> = activation
            .static_entries
            .iter()
            .map(|entry| entry.comment.as_str())
            .collect();
        let dynamic_comments: Vec<&str> = activation
            .dynamic_entries
            .iter()
            .map(|entry| entry.comment.as_str())
            .collect();
        assert_eq!(static_comments, vec!["constant"]);
        assert_eq!(dynamic_comments, vec!["and_any"]);
    }

    #[test]
    fn secondary_logic_not_all_not_any_and_all_branches() {
        let books = book(json!({
            "0": {
                "uid": 0,
                "comment": "not_all",
                "key": ["alpha"],
                "keysecondary": ["beta", "gamma"],
                "selective": true,
                "selectiveLogic": 1,
                "content": "A"
            },
            "1": {
                "uid": 1,
                "comment": "not_any",
                "key": ["alpha"],
                "keysecondary": ["beta"],
                "selective": true,
                "selectiveLogic": 2,
                "content": "B"
            },
            "2": {
                "uid": 2,
                "comment": "and_all",
                "key": ["alpha"],
                "keysecondary": ["beta", "gamma"],
                "selective": true,
                "selectiveLogic": 3,
                "content": "C"
            }
        }));
        let settings = keyword_settings();
        let context = ActivationContext {
            messages: &[message("alpha beta gamma")],
            ..Default::default()
        };
        let activation = activate(&books, &context, &settings);
        let comments: Vec<&str> = activation
            .dynamic_entries
            .iter()
            .map(|entry| entry.comment.as_str())
            .collect();
        assert_eq!(comments, vec!["and_all"]);
        let context2 = ActivationContext {
            messages: &[message("alpha gamma")],
            ..Default::default()
        };
        let activation2 = activate(&books, &context2, &settings);
        let comments2: Vec<&str> = activation2
            .dynamic_entries
            .iter()
            .map(|entry| entry.comment.as_str())
            .collect();
        assert_eq!(comments2, vec!["not_all", "not_any"]);
    }

    #[test]
    fn recursive_scan_and_delay_flags_work() {
        let books = book(json!({
            "0": { "uid": 0, "comment": "seed", "key": ["start"], "content": "mentions dragon", "constant": false },
            "1": { "uid": 1, "comment": "recursive", "key": ["dragon"], "content": "dragon lore", "constant": false },
            "2": { "uid": 2, "comment": "delayed", "key": ["dragon"], "content": "delayed lore", "delayUntilRecursion": true, "constant": false },
            "3": { "uid": 3, "comment": "excluded", "key": ["dragon"], "content": "excluded lore", "excludeRecursion": true, "constant": false },
            "4": { "uid": 4, "comment": "blocked", "key": ["seed"], "content": "mentions phoenix", "preventRecursion": true, "constant": false }
        }));
        let settings = keyword_settings();
        let context = ActivationContext {
            messages: &[message("start")],
            ..Default::default()
        };
        let activation = activate(&books, &context, &settings);
        let comments: Vec<&str> = activation
            .dynamic_entries
            .iter()
            .map(|entry| entry.comment.as_str())
            .collect();
        assert!(comments.contains(&"seed"));
        assert!(comments.contains(&"recursive"));
        assert!(comments.contains(&"delayed"));
        assert!(!comments.contains(&"excluded"));
        let settings_no_recursion = WorldInfoSettings {
            activation: "keyword".to_string(),
            recursive: false,
            ..Default::default()
        };
        let activation2 = activate(&books, &context, &settings_no_recursion);
        let comments2: Vec<&str> = activation2
            .dynamic_entries
            .iter()
            .map(|entry| entry.comment.as_str())
            .collect();
        assert_eq!(comments2, vec!["seed"]);
    }

    #[test]
    fn ui_entry_view_parser_applies_defaults() {
        let raw = r#"{
            "entries": {
                "0": {
                    "uid": 0,
                    "key": "a, b",
                    "comment": "条目",
                    "content": "内容",
                    "disable": false,
                    "enabled": false,
                    "order": "12",
                    "position": "after_char",
                    "extensions": { "depth": 5, "probability": 150, "role": 1 },
                    "case_sensitive": "yes"
                },
                "bad": 1
            }
        }"#;
        let entries = parse_world_entry_items(raw);
        assert_eq!(entries.len(), 1);
        let entry = &entries[0];
        assert_eq!(entry.id, "0");
        assert_eq!(entry.keys, vec!["a", "b"]);
        assert!(entry.disabled);
        assert_eq!(entry.order, 12.0);
        assert_eq!(entry.position, 1);
        assert_eq!(entry.depth, 5);
        assert_eq!(entry.probability, 100.0);
        assert_eq!(entry.role, "user");
        assert_eq!(entry.case_sensitive, Some(true));
        assert_eq!(entry.group_weight, 100.0);
        assert_eq!(entry.use_probability, true);
        assert!(parse_world_entry_items("not json").is_empty());
        let sorted = parse_world_entry_items(
            r#"{"entries":[{"id":"10","order":5},{"id":"2","order":5},{"id":"1","order":1}]}"#,
        );
        assert_eq!(sorted[0].id, "1");
        assert_eq!(sorted[1].id, "2");
        assert_eq!(sorted[2].id, "10");
    }

    #[test]
    fn grouping_probability_and_static_mode_are_deterministic() {
        let books = book(json!({
            "0": { "uid": 0, "comment": "group_a", "key": ["x"], "content": "A", "group": "g", "groupWeight": 1, "order": 10 },
            "1": { "uid": 1, "comment": "group_b", "key": ["x"], "content": "B", "group": "g", "groupWeight": 1, "order": 20 },
            "2": { "uid": 2, "comment": "never", "key": ["x"], "content": "C", "probability": 0 },
            "3": { "uid": 3, "comment": "always", "key": ["x"], "content": "D", "probability": 100 }
        }));
        let settings = WorldInfoSettings {
            activation: "keyword".to_string(),
            seed: Some(7),
            ..Default::default()
        };
        let context = ActivationContext {
            messages: &[message("x")],
            ..Default::default()
        };
        let first = activate(&books, &context, &settings);
        let second = activate(&books, &context, &settings);
        let comments: Vec<&str> = first
            .dynamic_entries
            .iter()
            .map(|entry| entry.comment.as_str())
            .collect();
        let second_comments: Vec<&str> = second
            .dynamic_entries
            .iter()
            .map(|entry| entry.comment.as_str())
            .collect();
        assert_eq!(comments, second_comments);
        assert_eq!(comments.len(), 2);
        assert!(comments.contains(&"always"));
        assert!(
            comments
                .iter()
                .any(|comment| *comment == "group_a" || *comment == "group_b")
        );
        assert!(!comments.contains(&"never"));
        let static_settings = WorldInfoSettings::default();
        let static_activation = activate(&books, &context, &static_settings);
        assert_eq!(static_activation.static_entries.len(), 3);
        assert_eq!(static_activation.mode, "static");
    }

    #[test]
    fn patches_extended_world_entry_fields() {
        let mut doc = document(json!({
            "0": { "uid": 0, "key": [], "content": "old" }
        }));
        let patch = json!({
            "keys": ["森林", "forest"],
            "secondary_keys": ["night"],
            "selective": true,
            "selectiveLogic": 2,
            "caseSensitive": true,
            "matchWholeWords": true,
            "useRegex": true,
            "excludeRecursion": true,
            "preventRecursion": true,
            "delayUntilRecursion": true,
            "group": "lore",
            "groupOverride": true,
            "groupWeight": 50,
            "scanDepth": 8,
            "role": "assistant",
            "ignoreBudget": true,
            "order": 12,
            "probability": 80,
            "disabled": true
        });
        update_world_entry_doc(&mut doc, "0", &patch).unwrap();
        let entries = parse_world_entries(&doc, "Lore");
        let entry = &entries[0];
        assert_eq!(entry.keys, vec!["森林", "forest"]);
        assert_eq!(entry.secondary_keys, vec!["night"]);
        assert!(entry.selective);
        assert_eq!(entry.selective_logic, 2);
        assert_eq!(entry.case_sensitive, Some(true));
        assert_eq!(entry.match_whole_words, Some(true));
        assert!(entry.use_regex);
        assert!(entry.exclude_recursion);
        assert!(entry.prevent_recursion);
        assert!(entry.delay_until_recursion);
        assert_eq!(entry.group, "lore");
        assert!(entry.group_override);
        assert_eq!(entry.group_weight, 50.0);
        assert_eq!(entry.scan_depth, Some(8));
        assert_eq!(entry.role.as_deref(), Some("assistant"));
        assert!(entry.ignore_budget);
        assert_eq!(entry.order, 12.0);
        assert_eq!(entry.probability, 80.0);
        assert!(entry.disabled);
    }
    #[test]
    fn normalizes_editor_entry_and_settings_drafts() {
        let entry = normalize_world_entry_draft(&json!({
            "comment": "  备注 ",
            "keys": "森林, forest",
            "secondary_keys": "night",
            "content": "  内容 ",
            "order": "12.9",
            "probability": "80",
            "depth": "6",
            "scan_depth": "",
            "group_weight": "75",
            "role": "assistant",
            "use_probability": true
        }))
        .expect("entry draft");
        assert_eq!(entry["comment"], "备注");
        assert_eq!(entry["content"], "内容");
        assert_eq!(entry["keys"], json!(["森林", "forest"]));
        assert_eq!(entry["secondary_keys"], json!(["night"]));
        assert_eq!(entry["order"], 12);
        assert_eq!(entry["depth"], 6);
        assert_eq!(entry["group_weight"], 75.0);
        assert_eq!(entry["scan_depth"], Value::Null);
        assert_eq!(entry["role"], "assistant");

        let settings = normalize_world_info_settings_draft(&json!({
            "activation": "keyword",
            "scanDepth": "6",
            "maxRecursion": "8",
            "budgetChars": "",
            "seed": "42",
            "entryFormat": "  ",
            "separator": "\n"
        }))
        .expect("settings draft");
        assert_eq!(settings["activation"], "keyword");
        assert_eq!(settings["scan_depth"], 6);
        assert_eq!(settings["max_recursion"], 8);
        assert_eq!(settings["budget_chars"], Value::Null);
        assert_eq!(settings["seed"], 42);
        assert_eq!(settings["entry_format"], Value::Null);
        assert_eq!(settings["separator"], "\n");
    }


    #[test]
    fn timed_effects_sticky_cooldown_and_delay_work() {
        let document = json!({
            "entries": {
                "1": { "uid": 1, "key": ["spark"], "content": "STICKY", "sticky": 2 },
                "2": { "uid": 2, "key": ["spark"], "content": "COOLDOWN", "sticky": 1, "cooldown": 3 },
                "3": { "uid": 3, "key": ["spark"], "content": "DELAY", "delay": 5 }
            }
        });
        let entries = parse_world_entries(&document, "book");
        let books = vec![LoadedBook { file_id: "book".to_string(), entries }];
        let mut settings = WorldInfoSettings::default();
        settings.activation = "keyword".to_string();
        settings.recursive = false;
        settings.scan_depth = 1;
        let context = ActivationContext {
            messages: &[
                ActivationMessage { name: "User", is_user: true, is_system: false, text: "spark" },
                ActivationMessage { name: "User", is_user: true, is_system: false, text: "one" },
                ActivationMessage { name: "User", is_user: true, is_system: false, text: "two" },
            ],
            ..Default::default()
        };
        let activation = activate(&books, &context, &settings);
        let contents: Vec<&str> = activation
            .dynamic_entries
            .iter()
            .map(|entry| entry.content.as_str())
            .collect();
        assert!(contents.contains(&"STICKY"), "sticky entry stays active: {contents:?}");
        assert!(!contents.contains(&"COOLDOWN"), "cooldown blocks re-trigger: {contents:?}");
        assert!(!contents.contains(&"DELAY"), "delay blocks early activation: {contents:?}");
        let sticky = activation
            .dynamic_entries
            .iter()
            .find(|entry| entry.content == "STICKY")
            .expect("sticky entry");
        assert_eq!(sticky.reason, "sticky");
    }

}
