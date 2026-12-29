use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex, OnceLock};

use nsh_core::prelude::*;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use tokio::sync::Mutex as AsyncMutex;

mod attachments;
mod backup;
mod bindings;
mod catalog;
mod character_book;
mod chat_meta;
mod chat_ops;
mod chat_store;
mod config;
mod extensions;
mod formats;
mod groups;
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
mod slash;
mod sprites;
mod storage;
mod world_info;

use crate::chat_ops::{
    add_message_attachment as add_message_attachment_to_message, append_to_message_content,
    chat_file_path, delete_swipe_from_message, insert_message_line, insert_swipe_into_message,
    normalize_message_attachments, remove_message_attachment as remove_message_attachment_from_message,
    set_message_translation as set_message_translation_in_message,
    set_message_visibility as set_message_visibility_in_message, switch_swipe_in_message,
    update_message_content,
};
use crate::chat_store::{read_chat_lines, write_chat_lines};
use crate::config::{
    ConnectionProfile, CustomHeaderEntry, LlmConfig, LlmConfigView, Persona,
    activate_prompt_preset_in_config, active_prompt_preset, default_provider_base_url,
    delete_prompt_preset_from_config, effective_context_window, ensure_connection_profiles,
    ensure_personas, is_local_provider, merge_settings, new_persona_id, new_profile_id,
    normalize_api_format, normalize_cache_ttl, normalize_global_variables,
    normalize_instruct_role, normalize_provider, normalize_stop_strings, parse_custom_headers,
    parse_extra_body, parse_optional_bool, parse_optional_max_tokens, parse_optional_number,
    parse_optional_reasoning_effort, parse_optional_u32, parse_optional_u64, parse_world_book_list,
    profile_secret_key, prompt_budget, prompt_preset_library_json, provider_api_format,
    provider_label, provider_secret_key, provider_status_base_url,
    sync_active_profile_from_config, upsert_prompt_preset,
};
use crate::model::{CharacterDto, ChatMessageDto};
use crate::prompt::{PromptAssembly, PromptModules, PromptPreset, assemble_prompt_with_modules};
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
static GENERATION_NOTIFY: OnceLock<tokio::sync::Notify> = OnceLock::new();
static TOOL_TURNS: OnceLock<Mutex<HashMap<String, PendingToolTurn>>> = OnceLock::new();

#[derive(Clone, Serialize)]
struct GenerationSnapshot {
    text: String,
    status: String,
    error: Option<String>,
    chat: Option<String>,
    tool_calls: Option<String>,
    events: Vec<Value>,
    appended: Option<Vec<Value>>,
}

#[derive(Clone)]
struct SpeakerInfo {
    id: String,
    name: String,
}

#[derive(Clone)]
enum GenerationTarget {
    /// Appends a new message. `is_user` selects the author (impersonate).
    Append { is_user: bool },
    /// Appends a new message authored by a group member.
    GroupAppend { speaker: SpeakerInfo },
    /// Adds a new candidate to an existing assistant message.
    Swipe {
        message_index: usize,
        speaker: Option<SpeakerInfo>,
    },
    /// Appends generated text to an existing message (continue).
    Continue {
        message_index: usize,
        speaker: Option<SpeakerInfo>,
    },
    /// Returns generated user text to the input draft without saving a message.
    Draft,
}

struct ResolvedPromptTarget {
    character: CharacterDto,
    config: LlmConfig,
    prompt_override: Option<String>,
    group: Option<groups::Group>,
    meta: chat_meta::ChatPromptMeta,
}

#[derive(Clone)]
struct PendingToolTurn {
    state: Arc<AppState>,
    character: String,
    file: String,
    assistant_name: String,
    config: LlmConfig,
    api_key: String,
    session_id: String,
    messages: Vec<Value>,
    generation_action: Option<String>,
    tools: Vec<Value>,
    cancel: Arc<AtomicBool>,
    turn_entries: Vec<Value>,
}

fn tool_turns() -> &'static Mutex<HashMap<String, PendingToolTurn>> {
    TOOL_TURNS.get_or_init(|| Mutex::new(HashMap::new()))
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

fn generation_notify() -> &'static tokio::sync::Notify {
    GENERATION_NOTIFY.get_or_init(tokio::sync::Notify::new)
}

