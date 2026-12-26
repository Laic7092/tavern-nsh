use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex, OnceLock};

use nsh_core::prelude::*;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use tokio::sync::Mutex as AsyncMutex;

mod backup;
mod catalog;
mod character_book;
mod chat_ops;
mod chat_store;
mod config;
mod extensions;
mod macros;
mod media;
mod model;
mod png_card;
mod preferences;
mod prompt;
mod prompt_import;
mod provider;
mod quick_replies;
mod regex_scripts;
mod remote;
mod search;
mod sprites;
mod storage;
mod world_info;

use crate::chat_ops::{
    add_message_attachment as add_message_attachment_to_message, append_to_message_content,
    chat_file_path, delete_swipe_from_message, insert_message_line, insert_swipe_into_message,
    normalize_message_attachments, remove_message_attachment as remove_message_attachment_from_message,
    set_message_attachments as set_message_attachments_in_message,
    set_message_translation as set_message_translation_in_message,
    set_message_visibility as set_message_visibility_in_message, switch_swipe_in_message,
    update_message_content,
};
use crate::chat_store::{read_chat_lines, write_chat_lines};
use crate::config::{
    CustomHeaderEntry, LlmConfig, LlmConfigView, activate_prompt_preset_in_config,
    active_prompt_preset, default_provider_base_url, delete_prompt_preset_from_config,
    effective_context_window, normalize_api_format, normalize_cache_ttl, normalize_provider,
    parse_custom_headers, parse_extra_body, parse_optional_bool, parse_optional_max_tokens,
    parse_optional_number, parse_optional_reasoning_effort, parse_optional_u32,
    parse_world_book_list, prompt_budget, prompt_preset_library_json, provider_api_format,
    provider_label, provider_secret_key, provider_status_base_url, upsert_prompt_preset,
};
use crate::model::{CharacterDto, ChatMessageDto};
use crate::prompt::{PromptAssembly, PromptPreset, assemble_prompt};
use crate::storage::{AppState, validate_name};
use crate::world_info::{
    append_world_entry_doc, load_books, remove_world_entry_doc, update_world_entry_doc,
    world_book_path,
};

static KERNEL: OnceLock<AsyncMutex<Option<Arc<AppState>>>> = OnceLock::new();
static LAST_OPEN_ERROR: OnceLock<Mutex<Option<String>>> = OnceLock::new();
static NEXT_ID: AtomicU64 = AtomicU64::new(1);
static GENERATIONS: OnceLock<Mutex<HashMap<String, GenerationSnapshot>>> = OnceLock::new();
static GENERATION_CANCELS: OnceLock<Mutex<HashMap<String, Arc<AtomicBool>>>> = OnceLock::new();

#[derive(Clone, Serialize)]
struct GenerationSnapshot {
    text: String,
    status: String,
    error: Option<String>,
    chat: Option<String>,
}

#[derive(Clone)]
enum GenerationTarget {
    /// Appends a new message. `is_user` selects the author (impersonate).
    Append { is_user: bool },
    /// Adds a new candidate to an existing assistant message.
    Swipe { message_index: usize },
    /// Appends generated text to an existing message (continue).
    Continue { message_index: usize },
    /// Returns generated user text to the input draft without saving a message.
    Draft,
}

fn kernel_slot() -> &'static AsyncMutex<Option<Arc<AppState>>> {
    KERNEL.get_or_init(|| AsyncMutex::new(None))
}

fn last_open_error() -> &'static Mutex<Option<String>> {
    LAST_OPEN_ERROR.get_or_init(|| Mutex::new(None))
}

fn record_open_result(
    slot: &mut Option<Arc<AppState>>,
    result: Result<AppState, String>,
) -> Result<(), String> {
    match result {
        Ok(kernel) => {
            *slot = Some(Arc::new(kernel));
            *last_open_error()
                .lock()
                .unwrap_or_else(|poisoned| poisoned.into_inner()) = None;
            Ok(())
        }
        Err(error) => {
            *slot = None;
            *last_open_error()
                .lock()
                .unwrap_or_else(|poisoned| poisoned.into_inner()) = Some(error.clone());
            Err(error)
        }
    }
}

fn generation_map() -> &'static Mutex<HashMap<String, GenerationSnapshot>> {
    GENERATIONS.get_or_init(|| Mutex::new(HashMap::new()))
}

fn generation_cancel_map() -> &'static Mutex<HashMap<String, Arc<AtomicBool>>> {
    GENERATION_CANCELS.get_or_init(|| Mutex::new(HashMap::new()))
}

fn next_id() -> String {
    let id = NEXT_ID.fetch_add(1, Ordering::Relaxed);
    format!("{id}")
}

fn default_data_root() -> String {
    if let Ok(value) = std::env::var("TAVERN_NSH_DATA")
        && !value.trim().is_empty()
    {
        return value;
    }
    if cfg!(any(target_os = "ios", target_os = "android")) {
        if let Some(dir) = nsh_core::data_dir() {
            return dir.to_string_lossy().to_string();
        }
        return std::env::temp_dir()
            .join("tavern-nsh")
            .to_string_lossy()
            .to_string();
    }
    let home = std::env::var("HOME")
        .or_else(|_| std::env::var("USERPROFILE"))
        .unwrap_or_else(|_| ".".to_string());
    if cfg!(target_os = "windows") {
        let base = std::env::var("APPDATA").unwrap_or_else(|_| home);
        return PathBuf::from(base)
            .join("tavern-nsh")
            .to_string_lossy()
            .to_string();
    }
    if cfg!(target_os = "macos") {
        return PathBuf::from(home)
            .join("Library")
            .join("Application Support")
            .join("tavern-nsh")
            .to_string_lossy()
            .to_string();
    }
    let base = std::env::var("XDG_DATA_HOME")
        .ok()
        .filter(|value| !value.trim().is_empty())
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from(home).join(".local").join("share"));
    base.join("tavern-nsh").to_string_lossy().to_string()
}

fn local_home_dir() -> Result<PathBuf, String> {
    std::env::var("HOME")
        .or_else(|_| std::env::var("USERPROFILE"))
        .map(PathBuf::from)
        .map_err(|_| "无法确定用户主目录".to_string())
}

fn expand_local_path(raw: &str) -> Result<PathBuf, String> {
    let cleaned = raw.trim().trim_matches('"').trim_matches('\'');
    if cleaned.is_empty() {
        return Err("请输入文件路径".to_string());
    }
    if cleaned == "~" {
        return local_home_dir();
    }
    if let Some(rest) = cleaned
        .strip_prefix("~/")
        .or_else(|| cleaned.strip_prefix("~\\"))
    {
        return Ok(local_home_dir()?.join(rest));
    }
    Ok(PathBuf::from(cleaned))
}

async fn build_kernel(root: PathBuf) -> Result<AppState, String> {
    let state = AppState::new(root);
    state.initialize().await?;
    Ok(state)
}

async fn current_kernel() -> Result<Arc<AppState>, String> {
    let slot = kernel_slot().lock().await;
    if let Some(kernel) = slot.clone() {
        return Ok(kernel);
    }
    if let Some(error) = last_open_error()
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner())
        .clone()
    {
        return Err(error);
    }
    Err("kernel is not open".to_owned())
}

#[derive(Deserialize, Default)]
struct ProviderProbeRequest {
    #[serde(default)]
    provider: String,
    #[serde(default)]
    api_format: String,
    #[serde(default)]
    base_url: String,
    #[serde(default)]
    api_key: String,
    #[serde(default)]
    custom_headers: Vec<CustomHeaderEntry>,
}

async fn build_config_view(state: &AppState, config: LlmConfig) -> Result<LlmConfigView, String> {
    state.build_config_view(config).await
}

async fn apply_provider_config_patch(
    state: &AppState,
    config: &mut LlmConfig,
    source: &serde_json::Map<String, Value>,
) -> Result<(), String> {
    config.provider = normalize_provider(&config.provider)
        .unwrap_or_else(|_| "custom".to_string());
    config.api_format = normalize_api_format(&config.api_format)
        .unwrap_or("openai_compat")
        .to_string();
    config.prompt_cache_ttl = normalize_cache_ttl(&config.prompt_cache_ttl)
        .unwrap_or("5m")
        .to_string();
    if let Some(value) = source.get("provider") {
        let raw = value
            .as_str()
            .ok_or_else(|| "provider 需要是字符串".to_string())?;
        config.provider = normalize_provider(raw)?;
    }
    let provider = normalize_provider(&config.provider)?;
    config.provider = provider.clone();
    if let Some(value) = source.get("api_format") {
        let raw = value
            .as_str()
            .ok_or_else(|| "api_format 需要是字符串".to_string())?;
        config.api_format = normalize_api_format(raw)?.to_string();
    }
    if provider == "custom" {
        let raw = match source.get("base_url") {
            Some(value) => value
                .as_str()
                .ok_or_else(|| "base_url 需要是字符串".to_string())?
                .trim()
                .to_string(),
            None => config.base_url.trim().to_string(),
        };
        if raw.is_empty() {
            return Err("Base URL 不能为空".to_string());
        }
        provider::validate_endpoint_url(&raw)?;
        config.base_url = raw;
    } else {
        config.base_url = default_provider_base_url(&provider);
        config.api_format = provider_api_format(&provider, &config.api_format)?.to_string();
    }
    if let Some(value) = source.get("model") {
        let model = value
            .as_str()
            .ok_or_else(|| "model 需要是字符串".to_string())?
            .trim();
        if model.is_empty() {
            return Err("模型名称不能为空".to_string());
        }
        config.model = model.to_string();
    } else if config.model.trim().is_empty() {
        return Err("模型名称不能为空".to_string());
    }
    if let Some(value) = source.get("api_key") {
        let api_key = value
            .as_str()
            .ok_or_else(|| "api_key 需要是字符串".to_string())?
            .trim();
        if !api_key.is_empty() {
            state
                .write_secret(&provider_secret_key(&provider), api_key)
                .await?;
        }
    }
    if let Some(value) = source.get("user_name") {
        let user_name = value
            .as_str()
            .ok_or_else(|| "user_name 需要是字符串".to_string())?
            .trim();
        config.user_name = if user_name.is_empty() {
            "User".to_string()
        } else {
            user_name.to_string()
        };
    }
    if let Some(value) = source.get("top_k") {
        config.top_k = parse_optional_u32(value, "top_k", 0, 500)?;
    }
    if let Some(value) = source.get("reasoning_effort") {
        config.reasoning_effort = parse_optional_reasoning_effort(value)?;
    }
    if let Some(value) = source.get("include_reasoning") {
        config.include_reasoning = parse_optional_bool(value, "include_reasoning")?;
    }
    if let Some(value) = source.get("custom_headers") {
        config.custom_headers = parse_custom_headers(value)?;
    }
    if let Some(value) = source.get("extra_body") {
        config.extra_body = parse_extra_body(value)?;
    }
    if let Some(value) = source.get("prompt_cache_ttl") {
        let ttl = value
            .as_str()
            .ok_or_else(|| "prompt_cache_ttl 需要是字符串".to_string())?;
        config.prompt_cache_ttl = normalize_cache_ttl(ttl)?.to_string();
    }
    Ok(())
}

fn apply_options_patch(
    config: &mut LlmConfig,
    source: &serde_json::Map<String, Value>,
) -> Result<(), String> {
    if let Some(value) = source.get("user_name") {
        let user_name = value
            .as_str()
            .ok_or_else(|| "user_name 需要是字符串".to_string())?
            .trim();
        config.user_name = if user_name.is_empty() {
            "User".to_string()
        } else {
            user_name.to_string()
        };
    }
    if let Some(value) = source.get("persona") {
        config.persona = value
            .as_str()
            .ok_or_else(|| "persona 需要是字符串".to_string())?
            .trim()
            .to_string();
    }
    if let Some(value) = source.get("temperature") {
        config.temperature = parse_optional_number(value, "temperature", 0.0, 2.0)?;
    }
    if let Some(value) = source.get("max_tokens") {
        config.max_tokens = parse_optional_max_tokens(value)?;
    }
    if let Some(value) = source.get("top_p") {
        config.top_p = parse_optional_number(value, "top_p", 0.0, 1.0)?;
    }
    if let Some(value) = source.get("frequency_penalty") {
        config.frequency_penalty =
            parse_optional_number(value, "frequency_penalty", -2.0, 2.0)?;
    }
    if let Some(value) = source.get("presence_penalty") {
        config.presence_penalty =
            parse_optional_number(value, "presence_penalty", -2.0, 2.0)?;
    }
    if let Some(value) = source.get("top_k") {
        config.top_k = parse_optional_u32(value, "top_k", 0, 500)?;
    }
    if let Some(value) = source.get("reasoning_effort") {
        config.reasoning_effort = parse_optional_reasoning_effort(value)?;
    }
    if let Some(value) = source.get("include_reasoning") {
        config.include_reasoning = parse_optional_bool(value, "include_reasoning")?;
    }
    if let Some(value) = source.get("prompt_cache_ttl") {
        let ttl = value
            .as_str()
            .ok_or_else(|| "prompt_cache_ttl 需要是字符串".to_string())?;
        config.prompt_cache_ttl = normalize_cache_ttl(ttl)?.to_string();
    }
    if let Some(value) = source.get("active_world_books") {
        config.active_world_books = parse_world_book_list(value)?;
    }
    if let Some(value) = source
        .get("world_info")
        .or_else(|| source.get("world_info_settings"))
    {
        config.world_info.apply_patch(value)?;
    }
    if let Some(value) = source.get("context_window") {
        config.context_window = if value.is_null() {
            None
        } else {
            let parsed = value
                .as_u64()
                .or_else(|| {
                    value
                        .as_str()
                        .and_then(|text| text.trim().parse::<u64>().ok())
                })
                .ok_or_else(|| "context_window 需要是正整数".to_string())?;
            if !(256..=1_000_000).contains(&parsed) {
                return Err("context_window 超出范围".to_string());
            }
            Some(parsed as u32)
        };
    }
    Ok(())
}

async fn save_provider_config_impl(
    state: &AppState,
    config_json: &str,
) -> Result<LlmConfigView, String> {
    let patch: Value = serde_json::from_str(config_json).map_err(|error| error.to_string())?;
    let source = patch
        .as_object()
        .ok_or_else(|| "设置数据无效".to_string())?;
    let mut config = state.read_config().await;
    apply_provider_config_patch(state, &mut config, source).await?;
    state.write_config(&config).await?;
    build_config_view(state, config).await
}

