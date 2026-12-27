use std::path::{Path, PathBuf};

use serde::Serialize;
use serde_json::{Map, Value, json};

use crate::character_book;
use crate::config::{
    LlmConfig, LlmConfigView, default_provider_base_url, effective_context_window,
    ensure_connection_profiles, ensure_personas, normalize_api_format, normalize_cache_ttl,
    normalize_provider, profile_secret_key, provider_secret_key,
};
use crate::model::{CharacterAsset, CharacterDto};
use crate::png_card::{embed_card_in_png, extract_card_from_png};
use crate::world_info::world_book_path;

pub(crate) const CONFIG_RELATIVE_PATH: &str = "tavern-nsh/config.json";

fn profile_headers_secret_key(profile_id: &str) -> String {
    format!("profile_headers:{}", profile_id.trim())
}

pub(crate) fn config_path_for(root: &Path) -> PathBuf {
    root.join(CONFIG_RELATIVE_PATH)
}

const DEFAULT_CHARACTER_PNG: &[u8] =
    include_bytes!("../../../demo-data/default-user/characters/default_Seraphina.png");

fn config_view_with(config: LlmConfig, has_key: bool) -> LlmConfigView {
    let provider = normalize_provider(&config.provider).unwrap_or_else(|_| "custom".to_string());
    let user_name = config.effective_user_name();
    let effective_persona = config.effective_persona();
    let context_window = effective_context_window(&config) as u32;
    let prompt_preset = config.active_prompt_preset_id.as_deref().and_then(|id| {
        config
            .prompt_presets
            .iter()
            .find(|record| record.id == id)
            .map(|record| record.preset.clone())
    });
    let base_url = if crate::config::provider_supports_custom_endpoint(&provider) {
        if config.base_url.trim().is_empty() && provider != "custom" {
            default_provider_base_url(&provider)
        } else {
            config.base_url
        }
    } else if config.base_url.trim().is_empty() {
        default_provider_base_url(&provider)
    } else {
        config.base_url
    };
    LlmConfigView {
        provider,
        api_format: normalize_api_format(&config.api_format)
            .unwrap_or("openai_compat")
            .to_string(),
        base_url,
        model: config.model,
        has_key,
        user_name,
        persona: effective_persona,
        temperature: config.temperature,
        max_tokens: config.max_tokens,
        top_p: config.top_p,
        frequency_penalty: config.frequency_penalty,
        presence_penalty: config.presence_penalty,
        top_k: config.top_k,
        min_p: config.min_p,
        top_a: config.top_a,
        typical_p: config.typical_p,
        repetition_penalty: config.repetition_penalty,
        seed: config.seed,
        cfg_scale: config.cfg_scale,
        logprobs: config.logprobs,
        reasoning_effort: config.reasoning_effort,
        include_reasoning: config.include_reasoning,
        custom_headers: config.custom_headers,
        extra_body: config.extra_body,
        prompt_cache_ttl: normalize_cache_ttl(&config.prompt_cache_ttl)
            .unwrap_or("5m")
            .to_string(),
        active_world_books: config.active_world_books,
        world_info: config.world_info,
        prompt_preset,
        active_prompt_preset_id: config.active_prompt_preset_id,
        context_window,
        personas: config.personas,
        active_persona_id: config.active_persona_id,
        connection_profiles: config.connection_profiles,
        active_connection_profile_id: config.active_connection_profile_id,
        author_note: config.author_note,
        context_template: config.context_template,
        instruct_mode: config.instruct_mode,
        utility_prompts: config.utility_prompts,
        stop_strings: config.stop_strings,
        summary: config.summary,
        global_variables: config.global_variables,
    }
}

/// Canonical default config view for TS initial state before `getConfig` loads.
pub fn default_config_view() -> LlmConfigView {
    config_view_with(LlmConfig::default(), false)
}

#[derive(Clone)]
pub struct AppState {
    pub root: PathBuf,
}

#[derive(Serialize)]
pub struct ImportCharacterResult {
    pub character: CharacterDto,
}

fn now_millis() -> u128 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|duration| duration.as_millis())
        .unwrap_or(0)
}

fn now_iso_date() -> String {
    format!("{}", now_millis())
}

pub fn validate_name(raw: &str, label: &str) -> Result<String, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty()
        || trimmed == "."
        || trimmed == ".."
        || trimmed.contains('/')
        || trimmed.contains('\\')
        || trimmed.contains('\0')
        || trimmed.contains("..")
    {
        return Err(format!("{label}无效"));
    }
    Ok(trimmed.to_string())
}

pub fn safe_stem(raw: &str, fallback: &str) -> String {
    let source = raw.trim();
    let source = if source.is_empty() { fallback } else { source };
    let sanitized: String = source
        .chars()
        .map(|character| {
            if character.is_control()
                || matches!(
                    character,
                    '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|'
                )
            {
                '_'
            } else {
                character
            }
        })
        .collect();
    let trimmed = sanitized.trim().trim_matches('.').trim();
    if trimmed.is_empty() || trimmed == "." || trimmed == ".." {
        fallback.to_string()
    } else {
        trimmed.to_string()
    }
}

fn strip_character_suffix(name: &str) -> &str {
    let trimmed = name.trim();
    if let Some(stem) = trimmed.strip_suffix(".png") {
        stem
    } else if let Some(stem) = trimmed.strip_suffix(".PNG") {
        stem
    } else if let Some(stem) = trimmed.strip_suffix(".json") {
        stem
    } else {
        trimmed
    }
}

fn card_data(card: &Value) -> &Map<String, Value> {
    if let Some(data) = card.get("data").and_then(Value::as_object) {
        data
    } else {
        card.as_object().expect("card object")
    }
}

fn card_root(card: &Value) -> &Map<String, Value> {
    card.as_object().expect("card object")
}

fn card_string(card: &Value, key: &str) -> String {
    card_data(card)
        .get(key)
        .or_else(|| card_root(card).get(key))
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_string()
}

fn card_string_list(card: &Value, key: &str) -> Vec<String> {
    card_data(card)
        .get(key)
        .or_else(|| card_root(card).get(key))
        .and_then(Value::as_array)
        .map(|items| {
            items
                .iter()
                .filter_map(Value::as_str)
                .map(str::to_string)
                .collect()
        })
        .unwrap_or_default()
}

fn card_i64(card: &Value, key: &str) -> Option<i64> {
    let value = card_data(card)
        .get(key)
        .or_else(|| card_root(card).get(key))?;
    match value {
        Value::Number(number) => number.as_i64().or_else(|| number.as_f64().map(|v| v as i64)),
        Value::String(text) => text.trim().parse::<i64>().ok(),
        _ => None,
    }
}

