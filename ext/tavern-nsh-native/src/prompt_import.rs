use std::collections::{HashMap, HashSet};

use serde_json::{Map, Value};

use crate::prompt::{PromptLayer, PromptPreset};
use crate::regex_scripts::RegexScript;

type JsonObject = Map<String, Value>;

const BUILTIN_IDS: [&str; 10] = [
    "system_prompt",
    "persona",
    "description",
    "personality",
    "scenario",
    "mes_example",
    "world_info",
    "world_info_after",
    "dynamic_world_info",
    "post_history",
];

fn is_tail_id(id: &str) -> bool {
    matches!(id, "dynamic_world_info" | "post_history")
}

fn mapped_identifier(identifier: &str) -> Option<&'static str> {
    Some(match identifier {
        "main" | "system_prompt" => "system_prompt",
        "charDescription" | "description" => "description",
        "charPersonality" | "personality" => "personality",
        "scenario" => "scenario",
        "dialogueExamples" | "mes_example" => "mes_example",
        "worldInfoBefore" | "world_info" => "world_info",
        "worldInfoAfter" | "world_info_after" => "world_info_after",
        "dynamic_world_info" => "dynamic_world_info",
        "personaDescription" | "persona" => "persona",
        "jailbreak" | "post_history" => "post_history",
        _ => return None,
    })
}

fn string_field(object: &JsonObject, key: &str) -> String {
    object
        .get(key)
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_string()
}

fn trimmed_field(object: &JsonObject, key: &str) -> String {
    string_field(object, key).trim().to_string()
}

fn content_of(value: Option<&Value>) -> Option<String> {
    let text = value?.as_str()?;
    if text.trim().is_empty() {
        None
    } else {
        Some(text.to_string())
    }
}

fn normalize_role(value: Option<&Value>) -> String {
    let role = value
        .and_then(Value::as_str)
        .unwrap_or("")
        .trim()
        .to_ascii_lowercase();
    match role.as_str() {
        "user" | "assistant" | "system" => role,
        _ => "system".to_string(),
    }
}

fn unique_custom_id(identifier: &str, name: &str, used: &HashSet<String>) -> String {
    let source = if !identifier.trim().is_empty() {
        identifier.trim()
    } else if !name.trim().is_empty() {
        name.trim()
    } else {
        "custom"
    };
    let mut raw = String::new();
    let mut in_space = false;
    for ch in source.chars() {
        if ch.is_whitespace() {
            if !in_space {
                raw.push('_');
                in_space = true;
            }
            continue;
        }
        in_space = false;
        if ch.is_ascii_alphanumeric() || ch == '_' || ch == '-' {
            raw.push(ch);
        } else {
            raw.push('_');
        }
    }
    let mut base = if raw.is_empty() {
        "custom".to_string()
    } else {
        raw
    };
    if BUILTIN_IDS.contains(&base.as_str()) {
        base = format!("custom_{base}");
    }
    let mut candidate = base.clone();
    let mut index = 1usize;
    while used.contains(&candidate) {
        index += 1;
        candidate = format!("{base}_{index}");
    }
    candidate
}

#[derive(Clone, Debug)]
struct SourcePrompt {
    identifier: String,
    name: String,
    role: String,
    content: Option<String>,
    injection_position: Option<i32>,
    injection_depth: Option<i32>,
    injection_order: Option<i32>,
    outlet_name: Option<String>,
}

#[derive(Clone, Debug)]
struct OrderEntry {
    identifier: String,
    enabled: bool,
}