async fn probe_provider_models(
    state: &AppState,
    request_json: &str,
) -> Result<Vec<String>, String> {
    let request: ProviderProbeRequest =
        serde_json::from_str(request_json).map_err(|error| format!("连接配置无效：{error}"))?;
    let provider = normalize_provider(&request.provider)?;
    let api_key = if !request.api_key.trim().is_empty() {
        request.api_key.trim().to_string()
    } else {
        state
            .read_secret(&provider_secret_key(&provider))
            .await?
            .unwrap_or_default()
    };
    let body = if provider == "custom" {
        let format = normalize_api_format(&request.api_format)?;
        let url = request.base_url.trim();
        if url.is_empty() {
            return Err("Base URL 不能为空".to_string());
        }
        provider::validate_endpoint_url(url)?;
        provider::fetch_models(
            "custom",
            format,
            url,
            &api_key,
            &request.custom_headers,
        )
        .await?
    } else {
        if api_key.trim().is_empty() {
            return Err(format!("{} 的 API Key 未配置", provider_label(&provider)));
        }
        provider::fetch_models(
            &provider,
            "",
            &provider_status_base_url(&provider),
            &api_key,
            &request.custom_headers,
        )
        .await?
    };
    Ok(provider::extract_model_ids(&body))
}

async fn assemble_raw_for_history(
    state: &AppState,
    config: &LlmConfig,
    character_dto: &CharacterDto,
    history: &[ChatMessageDto],
) -> PromptAssembly {
    let books = load_books(&state.root, &config.active_world_books).await;
    let user_name = config.effective_user_name();
    assemble_prompt(
        character_dto,
        &config.persona,
        &user_name,
        &config.model,
        history,
        &books,
        &config.world_info,
        active_prompt_preset(config),
    )
}

async fn assemble_for_history(
    state: &AppState,
    config: &LlmConfig,
    character_dto: &CharacterDto,
    history: &[ChatMessageDto],
) -> PromptAssembly {
    let mut assembly = assemble_raw_for_history(state, config, character_dto, history).await;
    assembly.trim_to_budget(prompt_budget(config));
    assembly
}

async fn send_message_impl(
    state: &AppState,
    character: String,
    file: String,
    text: String,
    attachments: Option<Value>,
) -> Result<String, String> {
    let text = text.trim();
    let has_attachments = attachments
        .as_ref()
        .and_then(Value::as_array)
        .is_some_and(|items| !items.is_empty());
    if text.is_empty() && !has_attachments {
        return Err("消息不能为空".to_string());
    }
    let normalized_attachments = match attachments {
        Some(value) => normalize_message_attachments(&value)?,
        None => json!([]),
    };
    let mut text = regex_scripts::apply_for_target(&state.root, text, "user").await;
    text = text.trim().to_string();
    if text.is_empty() && !has_attachments {
        return Err("消息不能为空".to_string());
    }
    let config = state.read_config().await;
    if config.base_url.trim().is_empty() || config.model.trim().is_empty() {
        return Err("请先在设置中配置模型接口".to_string());
    }
    let character_dto = state.get_character(&character).await?;
    let chat = if has_attachments {
        chat_store::add_message_with_attachments(
            state,
            &character,
            &file,
            true,
            &text,
            None,
            &normalized_attachments,
        )
        .await?
    } else {
        chat_store::add_message(state, &character, &file, true, &text, None).await?
    };
    let history = chat_store::messages_from_chat_value(&chat);
    start_generation(
        Arc::new(state.clone()),
        character,
        file,
        character_dto,
        history,
        config,
        GenerationTarget::Append { is_user: false },
        None,
        None,
    )
    .await
}

async fn mutate_message<F>(
    state: &AppState,
    character: &str,
    file: &str,
    index: u32,
    mutate: F,
) -> Result<String, String>
where
    F: FnOnce(&mut Value) -> Result<(), String>,
{
    let path = chat_file_path(&state.root, character, file)?;
    let mut lines = read_chat_lines(&path).await?;
    let line_index = index as usize + 1;
    if line_index >= lines.len() {
        return Err("消息不存在".to_string());
    }
    let mut message: Value =
        serde_json::from_str(&lines[line_index]).map_err(|error| error.to_string())?;
    mutate(&mut message)?;
    lines[line_index] = serde_json::to_string(&message).map_err(|error| error.to_string())?;
    write_chat_lines(&path, &lines).await?;
    chat_store::read_chat(state, character, file).await
}

async fn translate_message_impl(
    state: &AppState,
    character: &str,
    file: &str,
    index: u32,
    target_language: &str,
) -> Result<String, String> {
    let config = state.read_config().await;
    if config.base_url.trim().is_empty() || config.model.trim().is_empty() {
        return Err("请先在设置中配置模型接口".to_string());
    }
    let target = target_language.trim();
    if target.is_empty() {
        return Err("翻译目标语言不能为空".to_string());
    }
    let chat = chat_store::read_chat_value(state, character, file).await?;
    let message = chat
        .get("messages")
        .and_then(Value::as_array)
        .and_then(|messages| messages.get(index as usize))
        .ok_or_else(|| "消息不存在".to_string())?;
    let source = message
        .get("mes")
        .and_then(Value::as_str)
        .unwrap_or("")
        .trim();
    if source.is_empty() {
        return Err("消息没有可翻译的文本".to_string());
    }
    let api_key = state
        .read_secret(&provider_secret_key(&config.provider))
        .await?
        .unwrap_or_default();
    let messages = vec![
        json!({
            "role": "system",
            "content": format!(
                "You are a translation engine. Translate the user's message into {target}. Preserve names, formatting, tone and meaning. Output only the translation."
            )
        }),
        json!({ "role": "user", "content": source }),
    ];
    let session_id = chat_store::chat_session_id(state, character, file)
        .await
        .ok();
    let translated = provider::complete_text(
        &config,
        &api_key,
        &messages,
        session_id.as_deref(),
    )
    .await?;
    let created_at = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|duration| duration.as_millis() as u64)
        .unwrap_or(0);
    let translation = json!({
        "text": translated,
        "target_language": target,
        "model": config.model.trim(),
        "created_at": created_at,
    });
    mutate_message(state, character, file, index, |message| {
        set_message_translation_in_message(message, &translation)
    })
    .await
}

async fn commit_generated_reply(
    state: &Arc<AppState>,
    character: &str,
    file: &str,
    target: &GenerationTarget,
    text: &str,
    generation_action: Option<&str>,
) -> Result<String, String> {
    let script_target = match target {
        GenerationTarget::Append { is_user: true } | GenerationTarget::Draft => "user",
        _ => "ai",
    };
    let text = regex_scripts::apply_for_target(&state.root, text, script_target).await;
    let text = text.as_str();
    match target {
        GenerationTarget::Draft => {
            let chat = chat_store::read_chat_value(state, character, file).await?;
            serde_json::to_string(&chat).map_err(|error| error.to_string())
        }
        GenerationTarget::Append { is_user } => {
            let chat = chat_store::add_message(
                state,
                character,
                file,
                *is_user,
                text,
                generation_action,
            )
            .await?;
            serde_json::to_string(&chat).map_err(|error| error.to_string())
        }
        GenerationTarget::Swipe { message_index } => {
            let path = chat_file_path(&state.root, character, file)?;
            let mut lines = read_chat_lines(&path).await?;
            let line_index = message_index + 1;
            if line_index >= lines.len() {
                return Err("消息不存在".to_string());
            }
            let mut message: Value =
                serde_json::from_str(&lines[line_index]).map_err(|error| error.to_string())?;
            insert_swipe_into_message(&mut message, text)?;
            lines[line_index] =
                serde_json::to_string(&message).map_err(|error| error.to_string())?;
            write_chat_lines(&path, &lines).await?;
            let chat = chat_store::read_chat_value(state, character, file).await?;
            serde_json::to_string(&chat).map_err(|error| error.to_string())
        }
        GenerationTarget::Continue { message_index } => {
            let path = chat_file_path(&state.root, character, file)?;
            let mut lines = read_chat_lines(&path).await?;
            let line_index = message_index + 1;
            if line_index >= lines.len() {
                return Err("消息不存在".to_string());
            }
            let mut message: Value =
                serde_json::from_str(&lines[line_index]).map_err(|error| error.to_string())?;
            append_to_message_content(&mut message, text)?;
            chat_store::set_generation_action(&mut message, generation_action);
            lines[line_index] =
                serde_json::to_string(&message).map_err(|error| error.to_string())?;
            write_chat_lines(&path, &lines).await?;
            let chat = chat_store::read_chat_value(state, character, file).await?;
            serde_json::to_string(&chat).map_err(|error| error.to_string())
        }
    }
}

async fn start_generation(
    state: Arc<AppState>,
    character: String,
    file: String,
    character_dto: CharacterDto,
    history: Vec<ChatMessageDto>,
    config: LlmConfig,
    target: GenerationTarget,
    tail_instruction: Option<String>,
    generation_action: Option<String>,
) -> Result<String, String> {
    let assembly = assemble_for_history(&state, &config, &character_dto, &history).await;
    let api_key = state
        .read_secret(&provider_secret_key(&config.provider))
        .await?
        .unwrap_or_default();
    let mut wire_messages = assembly.messages;
    if let Some(instruction) = tail_instruction
        && !instruction.trim().is_empty()
    {
        // Request-only tail instruction; never persisted or inserted into the
        // stable prefix, so cached prefixes remain untouched.
        wire_messages.push(json!({ "role": "system", "content": instruction }));
    }
    let session_id = chat_store::chat_session_id(&state, &character, &file).await?;
    let _request = provider::build_wire_request_with_session(
        &config,
        &api_key,
        &wire_messages,
        Some(&session_id),
    )?;
    let stream_id = format!("nsh-{}", next_id());
    {
        let mut map = generation_map()
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        map.insert(
            stream_id.clone(),
            GenerationSnapshot {
                text: String::new(),
                status: "running".to_string(),
                error: None,
                chat: None,
            },
        );
    }
    let cancel = Arc::new(AtomicBool::new(false));
    generation_cancel_map()
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner())
        .insert(stream_id.clone(), cancel.clone());
    let driver_stream_id = stream_id.clone();
    let spawn_stream_id = stream_id.clone();
    tokio::spawn(async move {
        let messages = wire_messages;
        let outcome = provider::stream_completion(
            &config,
            &api_key,
            &messages,
            Some(&session_id),
            cancel.clone(),
            |delta| {
                update_generation(&driver_stream_id, |snapshot| {
                    snapshot.text.push_str(delta);
                });
            },
        )
        .await;
        generation_cancel_map()
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .remove(&spawn_stream_id);
        match outcome {
            Err(error) => finish_generation(&spawn_stream_id, "error", Some(error), None),
            Ok(outcome) if outcome.cancelled => {
                if outcome.text.trim().is_empty() {
                    finish_generation(
                        &spawn_stream_id,
                        "cancelled",
                        Some("已取消生成".to_string()),
                        None,
                    );
                } else {
                    match commit_generated_reply(
                        &state,
                        &character,
                        &file,
                        &target,
                        &outcome.text,
                        generation_action.as_deref(),
                    )
                    .await
                    {
                        Ok(chat) => finish_generation(
                            &spawn_stream_id,
                            "cancelled",
                            Some("已取消生成，已保留部分回复".to_string()),
                            Some(chat),
                        ),
                        Err(error) => finish_generation(
                            &spawn_stream_id,
                            "error",
                            Some(format!("保存部分回复失败：{error}")),
                            None,
                        ),
                    }
                }
            }
            Ok(outcome) if outcome.text.trim().is_empty() => finish_generation(
                &spawn_stream_id,
                "error",
                Some("模型没有返回内容".to_string()),
                None,
            ),
            Ok(outcome) => {
                match commit_generated_reply(
                        &state,
                        &character,
                        &file,
                        &target,
                        &outcome.text,
                        generation_action.as_deref(),
                    )
                    .await
                {
                    Ok(chat) => finish_generation(&spawn_stream_id, "done", None, Some(chat)),
                    Err(error) => finish_generation(
                        &spawn_stream_id,
                        "error",
                        Some(format!("保存回复失败：{error}")),
                        None,
                    ),
                }
            }
        }
    });
    Ok(stream_id)
}

fn update_generation(stream_id: &str, update: impl FnOnce(&mut GenerationSnapshot)) {
    let mut map = generation_map()
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner());
    if let Some(state) = map.get_mut(stream_id) {
        update(state);
    }
}

fn finish_generation(stream_id: &str, status: &str, error: Option<String>, chat: Option<String>) {
    update_generation(stream_id, |state| {
        state.status = status.to_string();
        state.error = error;
        state.chat = chat;
    });
}

#[native_module("tavern-nsh-native")]
fn native(registry: &mut Registry) {
    registry.module::<Tavern>();
}

#[module]
pub struct Tavern;

#[module]
impl Tavern {
    pub fn data_root() -> String {
        default_data_root()
    }

    pub async fn open_test_data() -> Result<String, String> {
        use std::sync::atomic::{AtomicUsize, Ordering};
        static SEQ: AtomicUsize = AtomicUsize::new(0);
        let stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(0);
        let seq = SEQ.fetch_add(1, Ordering::Relaxed);
        let source = std::env::current_dir()
            .map_err(|e| e.to_string())?
            .join("demo-data");
        let target = std::env::temp_dir().join(format!(
            "tavern-nsh-test-{}-{stamp}-{seq}",
            std::process::id()
        ));
        fn copy_dir(from: &std::path::Path, to: &std::path::Path) -> Result<(), String> {
            std::fs::create_dir_all(to).map_err(|e| e.to_string())?;
            for entry in std::fs::read_dir(from).map_err(|e| e.to_string())? {
                let entry = entry.map_err(|e| e.to_string())?;
                let next = entry.path();
                let dest = to.join(entry.file_name());
                if next.is_dir() {
                    copy_dir(&next, &dest)?;
                } else {
                    std::fs::copy(&next, &dest).map_err(|e| e.to_string())?;
                }
            }
            Ok(())
        }
        copy_dir(&source, &target)?;
        let root = target.to_string_lossy().to_string();
        let error_root = root.clone();
        let mut slot = kernel_slot().lock().await;
        let result = build_kernel(target).await.map_err(|error| {
            format!("无法打开测试数据目录 {}：{error}", error_root)
        });
        record_open_result(&mut slot, result)?;
        Ok(root)
    }

    pub async fn open(data_root: String) -> Result<(), String> {
        let root = PathBuf::from(data_root);
        let display = root.display().to_string();
        let mut slot = kernel_slot().lock().await;
        let result = build_kernel(root)
            .await
            .map_err(|error| format!("无法打开数据目录 {display}：{error}"));
        record_open_result(&mut slot, result)
    }

    pub async fn is_open() -> bool {
        kernel_slot().lock().await.is_some()
    }

    pub async fn list_characters() -> Result<String, String> {
        let kernel = current_kernel().await?;
        let list = kernel.list_characters().await?;
        serde_json::to_string(&list).map_err(|error| error.to_string())
    }

    pub async fn get_character(name: String) -> Result<String, String> {
        let kernel = current_kernel().await?;
        serde_json::to_string(&kernel.get_character(&name).await?)
            .map_err(|error| error.to_string())
    }

    pub async fn character_avatar(name: String) -> Result<String, String> {
        let kernel = current_kernel().await?;
        kernel.character_avatar_data(&name).await
    }