fn card_string_map(card: &Value, key: &str) -> std::collections::HashMap<String, String> {
    card_data(card)
        .get(key)
        .or_else(|| card_root(card).get(key))
        .and_then(Value::as_object)
        .map(|object| {
            object
                .iter()
                .filter_map(|(locale, value)| {
                    value.as_str().map(|text| (locale.clone(), text.to_string()))
                })
                .collect()
        })
        .unwrap_or_default()
}

fn card_assets(card: &Value) -> Vec<CharacterAsset> {
    card_data(card)
        .get("assets")
        .or_else(|| card_root(card).get("assets"))
        .and_then(Value::as_array)
        .map(|items| {
            items
                .iter()
                .filter_map(|item| {
                    let object = item.as_object()?;
                    let asset_type = object
                        .get("type")
                        .and_then(Value::as_str)
                        .unwrap_or("")
                        .trim()
                        .to_string();
                    let uri = object
                        .get("uri")
                        .and_then(Value::as_str)
                        .unwrap_or("")
                        .trim()
                        .to_string();
                    if asset_type.is_empty() || uri.is_empty() {
                        return None;
                    }
                    Some(CharacterAsset {
                        asset_type,
                        uri,
                        name: object
                            .get("name")
                            .and_then(Value::as_str)
                            .unwrap_or("")
                            .to_string(),
                        ext: object
                            .get("ext")
                            .and_then(Value::as_str)
                            .unwrap_or("")
                            .to_string(),
                    })
                })
                .collect()
        })
        .unwrap_or_default()
}

fn is_v3_card(card: &Value) -> bool {
    let spec = card_root(card)
        .get("spec")
        .and_then(Value::as_str)
        .unwrap_or("");
    if spec == "chara_card_v3" {
        return true;
    }
    let version = card_root(card)
        .get("spec_version")
        .and_then(Value::as_str)
        .unwrap_or("")
        .trim();
    version.starts_with('3')
        || card_data(card)
            .get("spec")
            .and_then(Value::as_str)
            .is_some_and(|value| value == "chara_card_v3")
}

pub fn card_to_dto(card: &Value, avatar: String, shallow: bool) -> CharacterDto {
    let extensions = card_data(card)
        .get("extensions")
        .or_else(|| card_root(card).get("extensions"))
        .filter(|value| value.is_object())
        .cloned();
    let character_book = card_data(card)
        .get("character_book")
        .or_else(|| card_root(card).get("character_book"))
        .filter(|value| !value.is_null())
        .cloned();
    let talkativeness = card_data(card)
        .get("extensions")
        .and_then(|value| value.get("talkativeness"))
        .and_then(Value::as_f64)
        .or_else(|| card_root(card).get("talkativeness").and_then(Value::as_f64))
        .unwrap_or(0.5);
    let fav = card_data(card)
        .get("extensions")
        .and_then(|value| value.get("fav"))
        .and_then(Value::as_bool)
        .or_else(|| card_root(card).get("fav").and_then(Value::as_bool))
        .unwrap_or(false);
    let create_date = card_data(card)
        .get("create_date")
        .or_else(|| card_root(card).get("create_date"))
        .and_then(|value| match value {
            Value::String(text) => Some(text.clone()),
            Value::Number(number) => Some(number.to_string()),
            _ => None,
        })
        .unwrap_or_default();
    let creator_notes_multilingual = card_string_map(card, "creator_notes_multilingual");
    let mut creator_notes = card_string(card, "creator_notes");
    if creator_notes.trim().is_empty() && !creator_notes_multilingual.is_empty() {
        creator_notes = creator_notes_multilingual
            .get("zh")
            .or_else(|| creator_notes_multilingual.get("en"))
            .or_else(|| creator_notes_multilingual.values().next())
            .cloned()
            .unwrap_or_default();
    }
    let spec = card_root(card)
        .get("spec")
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_string();
    let spec_version = card_root(card)
        .get("spec_version")
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_string();
    CharacterDto {
        shallow,
        name: card_string(card, "name"),
        description: card_string(card, "description"),
        personality: card_string(card, "personality"),
        scenario: card_string(card, "scenario"),
        first_mes: card_string(card, "first_mes"),
        mes_example: card_string(card, "mes_example"),
        avatar,
        chat: String::new(),
        creator: card_string(card, "creator"),
        creator_notes,
        character_version: card_string(card, "character_version"),
        tags: card_string_list(card, "tags"),
        create_date,
        talkativeness,
        fav,
        chat_size: 0,
        data_size: 0,
        date_added: 0,
        date_last_chat: 0,
        alternate_greetings: card_string_list(card, "alternate_greetings"),
        system_prompt: card_string(card, "system_prompt"),
        post_history_instructions: card_string(card, "post_history_instructions"),
        extensions,
        character_book,
        json_data: None,
        spec,
        spec_version,
        nickname: card_string(card, "nickname"),
        creator_notes_multilingual,
        source: card_string_list(card, "source"),
        group_only_greetings: card_string_list(card, "group_only_greetings"),
        assets: card_assets(card),
        creation_date: card_i64(card, "creation_date")
            .or_else(|| card_i64(card, "create_date")),
        modification_date: card_i64(card, "modification_date"),
    }
}

fn normalize_card(mut card: Value) -> Result<Value, String> {
    let object = card
        .as_object_mut()
        .ok_or_else(|| "角色卡必须是 JSON 对象".to_string())?;
    if !object.get("data").is_some_and(Value::is_object) {
        let mut data = object.clone();
        data.remove("spec");
        data.remove("spec_version");
        data.remove("data");
        object.insert("spec".to_string(), json!("chara_card_v2"));
        object.insert("spec_version".to_string(), json!("2.0"));
        object.insert("data".to_string(), Value::Object(data));
    }
    let is_v3 = object
        .get("spec")
        .and_then(Value::as_str)
        .is_some_and(|value| value == "chara_card_v3")
        || object
            .get("spec_version")
            .and_then(Value::as_str)
            .is_some_and(|value| value.trim().starts_with('3'));
    if is_v3 {
        object
            .entry("spec".to_string())
            .or_insert_with(|| json!("chara_card_v3"));
        if !object.contains_key("spec_version") {
            object.insert("spec_version".to_string(), json!("3.0"));
        }
        if let Some(data) = object.get_mut("data").and_then(Value::as_object_mut) {
            data.entry("group_only_greetings".to_string())
                .or_insert_with(|| json!([]));
        }
    }
    let name = card_string(&card, "name").trim().to_string();
    if name.is_empty() {
        return Err("角色名称不能为空".to_string());
    }
    Ok(card)
}