fn read_source_prompts(source: &JsonObject) -> Vec<SourcePrompt> {
    let mut prompts = Vec::new();
    let Some(items) = source.get("prompts").and_then(Value::as_array) else {
        return prompts;
    };
    for item in items {
        let Some(prompt) = item.as_object() else {
            continue;
        };
        let identifier = trimmed_field(prompt, "identifier");
        let name = trimmed_field(prompt, "name");
        if identifier.is_empty() && name.is_empty() {
            continue;
        }
        let injection_position = prompt
            .get("injection_position")
            .and_then(Value::as_i64)
            .map(|value| value as i32);
        let injection_depth = prompt
            .get("injection_depth")
            .and_then(Value::as_i64)
            .map(|value| value as i32);
        let injection_order = prompt
            .get("injection_order")
            .and_then(Value::as_i64)
            .map(|value| value as i32);
        let outlet_name = prompt
            .get("outlet_name")
            .or_else(|| prompt.get("outletName"))
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|value| !value.is_empty())
            .map(str::to_string);
        prompts.push(SourcePrompt {
            identifier: if identifier.is_empty() {
                name.clone()
            } else {
                identifier
            },
            name: if name.is_empty() {
                trimmed_field(prompt, "identifier")
            } else {
                name
            },
            role: normalize_role(prompt.get("role")),
            content: content_of(prompt.get("content")),
            injection_position,
            injection_depth,
            injection_order,
            outlet_name,
        });
    }
    prompts
}

fn read_order(source: &JsonObject, prompts: &[SourcePrompt]) -> Vec<OrderEntry> {
    let orders: Vec<&JsonObject> = source
        .get("prompt_order")
        .and_then(Value::as_array)
        .map(|items| items.iter().filter_map(Value::as_object).collect())
        .unwrap_or_default();
    let preferred = orders
        .iter()
        .find(|item| item.get("character_id").and_then(Value::as_i64) == Some(100000))
        .copied()
        .or_else(|| orders.first().copied());
    if let Some(preferred) = preferred {
        let mut entries = Vec::new();
        if let Some(items) = preferred.get("order").and_then(Value::as_array) {
            for item in items {
                let Some(entry) = item.as_object() else {
                    continue;
                };
                let identifier = trimmed_field(entry, "identifier");
                if identifier.is_empty() {
                    continue;
                }
                entries.push(OrderEntry {
                    identifier,
                    enabled: !matches!(entry.get("enabled"), Some(Value::Bool(false))),
                });
            }
        }
        if !entries.is_empty() {
            return entries;
        }
    }
    prompts
        .iter()
        .map(|prompt| OrderEntry {
            identifier: prompt.identifier.clone(),
            enabled: true,
        })
        .collect()
}

fn normalize_layers(value: Option<&Value>) -> Option<Vec<PromptLayer>> {
    let layers: Vec<&JsonObject> = value?
        .as_array()?
        .iter()
        .filter_map(Value::as_object)
        .collect();
    if layers.is_empty() {
        return None;
    }
    Some(
        layers
            .into_iter()
            .enumerate()
            .map(|(index, layer)| {
                let id = trimmed_field(layer, "id");
                PromptLayer {
                    id: if id.is_empty() {
                        format!("custom_{}", index + 1)
                    } else {
                        id
                    },
                    enabled: !matches!(layer.get("enabled"), Some(Value::Bool(false))),
                    role: normalize_role(layer.get("role")),
                    content: content_of(layer.get("content")),
                    section: if layer.get("section").and_then(Value::as_str) == Some("tail") {
                        "tail".to_string()
                    } else {
                        "prefix".to_string()
                    },
                    injection_position: layer
                        .get("injection_position")
                        .and_then(Value::as_i64)
                        .map(|value| value as i32),
                    injection_depth: layer
                        .get("injection_depth")
                        .and_then(Value::as_i64)
                        .map(|value| value as i32),
                    injection_order: layer
                        .get("injection_order")
                        .and_then(Value::as_i64)
                        .map(|value| value as i32),
                    outlet_name: layer
                        .get("outlet_name")
                        .or_else(|| layer.get("outletName"))
                        .and_then(Value::as_str)
                        .map(str::trim)
                        .filter(|value| !value.is_empty())
                        .map(str::to_string),
                }
            })
            .collect(),
    )
}