    pub async fn import_character(name: String, bytes: Vec<u8>) -> Result<String, String> {
        let kernel = current_kernel().await?;
        let result = kernel.import_character(&name, &bytes).await?;
        serde_json::to_string(&result).map_err(|error| error.to_string())
    }

    pub async fn read_local_file(path: String) -> Result<Vec<u8>, String> {
        let display = path.trim().trim_matches('"').trim_matches('\'');
        let expanded = expand_local_path(&path)?;
        let metadata = tokio::fs::metadata(&expanded)
            .await
            .map_err(|error| format!("无法读取文件 {display}：{error}"))?;
        if metadata.is_dir() {
            return Err(format!("{display} 是目录，请选择文件"));
        }
        if metadata.len() > 512 * 1024 * 1024 {
            return Err("文件太大（超过 512 MiB）".to_string());
        }
        tokio::fs::read(&expanded)
            .await
            .map_err(|error| format!("无法读取文件 {display}：{error}"))
    }

    pub async fn fetch_remote_file(url: String) -> Result<String, String> {
        let file = remote::fetch_remote_file(&url).await?;
        use base64::{Engine as _, engine::general_purpose::STANDARD as BASE64};
        let payload = json!({
            "name": file.name,
            "url": file.final_url,
            "content_type": file.content_type,
            "size": file.bytes.len(),
            "base64": BASE64.encode(&file.bytes),
        });
        serde_json::to_string(&payload).map_err(|error| error.to_string())
    }

    pub async fn local_path_info(path: String) -> Result<String, String> {
        let display = path.trim().trim_matches('"').trim_matches('\'');
        let target = expand_local_path(&path)?;
        let metadata = tokio::fs::metadata(&target)
            .await
            .map_err(|error| format!("无法读取路径 {display}：{error}"))?;
        let resolved = tokio::fs::canonicalize(&target).await.unwrap_or(target);
        serde_json::to_string(&json!({
            "path": resolved.to_string_lossy(),
            "is_dir": metadata.is_dir(),
        }))
        .map_err(|error| error.to_string())
    }

    pub async fn list_local_directory(path: String) -> Result<String, String> {
        let display = path.trim().trim_matches('"').trim_matches('\'');
        let target = if display.is_empty() {
            local_home_dir()?
        } else {
            expand_local_path(&path)?
        };
        let directory = tokio::fs::canonicalize(&target)
            .await
            .map_err(|error| format!("无法打开目录 {display}：{error}"))?;
        let metadata = tokio::fs::metadata(&directory)
            .await
            .map_err(|error| format!("无法打开目录 {display}：{error}"))?;
        if !metadata.is_dir() {
            return Err(format!("{display} 不是目录"));
        }
        let mut read_dir = tokio::fs::read_dir(&directory)
            .await
            .map_err(|error| format!("无法打开目录 {display}：{error}"))?;
        let mut rows: Vec<(bool, String, String, u64)> = Vec::new();
        let mut truncated = false;
        while let Some(entry) = read_dir
            .next_entry()
            .await
            .map_err(|error| format!("无法读取目录 {display}：{error}"))?
        {
            let name = entry.file_name().to_string_lossy().to_string();
            if name.starts_with('.') {
                continue;
            }
            let entry_path = entry.path();
            let file_type = entry.file_type().await.map_err(|error| error.to_string())?;
            let is_dir = if file_type.is_symlink() {
                tokio::fs::metadata(&entry_path)
                    .await
                    .map(|meta| meta.is_dir())
                    .unwrap_or(false)
            } else {
                file_type.is_dir()
            };
            let size = if is_dir {
                0
            } else {
                entry.metadata().await.map(|meta| meta.len()).unwrap_or(0)
            };
            rows.push((
                is_dir,
                name,
                entry_path.to_string_lossy().to_string(),
                size,
            ));
            if rows.len() >= 2000 {
                truncated = true;
                break;
            }
        }
        rows.sort_by(|left, right| {
            right
                .0
                .cmp(&left.0)
                .then_with(|| left.1.to_lowercase().cmp(&right.1.to_lowercase()))
        });
        let entries: Vec<Value> = rows
            .into_iter()
            .map(|(is_dir, name, entry_path, size)| {
                json!({
                    "name": name,
                    "path": entry_path,
                    "is_dir": is_dir,
                    "size": size,
                })
            })
            .collect();
        let parent = directory
            .parent()
            .map(|path| path.to_string_lossy().to_string())
            .unwrap_or_default();
        let home = local_home_dir()?.to_string_lossy().to_string();
        serde_json::to_string(&json!({
            "path": directory.to_string_lossy(),
            "parent": parent,
            "home": home,
            "entries": entries,
            "truncated": truncated,
        }))
        .map_err(|error| error.to_string())
    }

    pub async fn character_chats(name: String) -> Result<String, String> {
        let kernel = current_kernel().await?;
        chat_store::character_chats_json(&kernel, &name).await
    }

    pub async fn search_chats(character: String, query: String) -> Result<String, String> {
        let kernel = current_kernel().await?;
        chat_store::search_chats(&kernel, &character, &query).await
    }

    pub async fn create_chat(
        character: String,
        user: String,
        first_message: String,
    ) -> Result<String, String> {
        let kernel = current_kernel().await?;
        chat_store::create_chat(&kernel, &character, &user, &first_message).await
    }

    pub async fn read_chat(character: String, file: String) -> Result<String, String> {
        let kernel = current_kernel().await?;
        chat_store::read_chat(&kernel, &character, &file).await
    }

    pub async fn get_config() -> Result<String, String> {
        let kernel = current_kernel().await?;
        let config = kernel.read_config().await;
        let view = build_config_view(&kernel, config).await?;
        serde_json::to_string(&view).map_err(|error| error.to_string())
    }

    /// Bundled provider catalog from models.dev (providers, endpoints, protocols and model ids).
    pub async fn provider_catalog() -> Result<String, String> {
        catalog::provider_catalog_json()
    }

    pub async fn save_config(
        base_url: String,
        model: String,
        api_key: String,
        user_name: String,
    ) -> Result<(), String> {
        let kernel = current_kernel().await?;
        let base_url = base_url.trim().to_string();
        let model = model.trim().to_string();
        let user_name = user_name.trim().to_string();
        if base_url.is_empty() {
            return Err("Base URL 不能为空".to_string());
        }
        provider::validate_endpoint_url(&base_url)?;
        if model.is_empty() {
            return Err("模型名称不能为空".to_string());
        }
        let api_key = api_key.trim();
        if !api_key.is_empty() {
            kernel.write_secret("custom", api_key).await?;
        }
        let mut config = kernel.read_config().await;
        config.provider = "custom".to_string();
        config.api_format = "openai_compat".to_string();
        config.base_url = base_url;
        config.model = model;
        config.user_name = if user_name.is_empty() {
            "User".to_string()
        } else {
            user_name
        };
        kernel.write_config(&config).await
    }

    pub async fn save_provider_config(config_json: String) -> Result<String, String> {
        let kernel = current_kernel().await?;
        let view = save_provider_config_impl(&kernel, &config_json).await?;
        serde_json::to_string(&view).map_err(|error| error.to_string())
    }

    pub async fn save_model_settings(patch_json: String) -> Result<String, String> {
        let kernel = current_kernel().await?;
        let patch: Value = serde_json::from_str(&patch_json).map_err(|error| error.to_string())?;
        let source = patch
            .as_object()
            .ok_or_else(|| "设置数据无效".to_string())?;
        let mut config = kernel.read_config().await;
        apply_provider_config_patch(&kernel, &mut config, source).await?;
        apply_options_patch(&mut config, source)?;
        kernel.write_config(&config).await?;
        let view = build_config_view(&kernel, config).await?;
        serde_json::to_string(&view).map_err(|error| error.to_string())
    }

    pub async fn list_provider_models(config_json: String) -> Result<String, String> {
        let kernel = current_kernel().await?;
        let models = probe_provider_models(&kernel, &config_json).await?;
        serde_json::to_string(&json!({
            "models": models,
            "count": models.len()
        }))
        .map_err(|error| error.to_string())
    }

    pub async fn test_provider_connection(config_json: String) -> Result<String, String> {
        let kernel = current_kernel().await?;
        let models = probe_provider_models(&kernel, &config_json).await?;
        serde_json::to_string(&json!({
            "ok": true,
            "models": models,
            "count": models.len()
        }))
        .map_err(|error| error.to_string())
    }

    pub async fn save_options(patch_json: String) -> Result<String, String> {
        let kernel = current_kernel().await?;
        let patch: Value = serde_json::from_str(&patch_json).map_err(|error| error.to_string())?;
        let source = patch
            .as_object()
            .ok_or_else(|| "设置数据无效".to_string())?;
        let mut config = kernel.read_config().await;
        apply_options_patch(&mut config, source)?;
        kernel.write_config(&config).await?;
        let view = build_config_view(&kernel, config).await?;
        serde_json::to_string(&view).map_err(|error| error.to_string())
    }

    pub async fn get_world_info_settings() -> Result<String, String> {
        let kernel = current_kernel().await?;
        let config = kernel.read_config().await;
        serde_json::to_string(&config.world_info).map_err(|error| error.to_string())
    }

    pub async fn save_world_info_settings(patch_json: String) -> Result<String, String> {
        let kernel = current_kernel().await?;
        let patch: Value = serde_json::from_str(&patch_json).map_err(|error| error.to_string())?;
        let mut config = kernel.read_config().await;
        if let Some(inner) = patch
            .as_object()
            .and_then(|source| source.get("world_info"))
        {
            config.world_info.apply_patch(inner)?;
        } else {
            config.world_info.apply_patch(&patch)?;
        }
        kernel.write_config(&config).await?;
        serde_json::to_string(&config.world_info).map_err(|error| error.to_string())
    }

    pub async fn prompt_defaults() -> Result<String, String> {
        serde_json::to_string(&prompt::prompt_defaults()).map_err(|error| error.to_string())
    }

    pub async fn import_prompt_preset(
        text: String,
        fallback_name: String,
    ) -> Result<String, String> {
        let preset = prompt_import::import_prompt_preset_json(&text, &fallback_name)?;
        serde_json::to_string(&preset).map_err(|error| error.to_string())
    }

    pub async fn list_prompt_presets() -> Result<String, String> {
        let kernel = current_kernel().await?;
        let config = kernel.read_config().await;
        prompt_preset_library_json(&config)
    }

    pub async fn save_prompt_preset(preset_json: String) -> Result<String, String> {
        let kernel = current_kernel().await?;
        let value: Value = serde_json::from_str(&preset_json).map_err(|error| error.to_string())?;
        let mut config = kernel.read_config().await;
        if value.is_null() {
            config.active_prompt_preset_id = None;
            kernel.write_config(&config).await?;
            return Ok("null".to_string());
        }
        let requested_id = value
            .get("id")
            .and_then(Value::as_str)
            .unwrap_or("")
            .to_string();
        let includes_regex_scripts = value.as_object().is_some_and(|object| {
            object.contains_key("regex_scripts") || object.contains_key("regexScripts")
        });
        let mut preset: PromptPreset =
            serde_json::from_value(value).map_err(|error| error.to_string())?;
        if !includes_regex_scripts && !requested_id.trim().is_empty()
            && let Some(existing) = config
                .prompt_presets
                .iter()
                .find(|record| record.id == requested_id.trim())
        {
            preset.regex_scripts = existing.preset.regex_scripts.clone();
        }
        let record = upsert_prompt_preset(&mut config, preset, &requested_id);
        kernel.write_config(&config).await?;
        serde_json::to_string(&record).map_err(|error| error.to_string())
    }

    pub async fn set_active_prompt_preset(preset_id: String) -> Result<String, String> {
        let kernel = current_kernel().await?;
        let mut config = kernel.read_config().await;
        let record = activate_prompt_preset_in_config(&mut config, &preset_id)?;
        kernel.write_config(&config).await?;
        match record {
            Some(record) => serde_json::to_string(&record).map_err(|error| error.to_string()),
            None => Ok("null".to_string()),
        }
    }

    pub async fn delete_prompt_preset(preset_id: String) -> Result<String, String> {
        let kernel = current_kernel().await?;
        let mut config = kernel.read_config().await;
        delete_prompt_preset_from_config(&mut config, &preset_id)?;
        kernel.write_config(&config).await?;
        prompt_preset_library_json(&config)
    }

    pub async fn send_message(
        character: String,
        file: String,
        text: String,
    ) -> Result<String, String> {
        let kernel = current_kernel().await?;
        send_message_impl(&kernel, character, file, text, None).await
    }

    pub async fn send_message_with_attachments(
        character: String,
        file: String,
        text: String,
        attachments_json: String,
    ) -> Result<String, String> {
        let kernel = current_kernel().await?;
        let attachments: Value = serde_json::from_str(&attachments_json)
            .map_err(|error| format!("附件数据无效：{error}"))?;
        send_message_impl(&kernel, character, file, text, Some(attachments)).await
    }

    pub async fn regenerate_reply(character: String, file: String) -> Result<String, String> {
        let kernel = current_kernel().await?;
        let config = kernel.read_config().await;
        if config.base_url.trim().is_empty() || config.model.trim().is_empty() {
            return Err("请先在设置中配置模型接口".to_string());
        }
        let character_dto = kernel.get_character(&character).await?;
        let chat = chat_store::read_chat_value(&kernel, &character, &file).await?;
        let messages = chat_store::messages_from_chat_value(&chat);
        if messages.is_empty() {
            return Err("没有可重新生成的消息".to_string());
        }
        let last_is_assistant = !messages.last().expect("checked nonempty").is_user;
        let (history, target) = if last_is_assistant {
            let last_index = messages.len() - 1;
            (
                messages[..last_index].to_vec(),
                GenerationTarget::Swipe {
                    message_index: last_index,
                },
            )
        } else {
            (messages, GenerationTarget::Append { is_user: false })
        };
        start_generation(
            kernel,
            character,
            file,
            character_dto,
            history,
            config,
            target,
            None,
            None,
        )
        .await
    }

    pub async fn continue_reply(character: String, file: String) -> Result<String, String> {
        let kernel = current_kernel().await?;
        let config = kernel.read_config().await;
        if config.base_url.trim().is_empty() || config.model.trim().is_empty() {
            return Err("请先在设置中配置模型接口".to_string());
        }
        let character_dto = kernel.get_character(&character).await?;
        let chat = chat_store::read_chat_value(&kernel, &character, &file).await?;
        let messages = chat_store::messages_from_chat_value(&chat);
        let Some(index) = messages.iter().rposition(|m| m.is_prompt_visible()) else {
            return Err("没有可续写的消息".to_string());
        };
        let target = if messages[index].is_user {
            GenerationTarget::Append { is_user: false }
        } else {
            GenerationTarget::Continue { message_index: index }
        };
        let tail = Some(
            "Continue the last assistant message from the exact point where it stopped. Output only the continuation, without repeating earlier text.".to_string(),
        );
        start_generation(
            kernel,
            character,
            file,
            character_dto,
            messages,
            config,
            target,
            tail,
            Some("continue".to_string()),
        )
        .await
    }