fn set_card_name(card: &mut Value, name: &str) {
    if let Some(data) = card.get_mut("data").and_then(Value::as_object_mut) {
        data.insert("name".to_string(), json!(name));
    }
    if let Some(root) = card.as_object_mut() {
        if root.contains_key("name") || !root.contains_key("data") {
            root.insert("name".to_string(), json!(name));
        }
    }
}

fn set_linked_world(card: &mut Value, world: &str) {
    if let Some(data) = card.get_mut("data").and_then(Value::as_object_mut) {
        let extensions = data
            .entry("extensions".to_string())
            .or_insert_with(|| json!({}));
        if !extensions.is_object() {
            *extensions = json!({});
        }
        extensions
            .as_object_mut()
            .expect("extensions object")
            .insert("world".to_string(), json!(world));
    }
}

fn card_character_book(card: &Value) -> Option<Value> {
    card.pointer("/data/character_book")
        .filter(|value| !value.is_null())
        .or_else(|| card.get("character_book").filter(|value| !value.is_null()))
        .cloned()
}

fn character_world_name(card: &Value, book: &Value) -> Option<String> {
    character_book::linked_world_name(card)
        .or_else(|| {
            book.get("name")
                .and_then(Value::as_str)
                .map(str::trim)
                .filter(|name| !name.is_empty())
                .map(str::to_string)
        })
        .or_else(|| {
            let name = card_string(card, "name").trim().to_string();
            if name.is_empty() {
                None
            } else {
                Some(format!("{name} 世界书"))
            }
        })
}

fn clean_world_name(raw: &str) -> String {
    let stem = raw.trim();
    let stem = stem.strip_suffix(".json").unwrap_or(stem);
    safe_stem(stem, "world")
}

async fn atomic_write(path: &Path, data: &[u8]) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        tokio::fs::create_dir_all(parent)
            .await
            .map_err(|error| error.to_string())?;
    }
    let tmp = path.with_extension(format!(
        "{}.tmp-{}",
        path.extension()
            .and_then(|ext| ext.to_str())
            .unwrap_or("file"),
        now_millis()
    ));
    tokio::fs::write(&tmp, data)
        .await
        .map_err(|error| error.to_string())?;
    match tokio::fs::rename(&tmp, path).await {
        Ok(()) => Ok(()),
        Err(_) => {
            let _ = tokio::fs::remove_file(path).await;
            tokio::fs::rename(&tmp, path)
                .await
                .map_err(|error| error.to_string())
        }
    }
}

fn fields_string(object: &Map<String, Value>, key: &str) -> String {
    object
        .get(key)
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_string()
}

fn fields_string_list(object: &Map<String, Value>, key: &str) -> Vec<String> {
    object
        .get(key)
        .and_then(Value::as_array)
        .map(|items| {
            items
                .iter()
                .filter_map(Value::as_str)
                .map(ToString::to_string)
                .collect()
        })
        .unwrap_or_default()
}