fn script_items(value: &Value) -> Vec<&Value> {
    match value {
        Value::Array(items) => items.iter().filter(|item| item.is_object()).collect(),
        Value::Object(object) => object
            .get("scripts")
            .and_then(Value::as_array)
            .map(|items| items.iter().filter(|item| item.is_object()).collect())
            .unwrap_or_default(),
        _ => Vec::new(),
    }
}

fn read_regex_scripts(root: &JsonObject, source: &JsonObject) -> Vec<RegexScript> {
    let mut candidate_values: Vec<&Value> = Vec::new();
    if let Some(value) = root.get("regex_scripts") {
        candidate_values.push(value);
    }
    if let Some(value) = root
        .get("extensions")
        .and_then(Value::as_object)
        .and_then(|extensions| extensions.get("regex_scripts"))
    {
        candidate_values.push(value);
    }
    if let Some(value) = source.get("regex_scripts") {
        candidate_values.push(value);
    }
    if let Some(value) = source
        .get("extensions")
        .and_then(Value::as_object)
        .and_then(|extensions| extensions.get("regex_scripts"))
    {
        candidate_values.push(value);
    }
    let mut scripts: Vec<RegexScript> = Vec::new();
    for value in candidate_values {
        for item in script_items(value) {
            let script = match RegexScript::from_value(item.clone()) {
                Ok(script) => script,
                Err(_) => continue,
            };
            let duplicate = scripts.iter().any(|existing| {
                existing.id == script.id
                    && existing.find == script.find
                    && existing.replace == script.replace
                    && existing.placement == script.placement
            });
            if !duplicate {
                scripts.push(script);
            }
        }
    }
    scripts
}

