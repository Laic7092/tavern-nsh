use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use crate::chat_ops::chat_file_path;
use crate::chat_store::{read_chat_lines, write_chat_lines};
use crate::config::{LlmConfig, parse_world_book_list};
use crate::model::CharacterDto;
use crate::storage::AppState;

const BINDINGS_KEY: &str = "tavern_nsh_bindings";

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub struct ChatBindings {
    #[serde(default)]
    pub active_world_books: Option<Vec<String>>,
    #[serde(default)]
    pub chat_lore: Option<String>,
    #[serde(default)]
    pub prompt_preset_id: Option<String>,
    #[serde(default)]
    pub persona_id: Option<String>,
    #[serde(default)]
    pub prompt_override: Option<String>,
}

impl ChatBindings {
    pub fn is_empty(&self) -> bool {
        self.active_world_books.is_none()
            && self.chat_lore.is_none()
            && self.prompt_preset_id.is_none()
            && self.persona_id.is_none()
            && self.prompt_override.is_none()
    }
}

#[derive(Clone, Debug, Serialize)]
pub struct ChatBindingsView {
    pub global_active_world_books: Vec<String>,
    pub active_world_books: Vec<String>,
    pub active_world_books_override: Option<Vec<String>>,
    pub chat_lore: Option<String>,
    pub prompt_preset_id: Option<String>,
    pub effective_prompt_preset_id: Option<String>,
    pub effective_prompt_preset_name: Option<String>,
    pub persona_id: Option<String>,
    pub effective_persona_id: Option<String>,
    pub effective_persona_name: Option<String>,
    pub prompt_override: Option<String>,
}

fn non_empty_string(value: Option<&Value>) -> Option<String> {
    value
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|text| !text.is_empty())
        .map(str::to_string)
}

pub fn bindings_from_header(header: &Value) -> ChatBindings {
    let Some(metadata) = header.get("chat_metadata").and_then(Value::as_object) else {
        return ChatBindings::default();
    };
    let mut bindings = metadata
        .get(BINDINGS_KEY)
        .cloned()
        .and_then(|value| serde_json::from_value::<ChatBindings>(value).ok())
        .unwrap_or_default();
    if bindings.chat_lore.is_none() {
        bindings.chat_lore = metadata
            .get("world_info")
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|text| !text.is_empty())
            .map(str::to_string);
    }
    bindings
}

pub async fn load_bindings(
    state: &AppState,
    character: &str,
    file: &str,
) -> Result<ChatBindings, String> {
    let path = chat_file_path(&state.root, character, file)?;
    let lines = read_chat_lines(&path).await?;
    let Some(first) = lines.first() else {
        return Ok(ChatBindings::default());
    };
    let header: Value = serde_json::from_str(first).unwrap_or(Value::Null);
    Ok(bindings_from_header(&header))
}

pub fn linked_world_of_character(character: &CharacterDto) -> Option<String> {
    character
        .extensions
        .as_ref()
        .and_then(|extensions| extensions.get("world"))
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(str::to_string)
}

pub fn add_world_book(books: &mut Vec<String>, value: Option<&str>) {
    if let Some(book) = value.map(str::trim).filter(|value| !value.is_empty())
        && !books.iter().any(|existing| existing == book)
    {
        books.push(book.to_string());
    }
}

async fn character_linked_world(state: &AppState, character: &str) -> Option<String> {
    state
        .get_character(character)
        .await
        .ok()
        .as_ref()
        .and_then(linked_world_of_character)
}

pub fn build_view(
    config: &LlmConfig,
    bindings: &ChatBindings,
    linked_world: Option<&str>,
) -> ChatBindingsView {
    let global_books = config.active_world_books.clone();
    let mut effective_books = bindings
        .active_world_books
        .clone()
        .unwrap_or_else(|| global_books.clone());
    add_world_book(
        &mut effective_books,
        bindings
            .chat_lore
            .as_deref()
            .map(str::trim)
            .filter(|value| !value.is_empty()),
    );
    add_world_book(&mut effective_books, linked_world);
    let global_preset_id = config.active_prompt_preset_id.clone();
    let (effective_preset_id, effective_preset_name) = match bindings
        .prompt_preset_id
        .as_deref()
        .and_then(|id| {
            config
                .prompt_presets
                .iter()
                .find(|record| record.id == id)
        }) {
        Some(record) => (Some(record.id.clone()), Some(record.preset.name.clone())),
        None => {
            let name = global_preset_id.as_deref().and_then(|id| {
                config
                    .prompt_presets
                    .iter()
                    .find(|record| record.id == id)
                    .map(|record| record.preset.name.clone())
            });
            (global_preset_id, name)
        }
    };
    let active_persona_id = config.active_persona_id.clone();
    let (effective_persona_id, effective_persona_name) = match bindings
        .persona_id
        .as_deref()
        .and_then(|id| config.personas.iter().find(|persona| persona.id == id))
    {
        Some(persona) => (Some(persona.id.clone()), Some(persona.name.clone())),
        None => {
            let name = active_persona_id.as_deref().and_then(|id| {
                config
                    .personas
                    .iter()
                    .find(|persona| persona.id == id)
                    .map(|persona| persona.name.clone())
            });
            (active_persona_id, name)
        }
    };
    ChatBindingsView {
        global_active_world_books: global_books,
        active_world_books: effective_books,
        active_world_books_override: bindings.active_world_books.clone(),
        chat_lore: bindings.chat_lore.clone(),
        prompt_preset_id: bindings.prompt_preset_id.clone(),
        effective_prompt_preset_id: effective_preset_id,
        effective_prompt_preset_name: effective_preset_name,
        persona_id: bindings.persona_id.clone(),
        effective_persona_id,
        effective_persona_name,
        prompt_override: bindings.prompt_override.clone(),
    }
}