/// Builds a V2 character card document from the editor's character fields.
/// Unknown card data on `base` is intentionally not copied; callers merge with
/// the stored card on update, mirroring the previous frontend behavior.
pub fn card_from_fields(fields: &Value, base: Option<&Value>) -> Result<Value, String> {
    let fields = fields
        .as_object()
        .ok_or_else(|| "角色字段需要是对象".to_string())?;
    let base_object = base.and_then(Value::as_object);
    let base_data = base_object
        .and_then(|object| object.get("data"))
        .and_then(Value::as_object);
    let base_value = |key: &str| -> Option<&Value> {
        base_data
            .and_then(|object| object.get(key))
            .or_else(|| base_object.and_then(|object| object.get(key)))
    };
    let base_string = |key: &str| -> String {
        base_value(key)
            .and_then(|value| match value {
                Value::String(text) => Some(text.clone()),
                Value::Number(number) => Some(number.to_string()),
                _ => None,
            })
            .unwrap_or_default()
    };
    let base_string_list = |key: &str| -> Vec<String> {
        base_value(key)
            .and_then(Value::as_array)
            .map(|items| {
                items
                    .iter()
                    .filter_map(Value::as_str)
                    .map(ToString::to_string)
                    .collect()
            })
            .unwrap_or_default()
    };
    let base_object_value = |key: &str| -> Option<Value> {
        base_value(key)
            .filter(|value| value.is_object())
            .cloned()
    };
    let extensions = base_value("extensions")
        .filter(|value| value.is_object())
        .cloned()
        .unwrap_or_else(|| json!({}));
    let name = fields_string(fields, "name").trim().to_string();
    let mut data = Map::new();
    data.insert("name".to_string(), json!(name));
    data.insert(
        "description".to_string(),
        json!(fields_string(fields, "description")),
    );
    data.insert(
        "personality".to_string(),
        json!(fields_string(fields, "personality")),
    );
    data.insert(
        "scenario".to_string(),
        json!(fields_string(fields, "scenario")),
    );
    data.insert(
        "first_mes".to_string(),
        json!(fields_string(fields, "first_mes")),
    );
    data.insert(
        "mes_example".to_string(),
        json!(fields_string(fields, "mes_example")),
    );
    data.insert(
        "creator_notes".to_string(),
        json!(fields_string(fields, "creator_notes")),
    );
    data.insert(
        "system_prompt".to_string(),
        json!(fields_string(fields, "system_prompt")),
    );
    data.insert(
        "post_history_instructions".to_string(),
        json!(fields_string(fields, "post_history_instructions")),
    );
    let alternate_greetings = if fields.contains_key("alternate_greetings") {
        fields_string_list(fields, "alternate_greetings")
    } else {
        base_string_list("alternate_greetings")
    };
    data.insert(
        "alternate_greetings".to_string(),
        json!(alternate_greetings),
    );
    data.insert(
        "tags".to_string(),
        json!(fields_string_list(fields, "tags")),
    );
    data.insert(
        "creator".to_string(),
        json!(
            base_string("creator")
        ),
    );
    data.insert(
        "character_version".to_string(),
        json!(
            base_string("character_version")
        ),
    );
    let mut extensions = extensions;
    if let Some(fav) = fields.get("fav").and_then(Value::as_bool)
        && let Some(object) = extensions.as_object_mut()
    {
        object.insert("fav".to_string(), json!(fav));
    }
    data.insert("extensions".to_string(), extensions);
    if let Some(book) = base_value("character_book").filter(|value| !value.is_null()) {
        data.insert("character_book".to_string(), book.clone());
    }

    let fields_has = |key: &str| fields.contains_key(key);
    let fields_non_empty_list = |key: &str| {
        fields
            .get(key)
            .and_then(Value::as_array)
            .is_some_and(|items| !items.is_empty())
    };
    let fields_non_empty_string = |key: &str| {
        fields
            .get(key)
            .and_then(Value::as_str)
            .is_some_and(|text| !text.trim().is_empty())
    };
    let fields_non_empty_object = |key: &str| {
        fields
            .get(key)
            .and_then(Value::as_object)
            .is_some_and(|object| !object.is_empty())
    };
    let base_is_v3 = base.is_some_and(is_v3_card)
        || base_object
            .and_then(|object| object.get("spec"))
            .and_then(Value::as_str)
            .is_some_and(|value| value == "chara_card_v3")
        || base_object
            .and_then(|object| object.get("spec_version"))
            .and_then(Value::as_str)
            .is_some_and(|value| value.trim().starts_with('3'));
    let fields_spec_v3 = fields
        .get("spec")
        .and_then(Value::as_str)
        .is_some_and(|value| value == "chara_card_v3");
    let fields_have_v3 = fields_non_empty_string("nickname")
        || fields_non_empty_list("group_only_greetings")
        || fields_non_empty_object("creator_notes_multilingual")
        || fields_non_empty_list("source")
        || fields_non_empty_list("assets");
    let is_v3 = base_is_v3 || fields_spec_v3 || fields_have_v3;

    if is_v3 {
        let nickname = if fields_has("nickname") {
            fields_string(fields, "nickname")
        } else {
            base_string("nickname")
        };
        data.insert("nickname".to_string(), json!(nickname));
        let multilingual = if fields_has("creator_notes_multilingual") {
            fields
                .get("creator_notes_multilingual")
                .filter(|value| value.is_object())
                .cloned()
                .unwrap_or_else(|| json!({}))
        } else {
            base_object_value("creator_notes_multilingual").unwrap_or_else(|| json!({}))
        };
        data.insert("creator_notes_multilingual".to_string(), multilingual);
        let source = if fields_has("source") {
            fields_string_list(fields, "source")
        } else {
            base_string_list("source")
        };
        data.insert("source".to_string(), json!(source));
        let group_only = if fields_has("group_only_greetings") {
            fields_string_list(fields, "group_only_greetings")
        } else {
            base_string_list("group_only_greetings")
        };
        data.insert("group_only_greetings".to_string(), json!(group_only));
        let assets = if fields_has("assets") {
            fields
                .get("assets")
                .filter(|value| value.is_array())
                .cloned()
                .unwrap_or_else(|| json!([]))
        } else {
            base_value("assets")
                .filter(|value| value.is_array())
                .cloned()
                .unwrap_or_else(|| json!([]))
        };
        data.insert("assets".to_string(), assets);
        let now = now_millis() as i64;
        let creation = base_value("creation_date")
            .and_then(|value| match value {
                Value::Number(number) => number.as_i64(),
                Value::String(text) => text.trim().parse::<i64>().ok(),
                _ => None,
            })
            .or_else(|| {
                base_object.and_then(|object| object.get("creation_date")).and_then(|value| match value {
                    Value::Number(number) => number.as_i64(),
                    Value::String(text) => text.trim().parse::<i64>().ok(),
                    _ => None,
                })
            })
            .or_else(|| {
                base_value("create_date").and_then(|value| match value {
                    Value::Number(number) => number.as_i64(),
                    Value::String(text) => text.trim().parse::<i64>().ok(),
                    _ => None,
                })
            })
            .unwrap_or(now);
        data.insert("creation_date".to_string(), json!(creation));
        data.insert("modification_date".to_string(), json!(now));
    }

    Ok(json!({
        "name": name,
        "spec": if is_v3 { "chara_card_v3" } else { "chara_card_v2" },
        "spec_version": if is_v3 { "3.0" } else { "2.0" },
        "data": Value::Object(data),
    }))
}

impl AppState {
    pub fn new(root: PathBuf) -> Self {
        Self { root }
    }

    pub async fn initialize(&self) -> Result<(), String> {
        for dir in [
            "default-user",
            "default-user/characters",
            "default-user/chats",
            "default-user/worlds",
            "default-user/QuickReplies",
            "tavern-nsh",
        ] {
            let path = self.root.join(dir);
            tokio::fs::create_dir_all(&path).await.map_err(|error| {
                format!("创建目录失败 {}：{error}", path.display())
            })?;
        }
        let default_path = self
            .root
            .join("default-user")
            .join("characters")
            .join("default_Seraphina.png");
        if !default_path.exists() {
            tokio::fs::write(&default_path, DEFAULT_CHARACTER_PNG)
                .await
                .map_err(|error| {
                    format!("写入默认角色失败 {}：{error}", default_path.display())
                })?;
        }
        let config = self.read_config().await;
        self.write_config(&config).await?;
        Ok(())
    }

    pub fn config_path(&self) -> PathBuf {
        config_path_for(&self.root)
    }

    pub async fn read_config(&self) -> LlmConfig {
        let mut config = match tokio::fs::read_to_string(self.config_path()).await {
            Ok(raw) => serde_json::from_str::<LlmConfig>(&raw).unwrap_or_default(),
            Err(_) => LlmConfig::default(),
        };
        if config.custom_headers.is_empty()
            && let Ok(Some(raw)) = self.read_secret("custom_headers").await
            && let Ok(headers) =
                serde_json::from_str::<Vec<crate::config::CustomHeaderEntry>>(&raw)
        {
            config.custom_headers = headers;
        }
        let mut restored_headers = Vec::new();
        for profile in &config.connection_profiles {
            if !profile.custom_headers.is_empty() {
                continue;
            }
            let key = profile_headers_secret_key(&profile.id);
            if let Ok(Some(raw)) = self.read_secret(&key).await
                && let Ok(headers) =
                    serde_json::from_str::<Vec<crate::config::CustomHeaderEntry>>(&raw)
            {
                restored_headers.push((profile.id.clone(), headers));
            }
        }
        for (profile_id, headers) in restored_headers {
            if let Some(profile) = config
                .connection_profiles
                .iter_mut()
                .find(|profile| profile.id == profile_id)
            {
                profile.custom_headers = headers;
            }
        }
        ensure_personas(&mut config);
        ensure_connection_profiles(&mut config);
        config
    }

    pub async fn read_active_api_key(&self, config: &LlmConfig) -> Result<String, String> {
        if let Some(profile_id) = config.active_connection_profile_id.as_deref()
            && let Some(secret) = self.read_secret(&profile_secret_key(profile_id)).await?
            && !secret.trim().is_empty()
        {
            return Ok(secret);
        }
        let provider = normalize_provider(&config.provider)
            .unwrap_or_else(|_| "custom".to_string());
        Ok(self
            .read_secret(&provider_secret_key(&provider))
            .await?
            .unwrap_or_default())
    }