    pub async fn impersonate_reply(character: String, file: String) -> Result<String, String> {
        let kernel = current_kernel().await?;
        let config = kernel.read_config().await;
        if config.base_url.trim().is_empty() || config.model.trim().is_empty() {
            return Err("请先在设置中配置模型接口".to_string());
        }
        let character_dto = kernel.get_character(&character).await?;
        let chat = chat_store::read_chat_value(&kernel, &character, &file).await?;
        let messages = chat_store::messages_from_chat_value(&chat);
        let user_name = config.effective_user_name();
        let tail = Some(format!(
            "Write the next message as the user \"{user_name}\" in first person. Output only the message text, with no name prefix or explanation."
        ));
        start_generation(
            kernel,
            character,
            file,
            character_dto,
            messages,
            config,
            GenerationTarget::Draft,
            tail,
            Some("impersonate".to_string()),
        )
        .await
    }

    pub async fn nudge_reply(character: String, file: String) -> Result<String, String> {
        let kernel = current_kernel().await?;
        let config = kernel.read_config().await;
        if config.base_url.trim().is_empty() || config.model.trim().is_empty() {
            return Err("请先在设置中配置模型接口".to_string());
        }
        let character_dto = kernel.get_character(&character).await?;
        let chat =
            chat_store::add_message(&kernel, &character, &file, true, "（旁白推进）", None).await?;
        let messages = chat_store::messages_from_chat_value(&chat);
        let user_name = config.effective_user_name();
        let tail = Some(format!(
            "As the narrator, briefly advance the scene and describe what happens next. Do not speak or act for the user \"{user_name}\"."
        ));
        start_generation(
            kernel,
            character,
            file,
            character_dto,
            messages,
            config,
            GenerationTarget::Append { is_user: false },
            tail,
            Some("nudge".to_string()),
        )
        .await
    }

    pub fn poll_generation(stream_id: String) -> Result<String, String> {
        let map = generation_map()
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        let snapshot = map
            .get(&stream_id)
            .ok_or_else(|| "generation not found".to_string())?;
        serde_json::to_string(snapshot).map_err(|error| error.to_string())
    }

    pub async fn cancel_generation(stream_id: String) -> Result<(), String> {
        let map = generation_cancel_map()
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        if let Some(flag) = map.get(&stream_id) {
            flag.store(true, Ordering::Relaxed);
        }
        Ok(())
    }

    pub async fn add_message_attachment(
        character: String,
        file: String,
        index: u32,
        attachment_json: String,
    ) -> Result<String, String> {
        let kernel = current_kernel().await?;
        let attachment: Value = serde_json::from_str(&attachment_json)
            .map_err(|error| format!("附件数据无效：{error}"))?;
        mutate_message(&kernel, &character, &file, index, |message| {
            add_message_attachment_to_message(message, &attachment)
        })
        .await
    }

    pub async fn set_message_attachments(
        character: String,
        file: String,
        index: u32,
        attachments_json: String,
    ) -> Result<String, String> {
        let kernel = current_kernel().await?;
        let attachments: Value = serde_json::from_str(&attachments_json)
            .map_err(|error| format!("附件数据无效：{error}"))?;
        mutate_message(&kernel, &character, &file, index, |message| {
            set_message_attachments_in_message(message, &attachments)
        })
        .await
    }

    pub async fn remove_message_attachment(
        character: String,
        file: String,
        index: u32,
        attachment_id: String,
    ) -> Result<String, String> {
        let kernel = current_kernel().await?;
        mutate_message(&kernel, &character, &file, index, |message| {
            remove_message_attachment_from_message(message, &attachment_id)
        })
        .await
    }

    pub async fn set_message_translation(
        character: String,
        file: String,
        index: u32,
        translation_json: String,
    ) -> Result<String, String> {
        let kernel = current_kernel().await?;
        let translation: Value = serde_json::from_str(&translation_json)
            .map_err(|error| format!("翻译数据无效：{error}"))?;
        mutate_message(&kernel, &character, &file, index, |message| {
            set_message_translation_in_message(message, &translation)
        })
        .await
    }

    pub async fn clear_message_translation(
        character: String,
        file: String,
        index: u32,
    ) -> Result<String, String> {
        let kernel = current_kernel().await?;
        mutate_message(&kernel, &character, &file, index, |message| {
            set_message_translation_in_message(message, &Value::Null)
        })
        .await
    }

    pub async fn translate_message(
        character: String,
        file: String,
        index: u32,
        target_language: String,
    ) -> Result<String, String> {
        let kernel = current_kernel().await?;
        translate_message_impl(&kernel, &character, &file, index, &target_language).await
    }

    pub async fn get_preferences() -> Result<String, String> {
        let kernel = current_kernel().await?;
        let prefs = preferences::load(&kernel.root).await;
        preferences::to_json(&prefs)
    }

    pub async fn save_preferences(patch_json: String) -> Result<String, String> {
        let kernel = current_kernel().await?;
        let patch: Value = serde_json::from_str(&patch_json)
            .map_err(|error| format!("偏好设置无效：{error}"))?;
        let mut prefs = preferences::load(&kernel.root).await;
        preferences::apply_patch(&mut prefs, &patch)?;
        preferences::save(&kernel.root, &prefs).await?;
        preferences::to_json(&prefs)
    }

    pub async fn get_media_settings() -> Result<String, String> {
        let kernel = current_kernel().await?;
        let settings = media::load(&kernel.root).await;
        media::settings_view_json(&kernel, &settings).await
    }

    pub async fn save_media_settings(patch_json: String) -> Result<String, String> {
        let kernel = current_kernel().await?;
        let patch: Value = serde_json::from_str(&patch_json)
            .map_err(|error| format!("媒体设置无效：{error}"))?;
        let mut settings = media::load(&kernel.root).await;
        media::apply_patch(&kernel, &mut settings, &patch).await?;
        media::save(&kernel.root, &settings).await?;
        media::settings_view_json(&kernel, &settings).await
    }

    pub async fn generate_image(prompt: String, size: String) -> Result<String, String> {
        let kernel = current_kernel().await?;
        media::generate_image(&kernel, &prompt, &size).await
    }

    pub async fn synthesize_speech(
        text: String,
        voice: String,
        format: String,
    ) -> Result<String, String> {
        let kernel = current_kernel().await?;
        media::synthesize_speech(&kernel, &text, &voice, &format).await
    }

    pub async fn transcribe_audio(
        name: String,
        bytes: Vec<u8>,
        language: String,
    ) -> Result<String, String> {
        let kernel = current_kernel().await?;
        media::transcribe_audio(&kernel, &name, &bytes, &language).await
    }

    pub async fn get_character_sprites(character: String) -> Result<String, String> {
        let kernel = current_kernel().await?;
        sprites::library_view_json(&kernel.root, &character).await
    }

    pub async fn import_character_sprite(
        character: String,
        emotion: String,
        file_name: String,
        bytes: Vec<u8>,
    ) -> Result<String, String> {
        let kernel = current_kernel().await?;
        sprites::import_sprite(&kernel.root, &character, &emotion, &file_name, &bytes).await
    }

    pub async fn remove_character_sprite(
        character: String,
        emotion: String,
    ) -> Result<String, String> {
        let kernel = current_kernel().await?;
        sprites::remove_sprite(&kernel.root, &character, &emotion).await
    }

    pub async fn list_extension_packages() -> Result<String, String> {
        let kernel = current_kernel().await?;
        extensions::list_packages(&kernel).await
    }

    pub async fn import_extension_package(manifest_json: String) -> Result<String, String> {
        let kernel = current_kernel().await?;
        extensions::import_package(&kernel, &manifest_json).await
    }

    pub async fn set_extension_package_enabled(
        id: String,
        enabled: bool,
    ) -> Result<String, String> {
        let kernel = current_kernel().await?;
        extensions::set_package_enabled(&kernel, &id, enabled).await
    }

    pub async fn remove_extension_package(id: String) -> Result<String, String> {
        let kernel = current_kernel().await?;
        extensions::remove_package(&kernel, &id).await
    }

    pub async fn delete_character(name: String) -> Result<(), String> {
        let kernel = current_kernel().await?;
        kernel.delete_character(&name).await
    }

    pub async fn delete_chat(character: String, file: String) -> Result<(), String> {
        let kernel = current_kernel().await?;
        chat_store::delete_chat(&kernel, &character, &file).await
    }

    pub async fn delete_chat_with_mode(
        character: String,
        file: String,
        mode: String,
    ) -> Result<(), String> {
        let kernel = current_kernel().await?;
        chat_store::delete_chat_with_mode(&kernel, &character, &file, &mode).await
    }

    pub async fn list_world_books() -> Result<String, String> {
        let kernel = current_kernel().await?;
        kernel.list_world_books().await
    }

    pub async fn read_world_book(name: String) -> Result<String, String> {
        let kernel = current_kernel().await?;
        kernel.read_world_book(&name).await
    }

    pub async fn import_world_book(name: String, bytes: Vec<u8>) -> Result<String, String> {
        let kernel = current_kernel().await?;
        let imported = kernel.import_world_book(&name, &bytes).await?;
        serde_json::to_string(&json!({ "name": imported })).map_err(|error| error.to_string())
    }

    pub async fn delete_world_book(name: String) -> Result<(), String> {
        let kernel = current_kernel().await?;
        kernel.delete_world_book(&name).await
    }

    pub async fn parse_world_entries(raw: String) -> Result<String, String> {
        let entries = world_info::parse_world_entry_items(&raw);
        serde_json::to_string(&entries).map_err(|error| error.to_string())
    }

    pub async fn preview_prompt(character: String, file: String) -> Result<String, String> {
        let kernel = current_kernel().await?;
        let config = kernel.read_config().await;
        let character_dto = kernel.get_character(&character).await?;
        let chat = chat_store::read_chat_value(&kernel, &character, &file).await?;
        let messages = chat_store::messages_from_chat_value(&chat);
        let assembly = assemble_for_history(&kernel, &config, &character_dto, &messages).await;
        serde_json::to_string(&assembly.messages).map_err(|error| error.to_string())
    }

    pub async fn preview_prompt_detail(character: String, file: String) -> Result<String, String> {
        let kernel = current_kernel().await?;
        let config = kernel.read_config().await;
        let character_dto = kernel.get_character(&character).await?;
        let chat = chat_store::read_chat_value(&kernel, &character, &file).await?;
        let messages = chat_store::messages_from_chat_value(&chat);
        let assembly = assemble_for_history(&kernel, &config, &character_dto, &messages).await;
        let window = effective_context_window(&config);
        let reserve = config.max_tokens.unwrap_or(0) as usize;
        serde_json::to_string(&assembly.detail_value(window, reserve))
            .map_err(|error| error.to_string())
    }

    pub async fn context_stats(character: String, file: String) -> Result<String, String> {
        let kernel = current_kernel().await?;
        let config = kernel.read_config().await;
        let character_dto = kernel.get_character(&character).await?;
        let chat = chat_store::read_chat_value(&kernel, &character, &file).await?;
        let messages = chat_store::messages_from_chat_value(&chat);
        let assembly = assemble_raw_for_history(&kernel, &config, &character_dto, &messages).await;
        let window = effective_context_window(&config);
        let reserve = config.max_tokens.unwrap_or(0) as usize;
        serde_json::to_string(&assembly.token_stats(window, reserve))
            .map_err(|error| error.to_string())
    }

    pub async fn scan_world_info(file_id: String, scan_text: String) -> Result<String, String> {
        let kernel = current_kernel().await?;
        let config = kernel.read_config().await;
        let books = load_books(&kernel.root, &[file_id]).await;
        let messages = [crate::world_info::ActivationMessage {
            name: &config.effective_user_name(),
            is_user: true,
            is_system: false,
            text: scan_text.as_str(),
        }];
        let context = crate::world_info::ActivationContext {
            messages: &messages,
            ..Default::default()
        };
        let activation = crate::world_info::activate(&books, &context, &config.world_info);
        serde_json::to_string(&activation).map_err(|error| error.to_string())
    }

    pub async fn scan_world_info_with_settings(
        file_id: String,
        scan_text: String,
        settings_json: String,
    ) -> Result<String, String> {
        let kernel = current_kernel().await?;
        let config = kernel.read_config().await;
        let mut settings = config.world_info.clone();
        if !settings_json.trim().is_empty() {
            let patch: Value =
                serde_json::from_str(&settings_json).map_err(|error| error.to_string())?;
            settings.apply_patch(&patch)?;
        }
        let books = load_books(&kernel.root, &[file_id]).await;
        let messages = [crate::world_info::ActivationMessage {
            name: &config.effective_user_name(),
            is_user: true,
            is_system: false,
            text: scan_text.as_str(),
        }];
        let context = crate::world_info::ActivationContext {
            messages: &messages,
            ..Default::default()
        };
        let activation = crate::world_info::activate(&books, &context, &settings);
        serde_json::to_string(&activation).map_err(|error| error.to_string())
    }

    pub async fn build_character_card(
        fields_json: String,
        base_json: String,
    ) -> Result<String, String> {
        let fields: Value =
            serde_json::from_str(&fields_json).map_err(|error| error.to_string())?;
        let base = if base_json.trim().is_empty() {
            None
        } else {
            Some(serde_json::from_str::<Value>(&base_json).map_err(|error| error.to_string())?)
        };
        let card = storage::card_from_fields(&fields, base.as_ref())?;
        serde_json::to_string(&card).map_err(|error| error.to_string())
    }

    pub async fn create_character(card_json: String) -> Result<String, String> {
        let kernel = current_kernel().await?;
        serde_json::to_string(&kernel.create_character(&card_json).await?)
            .map_err(|error| error.to_string())
    }

    pub async fn update_character(name: String, card_json: String) -> Result<String, String> {
        let kernel = current_kernel().await?;
        serde_json::to_string(&kernel.update_character(&name, &card_json).await?)
            .map_err(|error| error.to_string())
    }

    pub async fn rename_character(old_name: String, new_name: String) -> Result<String, String> {
        let kernel = current_kernel().await?;
        serde_json::to_string(&kernel.rename_character(&old_name, &new_name).await?)
            .map_err(|error| error.to_string())
    }

    pub async fn duplicate_character(name: String) -> Result<String, String> {
        let kernel = current_kernel().await?;
        serde_json::to_string(&kernel.duplicate_character(&name).await?)
            .map_err(|error| error.to_string())
    }

    pub async fn export_character_json(name: String) -> Result<String, String> {
        let kernel = current_kernel().await?;
        kernel.export_character_json(&name).await
    }

    pub async fn get_character_book(name: String) -> Result<String, String> {
        let kernel = current_kernel().await?;
        kernel.get_character_book(&name).await
    }