pub async fn get_chat_bindings(
    state: &AppState,
    config: &LlmConfig,
    character: &str,
    file: &str,
) -> Result<ChatBindingsView, String> {
    let bindings = load_bindings(state, character, file).await?;
    let linked_world = character_linked_world(state, character).await;
    Ok(build_view(config, &bindings, linked_world.as_deref()))
}

fn normalized_optional_text(value: Option<&Value>) -> Option<String> {
    non_empty_string(value)
}

pub async fn save_chat_bindings(
    state: &AppState,
    config: &LlmConfig,
    character: &str,
    file: &str,
    patch_json: &str,
) -> Result<ChatBindingsView, String> {
    let patch: Value =
        serde_json::from_str(patch_json).map_err(|error| format!("聊天绑定数据无效：{error}"))?;
    let source = patch
        .as_object()
        .ok_or_else(|| "聊天绑定数据需要是对象".to_string())?;
    let mut bindings = load_bindings(state, character, file).await?;
    if let Some(value) = source.get("active_world_books") {
        bindings.active_world_books = if value.is_null() {
            None
        } else {
            Some(parse_world_book_list(value)?)
        };
    }
    if let Some(value) = source
        .get("chat_lore")
        .or_else(|| source.get("world_info"))
    {
        bindings.chat_lore = normalized_optional_text(Some(value));
    }
    if let Some(value) = source.get("prompt_preset_id") {
        bindings.prompt_preset_id = normalized_optional_text(Some(value)).filter(|id| {
            config
                .prompt_presets
                .iter()
                .any(|record| record.id == *id)
        });
    }
    if let Some(value) = source.get("persona_id") {
        bindings.persona_id = normalized_optional_text(Some(value))
            .filter(|id| config.personas.iter().any(|persona| persona.id == *id));
    }
    if let Some(value) = source.get("prompt_override") {
        bindings.prompt_override = normalized_optional_text(Some(value));
    }
    write_bindings(state, character, file, &bindings).await?;
    let linked_world = character_linked_world(state, character).await;
    Ok(build_view(config, &bindings, linked_world.as_deref()))
}

pub async fn write_bindings(
    state: &AppState,
    character: &str,
    file: &str,
    bindings: &ChatBindings,
) -> Result<(), String> {
    let path = chat_file_path(&state.root, character, file)?;
    let mut lines = read_chat_lines(&path).await?;
    if lines.is_empty() {
        return Err("聊天文件为空".to_string());
    }
    let mut header: Value =
        serde_json::from_str(&lines[0]).map_err(|error| format!("聊天文件格式无效：{error}"))?;
    let object = header
        .as_object_mut()
        .ok_or_else(|| "聊天文件格式无效".to_string())?;
    let metadata = object
        .entry("chat_metadata")
        .or_insert_with(|| json!({}));
    if !metadata.is_object() {
        *metadata = json!({});
    }
    let metadata_object = metadata.as_object_mut().expect("metadata object");
    if bindings.is_empty() {
        metadata_object.remove(BINDINGS_KEY);
        metadata_object.remove("world_info");
    } else {
        let value = serde_json::to_value(bindings).map_err(|error| error.to_string())?;
        metadata_object.insert(BINDINGS_KEY.to_string(), value);
        if let Some(lore) = bindings.chat_lore.as_deref() {
            metadata_object.insert("world_info".to_string(), json!(lore));
        } else {
            metadata_object.remove("world_info");
        }
    }
    lines[0] = serde_json::to_string(&header).map_err(|error| error.to_string())?;
    write_chat_lines(&path, &lines).await
}

pub fn apply_bindings_to_config(config: &mut LlmConfig, bindings: &ChatBindings) {
    if let Some(books) = bindings.active_world_books.as_ref() {
        config.active_world_books = books.clone();
    }
    if let Some(lore) = bindings
        .chat_lore
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty())
        && !config.active_world_books.iter().any(|book| book == lore)
    {
        config.active_world_books.push(lore.to_string());
    }
    if let Some(preset_id) = bindings
        .prompt_preset_id
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty())
        && config
            .prompt_presets
            .iter()
            .any(|record| record.id == preset_id)
    {
        config.active_prompt_preset_id = Some(preset_id.to_string());
    }
    if let Some(persona_id) = bindings
        .persona_id
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty())
        && let Some(persona) = config
            .personas
            .iter()
            .find(|persona| persona.id == persona_id)
            .cloned()
    {
        config.active_persona_id = Some(persona.id);
        let name = persona.name.trim();
        config.user_name = if name.is_empty() {
            "User".to_string()
        } else {
            name.to_string()
        };
        config.persona = persona.description;
    }
}

pub fn prompt_override_of(bindings: &ChatBindings) -> Option<String> {
    bindings
        .prompt_override
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(str::to_string)
}