    pub async fn write_config(&self, config: &LlmConfig) -> Result<(), String> {
        let mut persisted = config.clone();
        persisted.custom_headers = Vec::new();
        for profile in &mut persisted.connection_profiles {
            profile.custom_headers = Vec::new();
        }
        let raw = serde_json::to_string_pretty(&persisted).map_err(|error| error.to_string())?;
        atomic_write(&self.config_path(), raw.as_bytes()).await?;
        let headers = serde_json::to_string(&config.custom_headers)
            .map_err(|error| error.to_string())?;
        self.write_secret("custom_headers", &headers).await?;
        for profile in &config.connection_profiles {
            let key = profile_headers_secret_key(&profile.id);
            let raw_headers = serde_json::to_string(&profile.custom_headers)
                .map_err(|error| error.to_string())?;
            self.write_secret(&key, &raw_headers).await?;
        }
        Ok(())
    }

    fn secrets_path(&self) -> PathBuf {
        self.root.join("default-user").join("secrets.json")
    }

    pub async fn read_secret(&self, key: &str) -> Result<Option<String>, String> {
        let raw = match tokio::fs::read_to_string(self.secrets_path()).await {
            Ok(raw) => raw,
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(None),
            Err(error) => return Err(error.to_string()),
        };
        let value: Value = serde_json::from_str(&raw).unwrap_or_else(|_| json!({}));
        Ok(value
            .get(key)
            .and_then(Value::as_str)
            .map(str::to_string)
            .filter(|text| !text.trim().is_empty()))
    }

    pub async fn write_secret(&self, key: &str, value: &str) -> Result<(), String> {
        let mut map = match tokio::fs::read_to_string(self.secrets_path()).await {
            Ok(raw) => serde_json::from_str::<Value>(&raw)
                .ok()
                .and_then(|value| value.as_object().cloned())
                .unwrap_or_default(),
            Err(_) => Map::new(),
        };
        map.insert(key.to_string(), json!(value));
        let raw =
            serde_json::to_string_pretty(&Value::Object(map)).map_err(|error| error.to_string())?;
        atomic_write(&self.secrets_path(), raw.as_bytes()).await
    }

    pub async fn build_config_view(&self, config: LlmConfig) -> Result<LlmConfigView, String> {
        let has_key = !self.read_active_api_key(&config).await?.trim().is_empty();
        Ok(config_view_with(config, has_key))
    }

    fn characters_dir(&self) -> PathBuf {
        self.root.join("default-user").join("characters")
    }

    fn character_path(&self, name: &str) -> Result<PathBuf, String> {
        let cleaned = validate_name(strip_character_suffix(name), "角色名称")?;
        let dir = self.characters_dir();
        for file_name in [
            format!("{cleaned}.png"),
            format!("{cleaned}.json"),
            cleaned.clone(),
        ] {
            let path = dir.join(&file_name);
            if path.is_file() {
                return Ok(path);
            }
        }
        Err("找不到角色".to_string())
    }

    async fn read_card_at(&self, path: &Path) -> Result<Value, String> {
        let bytes = tokio::fs::read(path)
            .await
            .map_err(|error| error.to_string())?;
        if path
            .extension()
            .and_then(|ext| ext.to_str())
            .is_some_and(|ext| ext.eq_ignore_ascii_case("json"))
        {
            let value: Value = serde_json::from_slice(&bytes)
                .map_err(|error| format!("角色卡格式无效：{error}"))?;
            normalize_card(value)
        } else {
            let card = extract_card_from_png(&bytes)?;
            normalize_card(card)
        }
    }

    async fn read_character_with_path(&self, name: &str) -> Result<(PathBuf, Value), String> {
        let path = self.character_path(name)?;
        let card = self.read_card_at(&path).await?;
        Ok((path, card))
    }

    async fn unique_character_path(&self, stem_hint: &str) -> PathBuf {
        let dir = self.characters_dir();
        let stem = safe_stem(stem_hint, "character");
        let mut counter = 1u32;
        loop {
            let candidate = if counter == 1 {
                format!("{stem}.png")
            } else {
                format!("{stem} ({counter}).png")
            };
            let path = dir.join(candidate);
            if !path.exists() {
                return path;
            }
            counter += 1;
        }
    }

    pub async fn list_characters(&self) -> Result<Vec<CharacterDto>, String> {
        let dir = self.characters_dir();
        let mut entries = match tokio::fs::read_dir(&dir).await {
            Ok(entries) => entries,
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(Vec::new()),
            Err(error) => return Err(error.to_string()),
        };
        let mut paths = Vec::new();
        while let Some(entry) = entries
            .next_entry()
            .await
            .map_err(|error| error.to_string())?
        {
            let path = entry.path();
            if path.is_file()
                && path
                    .extension()
                    .and_then(|ext| ext.to_str())
                    .is_some_and(|ext| {
                        ext.eq_ignore_ascii_case("png") || ext.eq_ignore_ascii_case("json")
                    })
            {
                paths.push(path);
            }
        }
        paths.sort();
        let mut characters = Vec::new();
        for path in paths {
            let Ok(mut card) = self.read_card_at(&path).await else {
                continue;
            };
            self.sync_character_book_at(&path, &mut card).await;
            let avatar = path
                .file_name()
                .and_then(|name| name.to_str())
                .unwrap_or("")
                .to_string();
            characters.push(card_to_dto(&card, avatar, true));
        }
        characters.sort_by(|left, right| left.name.cmp(&right.name));
        Ok(characters)
    }

    pub async fn get_character(&self, name: &str) -> Result<CharacterDto, String> {
        let (path, card) = self.read_character_with_path(name).await?;
        let avatar = path
            .file_name()
            .and_then(|name| name.to_str())
            .unwrap_or("")
            .to_string();
        Ok(card_to_dto(&card, avatar, false))
    }

    pub async fn character_avatar_data(&self, name: &str) -> Result<String, String> {
        let path = self.character_path(name)?;
        let bytes = tokio::fs::read(&path)
            .await
            .map_err(|error| error.to_string())?;
        Ok(format!(
            "data:image/png;base64,{}",
            base64::Engine::encode(&base64::engine::general_purpose::STANDARD, &bytes)
        ))
    }