/// Converts a SillyTavern OpenAI preset export or native PromptPreset JSON
/// into a Tavern NSH prompt preset.
pub fn import_prompt_preset_json(text: &str, fallback_name: &str) -> Result<PromptPreset, String> {
    let parsed: Value =
        serde_json::from_str(text).map_err(|error| format!("不是有效的 JSON 文件：{error}"))?;
    let root = parsed
        .as_object()
        .ok_or_else(|| "预设文件内容必须是 JSON 对象".to_string())?;
    let source = root
        .get("oai_settings")
        .and_then(Value::as_object)
        .or_else(|| root.get("settings").and_then(Value::as_object))
        .unwrap_or(root);
    let regex_scripts = read_regex_scripts(root, source);

    if let Some(layers) = normalize_layers(root.get("layers")) {
        let name = {
            let root_name = trimmed_field(root, "name");
            if !root_name.is_empty() {
                root_name
            } else {
                let fallback = fallback_name.trim();
                if fallback.is_empty() {
                    "导入预设".to_string()
                } else {
                    fallback.to_string()
                }
            }
        };
        let disabled_layers = layers
            .iter()
            .filter(|layer| !layer.enabled)
            .map(|layer| layer.id.clone())
            .collect();
        return Ok(PromptPreset {
            name,
            layers: Some(layers),
            disabled_layers,
            post_history_instructions: content_of(root.get("post_history_instructions")),
            regex_scripts,
        });
    }

    let prompts = read_source_prompts(source);
    if prompts.is_empty() {
        return Err(
            "没有找到 prompts 列表，仅支持 SillyTavern OpenAI 预设或 PromptPreset JSON".to_string(),
        );
    }
    let mut defs: HashMap<String, SourcePrompt> = HashMap::new();
    for prompt in &prompts {
        defs.entry(prompt.identifier.clone())
            .or_insert_with(|| prompt.clone());
    }
    let order = read_order(source, &prompts);
    let chat_history_index = order
        .iter()
        .position(|entry| entry.identifier == "chatHistory");
    let mut used = HashSet::new();
    let mut layers: Vec<PromptLayer> = Vec::new();
    let mut post_history_instructions: Option<String> = None;

    for (index, entry) in order.iter().enumerate() {
        if entry.identifier == "chatHistory" {
            continue;
        }
        let Some(def) = defs.get(&entry.identifier) else {
            continue;
        };
        let after_history = chat_history_index.is_some_and(|history| index > history);
        if let Some(mapped) = mapped_identifier(&entry.identifier) {
            if used.contains(mapped) {
                continue;
            }
            used.insert(mapped.to_string());
            let section = if is_tail_id(mapped) || after_history {
                "tail"
            } else {
                "prefix"
            };
            let mut content = def.content.clone();
            if mapped == "post_history" {
                if def.content.is_some() {
                    post_history_instructions = def.content.clone();
                }
                content = None;
            }
            layers.push(PromptLayer {
                id: mapped.to_string(),
                enabled: entry.enabled,
                role: def.role.clone(),
                content,
                section: section.to_string(),
                injection_position: def.injection_position,
                injection_depth: def.injection_depth,
                injection_order: def.injection_order,
                outlet_name: def.outlet_name.clone(),
            });
            continue;
        }
        if def.content.is_none() {
            continue;
        }
        let id = unique_custom_id(&def.identifier, &def.name, &used);
        used.insert(id.clone());
        layers.push(PromptLayer {
            id,
            enabled: entry.enabled,
            role: def.role.clone(),
            content: def.content.clone(),
            section: if after_history { "tail" } else { "prefix" }.to_string(),
            injection_position: def.injection_position,
            injection_depth: def.injection_depth,
            injection_order: def.injection_order,
            outlet_name: def.outlet_name.clone(),
        });
    }

    for id in BUILTIN_IDS {
        if used.contains(id) {
            continue;
        }
        layers.push(PromptLayer {
            id: id.to_string(),
            enabled: true,
            role: "system".to_string(),
            content: None,
            section: if is_tail_id(id) { "tail" } else { "prefix" }.to_string(),
            injection_position: None,
            injection_depth: None,
            injection_order: None,
            outlet_name: None,
        });
    }

    let name = {
        let source_name = trimmed_field(source, "name");
        if !source_name.is_empty() {
            source_name
        } else {
            let preset_settings = trimmed_field(source, "preset_settings_openai");
            if !preset_settings.is_empty() {
                preset_settings
            } else {
                let root_name = trimmed_field(root, "name");
                if !root_name.is_empty() {
                    root_name
                } else {
                    let fallback = fallback_name.trim();
                    if fallback.is_empty() {
                        "导入预设".to_string()
                    } else {
                        fallback.to_string()
                    }
                }
            }
        }
    };
    let disabled_layers = layers
        .iter()
        .filter(|layer| !layer.enabled)
        .map(|layer| layer.id.clone())
        .collect();
    Ok(PromptPreset {
        name,
        layers: Some(layers),
        disabled_layers,
        post_history_instructions,
        regex_scripts,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn imports_sillytavern_order_and_jailbreak() {
        let preset = import_prompt_preset_json(
            r#"{
                "prompts": [
                    { "identifier": "main", "role": "system", "content": "你是{{char}}" },
                    { "identifier": "charDescription", "content": "描述" },
                    { "identifier": "jailbreak", "content": "破限指令" },
                    { "identifier": "chatHistory", "marker": true },
                    { "identifier": "custom note", "name": "备注", "role": "user", "content": "自定义" }
                ],
                "prompt_order": [
                    {
                        "character_id": 100000,
                        "order": [
                            { "identifier": "main", "enabled": true },
                            { "identifier": "charDescription", "enabled": true },
                            { "identifier": "jailbreak", "enabled": false },
                            { "identifier": "chatHistory", "enabled": true },
                            { "identifier": "custom note", "enabled": true }
                        ]
                    }
                ],
                "name": "ST 预设"
            }"#,
            "fallback",
        )
        .expect("imported");
        assert_eq!(preset.name, "ST 预设");
        assert_eq!(
            preset.post_history_instructions.as_deref(),
            Some("破限指令")
        );
        let layers = preset.layers.expect("layers");
        let ids: Vec<&str> = layers.iter().map(|layer| layer.id.as_str()).collect();
        assert!(ids.contains(&"system_prompt"));
        assert!(ids.contains(&"description"));
        assert!(ids.contains(&"post_history"));
        assert!(ids.contains(&"custom_note"));
        let custom = layers
            .iter()
            .find(|layer| layer.id == "custom_note")
            .unwrap();
        assert_eq!(custom.section, "tail");
        assert_eq!(custom.role, "user");
        let post = layers
            .iter()
            .find(|layer| layer.id == "post_history")
            .unwrap();
        assert!(post.content.is_none());
        assert!(!post.enabled);
        assert!(preset.disabled_layers.contains(&"post_history".to_string()));
    }

    #[test]
    fn native_layers_roundtrip_and_invalid_input_errors() {
        let preset = import_prompt_preset_json(
            r#"{
                "name": "原生预设",
                "layers": [
                    { "id": "a", "enabled": false, "role": "assistant", "content": "内容", "section": "tail" }
                ],
                "post_history_instructions": "指令"
            }"#,
            "fallback",
        )
        .expect("native");
        assert_eq!(preset.name, "原生预设");
        assert_eq!(preset.disabled_layers, vec!["a".to_string()]);
        assert!(import_prompt_preset_json("not json", "x").is_err());
        assert!(import_prompt_preset_json("[]", "x").is_err());
    }

    #[test]
    fn imports_preset_regex_scripts_from_extensions_and_root_and_preserves_extra() {
        let preset = import_prompt_preset_json(
            r#"{
                "name": "带脚本预设",
                "prompts": [
                    { "identifier": "main", "content": "main" },
                    { "identifier": "chatHistory", "marker": true }
                ],
                "extensions": {
                    "regex_scripts": [
                        {
                            "id": "ext-1",
                            "scriptName": "显示替换",
                            "findRegex": "/cat/gi",
                            "replaceString": "dog",
                            "placement": [2],
                            "disabled": false,
                            "markdownOnly": true,
                            "promptOnly": false,
                            "runOnEdit": false,
                            "trimStrings": ["[", "]"],
                            "minDepth": 0,
                            "maxDepth": 4,
                            "substituteRegex": 1,
                            "customExtra": { "keep": true }
                        }
                    ]
                }
            }"#,
            "fallback",
        )
        .expect("imported");
        assert_eq!(preset.regex_scripts.len(), 1);
        let script = &preset.regex_scripts[0];
        assert_eq!(script.id, "ext-1");
        assert_eq!(script.name, "显示替换");
        assert_eq!(script.find, "/cat/gi");
        assert_eq!(script.replace, "dog");
        assert_eq!(script.placement, vec![2]);
        assert!(script.markdown_only);
        assert_eq!(script.trim_strings, vec!["[", "]"]);
        assert_eq!(script.min_depth, Some(0));
        assert_eq!(script.max_depth, Some(4));
        assert_eq!(script.extra.get("customExtra"), Some(&serde_json::json!({"keep": true})));

        let roundtrip: PromptPreset =
            serde_json::from_value(serde_json::to_value(&preset).expect("json")).expect("roundtrip");
        assert_eq!(roundtrip.regex_scripts.len(), 1);
        assert_eq!(roundtrip.regex_scripts[0].extra.get("substituteRegex"), Some(&serde_json::json!(1)));

        let root_scripts = import_prompt_preset_json(
            r#"{
                "name": "根脚本预设",
                "prompts": [{ "identifier": "main", "content": "main" }],
                "regex_scripts": [
                    {
                        "id": "root-1",
                        "scriptName": "根替换",
                        "findRegex": "/foo/g",
                        "replaceString": "bar",
                        "placement": [1, 5],
                        "disabled": true
                    }
                ]
            }"#,
            "fallback",
        )
        .expect("root scripts imported");
        assert_eq!(root_scripts.regex_scripts.len(), 1);
        assert_eq!(root_scripts.regex_scripts[0].id, "root-1");
        assert!(!root_scripts.regex_scripts[0].enabled);
        assert_eq!(root_scripts.regex_scripts[0].placement, vec![1, 5]);
    }

}