    pub async fn parse_character_book(
        book_json: String,
        character_name: String,
    ) -> Result<String, String> {
        let book: Value = serde_json::from_str(&book_json).map_err(|error| error.to_string())?;
        let draft = character_book::character_book_draft_from_value(&book, &character_name);
        serde_json::to_string(&draft).map_err(|error| error.to_string())
    }

    pub async fn serialize_character_book(draft_json: String) -> Result<String, String> {
        let draft: Value = serde_json::from_str(&draft_json).map_err(|error| error.to_string())?;
        let book = character_book::character_book_value_from_draft(&draft)?;
        serde_json::to_string(&book).map_err(|error| error.to_string())
    }

    pub async fn next_character_book_entry_id(entries_json: String) -> Result<String, String> {
        let entries: Value =
            serde_json::from_str(&entries_json).map_err(|error| error.to_string())?;
        Ok(character_book::next_character_book_entry_id(&entries))
    }

    pub async fn save_character_book(name: String, book_json: String) -> Result<String, String> {
        let kernel = current_kernel().await?;
        kernel.save_character_book(&name, &book_json).await
    }

    pub async fn export_character_png(name: String) -> Result<String, String> {
        let kernel = current_kernel().await?;
        kernel.export_character_png(&name).await
    }

    pub async fn save_character_png(name: String, file_name: String) -> Result<String, String> {
        let kernel = current_kernel().await?;
        kernel.save_character_png(&name, &file_name).await
    }

    pub async fn next_regex_script_id(scripts_json: String) -> Result<String, String> {
        let scripts: Vec<regex_scripts::RegexScript> =
            serde_json::from_str(&scripts_json).map_err(|error| error.to_string())?;
        Ok(regex_scripts::next_script_id(&scripts))
    }

    pub async fn list_regex_scripts() -> Result<String, String> {
        let kernel = current_kernel().await?;
        regex_scripts::list_scripts(&kernel.root).await
    }

    pub async fn save_regex_script(script_json: String) -> Result<String, String> {
        let kernel = current_kernel().await?;
        let value: Value = serde_json::from_str(&script_json).map_err(|error| error.to_string())?;
        regex_scripts::save_script(&kernel.root, value).await
    }

    pub async fn delete_regex_script(id: String) -> Result<String, String> {
        let kernel = current_kernel().await?;
        regex_scripts::delete_script(&kernel.root, &id).await
    }

    pub async fn preview_regex_script(script_json: String, text: String) -> Result<String, String> {
        let value: Value = serde_json::from_str(&script_json).map_err(|error| error.to_string())?;
        regex_scripts::preview_script(value, &text).await
    }

    /// Applies display-only (markdown/chat rendering) regex scripts without
    /// mutating the stored chat. `depth < 0` means no chat-depth filtering.
    pub fn apply_regex_display(
        scripts_json: String,
        text: String,
        placement: u32,
        depth: i64,
    ) -> Result<String, String> {
        let scripts: Vec<regex_scripts::RegexScript> =
            serde_json::from_str(&scripts_json).map_err(|error| error.to_string())?;
        let depth = if depth < 0 { None } else { Some(depth) };
        Ok(regex_scripts::apply_display_scripts(
            &scripts,
            &text,
            placement,
            depth,
        ))
    }

    pub async fn rename_chat(
        character: String,
        old_file: String,
        new_name: String,
    ) -> Result<String, String> {
        let kernel = current_kernel().await?;
        chat_store::rename_chat(&kernel, &character, &old_file, &new_name).await
    }

    pub async fn set_message_visibility(
        character: String,
        file: String,
        index: u32,
        visibility: String,
    ) -> Result<String, String> {
        let kernel = current_kernel().await?;
        let path = chat_file_path(&kernel.root, &character, &file)?;
        let mut lines = read_chat_lines(&path).await?;
        let line_index = index as usize + 1;
        if line_index >= lines.len() {
            return Err("消息不存在".to_string());
        }
        let mut message: Value =
            serde_json::from_str(&lines[line_index]).map_err(|error| error.to_string())?;
        set_message_visibility_in_message(&mut message, &visibility)?;
        lines[line_index] = serde_json::to_string(&message).map_err(|error| error.to_string())?;
        write_chat_lines(&path, &lines).await?;
        chat_store::read_chat(&kernel, &character, &file).await
    }

    pub async fn edit_message(
        character: String,
        file: String,
        index: u32,
        content: String,
    ) -> Result<String, String> {
        let kernel = current_kernel().await?;
        let path = chat_file_path(&kernel.root, &character, &file)?;
        let mut lines = read_chat_lines(&path).await?;
        let line_index = index as usize + 1;
        if line_index >= lines.len() {
            return Err("消息不存在".to_string());
        }
        let mut message: Value =
            serde_json::from_str(&lines[line_index]).map_err(|error| error.to_string())?;
        update_message_content(&mut message, &content)?;
        lines[line_index] = serde_json::to_string(&message).map_err(|error| error.to_string())?;
        write_chat_lines(&path, &lines).await?;
        chat_store::read_chat(&kernel, &character, &file).await
    }

    pub async fn delete_message(
        character: String,
        file: String,
        index: u32,
    ) -> Result<String, String> {
        let kernel = current_kernel().await?;
        let path = chat_file_path(&kernel.root, &character, &file)?;
        let mut lines = read_chat_lines(&path).await?;
        let line_index = index as usize + 1;
        if line_index >= lines.len() {
            return Err("消息不存在".to_string());
        }
        lines.remove(line_index);
        write_chat_lines(&path, &lines).await?;
        chat_store::read_chat(&kernel, &character, &file).await
    }

    pub async fn restore_message(
        character: String,
        file: String,
        index: u32,
        message_json: String,
    ) -> Result<String, String> {
        let kernel = current_kernel().await?;
        let path = chat_file_path(&kernel.root, &character, &file)?;
        let mut lines = read_chat_lines(&path).await?;
        insert_message_line(&mut lines, index as usize, &message_json)?;
        write_chat_lines(&path, &lines).await?;
        chat_store::read_chat(&kernel, &character, &file).await
    }

    pub async fn switch_swipe(
        character: String,
        file: String,
        index: u32,
        swipe_id: u32,
    ) -> Result<String, String> {
        let kernel = current_kernel().await?;
        let path = chat_file_path(&kernel.root, &character, &file)?;
        let mut lines = read_chat_lines(&path).await?;
        let line_index = index as usize + 1;
        if line_index >= lines.len() {
            return Err("消息不存在".to_string());
        }
        let mut message: Value =
            serde_json::from_str(&lines[line_index]).map_err(|error| error.to_string())?;
        switch_swipe_in_message(&mut message, swipe_id as usize)?;
        lines[line_index] = serde_json::to_string(&message).map_err(|error| error.to_string())?;
        write_chat_lines(&path, &lines).await?;
        chat_store::read_chat(&kernel, &character, &file).await
    }

    pub async fn delete_swipe(
        character: String,
        file: String,
        index: u32,
        swipe_id: u32,
    ) -> Result<String, String> {
        let kernel = current_kernel().await?;
        let path = chat_file_path(&kernel.root, &character, &file)?;
        let mut lines = read_chat_lines(&path).await?;
        let line_index = index as usize + 1;
        if line_index >= lines.len() {
            return Err("消息不存在".to_string());
        }
        let mut message: Value =
            serde_json::from_str(&lines[line_index]).map_err(|error| error.to_string())?;
        delete_swipe_from_message(&mut message, swipe_id as usize)?;
        lines[line_index] = serde_json::to_string(&message).map_err(|error| error.to_string())?;
        write_chat_lines(&path, &lines).await?;
        chat_store::read_chat(&kernel, &character, &file).await
    }

    pub async fn duplicate_chat(
        character: String,
        file: String,
        new_name: String,
    ) -> Result<String, String> {
        let kernel = current_kernel().await?;
        chat_store::duplicate_chat(&kernel, &character, &file, &new_name).await
    }

    pub async fn branch_chat(
        character: String,
        file: String,
        index: u32,
        new_name: String,
    ) -> Result<String, String> {
        let kernel = current_kernel().await?;
        chat_store::branch_chat(&kernel, &character, &file, index, &new_name).await
    }

    pub async fn export_chat(character: String, file: String) -> Result<String, String> {
        let kernel = current_kernel().await?;
        chat_store::export_chat(&kernel, &character, &file).await
    }

    pub async fn export_chat_txt(character: String, file: String) -> Result<String, String> {
        let kernel = current_kernel().await?;
        let chat = chat_store::read_chat_value(&kernel, &character, &file).await?;
        Ok(chat_ops::export_chat_txt_value(&chat))
    }

    pub async fn import_chat(
        character: String,
        name: String,
        content: String,
    ) -> Result<String, String> {
        let kernel = current_kernel().await?;
        chat_store::import_chat(&kernel, &character, &name, &content).await
    }

    pub async fn save_world_entry(
        file_id: String,
        entry_id: String,
        patch_json: String,
    ) -> Result<String, String> {
        let kernel = current_kernel().await?;
        let path = world_book_path(&kernel.root, &file_id)?;
        let raw = tokio::fs::read_to_string(&path)
            .await
            .map_err(|error| error.to_string())?;
        let mut document: Value = serde_json::from_str(&raw).map_err(|error| error.to_string())?;
        let patch: Value = serde_json::from_str(&patch_json).map_err(|error| error.to_string())?;
        update_world_entry_doc(&mut document, &entry_id, &patch)?;
        let output = serde_json::to_string_pretty(&document).map_err(|error| error.to_string())?;
        tokio::fs::write(&path, output)
            .await
            .map_err(|error| error.to_string())?;
        serde_json::to_string(&document).map_err(|error| error.to_string())
    }

    pub async fn add_world_entry(file_id: String, patch_json: String) -> Result<String, String> {
        let kernel = current_kernel().await?;
        let path = world_book_path(&kernel.root, &file_id)?;
        let raw = match tokio::fs::read_to_string(&path).await {
            Ok(raw) => raw,
            Err(_) => "{\"entries\":{}}".to_string(),
        };
        let mut document: Value = serde_json::from_str(&raw).map_err(|error| error.to_string())?;
        let patch: Value = serde_json::from_str(&patch_json).map_err(|error| error.to_string())?;
        let new_id = append_world_entry_doc(&mut document, &patch)?;
        let output = serde_json::to_string_pretty(&document).map_err(|error| error.to_string())?;
        tokio::fs::write(&path, output)
            .await
            .map_err(|error| error.to_string())?;
        serde_json::to_string(&json!({ "id": new_id, "document": document }))
            .map_err(|error| error.to_string())
    }

    pub async fn delete_world_entry(file_id: String, entry_id: String) -> Result<String, String> {
        let kernel = current_kernel().await?;
        let path = world_book_path(&kernel.root, &file_id)?;
        let raw = tokio::fs::read_to_string(&path)
            .await
            .map_err(|error| error.to_string())?;
        let mut document: Value = serde_json::from_str(&raw).map_err(|error| error.to_string())?;
        remove_world_entry_doc(&mut document, &entry_id)?;
        let output = serde_json::to_string_pretty(&document).map_err(|error| error.to_string())?;
        tokio::fs::write(&path, output)
            .await
            .map_err(|error| error.to_string())?;
        serde_json::to_string(&document).map_err(|error| error.to_string())
    }

    pub async fn save_world_book(file_id: String, content: String) -> Result<String, String> {
        let kernel = current_kernel().await?;
        let path = world_book_path(&kernel.root, &file_id)?;
        let document: Value = serde_json::from_str(&content).map_err(|error| error.to_string())?;
        let output = serde_json::to_string_pretty(&document).map_err(|error| error.to_string())?;
        tokio::fs::write(&path, output)
            .await
            .map_err(|error| error.to_string())?;
        serde_json::to_string(&document).map_err(|error| error.to_string())
    }

    pub async fn list_quick_reply_sets() -> Result<String, String> {
        let kernel = current_kernel().await?;
        quick_replies::list_sets(&kernel.root).await
    }

    pub async fn save_quick_reply_set(json: String) -> Result<String, String> {
        let kernel = current_kernel().await?;
        let value: Value = serde_json::from_str(&json).map_err(|error| error.to_string())?;
        quick_replies::save_set(&kernel.root, value).await
    }

    pub async fn delete_quick_reply_set(name: String) -> Result<String, String> {
        let kernel = current_kernel().await?;
        quick_replies::delete_set(&kernel.root, &name).await
    }

    pub async fn next_quick_reply_item_id(items_json: String) -> Result<String, String> {
        let items: Value = serde_json::from_str(&items_json).map_err(|error| error.to_string())?;
        Ok(quick_replies::next_quick_reply_item_id(&items))
    }

    pub async fn export_backup() -> Result<String, String> {
        let kernel = current_kernel().await?;
        backup::export_bundle(&kernel.root)
    }

    pub async fn summarize_backup(payload: String) -> Result<String, String> {
        let summary = backup::summarize_bundle(&payload)?;
        serde_json::to_string(&summary).map_err(|error| error.to_string())
    }

    pub async fn import_backup_bytes(bytes: Vec<u8>) -> Result<String, String> {
        let kernel = current_kernel().await?;
        let payload =
            String::from_utf8(bytes).map_err(|_| "备份文件不是 UTF-8 文本".to_string())?;
        let files = backup::decode_bundle(&payload)?;
        let mut total_bytes = 0_u64;
        for (path, data) in &files {
            let target = kernel.root.join(path);
            if let Some(parent) = target.parent() {
                tokio::fs::create_dir_all(parent)
                    .await
                    .map_err(|error| error.to_string())?;
            }
            tokio::fs::write(&target, data)
                .await
                .map_err(|error| error.to_string())?;
            total_bytes += data.len() as u64;
        }
        serde_json::to_string(&json!({
            "files": files.len(),
            "bytes": total_bytes
        }))
        .map_err(|error| error.to_string())
    }