    pub async fn import_character(
        &self,
        file_name: &str,
        bytes: &[u8],
    ) -> Result<ImportCharacterResult, String> {
        let extension = crate::formats::extension_of(file_name);
        if !crate::formats::has_extension(file_name, "character") {
            return Err("只支持 PNG 或 JSON 角色卡".to_string());
        }
        let stem = Path::new(file_name)
            .file_stem()
            .and_then(|value| value.to_str())
            .unwrap_or("character");
        let (base_png, mut card) = if extension == "png" {
            let card = normalize_card(extract_card_from_png(bytes)?)?;
            (bytes.to_vec(), card)
        } else {
            let value: Value = serde_json::from_slice(bytes)
                .map_err(|error| format!("角色卡格式无效：{error}"))?;
            let card = normalize_card(value)?;
            (DEFAULT_CHARACTER_PNG.to_vec(), card)
        };
        let _ = self.materialize_character_book(&mut card).await;
        let path = self.unique_character_path(stem).await;
        let final_png = embed_card_in_png(&base_png, &card)?;
        atomic_write(&path, &final_png).await?;
        let avatar = path
            .file_name()
            .and_then(|name| name.to_str())
            .unwrap_or("")
            .to_string();
        Ok(ImportCharacterResult {
            character: card_to_dto(&card, avatar, false),
        })
    }

    pub async fn create_character(&self, card_json: &str) -> Result<CharacterDto, String> {
        let value: Value =
            serde_json::from_str(card_json).map_err(|error| format!("角色卡格式无效：{error}"))?;
        let mut card = normalize_card(value)?;
        let name = card_string(&card, "name").trim().to_string();
        if card_data(&card).get("create_date").is_none() {
            card.as_object_mut()
                .and_then(|root| root.get_mut("data"))
                .and_then(Value::as_object_mut)
                .map(|data| {
                    data.insert("create_date".to_string(), json!(now_iso_date()));
                });
        }
        let _ = self.materialize_character_book(&mut card).await;
        let path = self.unique_character_path(&name).await;
        let final_png = embed_card_in_png(DEFAULT_CHARACTER_PNG, &card)?;
        atomic_write(&path, &final_png).await?;
        let avatar = path
            .file_name()
            .and_then(|name| name.to_str())
            .unwrap_or("")
            .to_string();
        Ok(card_to_dto(&card, avatar, false))
    }

    pub async fn update_character(
        &self,
        name: &str,
        card_json: &str,
    ) -> Result<CharacterDto, String> {
        let (path, existing_card) = self.read_character_with_path(name).await?;
        let incoming: Value =
            serde_json::from_str(card_json).map_err(|error| format!("角色卡格式无效：{error}"))?;
        let incoming = normalize_card(incoming)?;
        let mut merged = existing_card;
        if let (Some(existing_data), Some(incoming_data)) = (
            merged.get_mut("data").and_then(Value::as_object_mut),
            incoming.get("data").and_then(Value::as_object),
        ) {
            for (key, value) in incoming_data {
                existing_data.insert(key.clone(), value.clone());
            }
            if let Some(existing_root) = merged.as_object_mut()
                && let Some(incoming_root) = incoming.as_object()
            {
                for key in ["spec", "spec_version"] {
                    if let Some(value) = incoming_root.get(key) {
                        existing_root.insert(key.to_string(), value.clone());
                    }
                }
            }
        } else {
            merged = incoming;
        }
        let _ = self.materialize_character_book(&mut merged).await;
        let base_png = tokio::fs::read(&path)
            .await
            .map_err(|error| error.to_string())?;
        let final_png = embed_card_in_png(&base_png, &merged)?;
        atomic_write(&path, &final_png).await?;
        let avatar = path
            .file_name()
            .and_then(|name| name.to_str())
            .unwrap_or("")
            .to_string();
        Ok(card_to_dto(&merged, avatar, false))
    }

    pub async fn set_character_avatar(
        &self,
        name: &str,
        bytes: &[u8],
    ) -> Result<CharacterDto, String> {
        let (path, card) = self.read_character_with_path(name).await?;
        let final_png = embed_card_in_png(bytes, &card)?;
        let target = if path
            .extension()
            .and_then(|ext| ext.to_str())
            .is_some_and(|ext| ext.eq_ignore_ascii_case("json"))
        {
            let png_path = path.with_extension("png");
            atomic_write(&png_path, &final_png).await?;
            let _ = tokio::fs::remove_file(&path).await;
            png_path
        } else {
            atomic_write(&path, &final_png).await?;
            path
        };
        let avatar = target
            .file_name()
            .and_then(|name| name.to_str())
            .unwrap_or("")
            .to_string();
        Ok(card_to_dto(&card, avatar, false))
    }

    pub async fn rename_character(
        &self,
        old_name: &str,
        new_name: &str,
    ) -> Result<CharacterDto, String> {
        let (old_path, mut card) = self.read_character_with_path(old_name).await?;
        let new_display = validate_name(new_name, "角色名称")?;
        set_card_name(&mut card, &new_display);
        let base_png = tokio::fs::read(&old_path)
            .await
            .map_err(|error| error.to_string())?;
        let new_path = self.unique_character_path(&new_display).await;
        let final_png = embed_card_in_png(&base_png, &card)?;
        atomic_write(&new_path, &final_png).await?;
        if new_path != old_path {
            let _ = tokio::fs::remove_file(&old_path).await;
        }
        let avatar = new_path
            .file_name()
            .and_then(|name| name.to_str())
            .unwrap_or("")
            .to_string();
        Ok(card_to_dto(&card, avatar, false))
    }

    pub async fn duplicate_character(&self, name: &str) -> Result<CharacterDto, String> {
        let (path, mut card) = self.read_character_with_path(name).await?;
        let original_name = card_string(&card, "name");
        let new_name = format!("{original_name} 副本");
        set_card_name(&mut card, &new_name);
        let base_png = tokio::fs::read(&path)
            .await
            .map_err(|error| error.to_string())?;
        let stem = path
            .file_stem()
            .and_then(|stem| stem.to_str())
            .unwrap_or("character");
        let new_path = self.unique_character_path(&format!("{stem} 副本")).await;
        let final_png = embed_card_in_png(&base_png, &card)?;
        atomic_write(&new_path, &final_png).await?;
        let avatar = new_path
            .file_name()
            .and_then(|name| name.to_str())
            .unwrap_or("")
            .to_string();
        Ok(card_to_dto(&card, avatar, false))
    }

    pub async fn delete_character(&self, name: &str) -> Result<(), String> {
        let path = self.character_path(name)?;
        tokio::fs::remove_file(&path)
            .await
            .map_err(|error| error.to_string())?;
        let id = path
            .file_stem()
            .and_then(|stem| stem.to_str())
            .unwrap_or("");
        let chats = self.root.join("default-user").join("chats").join(id);
        if chats.exists() {
            let _ = tokio::fs::remove_dir_all(chats).await;
        }
        Ok(())
    }