#[derive(Serialize)]
struct GenerationChunk {
    delta: String,
    offset: usize,
    status: String,
    error: Option<String>,
    chat: Option<String>,
    tool_calls: Option<String>,
    events: Vec<Value>,
    event_offset: usize,
    appended: Option<Vec<Value>>,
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
    if crate::config::provider_supports_custom_endpoint(&provider) {
        let raw = match source.get("base_url") {
            Some(value) => value
                .as_str()
                .ok_or_else(|| "base_url 需要是字符串".to_string())?
                .trim()
                .to_string(),
            None => config.base_url.trim().to_string(),
        };
        let raw = if raw.is_empty() && is_local_provider(&provider) {
            default_provider_base_url(&provider)
        } else {
            raw
        };
        if raw.is_empty() {
            return Err("Base URL 不能为空".to_string());
        }
        provider::validate_endpoint_url(&raw)?;
        config.base_url = raw;
        config.api_format = normalize_api_format(&config.api_format)?.to_string();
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
            if let Some(profile_id) = config.active_connection_profile_id.as_deref() {
                state
                    .write_secret(&profile_secret_key(profile_id), api_key)
                    .await?;
            }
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
    if let Some(value) = source.get("min_p") {
        config.min_p = parse_optional_number(value, "min_p", 0.0, 1.0)?;
    }
    if let Some(value) = source.get("top_a") {
        config.top_a = parse_optional_number(value, "top_a", 0.0, 1.0)?;
    }
    if let Some(value) = source.get("typical_p") {
        config.typical_p = parse_optional_number(value, "typical_p", 0.0, 1.0)?;
    }
    if let Some(value) = source.get("repetition_penalty") {
        config.repetition_penalty =
            parse_optional_number(value, "repetition_penalty", 0.0, 10.0)?;
    }
    if let Some(value) = source.get("seed") {
        config.seed = parse_optional_u64(value, "seed", u64::MAX)?;
    }
    if let Some(value) = source.get("cfg_scale") {
        config.cfg_scale = parse_optional_number(value, "cfg_scale", 0.0, 10.0)?;
    }
    if let Some(value) = source.get("logprobs") {
        config.logprobs = parse_optional_bool(value, "logprobs")?;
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
    if let Some(value) = source.get("min_p") {
        config.min_p = parse_optional_number(value, "min_p", 0.0, 1.0)?;
    }
    if let Some(value) = source.get("top_a") {
        config.top_a = parse_optional_number(value, "top_a", 0.0, 1.0)?;
    }
    if let Some(value) = source.get("typical_p") {
        config.typical_p = parse_optional_number(value, "typical_p", 0.0, 1.0)?;
    }
    if let Some(value) = source.get("repetition_penalty") {
        config.repetition_penalty =
            parse_optional_number(value, "repetition_penalty", 0.0, 10.0)?;
    }
    if let Some(value) = source.get("seed") {
        config.seed = parse_optional_u64(value, "seed", u64::MAX)?;
    }
    if let Some(value) = source.get("cfg_scale") {
        config.cfg_scale = parse_optional_number(value, "cfg_scale", 0.0, 10.0)?;
    }
    if let Some(value) = source.get("logprobs") {
        config.logprobs = parse_optional_bool(value, "logprobs")?;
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
    if let Some(value) = source.get("author_note") {
        config.author_note = merge_settings(&config.author_note, value, "author_note")?;
        config.author_note.role = normalize_instruct_role(&config.author_note.role)?;
        if config.author_note.depth > 1000 {
            return Err("Author's Note 深度不能超过 1000".to_string());
        }
        if config.author_note.content.len() > 32_000 {
            return Err("Author's Note 内容过长".to_string());
        }
    }
    if let Some(value) = source.get("context_template") {
        config.context_template = merge_settings(&config.context_template, value, "context_template")?;
        if let Some(max_messages) = config.context_template.max_messages
            && max_messages > 10_000
        {
            return Err("上下文模板最大消息数不能超过 10000".to_string());
        }
        if let Some(window) = config.context_template.context_window
            && !(256..=1_000_000).contains(&window)
        {
            return Err("上下文模板窗口超出范围".to_string());
        }
    }
    if let Some(value) = source.get("instruct_mode") {
        config.instruct_mode = merge_settings(&config.instruct_mode, value, "instruct_mode")?;
        let fields = [
            &config.instruct_mode.system_sequence,
            &config.instruct_mode.user_sequence,
            &config.instruct_mode.assistant_sequence,
            &config.instruct_mode.system_suffix,
            &config.instruct_mode.user_suffix,
            &config.instruct_mode.assistant_suffix,
        ];
        if fields.iter().any(|field| field.len() > 2_000) {
            return Err("Instruct Mode 序列过长".to_string());
        }
        let names = [
            &config.instruct_mode.system_name,
            &config.instruct_mode.user_name,
            &config.instruct_mode.assistant_name,
        ];
        if names.iter().any(|field| field.len() > 256) {
            return Err("Instruct Mode 名称过长".to_string());
        }
        if config.instruct_mode.stop_sequence.len() > 512 {
            return Err("Instruct Mode 停止序列过长".to_string());
        }
    }
    if let Some(value) = source.get("utility_prompts") {
        config.utility_prompts = merge_settings(&config.utility_prompts, value, "utility_prompts")?;
        let prompts = [
            &config.utility_prompts.continue_prompt,
            &config.utility_prompts.impersonate_prompt,
            &config.utility_prompts.nudge_prompt,
            &config.utility_prompts.summarize_prompt,
        ];
        if prompts.iter().any(|prompt| prompt.len() > 32_000) {
            return Err("Utility Prompt 内容过长".to_string());
        }
    }
    if let Some(value) = source.get("stop_strings") {
        config.stop_strings = normalize_stop_strings(value)?;
    }
    if let Some(value) = source.get("summary") {
        config.summary = merge_settings(&config.summary, value, "summary")?;
        if config.summary.depth > 1000 {
            return Err("摘要注入深度不能超过 1000".to_string());
        }
    }
    if let Some(value) = source.get("global_variables") {
        config.global_variables = normalize_global_variables(value)?;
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
    if source.contains_key("user_name") || source.contains_key("persona") {
        if let Some(active_id) = config.active_persona_id.clone()
            && let Some(persona) = config
                .personas
                .iter_mut()
                .find(|persona| persona.id == active_id)
        {
            persona.name = config.user_name.clone();
            persona.description = config.persona.clone();
        }
    }
    Ok(())
}

fn prepare_config_for_write(config: &mut LlmConfig) {
    ensure_personas(config);
    ensure_connection_profiles(config);
    sync_active_profile_from_config(config);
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
    prepare_config_for_write(&mut config);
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
    let config = state.read_config().await;
    let api_key = if !request.api_key.trim().is_empty() {
        request.api_key.trim().to_string()
    } else if normalize_provider(&config.provider).ok().as_deref() == Some(provider.as_str()) {
        state.read_active_api_key(&config).await?
    } else {
        state
            .read_secret(&provider_secret_key(&provider))
            .await?
            .unwrap_or_default()
    };
    let body = if crate::config::provider_supports_custom_endpoint(&provider) {
        let format = normalize_api_format(&request.api_format)?;
        let url = if request.base_url.trim().is_empty() && is_local_provider(&provider) {
            default_provider_base_url(&provider)
        } else {
            request.base_url.trim().to_string()
        };
        if url.is_empty() {
            return Err("Base URL 不能为空".to_string());
        }
        provider::validate_endpoint_url(&url)?;
        provider::fetch_models(
            &provider,
            format,
            &url,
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

async fn resolve_prompt_target(
    state: &AppState,
    base_config: LlmConfig,
    character: &str,
    file: &str,
    requested_speaker: Option<&str>,
) -> Result<ResolvedPromptTarget, String> {
    let bindings = bindings::load_bindings(state, character, file)
        .await
        .unwrap_or_default();
    let mut config = base_config;
    bindings::apply_bindings_to_config(&mut config, &bindings);
    if let Some(persona_world) = config
        .active_persona()
        .map(|persona| persona.world_book.trim().to_string())
        .filter(|value| !value.is_empty())
    {
        bindings::add_world_book(&mut config.active_world_books, Some(&persona_world));
    }
    let prompt_override = bindings::prompt_override_of(&bindings);
    let meta = chat_meta::read_prompt_meta(state, character, file).await;
    if let Ok(group) = groups::load_group(state, character).await {
        let member = groups::choose_speaker_for_chat(state, &group, file, requested_speaker).await?;
        let (character_dto, member) =
            groups::group_character_for_speaker(state, &group, Some(&member.character)).await?;
        let _ = member;
        bindings::add_world_book(
            &mut config.active_world_books,
            bindings::linked_world_of_character(&character_dto).as_deref(),
        );
        Ok(ResolvedPromptTarget {
            character: character_dto,
            config,
            prompt_override,
            group: Some(group),
            meta: meta.clone(),
        })
    } else {
        let character_dto = state.get_character(character).await?;
        bindings::add_world_book(
            &mut config.active_world_books,
            bindings::linked_world_of_character(&character_dto).as_deref(),
        );
        Ok(ResolvedPromptTarget {
            character: character_dto,
            config,
            prompt_override,
            group: None,
            meta,
        })
    }
}

fn prompt_modules(config: &LlmConfig, meta: &chat_meta::ChatPromptMeta) -> PromptModules {
    PromptModules {
        author_note: config.author_note.clone(),
        context_template: config.context_template.clone(),
        instruct_mode: config.instruct_mode.clone(),
        summary: config.summary.clone(),
        summary_text: meta.summary.clone(),
        chat_variables: meta
            .variables
            .iter()
            .map(|(key, value)| (key.clone(), value.clone()))
            .collect::<HashMap<_, _>>(),
        global_variables: config
            .global_variables
            .iter()
            .map(|(key, value)| (key.clone(), value.clone()))
            .collect::<HashMap<_, _>>(),
    }
}

async fn assemble_for_resolved(
    state: &AppState,
    resolved: &ResolvedPromptTarget,
    history: &[ChatMessageDto],
    trim: bool,
) -> PromptAssembly {
    let books = load_books(&state.root, &resolved.config.active_world_books).await;
    let user_name = resolved.config.effective_user_name();
    let persona = resolved.config.effective_persona();
    let history = if resolved.group.is_some() {
        groups::group_history_messages(history, &resolved.character.name)
    } else {
        history.to_vec()
    };
    let modules = prompt_modules(&resolved.config, &resolved.meta);
    let mut assembly = assemble_prompt_with_modules(
        &resolved.character,
        &persona,
        &user_name,
        &resolved.config.model,
        &history,
        &books,
        &resolved.config.world_info,
        active_prompt_preset(&resolved.config),
        &modules,
    );
    if let Some(override_text) = resolved
        .prompt_override
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty())
    {
        assembly.messages.push(json!({
            "role": "system",
            "content": override_text
        }));
    }
    if trim {
        assembly.trim_to_budget(prompt_budget(&resolved.config));
    }
    assembly
}

fn apply_message_speaker(message: &mut Value, speaker: Option<&SpeakerInfo>) {
    let Some(speaker) = speaker else {
        return;
    };
    if let Some(object) = message.as_object_mut() {
        object.insert("name".to_string(), json!(speaker.name));
        object.insert(
            "original_avatar".to_string(),
            json!(groups::st_avatar_name(&speaker.id)),
        );
        let extra = object.entry("extra").or_insert_with(|| json!({}));
        if !extra.is_object() {
            *extra = json!({});
        }
        if let Some(extra) = extra.as_object_mut() {
            extra.insert("tavern_nsh_speaker".to_string(), json!(speaker.id));
            extra.insert("tavern_nsh_speaker_name".to_string(), json!(speaker.name));
        }
    }
}

async fn send_message_impl(
    state: &Arc<AppState>,
    character: String,
    file: String,
    text: String,
    attachments: Option<Value>,
    tools: Option<Vec<Value>>,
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
    let resolved = resolve_prompt_target(state, config, &character, &file, None).await?;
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
    start_generation_inner(
        state.clone(),
        character,
        file,
        resolved,
        history,
        GenerationTarget::Append { is_user: false },
        None,
        None,
        tools,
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
    let api_key = state.read_active_api_key(&config).await?;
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

fn insert_message_extra(message: &mut Value, key: &str, value: Value) -> Result<(), String> {
    let object = message
        .as_object_mut()
        .ok_or_else(|| "消息格式无效".to_string())?;
    let extra = object.entry("extra".to_string()).or_insert_with(|| json!({}));
    if !extra.is_object() {
        *extra = json!({});
    }
    extra
        .as_object_mut()
        .expect("extra object")
        .insert(key.to_string(), value);
    Ok(())
}

async fn attach_extra_to_last_message(
    state: &AppState,
    character: &str,
    file: &str,
    key: &str,
    value: Value,
) -> Result<(), String> {
    let path = chat_file_path(&state.root, character, file)?;
    let mut lines = read_chat_lines(&path).await?;
    if lines.len() < 2 {
        return Ok(());
    }
    let line_index = lines.len() - 1;
    let mut message: Value =
        serde_json::from_str(&lines[line_index]).map_err(|error| error.to_string())?;
    insert_message_extra(&mut message, key, value)?;
    lines[line_index] = serde_json::to_string(&message).map_err(|error| error.to_string())?;
    write_chat_lines(&path, &lines).await
}

fn token_probability_values(tokens: &[provider::TokenProbability]) -> Option<Value> {
    if tokens.is_empty() {
        return None;
    }
    serde_json::to_value(tokens).ok()
}

fn provider_usage_value(usage: &provider::StreamUsage) -> Option<Value> {
    if usage.is_empty() {
        return None;
    }
    let mut object = serde_json::Map::new();
    if let Some(value) = usage.prompt_tokens {
        object.insert("prompt_tokens".to_string(), json!(value));
    }
    if let Some(value) = usage.cached_tokens {
        object.insert("cached_tokens".to_string(), json!(value));
    }
    if let Some(value) = usage.completion_tokens {
        object.insert("completion_tokens".to_string(), json!(value));
    }
    if let Some(value) = usage.cache_hit_rate() {
        object.insert("cache_hit_rate".to_string(), json!(value));
    }
    Some(Value::Object(object))
}

#[cfg(test)]
async fn commit_generated_reply(
    state: &Arc<AppState>,
    character: &str,
    file: &str,
    target: &GenerationTarget,
    text: &str,
    generation_action: Option<&str>,
) -> Result<String, String> {
    commit_generated_reply_with_tokens(
        state,
        character,
        file,
        target,
        text,
        generation_action,
        &[],
        &provider::StreamUsage::default(),
    )
    .await
}

async fn commit_generated_reply_with_tokens(
    state: &Arc<AppState>,
    character: &str,
    file: &str,
    target: &GenerationTarget,
    text: &str,
    generation_action: Option<&str>,
    token_probabilities: &[provider::TokenProbability],
    usage: &provider::StreamUsage,
) -> Result<String, String> {
    let usage_value = provider_usage_value(usage);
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
            let mut chat = chat_store::add_message(
                state,
                character,
                file,
                *is_user,
                text,
                generation_action,
            )
            .await?;
            if !is_user {
                let mut changed = false;
                if let Some(tokens) = token_probability_values(token_probabilities) {
                    attach_extra_to_last_message(
                        state,
                        character,
                        file,
                        "token_probabilities",
                        tokens,
                    )
                    .await?;
                    changed = true;
                }
                if let Some(usage) = usage_value.clone() {
                    attach_extra_to_last_message(state, character, file, "usage", usage)
                        .await?;
                    changed = true;
                }
                if changed {
                    chat = chat_store::read_chat_value(state, character, file).await?;
                }
            }
            serde_json::to_string(&chat).map_err(|error| error.to_string())
        }
        GenerationTarget::GroupAppend { speaker } => {
            let mut chat = chat_store::add_message_with_speaker(
                state,
                character,
                file,
                false,
                text,
                generation_action,
                Some((&speaker.id, &speaker.name)),
            )
            .await?;
            if token_probability_values(token_probabilities).is_some()
                || usage_value.is_some()
            {
                if let Some(tokens) = token_probability_values(token_probabilities) {
                    attach_extra_to_last_message(
                        state,
                        character,
                        file,
                        "token_probabilities",
                        tokens,
                    )
                    .await?;
                }
                if let Some(usage) = usage_value.clone() {
                    attach_extra_to_last_message(state, character, file, "usage", usage)
                        .await?;
                }
                chat = chat_store::read_chat_value(state, character, file).await?;
            }
            serde_json::to_string(&chat).map_err(|error| error.to_string())
        }
        GenerationTarget::Swipe {
            message_index,
            speaker,
        } => {
            let path = chat_file_path(&state.root, character, file)?;
            let mut lines = read_chat_lines(&path).await?;
            let line_index = message_index + 1;
            if line_index >= lines.len() {
                return Err("消息不存在".to_string());
            }
            let mut message: Value =
                serde_json::from_str(&lines[line_index]).map_err(|error| error.to_string())?;
            apply_message_speaker(&mut message, speaker.as_ref());
            insert_swipe_into_message(&mut message, text)?;
            if let Some(tokens) = token_probability_values(token_probabilities) {
                insert_message_extra(&mut message, "token_probabilities", tokens)?;
            }
            if let Some(usage) = usage_value.clone() {
                insert_message_extra(&mut message, "usage", usage)?;
            }
            lines[line_index] =
                serde_json::to_string(&message).map_err(|error| error.to_string())?;
            write_chat_lines(&path, &lines).await?;
            let chat = chat_store::read_chat_value(state, character, file).await?;
            serde_json::to_string(&chat).map_err(|error| error.to_string())
        }
        GenerationTarget::Continue {
            message_index,
            speaker,
        } => {
            let path = chat_file_path(&state.root, character, file)?;
            let mut lines = read_chat_lines(&path).await?;
            let line_index = message_index + 1;
            if line_index >= lines.len() {
                return Err("消息不存在".to_string());
            }
            let mut message: Value =
                serde_json::from_str(&lines[line_index]).map_err(|error| error.to_string())?;
            apply_message_speaker(&mut message, speaker.as_ref());
            append_to_message_content(&mut message, text)?;
            if let Some(tokens) = token_probability_values(token_probabilities) {
                let mut merged = message
                    .get("extra")
                    .and_then(|extra| extra.get("token_probabilities"))
                    .and_then(Value::as_array)
                    .cloned()
                    .unwrap_or_default();
                if let Some(items) = tokens.as_array() {
                    merged.extend(items.iter().cloned());
                }
                insert_message_extra(&mut message, "token_probabilities", Value::Array(merged))?;
            }
            if let Some(usage) = usage_value.clone() {
                insert_message_extra(&mut message, "usage", usage)?;
            }
            chat_store::set_generation_action(&mut message, generation_action);
            lines[line_index] =
                serde_json::to_string(&message).map_err(|error| error.to_string())?;
            write_chat_lines(&path, &lines).await?;
            let chat = chat_store::read_chat_value(state, character, file).await?;
            serde_json::to_string(&chat).map_err(|error| error.to_string())
        }
    }
}

fn assistant_text_entry(name: &str, text: &str) -> Value {
    json!({
        "name": name,
        "is_user": false,
        "is_system": false,
        "send_date": "",
        "mes": text,
        "extra": {},
    })
}

fn reasoning_entry(name: &str, text: &str, streaming: bool) -> Value {
    let mut entry = json!({
        "entry_type": "reasoning",
        "name": name,
        "is_user": false,
        "is_system": false,
        "send_date": "",
        "mes": text,
        "extra": {},
    });
    if streaming {
        entry["streaming"] = json!(true);
    }
    entry
}

fn text_block_entries(name: &str, text: &str) -> Vec<Value> {
    crate::model::split_text_blocks(text)
        .into_iter()
        .map(|block| {
            if block.reasoning {
                reasoning_entry(name, &block.text, false)
            } else {
                assistant_text_entry(name, &block.text)
            }
        })
        .collect()
}

fn tool_call_entry(call: &provider::ToolCall) -> Value {
    json!({
        "entry_type": "tool_call",
        "tool_call_id": call.id,
        "tool_name": call.name,
        "arguments": call.arguments,
        "name": "",
        "is_user": false,
        "is_system": false,
        "send_date": "",
        "mes": "",
        "extra": {},
    })
}

fn tool_result_ok(content: &str) -> bool {
    serde_json::from_str::<Value>(content)
        .ok()
        .and_then(|value| {
            value
                .get("ok")
                .and_then(Value::as_bool)
        })
        .unwrap_or(true)
}

fn tool_result_entry(tool_call_id: &str, tool_name: &str, content: &str) -> Value {
    json!({
        "entry_type": "tool_result",
        "tool_call_id": tool_call_id,
        "tool_name": tool_name,
        "content": content,
        "ok": tool_result_ok(content),
        "name": "",
        "is_user": false,
        "is_system": false,
        "send_date": "",
        "mes": "",
        "extra": {},
    })
}

fn attach_outcome_meta(entry: &mut Value, outcome: &provider::StreamOutcome) {
    let Some(object) = entry.as_object_mut() else {
        return;
    };
    let extra = object.entry("extra".to_string()).or_insert_with(|| json!({}));
    if !extra.is_object() {
        *extra = json!({});
    }
    let extra = extra.as_object_mut().expect("extra object");
    if let Some(tokens) = token_probability_values(&outcome.logprobs) {
        extra.insert("token_probabilities".to_string(), tokens);
    }
    if let Some(usage) = provider_usage_value(&outcome.usage) {
        extra.insert("usage".to_string(), usage);
    }
}

fn transcript_entries_have_content(entries: &[Value]) -> bool {
    entries.iter().any(|entry| {
        matches!(
            entry.get("entry_type").and_then(Value::as_str),
            Some("tool_call") | Some("tool_result")
        ) || entry
            .get("mes")
            .and_then(Value::as_str)
            .is_some_and(|text| !text.trim().is_empty())
    })
}

fn push_generation_events(stream_id: &str, events: Vec<Value>) {
    if events.is_empty() {
        return;
    }
    update_generation(stream_id, |snapshot| {
        snapshot.events.extend(events);
    });
}

struct LiveBlockParser {
    stream_id: String,
    name: String,
    buffer: String,
    in_reasoning: bool,
    current_kind: Option<bool>,
    pending_ws: String,
    next_block_id: usize,
    ended: bool,
}

impl LiveBlockParser {
    fn new(stream_id: String, name: String) -> Self {
        Self {
            stream_id,
            name,
            buffer: String::new(),
            in_reasoning: false,
            current_kind: None,
            pending_ws: String::new(),
            next_block_id: 1,
            ended: false,
        }
    }

    fn emit(&self, events: Vec<Value>) {
        push_generation_events(&self.stream_id, events);
    }

    fn start_block(&mut self, reasoning: bool, events: &mut Vec<Value>) -> String {
        let id = format!("b{}", self.next_block_id);
        self.next_block_id += 1;
        self.current_kind = Some(reasoning);
        events.push(json!({
            "kind": "block_start",
            "id": id,
            "entry_type": if reasoning { "reasoning" } else { "message" },
            "name": self.name,
        }));
        id
    }

    fn append_text(&mut self, text: &str, events: &mut Vec<Value>) {
        if text.is_empty() {
            return;
        }
        let kind = self.in_reasoning;
        if self.current_kind != Some(kind) {
            let Some(first_non_ws) = text.char_indices().find(|(_, ch)| !ch.is_whitespace()) else {
                self.pending_ws.push_str(text);
                return;
            };
            let (byte_index, _) = first_non_ws;
            self.pending_ws.push_str(&text[..byte_index]);
            let block_id = self.start_block(kind, events);
            let mut delta = std::mem::take(&mut self.pending_ws);
            delta.push_str(&text[byte_index..]);
            events.push(json!({
                "kind": "block_delta",
                "id": block_id,
                "delta": delta,
            }));
            return;
        }
        let id = format!("b{}", self.next_block_id.saturating_sub(1));
        events.push(json!({
            "kind": "block_delta",
            "id": id,
            "delta": text,
        }));
    }

    fn end_current(&mut self, events: &mut Vec<Value>) {
        if self.current_kind.is_some() {
            let id = format!("b{}", self.next_block_id.saturating_sub(1));
            self.current_kind = None;
            events.push(json!({
                "kind": "block_end",
                "id": id,
            }));
        }
        self.pending_ws.clear();
    }

    fn handle_tag(&mut self, closing: bool, tag: &str, events: &mut Vec<Value>) {
        if closing {
            if self.in_reasoning {
                self.end_current(events);
                self.in_reasoning = false;
            } else {
                self.append_text(tag, events);
            }
        } else if !self.in_reasoning {
            self.end_current(events);
            self.in_reasoning = true;
        } else {
            self.append_text(tag, events);
        }
    }

    fn match_tag(buffer: &str) -> Option<(usize, bool)> {
        const OPEN: [&str; 4] = [
            concat!("<", "think>"),
            concat!("<", "thinking>"),
            concat!("<", "reasoning>"),
            concat!("<", "thought>"),
        ];
        const CLOSE: [&str; 4] = [
            concat!("</", "think>"),
            concat!("</", "thinking>"),
            concat!("</", "reasoning>"),
            concat!("</", "thought>"),
        ];
        let head: String = buffer.chars().take(12).collect::<String>().to_ascii_lowercase();
        for tag in OPEN.iter() {
            if head.starts_with(tag) {
                return Some((tag.len(), false));
            }
        }
        for tag in CLOSE.iter() {
            if head.starts_with(tag) {
                return Some((tag.len(), true));
            }
        }
        None
    }

    fn is_tag_prefix(buffer: &str) -> bool {
        const TAGS: [&str; 8] = [
            concat!("<", "think>"),
            concat!("<", "thinking>"),
            concat!("<", "reasoning>"),
            concat!("<", "thought>"),
            concat!("</", "think>"),
            concat!("</", "thinking>"),
            concat!("</", "reasoning>"),
            concat!("</", "thought>"),
        ];
        let head: String = buffer.chars().take(12).collect::<String>().to_ascii_lowercase();
        TAGS.iter().any(|tag| tag.starts_with(&head))
    }

    fn push(&mut self, delta: &str) {
        self.buffer.push_str(delta);
        let mut events = Vec::new();
        loop {
            let Some(index) = self.buffer.find('<') else {
                let text = std::mem::take(&mut self.buffer);
                self.append_text(&text, &mut events);
                break;
            };
            if index > 0 {
                let text: String = self.buffer.drain(..index).collect();
                self.append_text(&text, &mut events);
                continue;
            }
            if let Some((len, closing)) = Self::match_tag(&self.buffer) {
                let tag: String = self.buffer.drain(..len).collect();
                self.handle_tag(closing, &tag, &mut events);
                continue;
            }
            if Self::is_tag_prefix(&self.buffer) {
                break;
            }
            self.buffer.remove(0);
            self.append_text("<", &mut events);
        }
        self.emit(events);
    }

    fn finish(&mut self) {
        if self.ended {
            return;
        }
        self.ended = true;
        let mut events = Vec::new();
        if !self.buffer.is_empty() {
            let text = std::mem::take(&mut self.buffer);
            self.append_text(&text, &mut events);
        }
        self.end_current(&mut events);
        self.emit(events);
    }
}

fn cleanup_tool_maps(stream_id: &str) {
    generation_cancel_map()
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner())
        .remove(stream_id);
    tool_turns()
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner())
        .remove(stream_id);
}

async fn commit_tool_turn_entries(
    state: &AppState,
    character: &str,
    file: &str,
    entries: &[Value],
    generation_action: Option<&str>,
) -> Result<Vec<Value>, String> {
    let mut prepared = Vec::with_capacity(entries.len());
    for entry in entries {
        let mut value = entry.clone();
        let entry_type = value
            .get("entry_type")
            .and_then(Value::as_str)
            .unwrap_or("message")
            .to_string();
        if matches!(entry_type.as_str(), "tool_call" | "tool_result" | "reasoning") {
            if let Some(object) = value.as_object_mut() {
                object.remove("streaming");
            }
            prepared.push(value);
            continue;
        }
        if let Some(object) = value.as_object_mut() {
            object.remove("streaming");
            if object
                .get("entry_type")
                .and_then(Value::as_str)
                == Some("message")
            {
                object.remove("entry_type");
            }
            let mes = object
                .get("mes")
                .and_then(Value::as_str)
                .unwrap_or("")
                .to_string();
            let transformed =
                regex_scripts::apply_for_target(&state.root, &mes, "ai").await;
            object.insert("mes".to_string(), json!(transformed));
        }
        chat_store::set_generation_action(&mut value, generation_action);
        prepared.push(value);
    }
    chat_store::append_transcript_entries_projected(state, character, file, &prepared).await
}

fn spawn_tool_round(stream_id: String, pending: PendingToolTurn) {
    tokio::spawn(async move {
        let mut parser =
            LiveBlockParser::new(stream_id.clone(), pending.assistant_name.clone());
        let outcome = provider::stream_completion(
            &pending.config,
            &pending.api_key,
            &pending.messages,
            Some(&pending.tools),
            Some(&pending.session_id),
            pending.cancel.clone(),
            |delta| parser.push(delta),
        )
        .await;
        parser.finish();
        match outcome {
            Err(error) => {
                cleanup_tool_maps(&stream_id);
                finish_generation(&stream_id, "error", Some(error), None);
            }
            Ok(outcome) if outcome.cancelled => {
                let mut entries = pending.turn_entries.clone();
                let mut text_entries = text_block_entries(
                    &pending.assistant_name,
                    &outcome.text,
                );
                if let Some(last) = text_entries.last_mut() {
                    attach_outcome_meta(last, &outcome);
                }
                entries.extend(text_entries);
                let has_content = transcript_entries_have_content(&entries);
                cleanup_tool_maps(&stream_id);
                if !has_content {
                    finish_generation(
                        &stream_id,
                        "cancelled",
                        Some("已取消生成".to_string()),
                        None,
                    );
                } else {
                    match commit_tool_turn_entries(
                        &pending.state,
                        &pending.character,
                        &pending.file,
                        &entries,
                        pending.generation_action.as_deref(),
                    )
                    .await
                    {
                        Ok(appended) => finish_generation_with_commit(
                            &stream_id,
                            "cancelled",
                            Some("已取消生成，已保留部分回复".to_string()),
                            None,
                            Some(appended),
                        ),
                        Err(error) => finish_generation(
                            &stream_id,
                            "error",
                            Some(format!("保存部分回复失败：{error}")),
                            None,
                        ),
                    }
                }
            }
            Ok(outcome) if !outcome.tool_calls.is_empty() => {
                let (clean_text, _) = crate::model::split_reasoning(&outcome.text);
                let assistant_content = if clean_text.trim().is_empty() {
                    Value::Null
                } else {
                    json!(clean_text)
                };
                let tool_calls_json: Vec<Value> = outcome
                    .tool_calls
                    .iter()
                    .map(|call| {
                        json!({
                            "id": call.id,
                            "type": "function",
                            "function": {
                                "name": call.name,
                                "arguments": call.arguments,
                            }
                        })
                    })
                    .collect();
                let mut updated = pending;
                let text_entries = text_block_entries(
                    &updated.assistant_name,
                    &outcome.text,
                );
                updated.turn_entries.extend(text_entries);
                let mut events = Vec::new();
                for call in &outcome.tool_calls {
                    let entry = tool_call_entry(call);
                    updated.turn_entries.push(entry.clone());
                    events.push(json!({
                        "kind": "entry_add",
                        "id": format!("tool:{}", call.id),
                        "entry": entry,
                    }));
                }
                updated.messages.push(json!({
                    "role": "assistant",
                    "content": assistant_content,
                    "tool_calls": tool_calls_json,
                }));
                let descriptors: Vec<Value> = outcome
                    .tool_calls
                    .iter()
                    .map(|call| {
                        json!({
                            "id": call.id,
                            "name": call.name,
                            "arguments": call.arguments,
                        })
                    })
                    .collect();
                let descriptor_text =
                    serde_json::to_string(&descriptors)
                        .unwrap_or_else(|_| "[]".to_string());
                tool_turns()
                    .lock()
                    .unwrap_or_else(|poisoned| poisoned.into_inner())
                    .insert(stream_id.clone(), updated);
                update_generation(&stream_id, |snapshot| {
                    snapshot.status = "tool_call".to_string();
                    snapshot.error = None;
                    snapshot.tool_calls = Some(descriptor_text);
                    snapshot.events.extend(events);
                });
            }
            Ok(outcome) => {
                let mut entries = pending.turn_entries.clone();
                let mut text_entries = text_block_entries(
                    &pending.assistant_name,
                    &outcome.text,
                );
                if let Some(last) = text_entries.last_mut() {
                    attach_outcome_meta(last, &outcome);
                }
                entries.extend(text_entries);
                let has_content = transcript_entries_have_content(&entries);
                cleanup_tool_maps(&stream_id);
                if !has_content {
                    finish_generation(
                        &stream_id,
                        "error",
                        Some("模型没有返回内容".to_string()),
                        None,
                    );
                } else {
                    match commit_tool_turn_entries(
                        &pending.state,
                        &pending.character,
                        &pending.file,
                        &entries,
                        pending.generation_action.as_deref(),
                    )
                    .await
                    {
                        Ok(appended) => finish_generation_with_commit(
                            &stream_id,
                            "done",
                            None,
                            None,
                            Some(appended),
                        ),
                        Err(error) => finish_generation(
                            &stream_id,
                            "error",
                            Some(format!("保存回复失败：{error}")),
                            None,
                        ),
                    }
                }
            }
        }
    });
}

async fn start_generation_inner(
    state: Arc<AppState>,
    character: String,
    file: String,
    resolved: ResolvedPromptTarget,
    history: Vec<ChatMessageDto>,
    target: GenerationTarget,
    tail_instruction: Option<String>,
    generation_action: Option<String>,
    tools: Option<Vec<Value>>,
) -> Result<String, String> {
    let assembly = assemble_for_resolved(&state, &resolved, &history, true).await;
    let config = resolved.config;
    let api_key = state.read_active_api_key(&config).await?;
    let mut wire_messages = assembly.messages;
    if let Some(instruction) = tail_instruction
        && !instruction.trim().is_empty()
    {
        // Request-only tail instruction; never persisted or inserted into the
        // stable prefix, so cached prefixes remain untouched.
        wire_messages.push(json!({ "role": "system", "content": instruction }));
    }
    let tools = tools.filter(|items| !items.is_empty());
    let assistant_name = resolved.character.name.clone();
    let session_id = chat_store::chat_session_id(&state, &character, &file).await?;
    let _request = provider::build_wire_request_with_tools(
        &config,
        &api_key,
        &wire_messages,
        Some(&session_id),
        tools.as_deref(),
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
                tool_calls: None,
                events: Vec::new(),
                appended: None,
            },
        );
    }
    let cancel = Arc::new(AtomicBool::new(false));
    generation_cancel_map()
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner())
        .insert(stream_id.clone(), cancel.clone());
    if let Some(tools) = tools {
        let pending = PendingToolTurn {
            state,
            character,
            file,
            assistant_name,
            config,
            api_key,
            session_id,
            messages: wire_messages,
            generation_action,
            tools,
            cancel,
            turn_entries: Vec::new(),
        };
        tool_turns()
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .insert(stream_id.clone(), pending.clone());
        spawn_tool_round(stream_id.clone(), pending);
        return Ok(stream_id);
    }
    let driver_stream_id = stream_id.clone();
    let spawn_stream_id = stream_id.clone();
    tokio::spawn(async move {
        let messages = wire_messages;
        let outcome = provider::stream_completion(
            &config,
            &api_key,
            &messages,
            None,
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
                    match commit_generated_reply_with_tokens(
                        &state,
                        &character,
                        &file,
                        &target,
                        &outcome.text,
                        generation_action.as_deref(),
                        &outcome.logprobs,
                        &outcome.usage,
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
                match commit_generated_reply_with_tokens(
                    &state,
                    &character,
                    &file,
                    &target,
                    &outcome.text,
                    generation_action.as_deref(),
                    &outcome.logprobs,
                    &outcome.usage,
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

async fn start_generation(
    state: Arc<AppState>,
    character: String,
    file: String,
    resolved: ResolvedPromptTarget,
    history: Vec<ChatMessageDto>,
    target: GenerationTarget,
    tail_instruction: Option<String>,
    generation_action: Option<String>,
) -> Result<String, String> {
    start_generation_inner(
        state,
        character,
        file,
        resolved,
        history,
        target,
        tail_instruction,
        generation_action,
        None,
    )
    .await
}

fn update_generation(stream_id: &str, update: impl FnOnce(&mut GenerationSnapshot)) {
    {
        let mut map = generation_map()
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        if let Some(state) = map.get_mut(stream_id) {
            update(state);
        }
    }
    generation_notify().notify_waiters();
}

async fn summarize_chat_impl(
    state: &AppState,
    character: &str,
    file: &str,
) -> Result<String, String> {
    let config = state.read_config().await;
    if config.base_url.trim().is_empty() || config.model.trim().is_empty() {
        return Err("请先在设置中配置模型接口".to_string());
    }
    let character_dto = state.get_character(character).await?;
    let chat = chat_store::read_chat_value(state, character, file).await?;
    let messages = chat_store::messages_from_chat_value(&chat);
    if messages.is_empty() {
        return Err("没有可总结的聊天内容".to_string());
    }
    let user_name = config.effective_user_name();
    let mut transcript = String::new();
    for message in &messages {
        let text = message.mes.trim();
        if text.is_empty() {
            continue;
        }
        let name = if message.name.trim().is_empty() {
            if message.is_user {
                user_name.as_str()
            } else {
                character_dto.name.as_str()
            }
        } else {
            message.name.as_str()
        };
        transcript.push_str(&format!("{name}: {text}\n"));
    }
    let chars: Vec<char> = transcript.chars().collect();
    if chars.len() > 16_000 {
        transcript = chars[chars.len() - 16_000..].iter().collect();
    }
    let instruction = crate::macros::expand_names(
        &config.utility_prompts.summarize_prompt,
        &user_name,
        &character_dto.name,
    );
    let prompt_messages = vec![
        json!({ "role": "system", "content": instruction }),
        json!({
            "role": "user",
            "content": format!("Conversation transcript:\n{}", transcript.trim())
        }),
    ];
    let api_key = state
        .read_secret(&provider_secret_key(&config.provider))
        .await?
        .unwrap_or_default();
    let session_id = chat_store::chat_session_id(state, character, file).await?;
    let cancel = Arc::new(AtomicBool::new(false));
    let outcome = provider::stream_completion(
        &config,
        &api_key,
        &prompt_messages,
        None,
        Some(&session_id),
        cancel,
        |_| {},
    )
    .await?;
    let (clean_summary, _) = crate::model::split_reasoning(&outcome.text);
    let summary = clean_summary.trim();
    if summary.is_empty() {
        return Err("模型没有返回摘要内容".to_string());
    }
    chat_meta::save_summary(state, character, file, summary).await
}

fn finish_generation(stream_id: &str, status: &str, error: Option<String>, chat: Option<String>) {
    finish_generation_with_commit(stream_id, status, error, chat, None);
}

fn finish_generation_with_commit(
    stream_id: &str,
    status: &str,
    error: Option<String>,
    chat: Option<String>,
    appended: Option<Vec<Value>>,
) {
    update_generation(stream_id, |state| {
        state.status = status.to_string();
        state.error = error;
        state.chat = chat;
        state.appended = appended;
    });
}

fn persona_library_json(config: &LlmConfig) -> Result<String, String> {
    serde_json::to_string(&json!({
        "active_id": config.active_persona_id,
        "personas": config.personas,
    }))
    .map_err(|error| error.to_string())
}

fn parse_default_context_window(value: &Value) -> Result<Option<u32>, String> {
    if value.is_null() {
        return Ok(None);
    }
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
    Ok(Some(parsed as u32))
}

fn parse_profile_patch(
    config: &LlmConfig,
    existing: Option<&ConnectionProfile>,
    value: &Value,
) -> Result<(ConnectionProfile, Option<String>), String> {
    let source = value
        .as_object()
        .ok_or_else(|| "连接配置数据需要是对象".to_string())?;
    let is_new = existing.is_none();
    let mut profile = match existing {
        Some(existing) => existing.clone(),
        None => ConnectionProfile::from_config(config, String::new(), "新连接".to_string()),
    };
    if let Some(name) = source.get("name") {
        let name = name
            .as_str()
            .ok_or_else(|| "name 需要是字符串".to_string())?
            .trim();
        if !name.is_empty() {
            profile.name = name.to_string();
        }
    }
    if profile.name.trim().is_empty() {
        profile.name = if is_new {
            "新连接".to_string()
        } else {
            "未命名连接".to_string()
        };
    }
    if let Some(value) = source.get("provider") {
        let raw = value
            .as_str()
            .ok_or_else(|| "provider 需要是字符串".to_string())?;
        profile.provider = normalize_provider(raw)?;
    } else if profile.provider.trim().is_empty() {
        profile.provider = "custom".to_string();
    }
    let provider = normalize_provider(&profile.provider)?;
    profile.provider = provider.clone();
    if let Some(value) = source.get("api_format") {
        let raw = value
            .as_str()
            .ok_or_else(|| "api_format 需要是字符串".to_string())?;
        profile.api_format = normalize_api_format(raw)?.to_string();
    } else if crate::config::provider_supports_custom_endpoint(&provider) {
        profile.api_format = normalize_api_format(&profile.api_format)?.to_string();
    } else {
        profile.api_format = provider_api_format(&provider, &profile.api_format)?.to_string();
    }
    if let Some(value) = source.get("base_url") {
        profile.base_url = value
            .as_str()
            .ok_or_else(|| "base_url 需要是字符串".to_string())?
            .trim()
            .to_string();
    }
    if provider == "custom" {
        if profile.base_url.trim().is_empty() && is_new {
            profile.base_url = "http://localhost:11434/v1".to_string();
        }
        if profile.base_url.trim().is_empty() {
            return Err("Base URL 不能为空".to_string());
        }
        provider::validate_endpoint_url(&profile.base_url)?;
    } else if is_local_provider(&provider) {
        if profile.base_url.trim().is_empty() {
            profile.base_url = default_provider_base_url(&provider);
        }
        provider::validate_endpoint_url(&profile.base_url)?;
    } else {
        profile.base_url = default_provider_base_url(&provider);
    }
    if let Some(value) = source.get("model") {
        profile.model = value
            .as_str()
            .ok_or_else(|| "model 需要是字符串".to_string())?
            .trim()
            .to_string();
    }
    if profile.model.trim().is_empty() && is_new {
        profile.model = "local-model".to_string();
    }
    if profile.model.trim().is_empty() {
        return Err("模型名称不能为空".to_string());
    }
    if let Some(value) = source.get("temperature") {
        profile.temperature = parse_optional_number(value, "temperature", 0.0, 2.0)?;
    }
    if let Some(value) = source.get("max_tokens") {
        profile.max_tokens = parse_optional_max_tokens(value)?;
    }
    if let Some(value) = source.get("top_p") {
        profile.top_p = parse_optional_number(value, "top_p", 0.0, 1.0)?;
    }
    if let Some(value) = source.get("frequency_penalty") {
        profile.frequency_penalty =
            parse_optional_number(value, "frequency_penalty", -2.0, 2.0)?;
    }
    if let Some(value) = source.get("presence_penalty") {
        profile.presence_penalty =
            parse_optional_number(value, "presence_penalty", -2.0, 2.0)?;
    }
    if let Some(value) = source.get("top_k") {
        profile.top_k = parse_optional_u32(value, "top_k", 0, 500)?;
    }
    if let Some(value) = source.get("min_p") {
        profile.min_p = parse_optional_number(value, "min_p", 0.0, 1.0)?;
    }
    if let Some(value) = source.get("top_a") {
        profile.top_a = parse_optional_number(value, "top_a", 0.0, 1.0)?;
    }
    if let Some(value) = source.get("typical_p") {
        profile.typical_p = parse_optional_number(value, "typical_p", 0.0, 1.0)?;
    }
    if let Some(value) = source.get("repetition_penalty") {
        profile.repetition_penalty =
            parse_optional_number(value, "repetition_penalty", 0.0, 10.0)?;
    }
    if let Some(value) = source.get("seed") {
        profile.seed = parse_optional_u64(value, "seed", u64::MAX)?;
    }
    if let Some(value) = source.get("cfg_scale") {
        profile.cfg_scale = parse_optional_number(value, "cfg_scale", 0.0, 10.0)?;
    }
    if let Some(value) = source.get("logprobs") {
        profile.logprobs = parse_optional_bool(value, "logprobs")?;
    }
    if let Some(value) = source.get("reasoning_effort") {
        profile.reasoning_effort = parse_optional_reasoning_effort(value)?;
    }
    if let Some(value) = source.get("include_reasoning") {
        profile.include_reasoning = parse_optional_bool(value, "include_reasoning")?;
    }
    if let Some(value) = source.get("custom_headers") {
        profile.custom_headers = parse_custom_headers(value)?;
    }
    if let Some(value) = source.get("extra_body") {
        profile.extra_body = parse_extra_body(value)?;
    }
    if let Some(value) = source.get("prompt_cache_ttl") {
        let ttl = value
            .as_str()
            .ok_or_else(|| "prompt_cache_ttl 需要是字符串".to_string())?;
        profile.prompt_cache_ttl = normalize_cache_ttl(ttl)?.to_string();
    }
    if let Some(value) = source.get("context_window") {
        profile.context_window = parse_default_context_window(value)?;
    }
    let api_key = source
        .get("api_key")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|key| !key.is_empty())
        .map(str::to_string);
    Ok((profile, api_key))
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


    pub async fn list_characters() -> Result<String, String> {
        let kernel = current_kernel().await?;
        let list = kernel.list_characters().await?;
        serde_json::to_string(&list).map_err(|error| error.to_string())
    }

    pub fn character_token_stats(fields_json: String) -> Result<String, String> {
        let fields: Value =
            serde_json::from_str(&fields_json).map_err(|error| error.to_string())?;
        let object = fields
            .as_object()
            .ok_or_else(|| "角色数据需要是对象".to_string())?;
        let data = object.get("data").and_then(Value::as_object).unwrap_or(object);
        let mut entries: Vec<Value> = Vec::new();
        let mut total = 0usize;
        let text_fields = [
            "description",
            "personality",
            "scenario",
            "first_mes",
            "mes_example",
            "system_prompt",
            "post_history_instructions",
            "creator_notes",
        ];
        for key in text_fields {
            let text = data.get(key).and_then(Value::as_str).unwrap_or("");
            let tokens = crate::prompt::estimate_tokens(text);
            total += tokens;
            entries.push(json!({
                "field": key,
                "tokens": tokens,
                "chars": text.chars().count()
            }));
        }
        let list_tokens = |key: &str| -> usize {
            data.get(key)
                .and_then(Value::as_array)
                .map(|items| {
                    items
                        .iter()
                        .filter_map(Value::as_str)
                        .map(crate::prompt::estimate_tokens)
                        .sum()
                })
                .unwrap_or(0)
        };
        let greetings = list_tokens("alternate_greetings");
        let group_greetings = list_tokens("group_only_greetings");
        let tags = list_tokens("tags");
        let book_text = data
            .get("character_book")
            .and_then(|book| book.get("entries"))
            .and_then(Value::as_array)
            .map(|entries| {
                entries
                    .iter()
                    .filter_map(|entry| entry.get("content").and_then(Value::as_str))
                    .map(crate::prompt::estimate_tokens)
                    .sum::<usize>()
            })
            .unwrap_or(0);
        total += greetings + group_greetings + tags + book_text;
        entries.push(json!({ "field": "alternate_greetings", "tokens": greetings, "chars": 0 }));
        entries.push(json!({ "field": "group_only_greetings", "tokens": group_greetings, "chars": 0 }));
        entries.push(json!({ "field": "character_book", "tokens": book_text, "chars": 0 }));
        entries.push(json!({ "field": "tags", "tokens": tags, "chars": 0 }));
        Ok(json!({
            "total_tokens": total,
            "fields": entries
        })
        .to_string())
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

    /// Returns the domain-owned file picker filter for a file kind.
    pub fn file_filter(kind: String) -> Result<String, String> {
        serde_json::to_string(&formats::file_filter(&kind)?).map_err(|error| error.to_string())
    }

    /// Returns the display/domain stem of a file name (without extension).
    pub fn file_stem(name: String) -> Result<String, String> {
        Ok(formats::file_stem(&name))
    }

    /// Tests whether a file name matches a list of allowed extensions.
    pub fn file_matches_extensions(
        name: String,
        extensions_json: String,
    ) -> Result<String, String> {
        let value: Value =
            serde_json::from_str(&extensions_json).map_err(|error| error.to_string())?;
        let extensions = formats::normalize_extensions(&value)?;
        serde_json::to_string(&formats::matches_extensions(&name, &extensions))
            .map_err(|error| error.to_string())
    }

    /// Normalizes extension filter lists (trim dots/case, dedupe).
    pub fn normalize_file_extensions(extensions_json: String) -> Result<String, String> {
        let value: Value =
            serde_json::from_str(&extensions_json).map_err(|error| error.to_string())?;
        let extensions = formats::normalize_extensions(&value)?;
        serde_json::to_string(&extensions).map_err(|error| error.to_string())
    }

    /// Checks whether bytes start with a PNG signature.
    pub fn is_png_bytes(bytes: Vec<u8>) -> Result<String, String> {
        serde_json::to_string(&formats::is_png_bytes(&bytes)).map_err(|error| error.to_string())
    }

    /// Resolves a preset into effective editable layers (defaults + disabled ids).
    pub fn prompt_layers_from_preset(preset_json: String) -> Result<String, String> {
        crate::prompt::effective_layers_json(&preset_json)
    }

    /// Normalizes the prompt-modules editor draft using Rust-owned defaults.
    pub fn normalize_prompt_modules_draft(draft_json: String) -> Result<String, String> {
        let value: Value =
            serde_json::from_str(&draft_json).map_err(|error| error.to_string())?;
        let patch = crate::config::normalize_prompt_modules_draft(&value)?;
        serde_json::to_string(&patch).map_err(|error| error.to_string())
    }

    /// Normalizes the world-entry editor draft using Rust-owned parsing defaults.
    pub fn normalize_world_entry_draft(draft_json: String) -> Result<String, String> {
        let value: Value =
            serde_json::from_str(&draft_json).map_err(|error| error.to_string())?;
        let patch = world_info::normalize_world_entry_draft(&value)?;
        serde_json::to_string(&patch).map_err(|error| error.to_string())
    }

    /// Parses optional non-negative integer input with Rust-owned validation.
    pub fn parse_optional_nonnegative_int(raw: String) -> Result<String, String> {
        let value = world_info::parse_optional_nonnegative_int_text(&raw);
        serde_json::to_string(&value).map_err(|error| error.to_string())
    }

    /// Returns canonical defaults for blank world-info entry/settings editors.
    pub fn world_info_editor_defaults() -> Result<String, String> {
        serde_json::to_string(&world_info::world_info_editor_defaults())
            .map_err(|error| error.to_string())
    }

    /// Normalizes the world-info settings editor draft using Rust-owned rules.
    pub fn normalize_world_info_settings_draft(draft_json: String) -> Result<String, String> {
        let value: Value =
            serde_json::from_str(&draft_json).map_err(|error| error.to_string())?;
        let patch = world_info::normalize_world_info_settings_draft(&value)?;
        serde_json::to_string(&patch).map_err(|error| error.to_string())
    }

    /// Normalizes the character-book entry editor draft using Rust-owned rules.
    pub fn normalize_character_book_entry_draft(draft_json: String) -> Result<String, String> {
        let value: Value =
            serde_json::from_str(&draft_json).map_err(|error| error.to_string())?;
        let entry = character_book::normalize_character_book_entry_draft(&value)?;
        serde_json::to_string(&entry).map_err(|error| error.to_string())
    }

    /// Provider/API-format capability catalog consumed by the settings UI.
    pub fn provider_settings_catalog() -> Result<String, String> {
        serde_json::to_string(&json!({
            "default_provider": config::default_provider(),
            "default_api_format": config::default_api_format(),
            "default_prompt_cache_ttl": config::default_prompt_cache_ttl(),
            "local_provider_ids": config::local_provider_ids(),
            "custom_endpoint_provider_ids": config::custom_endpoint_provider_ids(),
            "api_formats": config::supported_api_formats(),
            "cache_ttls": config::cache_ttl_options(),
            "reasoning_efforts": config::reasoning_effort_options(),
        }))
        .map_err(|error| error.to_string())
    }

    /// Canonical default config view owned by the Rust domain layer.
    pub fn config_defaults() -> Result<String, String> {
        serde_json::to_string(&storage::default_config_view())
            .map_err(|error| error.to_string())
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
        if !api_key.is_empty()
            && let Some(profile_id) = config.active_connection_profile_id.as_deref()
        {
            kernel
                .write_secret(&profile_secret_key(profile_id), api_key)
                .await?;
        }
        config.provider = "custom".to_string();
        config.api_format = "openai_compat".to_string();
        config.base_url = base_url;
        config.model = model;
        config.user_name = if user_name.is_empty() {
            "User".to_string()
        } else {
            user_name
        };
        if let Some(active_id) = config.active_persona_id.clone()
            && let Some(persona) = config
                .personas
                .iter_mut()
                .find(|persona| persona.id == active_id)
        {
            persona.name = config.user_name.clone();
        }
        prepare_config_for_write(&mut config);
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
        prepare_config_for_write(&mut config);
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
        prepare_config_for_write(&mut config);
        kernel.write_config(&config).await?;
        let view = build_config_view(&kernel, config).await?;
        serde_json::to_string(&view).map_err(|error| error.to_string())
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
        send_message_impl(&kernel, character, file, text, None, None).await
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
        send_message_impl(&kernel, character, file, text, Some(attachments), None).await
    }

    pub async fn send_message_with_tools(
        character: String,
        file: String,
        text: String,
        attachments_json: String,
        tools_json: String,
    ) -> Result<String, String> {
        let kernel = current_kernel().await?;
        let attachments = if attachments_json.trim().is_empty() {
            None
        } else {
            Some(
                serde_json::from_str::<Value>(&attachments_json)
                    .map_err(|error| format!("附件数据无效：{error}"))?,
            )
        };
        let tools: Value = serde_json::from_str(&tools_json)
            .map_err(|error| format!("工具定义无效：{error}"))?;
        let tools = tools
            .as_array()
            .cloned()
            .ok_or_else(|| "工具定义需要是数组".to_string())?;
        send_message_impl(
            &kernel,
            character,
            file,
            text,
            attachments,
            Some(tools),
        )
        .await
    }

    pub async fn regenerate_reply(character: String, file: String) -> Result<String, String> {
        let kernel = current_kernel().await?;
        let config = kernel.read_config().await;
        if config.base_url.trim().is_empty() || config.model.trim().is_empty() {
            return Err("请先在设置中配置模型接口".to_string());
        }
        let chat = chat_store::read_chat_value(&kernel, &character, &file).await?;
        let messages = chat_store::messages_from_chat_value(&chat);
        let Some(last_index) = crate::model::last_prompt_visible_index(&messages) else {
            return Err("没有可重新生成的消息".to_string());
        };
        let resolved =
            resolve_prompt_target(&kernel, config, &character, &file, None).await?;
        let last_is_assistant = !messages[last_index].is_user;
        let (history, target) = if last_is_assistant {
            (
                messages[..last_index].to_vec(),
                GenerationTarget::Swipe {
                    message_index: last_index,
                    speaker: None,
                },
            )
        } else {
            (messages, GenerationTarget::Append { is_user: false })
        };
        start_generation(
            kernel,
            character,
            file,
            resolved,
            history,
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
        let chat = chat_store::read_chat_value(&kernel, &character, &file).await?;
        let messages = chat_store::messages_from_chat_value(&chat);
        if crate::model::last_prompt_visible_index(&messages).is_none() {
            return Err("没有可续写的消息".to_string());
        }
        let resolved =
            resolve_prompt_target(&kernel, config, &character, &file, None).await?;
        let target = match crate::model::continue_target_index(&messages) {
            Some(index) => GenerationTarget::Continue {
                message_index: index,
                speaker: None,
            },
            None => GenerationTarget::Append { is_user: false },
        };
        let user_name = resolved.config.effective_user_name();
        let tail = Some(crate::macros::expand_names(
            &resolved.config.utility_prompts.continue_prompt,
            &user_name,
            &resolved.character.name,
        ));
        start_generation(
            kernel,
            character,
            file,
            resolved,
            messages,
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
        let chat = chat_store::read_chat_value(&kernel, &character, &file).await?;
        let messages = chat_store::messages_from_chat_value(&chat);
        let resolved =
            resolve_prompt_target(&kernel, config, &character, &file, None).await?;
        let user_name = resolved.config.effective_user_name();
        let tail = Some(crate::macros::expand_names(
            &resolved.config.utility_prompts.impersonate_prompt,
            &user_name,
            &resolved.character.name,
        ));
        start_generation(
            kernel,
            character,
            file,
            resolved,
            messages,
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
        let chat =
            chat_store::add_message(&kernel, &character, &file, true, "（旁白推进）", None).await?;
        let messages = chat_store::messages_from_chat_value(&chat);
        let resolved =
            resolve_prompt_target(&kernel, config, &character, &file, None).await?;
        let user_name = resolved.config.effective_user_name();
        let tail = Some(crate::macros::expand_names(
            &resolved.config.utility_prompts.nudge_prompt,
            &user_name,
            &resolved.character.name,
        ));
        start_generation(
            kernel,
            character,
            file,
            resolved,
            messages,
            GenerationTarget::Append { is_user: false },
            tail,
            Some("nudge".to_string()),
        )
        .await
    }

    pub async fn list_groups() -> Result<String, String> {
        let kernel = current_kernel().await?;
        groups::list_groups_json(&kernel).await
    }


    pub async fn save_group(group_json: String) -> Result<String, String> {
        let kernel = current_kernel().await?;
        let group = groups::save_group(&kernel, &group_json).await?;
        serde_json::to_string(&group).map_err(|error| error.to_string())
    }

    pub async fn delete_group(group_id: String) -> Result<(), String> {
        let kernel = current_kernel().await?;
        groups::delete_group(&kernel, &group_id).await
    }

    pub async fn export_group(group_id: String) -> Result<String, String> {
        let kernel = current_kernel().await?;
        groups::export_group_json(&kernel, &group_id)
    }

    pub async fn import_group(group_json: String) -> Result<String, String> {
        let kernel = current_kernel().await?;
        let group = groups::import_group_json(&kernel, &group_json).await?;
        serde_json::to_string(&group).map_err(|error| error.to_string())
    }

    pub async fn send_group_turn(
        group_id: String,
        file: String,
        speaker: String,
    ) -> Result<String, String> {
        let kernel = current_kernel().await?;
        let config = kernel.read_config().await;
        if config.base_url.trim().is_empty() || config.model.trim().is_empty() {
            return Err("请先在设置中配置模型接口".to_string());
        }
        let group = groups::load_group(&kernel, &group_id).await?;
        let requested = if speaker.trim().is_empty() {
            None
        } else {
            Some(speaker.trim())
        };
        let member = groups::choose_speaker_for_chat(&kernel, &group, &file, requested).await?;
        let saved = groups::persist_active_speaker(&kernel, &group, &file, &member).await?;
        let resolved = resolve_prompt_target(
            &kernel,
            config,
            &group_id,
            &file,
            saved.active_speaker.as_deref(),
        )
        .await?;
        let chat = chat_store::read_chat_value(&kernel, &group_id, &file).await?;
        let history = chat_store::messages_from_chat_value(&chat);
        let speaker_info = SpeakerInfo {
            id: member.character.clone(),
            name: member.name.clone(),
        };
        start_generation(
            kernel,
            group_id,
            file,
            resolved,
            history,
            GenerationTarget::GroupAppend {
                speaker: speaker_info,
            },
            None,
            None,
        )
        .await
    }

    pub async fn create_group_chat(
        group_id: String,
        first_message: String,
    ) -> Result<String, String> {
        let kernel = current_kernel().await?;
        let config = kernel.read_config().await;
        let user_name = config.effective_user_name();
        groups::create_group_chat(
            &kernel,
            &group_id,
            if first_message.trim().is_empty() {
                None
            } else {
                Some(first_message.as_str())
            },
            &user_name,
        )
        .await
    }

    pub async fn set_group_speaker(
        group_id: String,
        file: String,
        speaker_id: String,
    ) -> Result<String, String> {
        let kernel = current_kernel().await?;
        let group = groups::set_group_speaker(&kernel, &group_id, &file, &speaker_id).await?;
        serde_json::to_string(&group).map_err(|error| error.to_string())
    }

    pub async fn send_group_message(
        group_id: String,
        file: String,
        text: String,
        speaker: String,
    ) -> Result<String, String> {
        let kernel = current_kernel().await?;
        let text = text.trim();
        if text.is_empty() {
            return Err("消息不能为空".to_string());
        }
        let text = regex_scripts::apply_for_target(&kernel.root, text, "user").await;
        let text = text.trim();
        if text.is_empty() {
            return Err("消息不能为空".to_string());
        }
        let config = kernel.read_config().await;
        if config.base_url.trim().is_empty() || config.model.trim().is_empty() {
            return Err("请先在设置中配置模型接口".to_string());
        }
        let group = groups::load_group(&kernel, &group_id).await?;
        let requested = if speaker.trim().is_empty() {
            None
        } else {
            Some(speaker.trim())
        };
        let member =
            groups::choose_speaker_for_chat(&kernel, &group, &file, requested).await?;
        let saved = groups::persist_active_speaker(&kernel, &group, &file, &member).await?;
        let resolved = resolve_prompt_target(
            &kernel,
            config,
            &group_id,
            &file,
            saved.active_speaker.as_deref(),
        )
        .await?;
        let chat = chat_store::add_message(&kernel, &group_id, &file, true, text, None).await?;
        let history = chat_store::messages_from_chat_value(&chat);
        let speaker_info = SpeakerInfo {
            id: member.character.clone(),
            name: member.name.clone(),
        };
        start_generation(
            kernel,
            group_id,
            file,
            resolved,
            history,
            GenerationTarget::GroupAppend {
                speaker: speaker_info,
            },
            None,
            None,
        )
        .await
    }

    pub async fn regenerate_group_reply(
        group_id: String,
        file: String,
        speaker: String,
    ) -> Result<String, String> {
        let kernel = current_kernel().await?;
        let config = kernel.read_config().await;
        if config.base_url.trim().is_empty() || config.model.trim().is_empty() {
            return Err("请先在设置中配置模型接口".to_string());
        }
        let group = groups::load_group(&kernel, &group_id).await?;
        let chat = chat_store::read_chat_value(&kernel, &group_id, &file).await?;
        let messages = chat_store::messages_from_chat_value(&chat);
        let Some(last_index) = crate::model::last_prompt_visible_index(&messages) else {
            return Err("没有可重新生成的消息".to_string());
        };
        let last_is_assistant = !messages[last_index].is_user;
        let last_assistant = messages
            .iter()
            .rev()
            .find(|message| !message.is_user && !message.is_system);
        let requested_id = if !speaker.trim().is_empty() {
            Some(speaker.trim().to_string())
        } else {
            group.active_speaker.clone().or_else(|| {
                last_assistant.and_then(|message| {
                    groups::speaker_from_message(&group, message)
                        .map(|member| member.character.clone())
                })
            })
        };
        let member = groups::choose_speaker_for_chat(
            &kernel,
            &group,
            &file,
            requested_id.as_deref(),
        )
        .await?;
        let saved = groups::persist_active_speaker(&kernel, &group, &file, &member).await?;
        let resolved = resolve_prompt_target(
            &kernel,
            config,
            &group_id,
            &file,
            saved.active_speaker.as_deref(),
        )
        .await?;
        let speaker_info = SpeakerInfo {
            id: member.character.clone(),
            name: member.name.clone(),
        };
        let (history, target) = if last_is_assistant {
            (
                messages[..last_index].to_vec(),
                GenerationTarget::Swipe {
                    message_index: last_index,
                    speaker: Some(speaker_info),
                },
            )
        } else {
            (
                messages,
                GenerationTarget::GroupAppend {
                    speaker: speaker_info,
                },
            )
        };
        start_generation(
            kernel,
            group_id,
            file,
            resolved,
            history,
            target,
            None,
            None,
        )
        .await
    }

    pub async fn continue_group_reply(
        group_id: String,
        file: String,
        speaker: String,
    ) -> Result<String, String> {
        let kernel = current_kernel().await?;
        let config = kernel.read_config().await;
        if config.base_url.trim().is_empty() || config.model.trim().is_empty() {
            return Err("请先在设置中配置模型接口".to_string());
        }
        let group = groups::load_group(&kernel, &group_id).await?;
        let chat = chat_store::read_chat_value(&kernel, &group_id, &file).await?;
        let messages = chat_store::messages_from_chat_value(&chat);
        let Some(last_index) = crate::model::last_prompt_visible_index(&messages) else {
            return Err("没有可续写的消息".to_string());
        };
        let requested_id = if !speaker.trim().is_empty() {
            Some(speaker.trim().to_string())
        } else {
            group.active_speaker.clone().or_else(|| {
                groups::speaker_from_message(&group, &messages[last_index])
                    .map(|member| member.character.clone())
            })
        };
        let member = groups::choose_speaker_for_chat(
            &kernel,
            &group,
            &file,
            requested_id.as_deref(),
        )
        .await?;
        let saved = groups::persist_active_speaker(&kernel, &group, &file, &member).await?;
        let resolved = resolve_prompt_target(
            &kernel,
            config,
            &group_id,
            &file,
            saved.active_speaker.as_deref(),
        )
        .await?;
        let speaker_info = SpeakerInfo {
            id: member.character.clone(),
            name: member.name.clone(),
        };
        let target = match crate::model::continue_target_index(&messages) {
            Some(index) => GenerationTarget::Continue {
                message_index: index,
                speaker: Some(speaker_info),
            },
            None => GenerationTarget::GroupAppend {
                speaker: speaker_info,
            },
        };
        let tail = Some(
            "Continue the last assistant message from the exact point where it stopped. Output only the continuation, without repeating earlier text.".to_string(),
        );
        start_generation(
            kernel,
            group_id,
            file,
            resolved,
            messages,
            target,
            tail,
            Some("continue".to_string()),
        )
        .await
    }

    pub async fn list_personas() -> Result<String, String> {
        let kernel = current_kernel().await?;
        let config = kernel.read_config().await;
        persona_library_json(&config)
    }

    pub async fn save_persona(persona_json: String) -> Result<String, String> {
        let kernel = current_kernel().await?;
        let value: Value =
            serde_json::from_str(&persona_json).map_err(|error| format!("人设数据无效：{error}"))?;
        let source = value
            .as_object()
            .ok_or_else(|| "人设数据需要是对象".to_string())?;
        let mut config = kernel.read_config().await;
        let requested_id = source
            .get("id")
            .and_then(Value::as_str)
            .map(str::trim)
            .unwrap_or("")
            .to_string();
        let existing_index = if requested_id.is_empty() {
            None
        } else {
            config
                .personas
                .iter()
                .position(|persona| persona.id == requested_id)
        };
        let mut persona = match existing_index {
            Some(index) => config.personas[index].clone(),
            None => Persona {
                id: new_persona_id(),
                name: String::new(),
                description: String::new(),
                avatar: String::new(),
                color: "#6366f1".to_string(),
                world_book: String::new(),
            },
        };
        if let Some(value) = source.get("name").or_else(|| source.get("user_name")) {
            persona.name = value
                .as_str()
                .ok_or_else(|| "name 需要是字符串".to_string())?
                .trim()
                .to_string();
        }
        if let Some(value) = source.get("description").or_else(|| source.get("persona")) {
            persona.description = value
                .as_str()
                .ok_or_else(|| "description 需要是字符串".to_string())?
                .to_string();
        }
        if let Some(value) = source.get("avatar") {
            persona.avatar = value
                .as_str()
                .ok_or_else(|| "avatar 需要是字符串".to_string())?
                .trim()
                .to_string();
        }
        if let Some(value) = source.get("color") {
            persona.color = value
                .as_str()
                .ok_or_else(|| "color 需要是字符串".to_string())?
                .trim()
                .to_string();
        }
        if let Some(value) = source.get("world_book") {
            persona.world_book = value
                .as_str()
                .ok_or_else(|| "world_book 需要是字符串".to_string())?
                .trim()
                .to_string();
        }
        if persona.name.trim().is_empty() {
            persona.name = "User".to_string();
        }
        if let Some(index) = existing_index {
            config.personas[index] = persona.clone();
        } else {
            config.personas.push(persona.clone());
            if config.active_persona_id.is_none() {
                config.active_persona_id = Some(persona.id.clone());
            }
        }
        prepare_config_for_write(&mut config);
        kernel.write_config(&config).await?;
        persona_library_json(&config)
    }

    pub async fn set_active_persona(persona_id: String) -> Result<String, String> {
        let kernel = current_kernel().await?;
        let mut config = kernel.read_config().await;
        let id = persona_id.trim();
        if !config.personas.iter().any(|persona| persona.id == id) {
            return Err("找不到用户人设".to_string());
        }
        config.active_persona_id = Some(id.to_string());
        prepare_config_for_write(&mut config);
        kernel.write_config(&config).await?;
        persona_library_json(&config)
    }

    pub async fn delete_persona(persona_id: String) -> Result<String, String> {
        let kernel = current_kernel().await?;
        let mut config = kernel.read_config().await;
        let id = persona_id.trim();
        if !config.personas.iter().any(|persona| persona.id == id) {
            return Err("找不到用户人设".to_string());
        }
        if config.personas.len() <= 1 {
            return Err("至少保留一个用户人设".to_string());
        }
        config.personas.retain(|persona| persona.id != id);
        if config.active_persona_id.as_deref() == Some(id) {
            config.active_persona_id = config.personas.first().map(|persona| persona.id.clone());
        }
        prepare_config_for_write(&mut config);
        kernel.write_config(&config).await?;
        persona_library_json(&config)
    }

    pub async fn save_connection_profile(profile_json: String) -> Result<String, String> {
        let kernel = current_kernel().await?;
        let value: Value = serde_json::from_str(&profile_json)
            .map_err(|error| format!("连接配置数据无效：{error}"))?;
        let requested_id = value
            .get("id")
            .and_then(Value::as_str)
            .map(str::trim)
            .unwrap_or("")
            .to_string();
        let mut config = kernel.read_config().await;
        let existing = if requested_id.is_empty() {
            None
        } else {
            config
                .connection_profiles
                .iter()
                .find(|profile| profile.id == requested_id)
                .cloned()
        };
        let is_new = existing.is_none() && requested_id.is_empty();
        let (mut profile, api_key) = parse_profile_patch(&config, existing.as_ref(), &value)?;
        if requested_id.is_empty() {
            profile.id = new_profile_id();
        } else {
            profile.id = requested_id;
        }
        let becomes_active = is_new
            || config.active_connection_profile_id.as_deref() == Some(profile.id.as_str());
        if let Some(key) = api_key.as_deref() {
            kernel
                .write_secret(&profile_secret_key(&profile.id), key)
                .await?;
            if becomes_active {
                let provider = normalize_provider(&profile.provider)?;
                kernel
                    .write_secret(&provider_secret_key(&provider), key)
                    .await?;
            }
        }
        if is_new {
            config.connection_profiles.push(profile.clone());
            config.active_connection_profile_id = Some(profile.id.clone());
        } else if let Some(existing) = config
            .connection_profiles
            .iter_mut()
            .find(|entry| entry.id == profile.id)
        {
            *existing = profile.clone();
        } else {
            return Err("找不到连接配置".to_string());
        }
        if becomes_active {
            profile.apply_to_config(&mut config);
        }
        prepare_config_for_write(&mut config);
        kernel.write_config(&config).await?;
        let view = build_config_view(&kernel, config).await?;
        serde_json::to_string(&view).map_err(|error| error.to_string())
    }

    pub async fn activate_connection_profile(profile_id: String) -> Result<String, String> {
        let kernel = current_kernel().await?;
        let mut config = kernel.read_config().await;
        let profile = config::activate_profile_in_config(&mut config, &profile_id)?;
        let _ = profile;
        prepare_config_for_write(&mut config);
        kernel.write_config(&config).await?;
        let view = build_config_view(&kernel, config).await?;
        serde_json::to_string(&view).map_err(|error| error.to_string())
    }

    pub async fn rename_connection_profile(
        profile_id: String,
        name: String,
    ) -> Result<String, String> {
        let kernel = current_kernel().await?;
        let name = name.trim();
        if name.is_empty() {
            return Err("连接配置名称不能为空".to_string());
        }
        let mut config = kernel.read_config().await;
        let profile = config
            .connection_profiles
            .iter_mut()
            .find(|profile| profile.id == profile_id.trim())
            .ok_or_else(|| "找不到连接配置".to_string())?;
        profile.name = name.to_string();
        prepare_config_for_write(&mut config);
        kernel.write_config(&config).await?;
        let view = build_config_view(&kernel, config).await?;
        serde_json::to_string(&view).map_err(|error| error.to_string())
    }

    pub async fn summarize_chat(character: String, file: String) -> Result<String, String> {
        let kernel = current_kernel().await?;
        summarize_chat_impl(&kernel, &character, &file).await
    }


    pub async fn set_chat_summary(
        character: String,
        file: String,
        text: String,
    ) -> Result<String, String> {
        let kernel = current_kernel().await?;
        chat_meta::save_summary(&kernel, &character, &file, &text).await
    }

    pub async fn clear_chat_summary(character: String, file: String) -> Result<String, String> {
        let kernel = current_kernel().await?;
        chat_meta::clear_summary(&kernel, &character, &file).await
    }

    pub async fn list_chat_checkpoints(
        character: String,
        file: String,
    ) -> Result<String, String> {
        let kernel = current_kernel().await?;
        chat_meta::list_checkpoints(&kernel, &character, &file).await
    }

    pub async fn save_chat_checkpoint(
        character: String,
        file: String,
        name: String,
        position: i64,
    ) -> Result<String, String> {
        let kernel = current_kernel().await?;
        chat_meta::save_checkpoint(&kernel, &character, &file, &name, position).await
    }

    pub async fn restore_chat_checkpoint(
        character: String,
        file: String,
        checkpoint_id: String,
    ) -> Result<String, String> {
        let kernel = current_kernel().await?;
        chat_meta::restore_checkpoint(&kernel, &character, &file, &checkpoint_id).await
    }

    pub async fn delete_chat_checkpoint(
        character: String,
        file: String,
        checkpoint_id: String,
    ) -> Result<String, String> {
        let kernel = current_kernel().await?;
        chat_meta::delete_checkpoint(&kernel, &character, &file, &checkpoint_id).await
    }


    pub async fn set_chat_variable(
        character: String,
        file: String,
        name: String,
        value: String,
    ) -> Result<String, String> {
        let kernel = current_kernel().await?;
        chat_meta::set_variable(&kernel, &character, &file, &name, &value).await
    }

    pub async fn clear_chat_variables(character: String, file: String) -> Result<String, String> {
        let kernel = current_kernel().await?;
        chat_meta::clear_variables(&kernel, &character, &file).await
    }

    /// Applies a domain-owned variable operation to chat variables and returns
    /// `{ chat, result }` where `result` carries value/exists/changed flags.
    pub async fn apply_chat_variable_op(
        character: String,
        file: String,
        op: String,
        args_json: String,
    ) -> Result<String, String> {
        let kernel = current_kernel().await?;
        chat_meta::apply_variable_op(&kernel, &character, &file, &op, &args_json).await
    }

    /// Applies a domain-owned variable operation to global variables and
    /// returns `{ config, result }`.
    pub async fn apply_global_variable_op(
        op: String,
        args_json: String,
    ) -> Result<String, String> {
        let kernel = current_kernel().await?;
        let mut config = kernel.read_config().await;
        let variables_json =
            serde_json::to_string(&config.global_variables).map_err(|error| error.to_string())?;
        let result_json = slash::apply_variable_op(&op, &variables_json, &args_json)?;
        let result: Value =
            serde_json::from_str(&result_json).map_err(|error| error.to_string())?;
        if result.get("changed").and_then(Value::as_bool).unwrap_or(false) {
            let updated = result
                .get("variables")
                .and_then(Value::as_object)
                .map(|object| {
                    object
                        .iter()
                        .filter_map(|(key, value)| {
                            value.as_str().map(|text| (key.clone(), text.to_string()))
                        })
                        .collect::<std::collections::BTreeMap<String, String>>()
                })
                .unwrap_or_default();
            config.global_variables = updated;
            prepare_config_for_write(&mut config);
            kernel.write_config(&config).await?;
        }
        let view = build_config_view(&kernel, config).await?;
        serde_json::to_string(&json!({ "config": view, "result": result }))
            .map_err(|error| error.to_string())
    }


    pub async fn set_global_variable(name: String, value: String) -> Result<String, String> {
        let kernel = current_kernel().await?;
        let name = name.trim();
        if name.is_empty() {
            return Err("变量名不能为空".to_string());
        }
        if name.len() > 128 || value.len() > 16384 {
            return Err("变量名或值过长".to_string());
        }
        let mut config = kernel.read_config().await;
        config
            .global_variables
            .insert(name.to_string(), value);
        kernel.write_config(&config).await?;
        let view = build_config_view(&kernel, config).await?;
        serde_json::to_string(&view).map_err(|error| error.to_string())
    }

    pub async fn delete_connection_profile(profile_id: String) -> Result<String, String> {
        let kernel = current_kernel().await?;
        let mut config = kernel.read_config().await;
        let id = profile_id.trim().to_string();
        let before = config.connection_profiles.len();
        let was_active = config.active_connection_profile_id.as_deref() == Some(id.as_str());
        config.connection_profiles.retain(|profile| profile.id != id);
        if config.connection_profiles.len() == before {
            return Err("找不到连接配置".to_string());
        }
        if config.connection_profiles.is_empty() {
            config
                .connection_profiles
                .push(ConnectionProfile::from_config(
                    &config,
                    new_profile_id(),
                    "默认连接".to_string(),
                ));
            config.active_connection_profile_id =
                Some(config.connection_profiles[0].id.clone());
        } else if was_active {
            let next = config.connection_profiles[0].clone();
            next.apply_to_config(&mut config);
            config.active_connection_profile_id = Some(next.id);
        }
        prepare_config_for_write(&mut config);
        kernel.write_config(&config).await?;
        let view = build_config_view(&kernel, config).await?;
        serde_json::to_string(&view).map_err(|error| error.to_string())
    }

    pub async fn clear_global_variable(name: String) -> Result<String, String> {
        let kernel = current_kernel().await?;
        let mut config = kernel.read_config().await;
        config.global_variables.remove(name.trim());
        kernel.write_config(&config).await?;
        let view = build_config_view(&kernel, config).await?;
        serde_json::to_string(&view).map_err(|error| error.to_string())
    }

    pub async fn get_chat_bindings(character: String, file: String) -> Result<String, String> {
        let kernel = current_kernel().await?;
        let config = kernel.read_config().await;
        let view = bindings::get_chat_bindings(&kernel, &config, &character, &file).await?;
        serde_json::to_string(&view).map_err(|error| error.to_string())
    }

    pub async fn save_chat_bindings(
        character: String,
        file: String,
        patch_json: String,
    ) -> Result<String, String> {
        let kernel = current_kernel().await?;
        let config = kernel.read_config().await;
        let view = bindings::save_chat_bindings(
            &kernel,
            &config,
            &character,
            &file,
            &patch_json,
        )
        .await?;
        serde_json::to_string(&view).map_err(|error| error.to_string())
    }

    pub async fn export_chat_lore(character: String, file: String) -> Result<String, String> {
        let kernel = current_kernel().await?;
        let bindings = bindings::load_bindings(&kernel, &character, &file).await?;
        let lore = bindings
            .chat_lore
            .as_deref()
            .map(str::trim)
            .filter(|value| !value.is_empty())
            .ok_or_else(|| "当前聊天未绑定聊天世界书".to_string())?;
        kernel.read_world_book(lore).await
    }

    pub async fn import_chat_lore(
        character: String,
        file: String,
        name: String,
        bytes: Vec<u8>,
    ) -> Result<String, String> {
        let kernel = current_kernel().await?;
        let imported = kernel.import_world_book(&name, &bytes).await?;
        let config = kernel.read_config().await;
        let mut bindings = bindings::load_bindings(&kernel, &character, &file).await?;
        bindings.chat_lore = Some(imported);
        bindings::write_bindings(&kernel, &character, &file, &bindings).await?;
        let linked_world = kernel
            .get_character(&character)
            .await
            .ok()
            .as_ref()
            .and_then(bindings::linked_world_of_character);
        let view = bindings::build_view(&config, &bindings, linked_world.as_deref());
        serde_json::to_string(&view).map_err(|error| error.to_string())
    }

    pub async fn add_chat_message(
        character: String,
        file: String,
        name: String,
        is_user: bool,
        is_system: bool,
        content: String,
    ) -> Result<String, String> {
        let kernel = current_kernel().await?;
        let chat = chat_store::add_role_message(
            &kernel,
            &character,
            &file,
            &name,
            is_user,
            is_system,
            &content,
        )
        .await?;
        serde_json::to_string(&chat).map_err(|error| error.to_string())
    }

    pub async fn continue_tool_generation(
        stream_id: String,
        results_json: String,
    ) -> Result<String, String> {
        let results: Value = serde_json::from_str(&results_json)
            .map_err(|error| format!("工具结果无效：{error}"))?;
        let items = results
            .as_array()
            .ok_or_else(|| "工具结果需要是数组".to_string())?;
        let status = generation_map()
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .get(&stream_id)
            .map(|snapshot| snapshot.status.clone())
            .ok_or_else(|| "生成任务不存在".to_string())?;
        if status != "tool_call" {
            return Err("当前没有等待执行的工具调用".to_string());
        }
        let pending = {
            let mut map = tool_turns()
                .lock()
                .unwrap_or_else(|poisoned| poisoned.into_inner());
            let pending = map
                .get_mut(&stream_id)
                .ok_or_else(|| "工具调用会话不存在或已结束".to_string())?;
            let mut result_entries = Vec::new();
            for item in items {
                let id = item
                    .get("tool_call_id")
                    .or_else(|| item.get("id"))
                    .and_then(Value::as_str)
                    .map(str::trim)
                    .filter(|value| !value.is_empty())
                    .ok_or_else(|| "工具结果缺少 tool_call_id".to_string())?;
                let content = item
                    .get("content")
                    .and_then(Value::as_str)
                    .unwrap_or("");
                let tool_name = pending
                    .turn_entries
                    .iter()
                    .rev()
                    .find(|entry| {
                        entry.get("entry_type").and_then(Value::as_str)
                            == Some("tool_call")
                            && entry.get("tool_call_id").and_then(Value::as_str)
                                == Some(id)
                    })
                    .and_then(|entry| entry.get("tool_name").and_then(Value::as_str))
                    .unwrap_or("")
                    .to_string();
                let entry = tool_result_entry(id, &tool_name, content);
                pending.turn_entries.push(entry.clone());
                result_entries.push(entry);
                pending.messages.push(json!({
                    "role": "tool",
                    "tool_call_id": id,
                    "content": content,
                }));
            }
            (pending.clone(), result_entries)
        };
        let (pending, result_entries) = pending;
        let result_events: Vec<Value> = result_entries
            .into_iter()
            .map(|entry| {
                let id = entry
                    .get("tool_call_id")
                    .and_then(Value::as_str)
                    .unwrap_or("")
                    .to_string();
                json!({
                    "kind": "entry_add",
                    "id": format!("result:{id}"),
                    "entry": entry,
                })
            })
            .collect();
        update_generation(&stream_id, |snapshot| {
            snapshot.status = "running".to_string();
            snapshot.error = None;
            snapshot.tool_calls = None;
            snapshot.events.extend(result_events);
        });
        spawn_tool_round(stream_id, pending);
        Ok("{}".to_string())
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

    pub async fn next_generation_chunk(
        stream_id: String,
        offset: usize,
        event_offset: usize,
    ) -> Result<String, String> {
        loop {
            let notified = generation_notify().notified();
            tokio::pin!(notified);
            notified.as_mut().enable();
            let chunk = {
                let map = generation_map()
                    .lock()
                    .unwrap_or_else(|poisoned| poisoned.into_inner());
                let snapshot = map
                    .get(&stream_id)
                    .ok_or_else(|| "generation not found".to_string())?;
                let len = snapshot.text.len();
                if offset > len {
                    return Err("generation offset out of range".to_string());
                }
                if event_offset > snapshot.events.len() {
                    return Err("generation event offset out of range".to_string());
                }
                if len > offset
                    || snapshot.events.len() > event_offset
                    || snapshot.status != "running"
                {
                    Some(GenerationChunk {
                        delta: snapshot.text[offset..].to_string(),
                        offset: len,
                        status: snapshot.status.clone(),
                        error: snapshot.error.clone(),
                        chat: snapshot.chat.clone(),
                        tool_calls: snapshot.tool_calls.clone(),
                        events: snapshot.events[event_offset..].to_vec(),
                        event_offset: snapshot.events.len(),
                        appended: snapshot.appended.clone(),
                    })
                } else {
                    None
                }
            };
            if let Some(chunk) = chunk {
                return serde_json::to_string(&chunk).map_err(|error| error.to_string());
            }
            notified.await;
        }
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

    /// Canonical preference defaults owned by the Rust domain layer.
    pub fn preferences_defaults() -> Result<String, String> {
        preferences::to_json(&preferences::UserPreferences::default())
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

    /// Canonical media editor defaults owned by the Rust domain layer.
    pub fn media_defaults() -> Result<String, String> {
        serde_json::to_string(&media::defaults_view()).map_err(|error| error.to_string())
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

    pub fn detect_message_emotion(text: String) -> Option<String> {
        crate::sprites::detect_emotion(&text)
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

    pub async fn export_world_book(name: String) -> Result<String, String> {
        let kernel = current_kernel().await?;
        kernel.read_world_book(&name).await
    }

    pub async fn parse_world_entries(raw: String) -> Result<String, String> {
        let entries = world_info::parse_world_entry_items(&raw);
        serde_json::to_string(&entries).map_err(|error| error.to_string())
    }

    pub async fn preview_prompt(character: String, file: String) -> Result<String, String> {
        let kernel = current_kernel().await?;
        let config = kernel.read_config().await;
        let chat = chat_store::read_chat_value(&kernel, &character, &file).await?;
        let messages = chat_store::messages_from_chat_value(&chat);
        let resolved = resolve_prompt_target(&kernel, config, &character, &file, None).await?;
        let assembly = assemble_for_resolved(&kernel, &resolved, &messages, true).await;
        serde_json::to_string(&assembly.messages).map_err(|error| error.to_string())
    }

    pub async fn preview_prompt_detail(character: String, file: String) -> Result<String, String> {
        let kernel = current_kernel().await?;
        let config = kernel.read_config().await;
        let chat = chat_store::read_chat_value(&kernel, &character, &file).await?;
        let messages = chat_store::messages_from_chat_value(&chat);
        let resolved = resolve_prompt_target(&kernel, config, &character, &file, None).await?;
        let assembly = assemble_for_resolved(&kernel, &resolved, &messages, true).await;
        let window = effective_context_window(&resolved.config);
        let reserve = resolved.config.max_tokens.unwrap_or(0) as usize;
        serde_json::to_string(&assembly.detail_value(window, reserve))
            .map_err(|error| error.to_string())
    }

    pub async fn context_stats(character: String, file: String) -> Result<String, String> {
        let kernel = current_kernel().await?;
        let config = kernel.read_config().await;
        let chat = chat_store::read_chat_value(&kernel, &character, &file).await?;
        let messages = chat_store::messages_from_chat_value(&chat);
        let resolved = resolve_prompt_target(&kernel, config, &character, &file, None).await?;
        let assembly = assemble_for_resolved(&kernel, &resolved, &messages, false).await;
        let window = effective_context_window(&resolved.config);
        let reserve = resolved.config.max_tokens.unwrap_or(0) as usize;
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

    pub async fn set_character_avatar(name: String, bytes: Vec<u8>) -> Result<String, String> {
        let kernel = current_kernel().await?;
        serde_json::to_string(&kernel.set_character_avatar(&name, &bytes).await?)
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

    /// Parses quoted slash-command arguments using the Rust shell-like rules.
    pub fn parse_slash_args(raw: String) -> String {
        slash::parse_args_json(&raw)
    }

    /// Splits a slash-command line into command name and raw argument text.
    pub fn parse_slash_command(line: String) -> Result<String, String> {
        serde_json::to_string(&slash::parse_invocation(&line)).map_err(|error| error.to_string())
    }

    /// Returns the domain-owned slash-command help text.
    pub fn slash_help_text() -> String {
        slash::help_text().to_string()
    }

    pub fn split_slash_pipes(line: String) -> Result<String, String> {
        serde_json::to_string(&slash::split_pipes(&line)).map_err(|error| error.to_string())
    }

    pub fn interpolate_slash_text_with_pipe(
        text: String,
        chat_vars_json: String,
        global_vars_json: String,
        user_name: String,
        char_name: String,
        pipe: String,
    ) -> String {
        slash::interpolate_text_with_pipe(
            &text,
            &chat_vars_json,
            &global_vars_json,
            &user_name,
            &char_name,
            &pipe,
        )
    }

    /// Expands `{{user}}` / `{{char}}` / `{{getvar::x}}` / `{{getglobalvar::x}}`
    /// in slash-command text.
    pub fn interpolate_slash_text(
        text: String,
        chat_vars_json: String,
        global_vars_json: String,
        user_name: String,
        char_name: String,
    ) -> String {
        slash::interpolate_text(
            &text,
            &chat_vars_json,
            &global_vars_json,
            &user_name,
            &char_name,
        )
    }

    /// Evaluates a STscript condition using the macro engine (`.var`, `$var`,
    /// `{{macro}}` and truthiness rules live in Rust).
    pub fn evaluate_slash_condition(
        condition: String,
        chat_vars_json: String,
        global_vars_json: String,
        user_name: String,
        char_name: String,
    ) -> bool {
        slash::evaluate_condition(
            &condition,
            &chat_vars_json,
            &global_vars_json,
            &user_name,
            &char_name,
        )
    }

    /// Rolls `/roll` expressions and returns `{ total, detail }` JSON.
    pub fn roll_dice(expression: String) -> Result<String, String> {
        slash::roll_dice(&expression)
    }

    /// Returns a random integer in the inclusive range for `/random`.
    pub fn random_integer(min: i64, max: i64) -> Result<i64, String> {
        slash::random_range(min, max)
    }

    /// Picks one random option for `/pick`.
    pub fn pick_slash_option(raw: String) -> Result<String, String> {
        slash::pick_option(&raw)
    }

    /// Normalizes and creates a local attachment with inferred MIME/data URL.
    pub fn create_attachment_from_bytes(
        name: String,
        bytes: Vec<u8>,
        mime: String,
    ) -> Result<String, String> {
        let value = attachments::create_attachment_from_bytes(&name, &bytes, &mime)?;
        serde_json::to_string(&value).map_err(|error| error.to_string())
    }

    /// Shared image-attachment predicate for rendering and multimodal payloads.
    pub fn is_image_attachment(attachment_json: String) -> bool {
        serde_json::from_str::<Value>(&attachment_json)
            .map(|value| attachments::is_image_attachment(&value))
            .unwrap_or(false)
    }

    /// Expands `{{user}}` / `{{char}}` identity macros using the same macro
    /// engine as prompt assembly, for chat/character display text.
    pub fn expand_macro_names(text: String, char_name: String, user_name: String) -> String {
        crate::macros::expand_names(&text, &user_name, &char_name)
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

    /// Removes selected user data categories. Config-backed categories are
    /// cleared in place so secrets and unselected settings survive.
    pub async fn reset_data(categories_json: String) -> Result<String, String> {
        let kernel = current_kernel().await?;
        let categories: Vec<String> =
            serde_json::from_str(&categories_json).map_err(|error| error.to_string())?;
        if categories.is_empty() {
            return Err("请选择要重置的数据".to_string());
        }
        let allowed = [
            "characters",
            "chats",
            "worldbooks",
            "presets",
            "personas",
            "groups",
            "extensions",
            "preferences",
            "model",
        ];
        for category in &categories {
            if !allowed.contains(&category.as_str()) {
                return Err(format!("未知的重置类别：{category}"));
            }
        }
        let has = |name: &str| categories.iter().any(|item| item == name);
        async fn remove_path(path: &std::path::Path) -> Result<(), String> {
            match tokio::fs::metadata(path).await {
                Ok(meta) if meta.is_dir() => tokio::fs::remove_dir_all(path)
                    .await
                    .map_err(|error| error.to_string()),
                Ok(_) => tokio::fs::remove_file(path)
                    .await
                    .map_err(|error| error.to_string()),
                Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(()),
                Err(error) => Err(error.to_string()),
            }
        }
        if has("characters") {
            remove_path(&kernel.root.join("default-user").join("characters")).await?;
            remove_path(&kernel.root.join("default-user").join("character-assets")).await?;
        }
        if has("chats") {
            remove_path(&kernel.root.join("default-user").join("chats")).await?;
        }
        if has("worldbooks") {
            remove_path(&kernel.root.join("default-user").join("worlds")).await?;
        }
        if has("groups") {
            remove_path(&kernel.root.join("default-user").join("groups")).await?;
        }
        if has("extensions") {
            remove_path(&kernel.root.join("default-user").join("QuickReplies")).await?;
            remove_path(&kernel.root.join("default-user").join("regex-scripts.json")).await?;
            remove_path(&kernel.root.join("default-user").join("generated")).await?;
            remove_path(&kernel.root.join("tavern-nsh").join("extensions.json")).await?;
            remove_path(&kernel.root.join("tavern-nsh").join("media.json")).await?;
        }
        if has("preferences") {
            remove_path(&kernel.root.join("tavern-nsh").join("preferences.json")).await?;
        }
        let needs_config = has("presets")
            || has("personas")
            || has("model")
            || has("characters")
            || has("worldbooks");
        if needs_config {
            let mut config = kernel.read_config().await;
            if has("presets") {
                config.prompt_presets.clear();
                config.active_prompt_preset_id = None;
            }
            if has("personas") {
                config.personas.clear();
                config.active_persona_id = None;
                config.user_name = "User".to_string();
                config.persona = String::new();
            }
            if has("characters") || has("worldbooks") {
                config.active_world_books.clear();
            }
            if has("model") {
                let defaults = LlmConfig::default();
                config.provider = defaults.provider;
                config.api_format = defaults.api_format;
                config.base_url = defaults.base_url;
                config.model = defaults.model;
                config.temperature = defaults.temperature;
                config.max_tokens = defaults.max_tokens;
                config.top_p = defaults.top_p;
                config.frequency_penalty = defaults.frequency_penalty;
                config.presence_penalty = defaults.presence_penalty;
                config.top_k = defaults.top_k;
                config.min_p = defaults.min_p;
                config.top_a = defaults.top_a;
                config.typical_p = defaults.typical_p;
                config.repetition_penalty = defaults.repetition_penalty;
                config.seed = defaults.seed;
                config.cfg_scale = defaults.cfg_scale;
                config.logprobs = defaults.logprobs;
                config.reasoning_effort = defaults.reasoning_effort;
                config.include_reasoning = defaults.include_reasoning;
                config.custom_headers.clear();
                config.extra_body = None;
                config.prompt_cache_ttl = defaults.prompt_cache_ttl;
                config.context_window = None;
                config.connection_profiles.clear();
                config.active_connection_profile_id = None;
                remove_path(&kernel.root.join("default-user").join("secrets.json")).await?;
            }
            prepare_config_for_write(&mut config);
            kernel.write_config(&config).await?;
        }
        serde_json::to_string(&json!({ "reset": categories })).map_err(|error| error.to_string())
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

    #[test]
    fn live_block_parser_emits_incremental_block_events() {
        let id = format!("parser-test-{}", next_id());
        generation_map()
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .insert(
                id.clone(),
                GenerationSnapshot {
                    text: String::new(),
                    status: "running".to_string(),
                    error: None,
                    chat: None,
                    tool_calls: None,
                    events: Vec::new(),
                    appended: None,
                },
            );
        let mut parser = LiveBlockParser::new(id.clone(), "Roxy".to_string());
        for chunk in ["先想", "<thi", "nking>步骤", "一</thinking>回", "答"] {
            parser.push(chunk);
        }
        parser.finish();
        let events = {
            let mut map = generation_map()
                .lock()
                .unwrap_or_else(|poisoned| poisoned.into_inner());
            let events = map.get(&id).expect("snapshot").events.clone();
            map.remove(&id);
            events
        };
        let mut blocks: Vec<(String, String)> = Vec::new();
        for event in events {
            match event["kind"].as_str().unwrap_or("") {
                "block_start" => blocks.push((
                    event["entry_type"].as_str().unwrap_or("").to_string(),
                    String::new(),
                )),
                "block_delta" => {
                    if let Some(last) = blocks.last_mut() {
                        last.1.push_str(event["delta"].as_str().unwrap_or(""));
                    }
                }
                _ => {}
            }
        }
        assert_eq!(
            blocks,
            vec![
                ("message".to_string(), "先想".to_string()),
                ("reasoning".to_string(), "步骤一".to_string()),
                ("message".to_string(), "回答".to_string()),
            ]
        );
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
            &GenerationTarget::Continue { message_index: 0, speaker: None },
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
            &GenerationTarget::Swipe { message_index: 0, speaker: None },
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

    async fn create_test_character(
        kernel: &Arc<AppState>,
        name: &str,
        description: &str,
    ) -> CharacterDto {
        let card = json!({
            "spec": "chara_card_v2",
            "spec_version": "2.0",
            "data": {
                "name": name,
                "description": description,
                "personality": "测试性格",
                "scenario": "测试场景",
                "first_mes": format!("{name} 的开场"),
                "mes_example": "",
                "creator_notes": "",
                "system_prompt": "",
                "post_history_instructions": "",
                "alternate_greetings": [],
                "tags": [],
                "creator": "tester",
                "character_version": "1.0",
                "extensions": {}
            }
        });
        kernel
            .create_character(&card.to_string())
            .await
            .expect("create test character")
    }

    #[tokio::test]
    async fn group_chat_speaker_selection_prompt_and_metadata_work() {
        let root = std::env::temp_dir().join(format!("tavern-nsh-group-{}", next_id()));
        let _ = std::fs::remove_dir_all(&root);
        let kernel = Arc::new(build_kernel(root.clone()).await.expect("kernel"));
        let first = create_test_character(&kernel, "甲", "甲的角色描述").await;
        let second = create_test_character(&kernel, "乙", "乙的角色描述").await;
        let first_id = first.avatar.trim_end_matches(".png").to_string();
        let second_id = second.avatar.trim_end_matches(".png").to_string();

        let saved = crate::groups::save_group(
            &kernel,
            &json!({
                "name": "测试群聊",
                "members": [
                    {"character": first_id, "muted": false},
                    {"character": second_id, "muted": false}
                ],
                "speaker_mode": "round_robin",
                "greeting": "群聊开始 {{user}} 与 {{char}}"
            })
            .to_string(),
        )
        .await
        .expect("save group");
        assert!(!saved.id.is_empty());
        assert_eq!(saved.members[0].name, "甲");
        assert_eq!(saved.members[1].name, "乙");

        let chat_json = crate::groups::create_group_chat(&kernel, &saved.id, None, "User")
            .await
            .expect("create group chat");
        let chat_value: Value = serde_json::from_str(&chat_json).expect("chat json");
        let file = chat_value["file_name"].as_str().expect("file").to_string();
        assert_eq!(chat_value["group_id"], json!(saved.id));
        assert_eq!(chat_value["messages"][0]["name"], json!("甲"));
        assert_eq!(
            chat_value["messages"][0]["mes"],
            json!("群聊开始 User 与 甲")
        );

        // Round-robin chooses the next unmuted member after the last speaker.
        let next = crate::groups::choose_speaker_for_chat(&kernel, &saved, &file, None)
            .await
            .expect("next speaker");
        assert_eq!(next.character, second_id);

        // Manual selection persists into the chat header and resolves to that speaker.
        let manual = crate::groups::save_group(
            &kernel,
            &json!({
                "id": saved.id,
                "name": "测试群聊",
                "members": [
                    {"character": first_id, "muted": false},
                    {"character": second_id, "muted": false}
                ],
                "speaker_mode": "manual",
                "generation_mode": 1,
                "greeting": "群聊开始 {{user}} 与 {{char}}"
            })
            .to_string(),
        )
        .await
        .expect("save manual group");
        let selected = crate::groups::set_group_speaker(&kernel, &manual.id, &file, &second_id)
            .await
            .expect("set speaker");
        assert_eq!(selected.active_speaker.as_deref(), Some(second_id.as_str()));
        let chat = chat_store::read_chat_value(&kernel, &manual.id, &file)
            .await
            .expect("read group chat");
        assert_eq!(chat["group_speaker"], json!(second_id));

        let chat = chat_store::add_message(&kernel, &manual.id, &file, true, "大家好", None)
            .await
            .expect("user message");
        let history = chat_store::messages_from_chat_value(&chat);
        let config = kernel.read_config().await;
        let resolved = resolve_prompt_target(&kernel, config, &manual.id, &file, None)
            .await
            .expect("resolve group target");
        assert_eq!(resolved.character.name, "乙");
        let assembly = assemble_for_resolved(&kernel, &resolved, &history, true).await;
        let prompt: String = assembly
            .messages
            .iter()
            .filter_map(|message| message.get("content").and_then(Value::as_str))
            .collect::<Vec<_>>()
            .join("\n");
        assert!(prompt.contains("甲的角色描述"));
        assert!(prompt.contains("乙的角色描述"));
        assert!(prompt.contains("测试群聊"));
        assert!(prompt.contains("[甲]: 群聊开始 User 与 甲"));
        assert!(prompt.contains("大家好"));

        // Muting a member removes them from speaker selection.
        let muted = crate::groups::save_group(
            &kernel,
            &json!({
                "id": manual.id,
                "name": "测试群聊",
                "members": [
                    {"character": first_id, "muted": false},
                    {"character": second_id, "muted": true}
                ],
                "speaker_mode": "round_robin"
            })
            .to_string(),
        )
        .await
        .expect("muted group");
        let speaker = crate::groups::choose_speaker_for_chat(&kernel, &muted, &file, None)
            .await
            .expect("muted selection");
        assert_eq!(speaker.character, first_id);
        let _ = tokio::fs::remove_dir_all(root).await;
    }


    #[tokio::test]
    async fn connection_profiles_switch_config_secrets_and_text_completion() {
        let root = std::env::temp_dir().join(format!("tavern-nsh-profiles-{}", next_id()));
        let _ = std::fs::remove_dir_all(&root);
        let kernel = Arc::new(build_kernel(root.clone()).await.expect("kernel"));
        let mut config = kernel.read_config().await;
        config.provider = "custom".to_string();
        config.api_format = "openai_compat".to_string();
        config.base_url = "http://old.test/v1".to_string();
        config.model = "old-model".to_string();
        prepare_config_for_write(&mut config);
        kernel.write_config(&config).await.expect("write config");
        kernel
            .write_secret(&profile_secret_key("profile-default"), "old-key")
            .await
            .expect("old key");

        let mut config = kernel.read_config().await;
        let mut local = ConnectionProfile::from_config(&config, "profile-local".to_string(), "本地".to_string());
        local.provider = "ollama".to_string();
        local.api_format = "text_completion".to_string();
        local.base_url = "http://localhost:11434/v1".to_string();
        local.model = "llama3.1".to_string();
        config.connection_profiles.push(local);
        let active = config::activate_profile_in_config(&mut config, "profile-local")
            .expect("activate local");
        assert_eq!(active.id, "profile-local");
        kernel.write_config(&config).await.expect("write config");
        kernel
            .write_secret(&profile_secret_key("profile-local"), "local-key")
            .await
            .expect("local key");

        let active = kernel.read_config().await;
        assert_eq!(active.provider, "ollama");
        assert_eq!(active.api_format, "text_completion");
        assert_eq!(active.base_url, "http://localhost:11434/v1");
        assert_eq!(active.model, "llama3.1");
        assert_eq!(
            kernel.read_active_api_key(&active).await.expect("key"),
            "local-key"
        );
        let messages = vec![json!({"role": "user", "content": "你好"})];
        let wire = provider::build_wire_request_with_session(
            &active,
            "local-key",
            &messages,
            Some("chat-session"),
        )
        .expect("wire request");
        assert_eq!(wire.url, "http://localhost:11434/v1/completions");
        assert_eq!(
            wire.body["prompt"],
            json!("User:\n你好\n\nAssistant:\n")
        );
        assert_eq!(wire.body["model"], json!("llama3.1"));
        assert!(wire
            .headers
            .iter()
            .any(|(name, value)| name == "authorization" && value == "Bearer local-key"));
        let wire_no_key =
            provider::build_wire_request(&active, "", &messages).expect("no-key local request");
        assert!(!wire_no_key
            .headers
            .iter()
            .any(|(name, _)| name.eq_ignore_ascii_case("authorization")));
        assert_eq!(
            provider::extract_delta(r#"{"choices":[{"text":"完成片段"}]}"#),
            Some("完成片段".to_string())
        );

        let mut config = kernel.read_config().await;
        config::activate_profile_in_config(&mut config, "profile-default").expect("activate default");
        kernel.write_config(&config).await.expect("write config");
        let restored = kernel.read_config().await;
        assert_eq!(restored.provider, "custom");
        assert_eq!(restored.base_url, "http://old.test/v1");
        assert_eq!(restored.model, "old-model");
        assert_eq!(
            kernel.read_active_api_key(&restored).await.expect("key"),
            "old-key"
        );
        assert_eq!(
            default_provider_base_url("ollama"),
            "http://localhost:11434/v1"
        );
        assert!(is_local_provider("lm-studio"));
        let _ = tokio::fs::remove_dir_all(root).await;
    }

}