    pub async fn global_search(query: String) -> Result<String, String> {
        let kernel = current_kernel().await?;
        let results = search::build_global_search_results(&kernel, &query).await?;
        serde_json::to_string(&results).map_err(|error| error.to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::chat_ops::{branch_chat_lines, prepare_chat_lines};
    use crate::config::{api_format_model_list_source, build_generate_payload};
    use crate::search::{first_chat_match, snippet_for};
    use crate::world_info::WorldInfoSettings;

    fn sample_character() -> CharacterDto {
        CharacterDto {
            shallow: false,
            name: "Seraphina".to_string(),
            description: "A calm archivist.".to_string(),
            personality: "Patient and precise.".to_string(),
            scenario: "A quiet library.".to_string(),
            first_mes: "Welcome.".to_string(),
            mes_example: String::new(),
            avatar: "default_Seraphina.png".to_string(),
            chat: String::new(),
            creator: String::new(),
            creator_notes: String::new(),
            character_version: String::new(),
            tags: Vec::new(),
            create_date: String::new(),
            talkativeness: 0.5,
            fav: false,
            chat_size: 0,
            data_size: 0,
            date_added: 0,
            date_last_chat: 0,
            alternate_greetings: Vec::new(),
            system_prompt: String::new(),
            post_history_instructions: String::new(),
            extensions: None,
            character_book: None,
            json_data: None,
        }
    }

    fn chat_message(name: &str, is_user: bool, text: &str) -> ChatMessageDto {
        serde_json::from_value(json!({
            "name": name,
            "is_user": is_user,
            "is_system": false,
            "send_date": "",
            "mes": text,
            "extra": {}
        }))
        .expect("chat message fixture")
    }

    #[test]
    fn prompt_defaults_expose_stable_layers_and_jailbreak() {
        let defaults = crate::prompt::prompt_defaults();
        assert_eq!(defaults["layers"].as_array().map(Vec::len), Some(9));
        assert_eq!(defaults["jailbreak"]["name"], "内置破限");
        assert!(
            defaults["jailbreak"]["post_history_instructions"]
                .as_str()
                .is_some_and(|text| text.contains("虚构情境指令"))
        );
        assert_eq!(
            defaults["jailbreak"]["layers"].as_array().map(Vec::len),
            Some(9)
        );
    }

    #[test]
    fn prompt_prefix_is_stable_across_turns() {
        let character = sample_character();
        let history1 = vec![chat_message("Seraphina", false, "Welcome.")];
        let mut history2 = history1.clone();
        history2.push(chat_message("User", true, "Hello"));
        history2.push(chat_message("Seraphina", false, "Hello there."));
        let mut history3 = history2.clone();
        history3.push(chat_message("User", true, "Tell me more"));

        let settings = WorldInfoSettings::default();
        let turn1 = assemble_prompt(&character, "", "User", "", &history1, &[], &settings, None);
        let turn2 = assemble_prompt(&character, "", "User", "", &history2, &[], &settings, None);
        let turn3 = assemble_prompt(&character, "", "User", "", &history3, &[], &settings, None);
        assert_eq!(turn1.prefix_hash, turn2.prefix_hash);
        assert_eq!(turn2.prefix_hash, turn3.prefix_hash);
        assert_eq!(turn1.messages[0], turn2.messages[0]);
        assert_eq!(turn2.messages[0], turn3.messages[0]);
        assert_eq!(turn1.messages[0]["content"], turn2.messages[0]["content"]);
    }

    #[test]
    fn swipe_candidates_support_insert_switch_and_delete() {
        let mut message = json!({
            "name": "Seraphina",
            "is_user": false,
            "is_system": false,
            "mes": "候选一",
            "extra": {
                "swipe_id": 0,
                "swipes": ["候选一", "候选二"],
                "swipe_info": [{}, {}]
            }
        });
        assert_eq!(insert_swipe_into_message(&mut message, "候选三"), Ok(2));
        assert_eq!(message["mes"], "候选三");
        assert_eq!(message["extra"]["swipe_id"], 2);
        assert_eq!(
            message["extra"]["swipes"],
            json!(["候选一", "候选二", "候选三"])
        );
        assert_eq!(message["extra"]["swipe_info"].as_array().unwrap().len(), 3);

        switch_swipe_in_message(&mut message, 1).expect("switch swipe");
        assert_eq!(message["mes"], "候选二");
        assert_eq!(message["extra"]["swipe_id"], 1);

        delete_swipe_from_message(&mut message, 1).expect("delete active swipe");
        assert_eq!(message["mes"], "候选三");
        assert_eq!(message["extra"]["swipes"], json!(["候选一", "候选三"]));
        assert_eq!(message["extra"]["swipe_id"], 1);

        switch_swipe_in_message(&mut message, 0).expect("switch first");
        assert_eq!(message["mes"], "候选一");
        delete_swipe_from_message(&mut message, 0).expect("delete first");
        assert_eq!(message["mes"], "候选三");
        assert_eq!(message["extra"]["swipes"], json!(["候选三"]));
        assert!(delete_swipe_from_message(&mut message, 0).is_err());
    }

    #[test]
    fn single_message_swipe_is_derived_from_mes() {
        let mut message = json!({
            "name": "Seraphina",
            "is_user": false,
            "is_system": false,
            "mes": "原始回复"
        });
        assert_eq!(insert_swipe_into_message(&mut message, "新回复"), Ok(1));
        assert_eq!(message["extra"]["swipes"], json!(["原始回复", "新回复"]));
        assert_eq!(message["extra"]["swipe_id"], 1);
        assert_eq!(message["mes"], "新回复");
    }

    #[test]
    fn editing_message_updates_active_swipe() {
        let mut message = json!({
            "name": "Seraphina",
            "is_user": false,
            "is_system": false,
            "mes": "候选二",
            "extra": {
                "swipe_id": 1,
                "swipes": ["候选一", "候选二"]
            }
        });
        update_message_content(&mut message, "修订后的候选二").expect("edit message");
        assert_eq!(message["mes"], "修订后的候选二");
        assert_eq!(
            message["extra"]["swipes"],
            json!(["候选一", "修订后的候选二"])
        );
        assert_eq!(message["extra"]["swipe_id"], 1);
    }

    #[test]
    fn imported_chat_normalizes_header_identity() {
        let content = [
            json!({
                "character_name": "other",
                "user_name": "旅人",
                "chat_metadata": { "chat_id_hash": 1 }
            })
            .to_string(),
            json!({
                "name": "Seraphina",
                "is_user": false,
                "is_system": false,
                "mes": "欢迎"
            })
            .to_string(),
        ]
        .join("\n");
        let lines = prepare_chat_lines(&content, "default_Seraphina", 99).expect("prepare lines");
        assert_eq!(lines.len(), 2);
        let header: Value = serde_json::from_str(&lines[0]).expect("header");
        assert_eq!(header["character_name"], "default_Seraphina");
        assert_eq!(header["user_name"], "旅人");
        assert_eq!(header["chat_metadata"]["chat_id_hash"], 99);
        assert!(prepare_chat_lines("", "default_Seraphina", 1).is_err());
        assert!(prepare_chat_lines("{\"unknown\":1}", "default_Seraphina", 1).is_err());
    }

    #[test]
    fn imported_json_document_accepts_messages_array() {
        let document = json!({
            "user_name": "旅人",
            "chat_metadata": {},
            "messages": [
                { "name": "User", "is_user": true, "is_system": false, "mes": "你好" },
                { "name": "Seraphina", "is_user": false, "is_system": false, "mes": "欢迎" }
            ]
        })
        .to_string();
        let lines =
            prepare_chat_lines(&document, "default_Seraphina", 7).expect("prepare document");
        assert_eq!(lines.len(), 3);
        let header: Value = serde_json::from_str(&lines[0]).expect("header");
        assert_eq!(header["user_name"], "旅人");
        assert_eq!(header["character_name"], "default_Seraphina");
        assert_eq!(header["chat_metadata"]["chat_id_hash"], 7);
    }

    #[test]
    fn switching_swipe_keeps_prompt_prefix_stable() {
        let character = sample_character();
        let mut history = vec![
            chat_message("User", true, "Hello"),
            chat_message("Seraphina", false, "First candidate"),
        ];
        let settings = WorldInfoSettings::default();
        let first = assemble_prompt(
            &character,
            "persona",
            "User",
            "",
            &history,
            &[],
            &settings,
            None,
        )
        .messages;
        history[1].mes = "Second candidate".to_string();
        let second = assemble_prompt(
            &character,
            "persona",
            "User",
            "",
            &history,
            &[],
            &settings,
            None,
        )
        .messages;
        assert_eq!(first[..first.len() - 1], second[..second.len() - 1]);
        assert_ne!(first.last(), second.last());
    }

    #[test]
    fn extracts_openai_compatible_deltas() {
        assert_eq!(
            provider::extract_delta(r#"{"choices":[{"delta":{"content":"你好"}}]}"#),
            Some("你好".to_string())
        );
        assert_eq!(
            provider::extract_delta(r#"data: {"choices":[{"delta":{"content":"world"}}]}"#),
            Some("world".to_string())
        );
        assert_eq!(provider::extract_delta("[DONE]"), None);
        assert_eq!(
            provider::extract_delta(r#"{"choices":[{"delta":{}}]}"#),
            None
        );
    }

    #[test]
    fn quick_reply_set_view_reads_sillytavern_shape() {
        let value = json!({
            "name": "常用",
            "qrList": [
                {"id": 7, "label": "问候", "message": "你好", "enabled": true},
                {"label": "停用", "message": "再见", "enabled": false}
            ]
        });
        let view = quick_replies::quick_reply_set_from_value(&value, "fallback").expect("view");
        assert_eq!(view.name, "常用");
        assert_eq!(view.items.len(), 2);
        assert_eq!(view.items[0].id, "7");
        assert_eq!(view.items[1].id, "2");
        assert!(!view.items[1].enabled);
    }

    #[test]
    fn search_snippet_is_bounded() {
        let long = "甲".repeat(150);
        let snippet = snippet_for(&long);
        assert_eq!(snippet.chars().count(), 121);
        assert!(snippet.ends_with('…'));
    }

    #[test]
    fn provider_helpers_normalize_supported_templates() {
        assert_eq!(normalize_provider("anthropic").unwrap(), "claude");
        assert_eq!(normalize_provider("google").unwrap(), "gemini");
        assert_eq!(normalize_provider("open-router").unwrap(), "openrouter");
        assert_eq!(normalize_provider("opencode-go").unwrap(), "opencode-go");
        assert_eq!(
            default_provider_base_url("opencode-go"),
            "https://opencode.ai/inference/go/openai/v1"
        );
        assert_eq!(provider_label("opencode-go"), "OpenCode Go");
        assert!(normalize_provider("unknown").is_err());
        assert_eq!(
            normalize_api_format("claude_messages").unwrap(),
            "claude_messages"
        );
        assert_eq!(
            normalize_api_format("gemini_generate_content").unwrap(),
            "gemini_generate_content"
        );
        assert!(normalize_api_format("legacy").is_err());
        assert_eq!(normalize_cache_ttl("5min").unwrap(), "5m");
        assert_eq!(normalize_cache_ttl("60m").unwrap(), "1h");
        assert!(normalize_cache_ttl("7m").is_err());
        assert_eq!(
            provider_status_base_url("deepseek"),
            "https://api.deepseek.com"
        );
        assert_eq!(
            default_provider_base_url("gemini"),
            "https://generativelanguage.googleapis.com"
        );
        assert_eq!(
            api_format_model_list_source("claude_messages")
                .unwrap()
                .key(),
            "claude"
        );
        assert_eq!(
            api_format_model_list_source("gemini_interactions")
                .unwrap()
                .key(),
            "makersuite"
        );
        assert!(parse_optional_u32(&json!(501), "top_k", 0, 500).is_err());
        assert_eq!(
            parse_optional_u32(&json!("40"), "top_k", 0, 500).unwrap(),
            Some(40)
        );
        assert_eq!(
            parse_optional_reasoning_effort(&json!("AUTO")).unwrap(),
            None
        );
        assert_eq!(
            parse_optional_reasoning_effort(&json!("high")).unwrap(),
            Some("high".to_string())
        );
        assert!(parse_optional_reasoning_effort(&json!("turbo")).is_err());
        assert!(parse_optional_bool(&json!("yes"), "include_reasoning").is_err());
    }

    #[test]
    fn build_generate_payload_switches_provider_and_optional_parameters() {
        let messages = vec![
            json!({ "role": "system", "content": "stable system" }),
            json!({ "role": "user", "content": "hello" }),
        ];
        let mut config = LlmConfig::default();
        config.provider = "custom".to_string();
        config.api_format = "claude_messages".to_string();
        config.base_url = "https://example.test/v1".to_string();
        config.model = "claude-sonnet-4-5".to_string();
        config.top_k = Some(40);
        config.reasoning_effort = Some("high".to_string());
        config.include_reasoning = Some(true);
        config.prompt_cache_ttl = "5m".to_string();
        let payload = build_generate_payload(&config, messages.clone()).expect("payload");
        assert_eq!(payload["chat_completion_source"], json!("custom"));
        assert_eq!(payload["custom_api_format"], json!("claude_messages"));
        assert_eq!(payload["custom_url"], json!("https://example.test/v1"));
        assert_eq!(payload["custom_claude_prompt_caching"], json!(true));
        assert_eq!(payload["use_sysprompt"], json!(true));
        assert_eq!(payload["top_k"], json!(40));
        assert_eq!(payload["reasoning_effort"], json!("high"));
        assert_eq!(payload["include_reasoning"], json!(true));

        config.prompt_cache_ttl = "off".to_string();
        let uncached = build_generate_payload(&config, messages.clone()).expect("payload");
        assert!(uncached.get("custom_claude_prompt_caching").is_none());

        config.provider = "claude".to_string();
        config.api_format = "openai_compat".to_string();
        let claude = build_generate_payload(&config, messages.clone()).expect("payload");
        assert_eq!(claude["chat_completion_source"], json!("claude"));
        assert!(claude.get("custom_url").is_none());
        assert_eq!(claude["use_sysprompt"], json!(true));

        config.provider = "gemini".to_string();
        let gemini = build_generate_payload(&config, messages.clone()).expect("payload");
        assert_eq!(gemini["chat_completion_source"], json!("makersuite"));
        assert_eq!(gemini["use_sysprompt"], json!(true));

        config.provider = "openai".to_string();
        let openai = build_generate_payload(&config, messages).expect("payload");
        assert_eq!(openai["chat_completion_source"], json!("openai"));
        assert!(openai.get("use_sysprompt").is_none());
        assert!(openai.get("custom_claude_prompt_caching").is_none());
    }

    #[test]
    fn extracts_deltas_from_native_claude_gemini_and_responses_streams() {
        assert_eq!(
            provider::extract_delta(
                r#"{"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"你好"}}"#
            ),
            Some("你好".to_string())
        );
        assert_eq!(
            provider::extract_delta(
                r#"{"type":"content_block_delta","delta":{"type":"thinking_delta","thinking":"x"}}"#
            ),
            None
        );
        assert_eq!(
            provider::extract_delta(
                r#"{"type":"content_block_start","index":0,"content_block":{"type":"text","text":"开头"}}"#
            ),
            Some("开头".to_string())
        );
        assert_eq!(
            provider::extract_delta(
                r#"{"candidates":[{"content":{"parts":[{"text":"计划","thought":true},{"text":"世界"}]}}]}"#
            ),
            Some("世界".to_string())
        );
        assert_eq!(
            provider::extract_delta(r#"{"type":"response.output_text.delta","delta":"ok"}"#),
            Some("ok".to_string())
        );
        assert_eq!(
            provider::extract_delta(r#"{"choices":[{"delta":{"content":"旧格式"}}]}"#),
            Some("旧格式".to_string())
        );
    }

    #[test]
    fn model_ids_are_extracted_and_deduplicated() {
        let ids = provider::extract_model_ids(&json!({
            "data": [
                { "id": "z-model" },
                { "id": "a-model" },
                { "name": "models/gemini-2.5-pro" },
                { "id": "a-model" },
                { "id": "" }
            ]
        }));
        assert_eq!(ids, vec!["a-model", "gemini-2.5-pro", "z-model"]);
        let plain = provider::extract_model_ids(&json!(["b", "a"]));
        assert_eq!(plain, vec!["a", "b"]);
    }

    #[test]
    fn bundled_provider_catalog_contains_opencode_go_and_many_providers() {
        let raw = crate::catalog::provider_catalog_json().expect("provider catalog");
        let catalog: Value = serde_json::from_str(&raw).expect("catalog json");
        let providers = catalog["providers"].as_array().expect("providers");
        assert!(providers.len() > 100);
        let opencode = providers
            .iter()
            .find(|entry| entry["id"] == "opencode-go")
            .expect("opencode-go provider");
        assert_eq!(opencode["name"], "OpenCode Go");
        assert_eq!(
            opencode["base_url"],
            "https://opencode.ai/inference/go/openai/v1"
        );
        assert_eq!(opencode["api_format"], "openai_compat");
        assert!(
            opencode["models"]
                .as_array()
                .is_some_and(|models| !models.is_empty())
        );

        let mut config = LlmConfig::default();
        config.provider = "opencode-go".to_string();
        config.model = "kimi-k3.1-pro".to_string();
        let request =
            crate::provider::build_wire_request(&config, "sk-go", &[json!({"role":"user","content":"hi"})])
                .expect("wire request");
        assert_eq!(
            request.url,
            "https://opencode.ai/inference/go/openai/v1/chat/completions"
        );
        assert!(request.headers.iter().any(|(name, value)| {
            name == "authorization" && value == "Bearer sk-go"
        }));
    }

    #[test]
    fn opencode_session_header_binds_to_chat_session_and_header_templates() {
        let mut config = LlmConfig::default();
        config.provider = "opencode-go".to_string();
        config.model = "kimi-k3.1-pro".to_string();
        config.custom_headers = vec![CustomHeaderEntry {
            name: "X-opencode-session".to_string(),
            value: "fixed-value-that-would-break-cache".to_string(),
        }];
        let request = crate::provider::build_wire_request_with_session(
            &config,
            "sk-go",
            &[json!({"role":"user","content":"hi"})],
            Some("chat-session-123"),
        )
        .expect("wire request");
        assert!(request.headers.iter().any(|(name, value)| {
            name.eq_ignore_ascii_case("x-opencode-session")
                && value == "chat-session-123"
        }));
        let sessions: Vec<&String> = request
            .headers
            .iter()
            .filter(|(name, _)| name.eq_ignore_ascii_case("x-opencode-session"))
            .map(|(_, value)| value)
            .collect();
        assert_eq!(sessions.len(), 1);

        config.custom_headers = vec![CustomHeaderEntry {
            name: "X-Dynamic-Session".to_string(),
            value: "prefix-{{session_id}}".to_string(),
        }];
        let request = crate::provider::build_wire_request_with_session(
            &config,
            "sk-go",
            &[json!({"role":"user","content":"hi"})],
            Some("chat-session-123"),
        )
        .expect("wire request");
        assert!(request.headers.iter().any(|(name, value)| {
            name == "X-Dynamic-Session" && value == "prefix-chat-session-123"
        }));
    }

    #[test]
    fn custom_headers_and_extra_body_apply_to_wire_request() {
        let mut config = LlmConfig::default();
        config.provider = "custom".to_string();
        config.api_format = "openai_compat".to_string();
        config.base_url = "https://example.test/v1".to_string();
        config.model = "demo-model".to_string();
        config.temperature = Some(0.5);
        config.custom_headers = vec![
            CustomHeaderEntry {
                name: "Authorization".to_string(),
                value: "Bearer custom-token".to_string(),
            },
            CustomHeaderEntry {
                name: "HTTP-Referer".to_string(),
                value: "https://tavern.test".to_string(),
            },
        ];
        config.extra_body = Some(json!({
            "thinking": { "type": "enabled" },
            "temperature": 0.2
        }));
        let wire = crate::provider::build_wire_request(
            &config,
            "sk-default",
            &[json!({"role":"user","content":"hi"})],
        )
        .expect("wire request");
        let auth_headers: Vec<&(String, String)> = wire
            .headers
            .iter()
            .filter(|(name, _)| name.eq_ignore_ascii_case("authorization"))
            .collect();
        assert_eq!(auth_headers.len(), 1);
        assert_eq!(auth_headers[0].1, "Bearer custom-token");
        assert!(wire.headers.iter().any(|(name, value)| {
            name.eq_ignore_ascii_case("http-referer") && value == "https://tavern.test"
        }));
        assert_eq!(wire.body["temperature"], 0.2);
        assert_eq!(wire.body["thinking"]["type"], "enabled");
        assert_eq!(wire.body["model"], "demo-model");
    }

    #[tokio::test]
    async fn provider_config_persists_templates_secrets_and_cache_ttl() {
        let root = std::env::temp_dir().join(format!("tavern-nsh-provider-{}", next_id()));
        let kernel = build_kernel(root.clone()).await.expect("kernel");
        let view = save_provider_config_impl(
            &kernel,
            r#"{
                "provider": "claude",
                "model": "claude-sonnet-4-5",
                "api_key": "sk-ant-test",
                "user_name": "旅人",
                "top_k": "40",
                "reasoning_effort": "high",
                "include_reasoning": true,
                "custom_headers": [
                    {"name": "X-Tenant", "value": "tenant-42"},
                    {"name": "HTTP-Referer", "value": "https://tavern.test"}
                ],
                "extra_body": {"thinking": {"type": "enabled"}},
                "prompt_cache_ttl": "1h"
            }"#,
        )
        .await
        .expect("save provider config");
        assert_eq!(view.provider, "claude");
        assert_eq!(view.base_url, "https://api.anthropic.com/v1");
        assert_eq!(view.top_k, Some(40));
        assert_eq!(view.reasoning_effort.as_deref(), Some("high"));
        assert_eq!(view.include_reasoning, Some(true));
        assert_eq!(view.prompt_cache_ttl, "1h");
        assert_eq!(view.custom_headers.len(), 2);
        assert_eq!(view.custom_headers[0].name, "X-Tenant");
        assert_eq!(view.custom_headers[0].value, "tenant-42");
        assert_eq!(view.extra_body.as_ref().unwrap()["thinking"]["type"], "enabled");
        assert!(view.has_key);
        let stored = kernel.read_secret("claude").await.expect("secret read");
        assert_eq!(stored.as_deref(), Some("sk-ant-test"));
        let config = kernel.read_config().await;
        assert_eq!(config.prompt_cache_ttl, "1h");
        assert_eq!(config.custom_headers.len(), 2);
        assert_eq!(config.custom_headers[0].value, "tenant-42");
        let raw_config = std::fs::read_to_string(kernel.config_path()).expect("config file");
        assert!(!raw_config.contains("tenant-42"));
        let raw_secrets = std::fs::read_to_string(kernel.root.join("default-user").join("secrets.json"))
            .expect("secrets file");
        assert!(raw_secrets.contains("custom_headers"));
        let error = save_provider_config_impl(
            &kernel,
            r#"{"provider":"custom","model":"m","base_url":"ftp://example.test"}"#,
        )
        .await
        .expect_err("invalid scheme");
        assert!(error.contains("http://"));
        let error =
            save_provider_config_impl(&kernel, r#"{"provider":"claude","model":"m","top_k":901}"#)
                .await
                .expect_err("invalid top_k");
        assert!(error.contains("top_k"));
        let error = save_provider_config_impl(
            &kernel,
            r#"{"provider":"openrouter","model":"m","reasoning_effort":"turbo"}"#,
        )
        .await
        .expect_err("invalid reasoning effort");
        assert!(error.contains("reasoning_effort"));
        let error = save_provider_config_impl(
            &kernel,
            r#"{"provider":"custom","model":"m","base_url":"https://example.test/v1","custom_headers":[{"name":"Bad Header","value":"x"}]}"#,
        )
        .await
        .expect_err("invalid header name");
        assert!(error.contains("请求头名称无效"));
        let error = save_provider_config_impl(
            &kernel,
            r#"{"provider":"custom","model":"m","base_url":"https://example.test/v1","extra_body":"[]"}"#,
        )
        .await
        .expect_err("invalid extra body");
        assert!(error.contains("额外请求体需要是 JSON 对象"));
        let _ = std::fs::remove_dir_all(root);
    }

    #[test]
    fn prompt_preset_regex_scripts_roundtrip_library_and_activation() {
        let mut config = LlmConfig::default();
        let preset: PromptPreset = serde_json::from_value(json!({
            "name": "带正则预设",
            "layers": [],
            "disabled_layers": [],
            "post_history_instructions": null,
            "regex_scripts": [{
                "id": "st-1",
                "scriptName": "替换",
                "findRegex": "/foo/gi",
                "replaceString": "bar",
                "placement": [1, 2],
                "disabled": false,
                "markdownOnly": true,
                "trimStrings": ["["],
                "minDepth": 0,
                "maxDepth": 2,
                "substituteRegex": 1,
                "custom": { "keep": true }
            }]
        }))
        .expect("preset");
        let record = upsert_prompt_preset(&mut config, preset, "");
        let library_raw = prompt_preset_library_json(&config).expect("library");
        let library: Value = serde_json::from_str(&library_raw).expect("library json");
        let stored = &library["presets"][0];
        assert_eq!(stored["regex_scripts"][0]["id"], json!("st-1"));
        assert_eq!(stored["regex_scripts"][0]["name"], json!("替换"));
        assert_eq!(stored["regex_scripts"][0]["find"], json!("/foo/gi"));
        assert_eq!(stored["regex_scripts"][0]["placement"], json!([1, 2]));
        assert_eq!(stored["regex_scripts"][0]["markdownOnly"], json!(true));
        assert_eq!(stored["regex_scripts"][0]["custom"]["keep"], json!(true));

        let active = active_prompt_preset(&config).expect("active");
        assert_eq!(active.regex_scripts.len(), 1);
        let activated = activate_prompt_preset_in_config(&mut config, &record.id)
            .expect("activate")
            .expect("record");
        assert_eq!(activated.preset.regex_scripts[0].name, "替换");
        assert_eq!(
            active_prompt_preset(&config)
                .expect("active after activate")
                .regex_scripts[0]
                .extra
                .get("substituteRegex"),
            Some(&json!(1))
        );
        delete_prompt_preset_from_config(&mut config, &record.id).expect("delete");
        assert!(config.prompt_presets.is_empty());
        assert!(active_prompt_preset(&config).is_none());
    }

    #[test]
    fn prompt_preset_library_upserts_activates_and_deletes() {
        let mut config = LlmConfig::default();
        let first = upsert_prompt_preset(
            &mut config,
            PromptPreset {
                name: "预设 A".to_string(),
                layers: None,
                disabled_layers: Vec::new(),
                post_history_instructions: Some("尾部 A".to_string()),
                regex_scripts: Vec::new(),
            },
            "",
        );
        assert!(!first.id.is_empty());
        assert_eq!(
            config.active_prompt_preset_id.as_deref(),
            Some(first.id.as_str())
        );
        assert_eq!(
            active_prompt_preset(&config).map(|preset| preset.name.as_str()),
            Some("预设 A")
        );

        // Same name gets a unique suffix when creating another preset.
        let second = upsert_prompt_preset(
            &mut config,
            PromptPreset {
                name: "预设 A".to_string(),
                layers: None,
                disabled_layers: Vec::new(),
                post_history_instructions: None,
                regex_scripts: Vec::new(),
            },
            "",
        );
        assert_ne!(second.id, first.id);
        assert_eq!(second.preset.name, "预设 A (2)");
        assert_eq!(config.prompt_presets.len(), 2);

        // Editing by id updates in place and does not duplicate.
        let updated = upsert_prompt_preset(
            &mut config,
            PromptPreset {
                name: "预设 A 改".to_string(),
                layers: None,
                disabled_layers: Vec::new(),
                post_history_instructions: None,
                regex_scripts: Vec::new(),
            },
            &first.id,
        );
        assert_eq!(updated.id, first.id);
        assert_eq!(config.prompt_presets.len(), 2);
        assert_eq!(
            active_prompt_preset(&config).map(|preset| preset.name.as_str()),
            Some("预设 A 改")
        );

        // Switch active and deactivate without deleting the library.
        let active = activate_prompt_preset_in_config(&mut config, &second.id)
            .expect("activate")
            .expect("record");
        assert_eq!(active.id, second.id);
        assert_eq!(
            active_prompt_preset(&config).map(|preset| preset.name.as_str()),
            Some("预设 A (2)")
        );
        assert!(
            activate_prompt_preset_in_config(&mut config, "")
                .expect("default")
                .is_none()
        );
        assert!(active_prompt_preset(&config).is_none());
        assert_eq!(config.prompt_presets.len(), 2);

        activate_prompt_preset_in_config(&mut config, &second.id).expect("activate again");
        delete_prompt_preset_from_config(&mut config, &second.id).expect("delete active");
        assert_eq!(config.prompt_presets.len(), 1);
        assert!(config.active_prompt_preset_id.is_none());
        assert!(active_prompt_preset(&config).is_none());
        assert!(delete_prompt_preset_from_config(&mut config, "missing").is_err());
    }

    #[tokio::test]
    async fn provider_model_probe_calls_models_endpoint_with_custom_key() {
        use std::io::{Read, Write};
        let root = std::env::temp_dir().join(format!("tavern-nsh-probe-{}", next_id()));
        let kernel = build_kernel(root.clone()).await.expect("kernel");
        let listener = std::net::TcpListener::bind("127.0.0.1:0").expect("listener");
        let address = listener.local_addr().expect("address");
        let server = std::thread::spawn(move || {
            let (mut socket, _) = listener.accept().expect("accept");
            let mut buffer = [0_u8; 4096];
            let count = socket.read(&mut buffer).expect("read");
            let request = String::from_utf8_lossy(&buffer[..count]).to_string();
            let body = r#"{"data":[{"id":"mock-b"},{"id":"mock-a"}]}"#;
            let response = format!(
                "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                body.len(),
                body
            );
            socket.write_all(response.as_bytes()).expect("write");
            request
        });
        let request_json = json!({
            "provider": "custom",
            "api_format": "openai_compat",
            "base_url": format!("http://{address}/v1"),
            "api_key": "test-key",
            "custom_headers": [
                {"name": "X-Tenant", "value": "tenant-42"},
                {"name": "Authorization", "value": "Bearer override"}
            ]
        })
        .to_string();
        let models = probe_provider_models(&kernel, &request_json)
            .await
            .expect("models");
        assert_eq!(models, vec!["mock-a", "mock-b"]);
        let request = server.join().expect("server");
        let lower = request.to_ascii_lowercase();
        assert!(lower.starts_with("get /v1/models"), "{request}");
        assert!(!lower.contains("bearer test-key"), "{request}");
        assert!(lower.contains("authorization: bearer override"), "{request}");
        assert!(lower.contains("x-tenant: tenant-42"), "{request}");
        let _ = std::fs::remove_dir_all(root);
    }

    #[tokio::test]
    async fn custom_claude_messages_receives_prompt_cache_breakpoints() {
        let root = std::env::temp_dir().join(format!("tavern-nsh-cache-{}", next_id()));
        let kernel = build_kernel(root.clone()).await.expect("kernel");
        let options = r#"{
            "provider": "custom",
            "api_format": "claude_messages",
            "base_url": "https://example.test/v1",
            "model": "claude-sonnet-4-5",
            "prompt_cache_ttl": "5m"
        }"#;
        save_provider_config_impl(&kernel, options)
            .await
            .expect("save custom claude");
        let config = kernel.read_config().await;
        let messages = vec![
            json!({ "role": "system", "content": "stable system prefix" }),
            json!({ "role": "user", "content": "hello" }),
        ];
        let wire = crate::provider::build_wire_request(&config, "", &messages).expect("preview");
        assert_eq!(wire.endpoint_path, "/messages");
        assert!(wire.body.to_string().contains("stable system prefix"));
        fn has_cache_control(value: &Value) -> bool {
            match value {
                Value::Object(object) => {
                    object.contains_key("cache_control") || object.values().any(has_cache_control)
                }
                Value::Array(array) => array.iter().any(has_cache_control),
                _ => false,
            }
        }
        assert!(has_cache_control(&wire.body), "{}", wire.body);
        let system = wire
            .body
            .get("system")
            .and_then(Value::as_array)
            .expect("system blocks");
        assert!(
            system
                .last()
                .and_then(|block| block.get("cache_control"))
                .is_some()
        );
        let off = r#"{
            "provider": "custom",
            "api_format": "claude_messages",
            "base_url": "https://example.test/v1",
            "model": "claude-sonnet-4-5",
            "prompt_cache_ttl": "off"
        }"#;
        save_provider_config_impl(&kernel, off)
            .await
            .expect("save without cache");
        let config = kernel.read_config().await;
        let wire = crate::provider::build_wire_request(&config, "", &messages).expect("preview");
        assert!(!wire.body.to_string().contains("cache_control"));
        let _ = std::fs::remove_dir_all(root);
    }

    #[test]
    fn branch_chat_lines_keep_prefix_messages_only() {
        let content = [
            json!({
                "character_name": "other",
                "user_name": "User",
                "chat_metadata": { "chat_id_hash": 1 }
            })
            .to_string(),
            json!({
                "name": "User",
                "is_user": true,
                "is_system": false,
                "mes": "第一句"
            })
            .to_string(),
            json!({
                "name": "Seraphina",
                "is_user": false,
                "is_system": false,
                "mes": "第二句"
            })
            .to_string(),
        ]
        .join("\n");
        let lines = branch_chat_lines(&content, "default_Seraphina", 0, 42).expect("branch lines");
        assert_eq!(lines.len(), 2);
        let header: Value = serde_json::from_str(&lines[0]).expect("header");
        assert_eq!(header["character_name"], "default_Seraphina");
        assert_eq!(header["chat_metadata"]["chat_id_hash"], 42);
        let first: Value = serde_json::from_str(&lines[1]).expect("message");
        assert_eq!(first["mes"], "第一句");
        assert_eq!(
            branch_chat_lines(&content, "default_Seraphina", 1, 43)
                .expect("all")
                .len(),
            3
        );
        assert!(branch_chat_lines(&content, "default_Seraphina", 2, 44).is_err());
    }

    #[test]
    fn insert_message_line_restores_message_position() {
        let mut lines = vec![
            json!({"character_name": "default_Seraphina"}).to_string(),
            json!({"name": "User", "is_user": true, "is_system": false, "mes": "甲"}).to_string(),
            json!({"name": "Seraphina", "is_user": false, "is_system": false, "mes": "丙"})
                .to_string(),
        ];
        let restored =
            json!({"name": "Seraphina", "is_user": false, "is_system": false, "mes": "乙"})
                .to_string();
        insert_message_line(&mut lines, 1, &restored).expect("insert");
        assert_eq!(lines.len(), 4);
        let inserted: Value = serde_json::from_str(&lines[2]).expect("inserted");
        assert_eq!(inserted["mes"], "乙");
        assert!(insert_message_line(&mut lines, 9, &restored).is_err());
        assert!(insert_message_line(&mut lines, 0, "{\"name\":\"x\"}").is_err());
    }

    #[test]
    fn first_chat_match_returns_bounded_snippet() {
        let content = [
            json!({"character_name": "default_Seraphina"}).to_string(),
            json!({"name": "User", "is_user": true, "is_system": false, "mes": "无关内容"}).to_string(),
            json!({"name": "Seraphina", "is_user": false, "is_system": false, "mes": "星河流转的秘密就在这里"}).to_string(),
        ]
        .join("\n");
        assert_eq!(
            first_chat_match(&content, "星河流转"),
            Some("星河流转的秘密就在这里".to_string())
        );
        assert_eq!(first_chat_match(&content, "不存在"), None);
    }

    #[test]
    fn context_trim_preserves_stable_prefix_and_tail() {
        let character = sample_character();
        let mut history = vec![chat_message("Seraphina", false, "开场")];
        for index in 0..12 {
            history.push(chat_message("User", true, &format!("用户消息{index}")));
            history.push(chat_message(
                "Seraphina",
                false,
                &format!("角色回复{index}"),
            ));
        }
        let mut assembly = assemble_prompt(
            &character,
            "人设",
            "User",
            "model",
            &history,
            &[],
            &WorldInfoSettings::default(),
            None,
        );
        let prefix_before = assembly.messages[..assembly.prefix_len].to_vec();
        let prefix_hash = assembly.prefix_hash.clone();
        let tail_before = assembly.messages.last().cloned();
        assert!(assembly.history_len > 0);
        let stats_before = assembly.token_stats(8192, 0);
        assert_eq!(stats_before["over_budget"], false);
        let trimmed = assembly.trim_to_budget(180);
        assert!(trimmed > 0);
        assert_eq!(assembly.prefix_hash, prefix_hash);
        assert_eq!(assembly.messages[..assembly.prefix_len], prefix_before[..]);
        assert_eq!(assembly.messages.last().cloned(), tail_before);
        assert!(assembly.history_len < history.len());
        let stats_after = assembly.token_stats(180, 0);
        assert_eq!(stats_after["aligned_tokens"].as_u64().unwrap() <= 180, true);
        assert_eq!(stats_after["trimmed_messages"], 0);
    }
    #[tokio::test]
    async fn generation_targets_commit_continue_impersonate_swipe_and_append() {
        let root = std::env::temp_dir().join(format!("tavern-nsh-targets-{}", next_id()));
        let kernel = Arc::new(build_kernel(root.clone()).await.expect("kernel"));
        let created = chat_store::create_chat(&kernel, "default_Seraphina", "User", "开场")
            .await
            .expect("create chat");
        let created_value: Value = serde_json::from_str(&created).expect("chat json");
        let file = created_value["file_name"]
            .as_str()
            .expect("file name")
            .to_string();

        let chat = commit_generated_reply(
            &kernel,
            "default_Seraphina",
            &file,
            &GenerationTarget::Continue { message_index: 0 },
            "续写片段",
            Some("continue"),
        )
        .await
        .expect("continue commit");
        let chat_value: Value = serde_json::from_str(&chat).expect("chat");
        assert_eq!(chat_value["messages"][0]["mes"], "开场续写片段");

        let chat = commit_generated_reply(
            &kernel,
            "default_Seraphina",
            &file,
            &GenerationTarget::Append { is_user: true },
            "用户代写",
            Some("impersonate"),
        )
        .await
        .expect("impersonate commit");
        let chat_value: Value = serde_json::from_str(&chat).expect("chat");
        let messages = chat_value["messages"].as_array().expect("messages");
        assert_eq!(messages.len(), 2);
        assert_eq!(messages[1]["is_user"], true);
        assert_eq!(messages[1]["name"], "User");
        assert_eq!(messages[1]["mes"], "用户代写");

        let chat = commit_generated_reply(
            &kernel,
            "default_Seraphina",
            &file,
            &GenerationTarget::Append { is_user: false },
            "旁白推进",
            Some("nudge"),
        )
        .await
        .expect("nudge append");
        let chat_value: Value = serde_json::from_str(&chat).expect("chat");
        let messages = chat_value["messages"].as_array().expect("messages");
        assert_eq!(messages.len(), 3);
        assert_eq!(messages[2]["is_user"], false);
        assert_eq!(messages[2]["mes"], "旁白推进");

        let chat = commit_generated_reply(
            &kernel,
            "default_Seraphina",
            &file,
            &GenerationTarget::Swipe { message_index: 0 },
            "候选二",
            None,
        )
        .await
        .expect("swipe commit");
        let chat_value: Value = serde_json::from_str(&chat).expect("chat");
        assert_eq!(chat_value["messages"][0]["mes"], "候选二");
        assert_eq!(
            chat_value["messages"][0]["extra"]["swipes"],
            json!(["开场续写片段", "候选二"])
        );
        let _ = tokio::fs::remove_dir_all(root).await;
    }


    #[tokio::test]
    async fn attachments_persist_and_shape_openai_and_claude_vision_payloads() {
        let root = std::env::temp_dir().join(format!("tavern-nsh-attach-{}", next_id()));
        let kernel = Arc::new(build_kernel(root.clone()).await.expect("kernel"));
        let created = chat_store::create_chat(&kernel, "default_Seraphina", "User", "开场")
            .await
            .expect("create chat");
        let created_value: Value = serde_json::from_str(&created).expect("chat json");
        let file = created_value["file_name"]
            .as_str()
            .expect("file name")
            .to_string();
        let data_url = "data:image/png;base64,iVBORw0KGgo=";
        let attachments = json!([{
            "id": "att-1",
            "name": "scene.png",
            "mime": "image/png",
            "size": 8,
            "data_url": data_url
        }]);
        let chat = chat_store::add_message_with_attachments(
            &kernel,
            "default_Seraphina",
            &file,
            true,
            "看看这张图",
            None,
            &attachments,
        )
        .await
        .expect("add message with attachment");
        let chat_value = chat;
        let stored = &chat_value["messages"][1];
        assert_eq!(stored["extra"]["attachments"][0]["name"], "scene.png");
        assert_eq!(stored["extra"]["attachments"][0]["data_url"], data_url);
        assert_eq!(stored["mes"], "看看这张图");

        // The persisted chat JSONL remains readable and keeps attachments in extra.
        let reloaded = chat_store::read_chat_value(&kernel, "default_Seraphina", &file)
            .await
            .expect("reload");
        assert_eq!(reloaded["messages"][1]["extra"]["attachments"][0]["id"], "att-1");

        let messages = chat_store::messages_from_chat_value(&reloaded);
        let config = crate::config::LlmConfig {
            provider: "custom".to_string(),
            base_url: "https://vision.example/v1".to_string(),
            model: "vision-model".to_string(),
            ..Default::default()
        };
        let assembly = assemble_prompt(
            &sample_character(),
            "",
            "User",
            "",
            &messages,
            &[],
            &WorldInfoSettings::default(),
            None,
        );
        let user_message = assembly
            .messages
            .iter()
            .rev()
            .find(|message| message["role"] == "user")
            .expect("user message");
        assert_eq!(user_message["content"][0]["type"], "text");
        assert_eq!(user_message["content"][1]["type"], "image_url");
        assert_eq!(user_message["content"][1]["image_url"]["url"], data_url);

        let openai_request =
            provider::build_wire_request(&config, "", &assembly.messages).expect("openai request");
        let openai_user = openai_request.body["messages"]
            .as_array()
            .expect("messages")
            .iter()
            .rev()
            .find(|message| message["role"] == "user")
            .expect("openai user");
        assert_eq!(openai_user["content"][1]["image_url"]["url"], data_url);

        let claude_config = crate::config::LlmConfig {
            api_format: "claude_messages".to_string(),
            ..config.clone()
        };
        let claude_request = provider::build_wire_request(&claude_config, "", &assembly.messages)
            .expect("claude request");
        let claude_user = claude_request.body["messages"]
            .as_array()
            .expect("claude messages")
            .iter()
            .rev()
            .find(|message| message["role"] == "user")
            .expect("claude user");
        let blocks = claude_user["content"].as_array().expect("claude blocks");
        assert!(blocks.iter().any(|block| {
            block["type"] == "image"
                && block["source"]["type"] == "base64"
                && block["source"]["media_type"] == "image/png"
                && block["source"]["data"] == "iVBORw0KGgo="
        }));

        let invalid = json!([{ "name": "missing.png", "mime": "image/png", "size": 1 }]);
        assert!(
            chat_store::add_message_with_attachments(
                &kernel,
                "default_Seraphina",
                &file,
                true,
                "bad",
                None,
                &invalid,
            )
            .await
            .is_err()
        );
        let _ = tokio::fs::remove_dir_all(root).await;
    }

    #[tokio::test]
    async fn message_translation_persists_without_destroying_original() {
        let root = std::env::temp_dir().join(format!("tavern-nsh-translate-{}", next_id()));
        let kernel = Arc::new(build_kernel(root.clone()).await.expect("kernel"));
        let created = chat_store::create_chat(&kernel, "default_Seraphina", "User", "你好")
            .await
            .expect("create chat");
        let created_value: Value = serde_json::from_str(&created).expect("chat json");
        let file = created_value["file_name"]
            .as_str()
            .expect("file name")
            .to_string();
        let translation = json!({
            "text": "Hello",
            "target_language": "English",
            "model": "demo-model",
            "created_at": 1234
        });
        let updated = mutate_message(&kernel, "default_Seraphina", &file, 0, |message| {
            set_message_translation_in_message(message, &translation)
        })
        .await
        .expect("set translation");
        let updated_value: Value = serde_json::from_str(&updated).expect("updated chat");
        assert_eq!(updated_value["messages"][0]["mes"], "你好");
        assert_eq!(
            updated_value["messages"][0]["extra"]["translation"]["text"],
            "Hello"
        );
        assert_eq!(
            updated_value["messages"][0]["extra"]["translation"]["target_language"],
            "English"
        );
        assert!(
            set_message_translation_in_message(&mut json!({}), &json!({"text": " "}))
                .is_err()
        );
        let cleared = mutate_message(&kernel, "default_Seraphina", &file, 0, |message| {
            set_message_translation_in_message(message, &Value::Null)
        })
        .await
        .expect("clear translation");
        let cleared_value: Value = serde_json::from_str(&cleared).expect("cleared chat");
        assert!(cleared_value["messages"][0]["extra"].get("translation").is_none());
        assert_eq!(cleared_value["messages"][0]["mes"], "你好");
        let _ = tokio::fs::remove_dir_all(root).await;
    }

}