    pub async fn export_character_json(&self, name: &str) -> Result<String, String> {
        let (_, card) = self.read_character_with_path(name).await?;
        serde_json::to_string(&card).map_err(|error| error.to_string())
    }

    pub async fn character_png_bytes(&self, name: &str) -> Result<Vec<u8>, String> {
        let (path, card) = self.read_character_with_path(name).await?;
        let base = tokio::fs::read(&path)
            .await
            .map_err(|error| error.to_string())?;
        embed_card_in_png(&base, &card)
    }

    pub async fn export_character_png(&self, name: &str) -> Result<String, String> {
        let bytes = self.character_png_bytes(name).await?;
        Ok(format!(
            "data:image/png;base64,{}",
            base64::Engine::encode(&base64::engine::general_purpose::STANDARD, &bytes)
        ))
    }

    pub async fn save_character_png(&self, name: &str, file_name: &str) -> Result<String, String> {
        let bytes = self.character_png_bytes(name).await?;
        let stem = safe_stem(
            file_name
                .trim()
                .strip_suffix(".png")
                .or_else(|| file_name.trim().strip_suffix(".PNG"))
                .unwrap_or(if file_name.trim().is_empty() {
                    name
                } else {
                    file_name.trim()
                }),
            "character",
        );
        let file = format!("{stem}.png");
        let path = self.root.join("exports").join("characters").join(&file);
        atomic_write(&path, &bytes).await?;
        serde_json::to_string(&json!({
            "file_name": file,
            "path": path.to_string_lossy().to_string(),
            "bytes": bytes.len()
        }))
        .map_err(|error| error.to_string())
    }

    pub async fn get_character_book(&self, name: &str) -> Result<String, String> {
        let (_, card) = self.read_character_with_path(name).await?;
        let book = card
            .pointer("/data/character_book")
            .cloned()
            .or_else(|| card.get("character_book").cloned())
            .unwrap_or(Value::Null);
        let world = character_book::linked_world_name(&card)
            .or_else(|| {
                book.get("name")
                    .and_then(Value::as_str)
                    .map(str::trim)
                    .filter(|name| !name.is_empty())
                    .map(str::to_string)
            })
            .unwrap_or_default();
        serde_json::to_string(&json!({ "book": book, "world": world }))
            .map_err(|error| error.to_string())
    }

    pub async fn save_character_book(&self, name: &str, book_json: &str) -> Result<String, String> {
        let (path, mut card) = self.read_character_with_path(name).await?;
        let book: Value = serde_json::from_str(book_json).map_err(|error| error.to_string())?;
        let normalized = character_book::normalize_character_book(&book)?;
        character_book::apply_character_book(&mut card, &normalized)?;
        let world_name = character_book::linked_world_name(&card).or_else(|| {
            normalized
                .get("name")
                .and_then(Value::as_str)
                .map(str::trim)
                .filter(|value| !value.is_empty())
                .map(str::to_string)
        });
        if let Some(world) = world_name.as_deref() {
            if character_book::linked_world_name(&card).is_none() {
                set_linked_world(&mut card, world);
            }
        }
        let base_png = tokio::fs::read(&path)
            .await
            .map_err(|error| error.to_string())?;
        let final_png = embed_card_in_png(&base_png, &card)?;
        atomic_write(&path, &final_png).await?;
        if let Some(world) = world_name {
            let world_path = world_book_path(&self.root, &world)?;
            let existing = match tokio::fs::read_to_string(&world_path).await {
                Ok(raw) => serde_json::from_str::<Value>(&raw).ok(),
                Err(_) => None,
            };
            let document = character_book::book_to_world_document(&normalized, existing.as_ref())?;
            let raw = serde_json::to_string_pretty(&document).map_err(|error| error.to_string())?;
            atomic_write(&world_path, raw.as_bytes()).await?;
        }
        let avatar = path
            .file_name()
            .and_then(|name| name.to_str())
            .unwrap_or("")
            .to_string();
        serde_json::to_string(&card_to_dto(&card, avatar, false)).map_err(|error| error.to_string())
    }

    async fn write_character_card(&self, path: &Path, card: &Value) -> Result<(), String> {
        if path
            .extension()
            .and_then(|ext| ext.to_str())
            .is_some_and(|ext| ext.eq_ignore_ascii_case("json"))
        {
            let raw = serde_json::to_string_pretty(card).map_err(|error| error.to_string())?;
            return atomic_write(path, raw.as_bytes()).await;
        }
        let base_png = tokio::fs::read(path)
            .await
            .map_err(|error| error.to_string())?;
        let final_png = embed_card_in_png(&base_png, card)?;
        atomic_write(path, &final_png).await
    }

    /// Materialize an embedded card book into the worlds directory and link it to the card.
    async fn materialize_character_book(&self, card: &mut Value) -> Result<(), String> {
        let Some(book) = card_character_book(card) else {
            return Ok(());
        };
        let Ok(normalized) = character_book::normalize_character_book(&book) else {
            return Ok(());
        };
        let Some(raw_name) = character_world_name(card, &normalized) else {
            return Ok(());
        };
        let world_name = clean_world_name(&raw_name);
        if world_name.is_empty() {
            return Ok(());
        }
        let linked = character_book::linked_world_name(card);
        if linked.as_deref() != Some(world_name.as_str()) {
            set_linked_world(card, &world_name);
        }
        let world_path = world_book_path(&self.root, &world_name)?;
        if !world_path.exists() {
            let document = character_book::book_to_world_document(&normalized, None)?;
            let raw =
                serde_json::to_string_pretty(&document).map_err(|error| error.to_string())?;
            atomic_write(&world_path, raw.as_bytes()).await?;
        }
        Ok(())
    }

    async fn sync_character_book_at(&self, path: &Path, card: &mut Value) {
        if card_character_book(card).is_none() {
            return;
        }
        let before = card.clone();
        if self.materialize_character_book(card).await.is_ok() && *card != before {
            let _ = self.write_character_card(path, card).await;
        }
    }

    async fn sync_all_character_books(&self) {
        let dir = self.characters_dir();
        let Ok(mut entries) = tokio::fs::read_dir(&dir).await else {
            return;
        };
        while let Ok(Some(entry)) = entries.next_entry().await {
            let path = entry.path();
            if !path.is_file()
                || !path
                    .extension()
                    .and_then(|ext| ext.to_str())
                    .is_some_and(|ext| {
                        ext.eq_ignore_ascii_case("png") || ext.eq_ignore_ascii_case("json")
                    })
            {
                continue;
            }
            let Ok(mut card) = self.read_card_at(&path).await else {
                continue;
            };
            self.sync_character_book_at(&path, &mut card).await;
        }
    }

    pub async fn list_world_books(&self) -> Result<String, String> {
        self.sync_all_character_books().await;
        let dir = self.root.join("default-user").join("worlds");
        let mut entries = match tokio::fs::read_dir(&dir).await {
            Ok(entries) => entries,
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
                return Ok("[]".to_string());
            }
            Err(error) => return Err(error.to_string()),
        };
        let mut books = Vec::new();
        while let Some(entry) = entries
            .next_entry()
            .await
            .map_err(|error| error.to_string())?
        {
            let path = entry.path();
            if !path.is_file()
                || !path
                    .extension()
                    .and_then(|ext| ext.to_str())
                    .is_some_and(|ext| ext.eq_ignore_ascii_case("json"))
            {
                continue;
            }
            let file_id = path
                .file_stem()
                .and_then(|stem| stem.to_str())
                .unwrap_or("")
                .to_string();
            let raw = match tokio::fs::read_to_string(&path).await {
                Ok(raw) => raw,
                Err(_) => continue,
            };
            let document: Value = match serde_json::from_str(&raw) {
                Ok(document) => document,
                Err(_) => continue,
            };
            let name = document
                .get("name")
                .and_then(Value::as_str)
                .map(str::trim)
                .filter(|value| !value.is_empty())
                .map(str::to_string)
                .or_else(|| {
                    document
                        .pointer("/originalData/name")
                        .and_then(Value::as_str)
                        .map(str::trim)
                        .filter(|value| !value.is_empty())
                        .map(str::to_string)
                })
                .unwrap_or_else(|| file_id.clone());
            let extensions = document.get("extensions").cloned().unwrap_or(Value::Null);
            books.push(json!({
                "file_id": file_id,
                "name": name,
                "extensions": extensions
            }));
        }
        books.sort_by(|left, right| {
            left.get("file_id")
                .and_then(Value::as_str)
                .cmp(&right.get("file_id").and_then(Value::as_str))
        });
        serde_json::to_string(&books).map_err(|error| error.to_string())
    }

    pub async fn read_world_book(&self, name: &str) -> Result<String, String> {
        let path = world_book_path(&self.root, name)?;
        tokio::fs::read_to_string(path)
            .await
            .map_err(|error| error.to_string())
    }

    pub async fn import_world_book(&self, file_name: &str, bytes: &[u8]) -> Result<String, String> {
        if !crate::formats::has_extension(file_name, "world_book") {
            return Err("世界书只支持 JSON 文件".to_string());
        }
        let document: Value =
            serde_json::from_slice(bytes).map_err(|error| format!("世界书格式无效：{error}"))?;
        if !document.is_object() {
            return Err("世界书格式无效".to_string());
        }
        let stem = Path::new(file_name)
            .file_stem()
            .and_then(|value| value.to_str())
            .unwrap_or("world");
        let name = safe_stem(stem, "world");
        let path = world_book_path(&self.root, &name)?;
        let raw = serde_json::to_string_pretty(&document).map_err(|error| error.to_string())?;
        atomic_write(&path, raw.as_bytes()).await?;
        Ok(name)
    }

    pub async fn delete_world_book(&self, name: &str) -> Result<(), String> {
        let path = world_book_path(&self.root, name)?;
        tokio::fs::remove_file(path)
            .await
            .map_err(|error| error.to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn v3_fields_assets_and_multilingual_notes_roundtrip() {
        let base = json!({
            "name": "甲",
            "avatar": "a.png",
            "description": "旧简介",
            "personality": "",
            "scenario": "",
            "first_mes": "",
            "mes_example": "",
            "creator_notes": "",
            "character_version": "1.0",
            "tags": [],
            "system_prompt": "",
            "post_history_instructions": "",
            "alternate_greetings": [],
            "character_book": null,
            "extensions": {},
            "spec": "chara_card_v3",
            "spec_version": "3.0",
            "nickname": "小甲",
            "creator_notes_multilingual": { "zh": "中文备注" },
            "source": ["https://example.com/card"],
            "group_only_greetings": ["群聊你好"],
            "assets": [{ "type": "icon", "uri": "embeded://icon.png", "name": "main", "ext": "png" }],
            "creation_date": 1700000000000_i64,
            "modification_date": 1700000001000_i64
        });
        let fields = json!({
            "name": "甲",
            "description": "新简介",
            "personality": "",
            "scenario": "",
            "first_mes": "",
            "mes_example": "",
            "system_prompt": "",
            "post_history_instructions": "",
            "creator_notes": "中文备注",
            "tags": [],
            "alternate_greetings": [],
            "fav": false
        });
        let card = card_from_fields(&fields, Some(&base)).expect("build v3 card");
        assert_eq!(card["spec"], "chara_card_v3");
        assert_eq!(card["spec_version"], "3.0");
        assert_eq!(card["data"]["nickname"], "小甲");
        assert_eq!(card["data"]["group_only_greetings"], json!(["群聊你好"]));
        assert_eq!(card["data"]["creator_notes_multilingual"]["zh"], "中文备注");
        assert_eq!(card["data"]["source"][0], "https://example.com/card");
        assert_eq!(card["data"]["assets"][0]["uri"], "embeded://icon.png");
        assert_eq!(card["data"]["creation_date"], 1700000000000_i64);
        assert_eq!(card["data"]["description"], "新简介");

        let dto = card_to_dto(&card, "a.png".to_string(), false);
        assert_eq!(dto.spec, "chara_card_v3");
        assert_eq!(dto.nickname, "小甲");
        assert_eq!(dto.group_only_greetings, vec!["群聊你好".to_string()]);
        assert_eq!(dto.assets.len(), 1);
        assert_eq!(dto.assets[0].asset_type, "icon");
        assert_eq!(dto.creator_notes_multilingual.get("zh").map(String::as_str), Some("中文备注"));

        let new_card = card_from_fields(&fields, None).expect("build v2 card");
        assert_eq!(new_card["spec"], "chara_card_v2");
        assert!(new_card["data"].get("assets").is_none());

        let new_v3 = card_from_fields(
            &json!({
                "name": "乙",
                "nickname": "小乙",
                "group_only_greetings": ["群聊乙"],
                "description": "简介"
            }),
            None,
        )
        .expect("new v3 card");
        assert_eq!(new_v3["spec"], "chara_card_v3");
        assert_eq!(new_v3["data"]["nickname"], "小乙");
        assert!(new_v3["data"]["creation_date"].as_i64().unwrap_or(0) > 0);
    }
}
