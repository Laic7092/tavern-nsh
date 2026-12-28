use std::collections::BTreeMap;
use std::sync::atomic::{AtomicU64, Ordering};

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value, json};

use crate::prompt::PromptPreset;
use crate::world_info::WorldInfoSettings;

/// Default context window size (in tokens) used when a provider is not configured yet.
pub const DEFAULT_CONTEXT_WINDOW: usize = 8192;

static NEXT_PRESET_SEQUENCE: AtomicU64 = AtomicU64::new(1);

pub fn default_provider() -> String {
    "custom".to_string()
}

pub fn default_api_format() -> String {
    "openai_compat".to_string()
}

pub fn default_prompt_cache_ttl() -> String {
    "5m".to_string()
}

fn default_role() -> String {
    "system".to_string()
}

fn default_author_note_depth() -> u32 {
    4
}

fn default_summary_depth() -> u32 {
    4
}

fn default_instruct_sequence(_role: &str) -> String {
    "### {{name}}:\n{{content}}\n".to_string()
}

fn default_instruct_name(role: &str) -> String {
    role.to_string()
}

fn default_continue_prompt() -> String {
    "Continue the last assistant message from the exact point where it stopped. Output only the continuation, without repeating earlier text.".to_string()
}

fn default_impersonate_prompt() -> String {
    "Write the next message as the user \"{{user}}\" in first person. Output only the message text, with no name prefix or explanation.".to_string()
}

fn default_nudge_prompt() -> String {
    "As the narrator, briefly advance the scene and describe what happens next. Do not speak or act for the user \"{{user}}\".".to_string()
}

fn default_summarize_prompt() -> String {
    "Summarize the conversation concisely for long-term memory. Keep main facts, relationships, unresolved threads, and important setting details. Output only the summary in the same language as the conversation.".to_string()
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct AuthorNoteSettings {
    #[serde(default)]
    pub enabled: bool,
    #[serde(default)]
    pub content: String,
    #[serde(default = "default_role")]
    pub role: String,
    #[serde(default = "default_author_note_depth")]
    pub depth: u32,
}

impl Default for AuthorNoteSettings {
    fn default() -> Self {
        Self {
            enabled: false,
            content: String::new(),
            role: default_role(),
            depth: default_author_note_depth(),
        }
    }
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub struct ContextTemplateSettings {
    #[serde(default)]
    pub enabled: bool,
    #[serde(default)]
    pub max_messages: Option<u32>,
    #[serde(default)]
    pub context_window: Option<u32>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct InstructModeSettings {
    #[serde(default)]
    pub enabled: bool,
    #[serde(default = "default_instruct_system_sequence")]
    pub system_sequence: String,
    #[serde(default = "default_instruct_user_sequence")]
    pub user_sequence: String,
    #[serde(default = "default_instruct_assistant_sequence")]
    pub assistant_sequence: String,
    #[serde(default)]
    pub system_suffix: String,
    #[serde(default)]
    pub user_suffix: String,
    #[serde(default)]
    pub assistant_suffix: String,
    #[serde(default = "default_instruct_system_name")]
    pub system_name: String,
    #[serde(default = "default_instruct_user_name")]
    pub user_name: String,
    #[serde(default = "default_instruct_assistant_name")]
    pub assistant_name: String,
    #[serde(default)]
    pub stop_sequence: String,
}

fn default_instruct_system_sequence() -> String {
    default_instruct_sequence("System")
}

fn default_instruct_user_sequence() -> String {
    default_instruct_sequence("User")
}

fn default_instruct_assistant_sequence() -> String {
    default_instruct_sequence("Assistant")
}

fn default_instruct_system_name() -> String {
    default_instruct_name("System")
}

fn default_instruct_user_name() -> String {
    default_instruct_name("User")
}

fn default_instruct_assistant_name() -> String {
    default_instruct_name("Assistant")
}

impl Default for InstructModeSettings {
    fn default() -> Self {
        Self {
            enabled: false,
            system_sequence: default_instruct_system_sequence(),
            user_sequence: default_instruct_user_sequence(),
            assistant_sequence: default_instruct_assistant_sequence(),
            system_suffix: String::new(),
            user_suffix: String::new(),
            assistant_suffix: String::new(),
            system_name: default_instruct_system_name(),
            user_name: default_instruct_user_name(),
            assistant_name: default_instruct_assistant_name(),
            stop_sequence: String::new(),
        }
    }
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct UtilityPrompts {
    #[serde(default = "default_continue_prompt")]
    pub continue_prompt: String,
    #[serde(default = "default_impersonate_prompt")]
    pub impersonate_prompt: String,
    #[serde(default = "default_nudge_prompt")]
    pub nudge_prompt: String,
    #[serde(default = "default_summarize_prompt")]
    pub summarize_prompt: String,
}

impl Default for UtilityPrompts {
    fn default() -> Self {
        Self {
            continue_prompt: default_continue_prompt(),
            impersonate_prompt: default_impersonate_prompt(),
            nudge_prompt: default_nudge_prompt(),
            summarize_prompt: default_summarize_prompt(),
        }
    }
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct SummarySettings {
    #[serde(default = "default_true_bool")]
    pub enabled: bool,
    #[serde(default = "default_summary_depth")]
    pub depth: u32,
}

fn default_true_bool() -> bool {
    true
}

impl Default for SummarySettings {
    fn default() -> Self {
        Self {
            enabled: true,
            depth: default_summary_depth(),
        }
    }
}

#[derive(Clone, Debug, Serialize, Deserialize, Default)]
pub struct PromptPresetRecord {
    #[serde(default)]
    pub id: String,
    #[serde(flatten)]
    pub preset: PromptPreset,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize, PartialEq, Eq)]
pub struct CustomHeaderEntry {
    #[serde(default)]
    pub name: String,
    #[serde(default)]
    pub value: String,
}

#[derive(Clone, Debug, Serialize, Deserialize, Default)]
pub struct Persona {
    #[serde(default)]
    pub id: String,
    #[serde(default)]
    pub name: String,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub avatar: String,
    #[serde(default)]
    pub color: String,
    /// Optional Persona-linked World Info book (SillyTavern Persona Lorebook).
    #[serde(default)]
    pub world_book: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct ConnectionProfile {
    #[serde(default)]
    pub id: String,
    #[serde(default)]
    pub name: String,
    #[serde(default = "default_provider")]
    pub provider: String,
    #[serde(default = "default_api_format")]
    pub api_format: String,
    #[serde(default)]
    pub base_url: String,
    #[serde(default)]
    pub model: String,
    #[serde(default)]
    pub temperature: Option<f64>,
    #[serde(default)]
    pub max_tokens: Option<u32>,
    #[serde(default)]
    pub top_p: Option<f64>,
    #[serde(default)]
    pub frequency_penalty: Option<f64>,
    #[serde(default)]
    pub presence_penalty: Option<f64>,
    #[serde(default)]
    pub top_k: Option<u32>,
    #[serde(default)]
    pub min_p: Option<f64>,
    #[serde(default)]
    pub top_a: Option<f64>,
    #[serde(default)]
    pub typical_p: Option<f64>,
    #[serde(default)]
    pub repetition_penalty: Option<f64>,
    #[serde(default)]
    pub seed: Option<u64>,
    #[serde(default)]
    pub cfg_scale: Option<f64>,
    #[serde(default)]
    pub logprobs: Option<bool>,
    #[serde(default)]
    pub reasoning_effort: Option<String>,
    #[serde(default)]
    pub include_reasoning: Option<bool>,
    #[serde(default)]
    pub custom_headers: Vec<CustomHeaderEntry>,
    #[serde(default)]
    pub extra_body: Option<Value>,
    #[serde(default = "default_prompt_cache_ttl")]
    pub prompt_cache_ttl: String,
    #[serde(default)]
    pub context_window: Option<u32>,
}

impl Default for ConnectionProfile {
    fn default() -> Self {
        Self {
            id: String::new(),
            name: String::new(),
            provider: default_provider(),
            api_format: default_api_format(),
            base_url: String::new(),
            model: String::new(),
            temperature: None,
            max_tokens: None,
            top_p: None,
            frequency_penalty: None,
            presence_penalty: None,
            top_k: None,
            min_p: None,
            top_a: None,
            typical_p: None,
            repetition_penalty: None,
            seed: None,
            cfg_scale: None,
            logprobs: None,
            reasoning_effort: None,
            include_reasoning: None,
            custom_headers: Vec::new(),
            extra_body: None,
            prompt_cache_ttl: default_prompt_cache_ttl(),
            context_window: None,
        }
    }
}

impl ConnectionProfile {
    pub fn from_config(config: &LlmConfig, id: String, name: String) -> Self {
        Self {
            id,
            name,
            provider: config.provider.clone(),
            api_format: config.api_format.clone(),
            base_url: config.base_url.clone(),
            model: config.model.clone(),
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
            reasoning_effort: config.reasoning_effort.clone(),
            include_reasoning: config.include_reasoning,
            custom_headers: config.custom_headers.clone(),
            extra_body: config.extra_body.clone(),
            prompt_cache_ttl: config.prompt_cache_ttl.clone(),
            context_window: config.context_window,
        }
    }

    pub fn apply_to_config(&self, config: &mut LlmConfig) {
        config.provider = self.provider.clone();
        config.api_format = self.api_format.clone();
        config.base_url = self.base_url.clone();
        config.model = self.model.clone();
        config.temperature = self.temperature;
        config.max_tokens = self.max_tokens;
        config.top_p = self.top_p;
        config.frequency_penalty = self.frequency_penalty;
        config.presence_penalty = self.presence_penalty;
        config.top_k = self.top_k;
        config.min_p = self.min_p;
        config.top_a = self.top_a;
        config.typical_p = self.typical_p;
        config.repetition_penalty = self.repetition_penalty;
        config.seed = self.seed;
        config.cfg_scale = self.cfg_scale;
        config.logprobs = self.logprobs;
        config.reasoning_effort = self.reasoning_effort.clone();
        config.include_reasoning = self.include_reasoning;
        config.custom_headers = self.custom_headers.clone();
        config.extra_body = self.extra_body.clone();
        config.prompt_cache_ttl = self.prompt_cache_ttl.clone();
        config.context_window = self.context_window;
    }
}

pub fn profile_secret_key(profile_id: &str) -> String {
    format!("profile:{}", profile_id.trim())
}

pub fn new_profile_id() -> String {
    let millis = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|duration| duration.as_millis())
        .unwrap_or(0);
    let seq = NEXT_PRESET_SEQUENCE.fetch_add(1, Ordering::Relaxed);
    format!("profile-{millis}-{seq}")
}

pub fn new_persona_id() -> String {
    let millis = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|duration| duration.as_millis())
        .unwrap_or(0);
    let seq = NEXT_PRESET_SEQUENCE.fetch_add(1, Ordering::Relaxed);
    format!("persona-{millis}-{seq}")
}

pub fn local_provider_ids() -> Vec<&'static str> {
    vec!["ollama", "lmstudio", "llamacpp", "vllm"]
}

pub fn is_local_provider(provider: &str) -> bool {
    let normalized = normalize_provider(provider).unwrap_or_default();
    local_provider_ids().contains(&normalized.as_str())
}

pub fn provider_supports_custom_endpoint(provider: &str) -> bool {
    normalize_provider(provider)
        .map(|normalized| normalized == "custom" || is_local_provider(&normalized))
        .unwrap_or(false)
}

pub fn supported_api_formats() -> Vec<&'static str> {
    vec![
        "openai_compat",
        "openai_responses",
        "claude_messages",
        "gemini_generate_content",
        "gemini_interactions",
        "text_completion",
    ]
}

pub fn cache_ttl_options() -> Vec<&'static str> {
    vec!["off", "5m", "1h"]
}

pub fn reasoning_effort_options() -> Vec<&'static str> {
    vec!["none", "minimal", "low", "medium", "high", "max"]
}

pub fn custom_endpoint_provider_ids() -> Vec<&'static str> {
    let mut ids = vec!["custom"];
    ids.extend(local_provider_ids());
    ids
}

#[derive(Clone, Serialize, Deserialize)]
pub struct LlmConfig {
    #[serde(default = "default_provider")]
    pub provider: String,
    #[serde(default = "default_api_format")]
    pub api_format: String,
    #[serde(default)]
    pub base_url: String,
    #[serde(default)]
    pub model: String,
    #[serde(default)]
    pub user_name: String,
    #[serde(default)]
    pub persona: String,
    #[serde(default)]
    pub temperature: Option<f64>,
    #[serde(default)]
    pub max_tokens: Option<u32>,
    #[serde(default)]
    pub top_p: Option<f64>,
    #[serde(default)]
    pub frequency_penalty: Option<f64>,
    #[serde(default)]
    pub presence_penalty: Option<f64>,
    #[serde(default)]
    pub top_k: Option<u32>,
    #[serde(default)]
    pub min_p: Option<f64>,
    #[serde(default)]
    pub top_a: Option<f64>,
    #[serde(default)]
    pub typical_p: Option<f64>,
    #[serde(default)]
    pub repetition_penalty: Option<f64>,
    #[serde(default)]
    pub seed: Option<u64>,
    #[serde(default)]
    pub cfg_scale: Option<f64>,
    #[serde(default)]
    pub logprobs: Option<bool>,
    #[serde(default)]
    pub reasoning_effort: Option<String>,
    #[serde(default)]
    pub include_reasoning: Option<bool>,
    #[serde(default)]
    pub custom_headers: Vec<CustomHeaderEntry>,
    #[serde(default)]
    pub extra_body: Option<Value>,
    #[serde(default = "default_prompt_cache_ttl")]
    pub prompt_cache_ttl: String,
    #[serde(default)]
    pub active_world_books: Vec<String>,
    #[serde(default)]
    pub world_info: WorldInfoSettings,
    #[serde(default)]
    pub prompt_presets: Vec<PromptPresetRecord>,
    #[serde(default)]
    pub active_prompt_preset_id: Option<String>,
    #[serde(default)]
    pub context_window: Option<u32>,
    #[serde(default)]
    pub personas: Vec<Persona>,
    #[serde(default)]
    pub active_persona_id: Option<String>,
    #[serde(default)]
    pub connection_profiles: Vec<ConnectionProfile>,
    #[serde(default)]
    pub active_connection_profile_id: Option<String>,
    #[serde(default)]
    pub author_note: AuthorNoteSettings,
    #[serde(default)]
    pub context_template: ContextTemplateSettings,
    #[serde(default)]
    pub instruct_mode: InstructModeSettings,
    #[serde(default)]
    pub utility_prompts: UtilityPrompts,
    #[serde(default)]
    pub stop_strings: Vec<String>,
    #[serde(default)]
    pub summary: SummarySettings,
    #[serde(default)]
    pub global_variables: BTreeMap<String, String>,
}

impl Default for LlmConfig {
    fn default() -> Self {
        Self {
            provider: default_provider(),
            api_format: default_api_format(),
            base_url: String::new(),
            model: String::new(),
            user_name: String::new(),
            persona: String::new(),
            temperature: None,
            max_tokens: None,
            top_p: None,
            frequency_penalty: None,
            presence_penalty: None,
            top_k: None,
            min_p: None,
            top_a: None,
            typical_p: None,
            repetition_penalty: None,
            seed: None,
            cfg_scale: None,
            logprobs: None,
            reasoning_effort: None,
            include_reasoning: None,
            custom_headers: Vec::new(),
            extra_body: None,
            prompt_cache_ttl: default_prompt_cache_ttl(),
            active_world_books: Vec::new(),
            world_info: WorldInfoSettings::default(),
            prompt_presets: Vec::new(),
            active_prompt_preset_id: None,
            context_window: None,
            personas: Vec::new(),
            active_persona_id: None,
            connection_profiles: Vec::new(),
            active_connection_profile_id: None,
            author_note: AuthorNoteSettings::default(),
            context_template: ContextTemplateSettings::default(),
            instruct_mode: InstructModeSettings::default(),
            utility_prompts: UtilityPrompts::default(),
            stop_strings: Vec::new(),
            summary: SummarySettings::default(),
            global_variables: BTreeMap::new(),
        }
    }
}

impl LlmConfig {
    pub fn active_persona(&self) -> Option<&Persona> {
        let id = self.active_persona_id.as_deref()?;
        self.personas.iter().find(|persona| persona.id == id)
    }

    pub fn effective_user_name(&self) -> String {
        let name = self
            .active_persona()
            .map(|persona| persona.name.trim())
            .filter(|name| !name.is_empty())
            .unwrap_or(self.user_name.trim());
        if name.is_empty() {
            "User".to_string()
        } else {
            name.to_string()
        }
    }

    pub fn effective_persona(&self) -> String {
        self.active_persona()
            .map(|persona| persona.description.clone())
            .unwrap_or_else(|| self.persona.clone())
    }

}

pub fn sync_legacy_persona_fields(config: &mut LlmConfig) {
    if let Some(persona) = config.active_persona().cloned() {
        let name = persona.name.trim();
        config.user_name = if name.is_empty() {
            "User".to_string()
        } else {
            name.to_string()
        };
        config.persona = persona.description;
    }
}

/// Ensures at least one persona exists and persists the legacy fields as the active one.
pub fn ensure_personas(config: &mut LlmConfig) -> bool {
    let mut changed = false;
    if config.personas.is_empty() {
        let name = if config.user_name.trim().is_empty() {
            "User".to_string()
        } else {
            config.user_name.trim().to_string()
        };
        config.personas.push(Persona {
            id: "persona-default".to_string(),
            name,
            description: config.persona.clone(),
            avatar: String::new(),
            color: "#6366f1".to_string(),
            world_book: String::new(),
        });
        config.active_persona_id = Some("persona-default".to_string());
        changed = true;
    }
    let active_valid = config
        .active_persona_id
        .as_deref()
        .is_some_and(|id| config.personas.iter().any(|persona| persona.id == id));
    if !active_valid {
        let id = config.personas[0].id.clone();
        config.active_persona_id = Some(id);
        changed = true;
    }
    if changed {
        sync_legacy_persona_fields(config);
    }
    changed
}

/// Ensures connection profiles exist and mirror the active profile into top-level fields.
pub fn ensure_connection_profiles(config: &mut LlmConfig) -> bool {
    let mut changed = false;
    if config.connection_profiles.is_empty() {
        config.connection_profiles.push(ConnectionProfile::from_config(
            config,
            "profile-default".to_string(),
            "默认连接".to_string(),
        ));
        config.active_connection_profile_id = Some("profile-default".to_string());
        changed = true;
    }
    let active_id = config
        .active_connection_profile_id
        .as_deref()
        .filter(|id| config.connection_profiles.iter().any(|profile| profile.id == *id))
        .map(str::to_string)
        .unwrap_or_else(|| config.connection_profiles[0].id.clone());
    if config.active_connection_profile_id.as_deref() != Some(active_id.as_str()) {
        config.active_connection_profile_id = Some(active_id.clone());
        changed = true;
    }
    if changed {
        sync_active_profile_from_config(config);
    }
    changed
}

pub fn sync_active_profile_from_config(config: &mut LlmConfig) {
    let Some(active_id) = config.active_connection_profile_id.clone() else {
        return;
    };
    let Some(index) = config
        .connection_profiles
        .iter()
        .position(|profile| profile.id == active_id)
    else {
        return;
    };
    let id = config.connection_profiles[index].id.clone();
    let name = config.connection_profiles[index].name.clone();
    let updated = ConnectionProfile::from_config(config, id, name);
    config.connection_profiles[index] = updated;
}

pub fn activate_profile_in_config(
    config: &mut LlmConfig,
    profile_id: &str,
) -> Result<ConnectionProfile, String> {
    let id = profile_id.trim();
    let profile = config
        .connection_profiles
        .iter()
        .find(|profile| profile.id == id)
        .cloned()
        .ok_or_else(|| "找不到连接配置".to_string())?;
    profile.apply_to_config(config);
    config.active_connection_profile_id = Some(profile.id.clone());
    Ok(profile)
}

pub fn effective_context_window(config: &LlmConfig) -> usize {
    if config.context_template.enabled
        && let Some(value) = config.context_template.context_window
        && value >= 256
    {
        return value as usize;
    }
    config
        .context_window
        .map(|value| value as usize)
        .filter(|value| *value >= 256)
        .unwrap_or(DEFAULT_CONTEXT_WINDOW)
}

pub fn prompt_budget(config: &LlmConfig) -> usize {
    effective_context_window(config)
        .saturating_sub(config.max_tokens.unwrap_or(0) as usize)
        .max(1)
}

#[derive(Debug, Serialize)]
pub struct LlmConfigView {
    pub provider: String,
    pub api_format: String,
    pub base_url: String,
    pub model: String,
    pub has_key: bool,
    pub user_name: String,
    pub persona: String,
    pub temperature: Option<f64>,
    pub max_tokens: Option<u32>,
    pub top_p: Option<f64>,
    pub frequency_penalty: Option<f64>,
    pub presence_penalty: Option<f64>,
    pub top_k: Option<u32>,
    pub min_p: Option<f64>,
    pub top_a: Option<f64>,
    pub typical_p: Option<f64>,
    pub repetition_penalty: Option<f64>,
    pub seed: Option<u64>,
    pub cfg_scale: Option<f64>,
    pub logprobs: Option<bool>,
    pub reasoning_effort: Option<String>,
    pub include_reasoning: Option<bool>,
    pub custom_headers: Vec<CustomHeaderEntry>,
    pub extra_body: Option<Value>,
    pub prompt_cache_ttl: String,
    pub active_world_books: Vec<String>,
    pub world_info: WorldInfoSettings,
    pub prompt_preset: Option<PromptPreset>,
    pub active_prompt_preset_id: Option<String>,
    pub context_window: u32,
    pub personas: Vec<Persona>,
    pub active_persona_id: Option<String>,
    pub connection_profiles: Vec<ConnectionProfile>,
    pub active_connection_profile_id: Option<String>,
    pub author_note: AuthorNoteSettings,
    pub context_template: ContextTemplateSettings,
    pub instruct_mode: InstructModeSettings,
    pub utility_prompts: UtilityPrompts,
    pub stop_strings: Vec<String>,
    pub summary: SummarySettings,
    pub global_variables: BTreeMap<String, String>,
}

use models_catalog::ProviderProtocol;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ProviderSource {
    Custom,
    OpenAi,
    Claude,
    Makersuite,
    DeepSeek,
    OpenRouter,
    Compatible,
}

impl ProviderSource {
    #[cfg(test)]
    pub fn key(self) -> &'static str {
        match self {
            ProviderSource::Custom => "custom",
            ProviderSource::OpenAi => "openai",
            ProviderSource::Claude => "claude",
            ProviderSource::Makersuite => "makersuite",
            ProviderSource::DeepSeek => "deepseek",
            ProviderSource::OpenRouter => "openrouter",
            ProviderSource::Compatible => "compatible",
        }
    }
}

pub fn normalize_provider(raw: &str) -> Result<String, String> {
    let lowered = raw.trim().to_ascii_lowercase();
    let normalized = match lowered.as_str() {
        "" | "custom" => "custom".to_string(),
        "openai" => "openai".to_string(),
        "claude" | "anthropic" => "claude".to_string(),
        "gemini" | "google" | "makersuite" => "gemini".to_string(),
        "deepseek" => "deepseek".to_string(),
        "openrouter" | "open-router" => "openrouter".to_string(),
        "opencode-go" | "opencode go" | "opencode_go" => "opencode-go".to_string(),
        "ollama" => "ollama".to_string(),
        "lmstudio" | "lm-studio" | "lm studio" => "lmstudio".to_string(),
        "llamacpp" | "llama.cpp" | "llama-cpp" => "llamacpp".to_string(),
        "vllm" => "vllm".to_string(),
        other => {
            if crate::catalog::raw_provider(other).is_some() {
                other.to_string()
            } else {
                return Err(format!("不支持的 Provider：{other}"));
            }
        }
    };
    Ok(normalized)
}

pub fn provider_source(provider: &str) -> Result<ProviderSource, String> {
    match normalize_provider(provider)?.as_str() {
        "custom" => Ok(ProviderSource::Custom),
        "openai" => Ok(ProviderSource::OpenAi),
        "claude" => Ok(ProviderSource::Claude),
        "gemini" => Ok(ProviderSource::Makersuite),
        "deepseek" => Ok(ProviderSource::DeepSeek),
        "openrouter" => Ok(ProviderSource::OpenRouter),
        "ollama" | "lmstudio" | "llamacpp" | "vllm" => Ok(ProviderSource::Compatible),
        other => {
            let entry = crate::catalog::provider(other)
                .ok_or_else(|| format!("不支持的 Provider：{other}"))?;
            Ok(match entry.protocol {
                ProviderProtocol::Anthropic => ProviderSource::Claude,
                ProviderProtocol::Google => ProviderSource::Makersuite,
                _ => ProviderSource::Compatible,
            })
        }
    }
}

pub fn provider_secret_key(provider: &str) -> String {
    match normalize_provider(provider) {
        Ok(normalized) if normalized == "gemini" => "makersuite".to_string(),
        Ok(normalized) => normalized,
        Err(_) => "custom".to_string(),
    }
}

pub fn provider_label(provider: &str) -> String {
    match normalize_provider(provider).unwrap_or_else(|_| "custom".to_string()).as_str() {
        "custom" => "自定义接口".to_string(),
        "claude" => "Claude".to_string(),
        "gemini" => "Gemini".to_string(),
        "ollama" => "Ollama".to_string(),
        "lmstudio" => "LM Studio".to_string(),
        "llamacpp" => "llama.cpp".to_string(),
        "vllm" => "vLLM".to_string(),
        other => crate::catalog::provider(other)
            .map(|entry| entry.name.clone())
            .unwrap_or_else(|| other.to_string()),
    }
}

pub fn provider_base_url(provider: &str) -> String {
    match normalize_provider(provider).unwrap_or_else(|_| "custom".to_string()).as_str() {
        "custom" => String::new(),
        "gemini" => "https://generativelanguage.googleapis.com".to_string(),
        "deepseek" => "https://api.deepseek.com/beta".to_string(),
        "ollama" => "http://localhost:11434/v1".to_string(),
        "lmstudio" => "http://localhost:1234/v1".to_string(),
        "llamacpp" => "http://localhost:8080/v1".to_string(),
        "vllm" => "http://localhost:8000/v1".to_string(),
        other => crate::catalog::provider(other)
            .and_then(|entry| entry.base_url.clone())
            .unwrap_or_default(),
    }
}

pub fn default_provider_base_url(provider: &str) -> String {
    provider_base_url(provider)
}

pub fn provider_status_base_url(provider: &str) -> String {
    match normalize_provider(provider).unwrap_or_else(|_| "custom".to_string()).as_str() {
        "deepseek" => "https://api.deepseek.com".to_string(),
        "gemini" => "https://generativelanguage.googleapis.com".to_string(),
        other => provider_base_url(other),
    }
}

pub fn provider_api_format(
    provider: &str,
    custom_format: &str,
) -> Result<&'static str, String> {
    let normalized = normalize_provider(provider)?;
    match normalized.as_str() {
        "custom" => normalize_api_format(custom_format),
        "claude" => Ok("claude_messages"),
        "gemini" => Ok("gemini_generate_content"),
        "openai" | "deepseek" | "openrouter" | "opencode-go" => Ok("openai_compat"),
        "ollama" | "lmstudio" | "llamacpp" | "vllm" => normalize_api_format(custom_format),
        other => {
            let entry = crate::catalog::provider(other)
                .ok_or_else(|| format!("不支持的 Provider：{other}"))?;
            Ok(match entry.protocol {
                ProviderProtocol::Anthropic => "claude_messages",
                ProviderProtocol::Google => "gemini_generate_content",
                ProviderProtocol::OpenAiResponses => "openai_responses",
                _ => "openai_compat",
            })
        }
    }
}

pub fn normalize_api_format(raw: &str) -> Result<&'static str, String> {
    match raw.trim().to_ascii_lowercase().as_str() {
        "" | "openai_compat" => Ok("openai_compat"),
        "openai_responses" => Ok("openai_responses"),
        "claude_messages" => Ok("claude_messages"),
        "gemini_generate_content" => Ok("gemini_generate_content"),
        "gemini_interactions" => Ok("gemini_interactions"),
        "text_completion" | "openai_text_completion" | "text-completion" => Ok("text_completion"),
        other => Err(format!("不支持的 API 格式：{other}")),
    }
}

pub fn api_format_model_list_source(format: &str) -> Result<ProviderSource, String> {
    match normalize_api_format(format)? {
        "claude_messages" => Ok(ProviderSource::Claude),
        "gemini_generate_content" | "gemini_interactions" => Ok(ProviderSource::Makersuite),
        _ => Ok(ProviderSource::Custom),
    }
}

pub fn normalize_cache_ttl(raw: &str) -> Result<&'static str, String> {
    match raw.trim().to_ascii_lowercase().as_str() {
        "" | "off" | "none" => Ok("off"),
        "5m" | "5min" | "5_minutes" => Ok("5m"),
        "1h" | "1hour" | "60m" => Ok("1h"),
        other => Err(format!("不支持的缓存 TTL：{other}")),
    }
}

#[cfg(test)]
pub fn build_generate_payload(
    config: &LlmConfig,
    messages: Vec<Value>,
) -> Result<Map<String, Value>, String> {
    let provider = normalize_provider(&config.provider)?;
    let source = provider_source(&provider)?;
    let mut payload = Map::new();
    payload.insert("chat_completion_source".to_string(), json!(source.key()));
    if source == ProviderSource::Custom {
        let format = normalize_api_format(&config.api_format)?;
        payload.insert("custom_api_format".to_string(), json!(format));
        payload.insert("custom_url".to_string(), json!(config.base_url.trim()));
        let ttl = normalize_cache_ttl(&config.prompt_cache_ttl)?;
        if format == "claude_messages" && ttl != "off" {
            payload.insert("custom_claude_prompt_caching".to_string(), json!(true));
        }
    }
    let use_sysprompt = source == ProviderSource::Claude
        || source == ProviderSource::Makersuite
        || (source == ProviderSource::Custom
            && matches!(
                normalize_api_format(&config.api_format)?,
                "claude_messages" | "gemini_generate_content"
            ));
    if use_sysprompt {
        payload.insert("use_sysprompt".to_string(), json!(true));
    }
    payload.insert("model".to_string(), json!(config.model.trim()));
    payload.insert("messages".to_string(), Value::Array(messages));
    payload.insert("stream".to_string(), json!(true));
    if let Some(value) = config.temperature {
        payload.insert("temperature".to_string(), json!(value));
    }
    if let Some(value) = config.max_tokens
        && value > 0
    {
        payload.insert("max_tokens".to_string(), json!(value));
    }
    if let Some(value) = config.top_p {
        payload.insert("top_p".to_string(), json!(value));
    }
    if let Some(value) = config.frequency_penalty {
        payload.insert("frequency_penalty".to_string(), json!(value));
    }
    if let Some(value) = config.presence_penalty {
        payload.insert("presence_penalty".to_string(), json!(value));
    }
    if let Some(value) = config.top_k
        && value > 0
    {
        payload.insert("top_k".to_string(), json!(value));
    }
    if let Some(value) = config.min_p {
        payload.insert("min_p".to_string(), json!(value));
    }
    if let Some(value) = config.top_a {
        payload.insert("top_a".to_string(), json!(value));
    }
    if let Some(value) = config.typical_p {
        payload.insert("typical_p".to_string(), json!(value));
    }
    if let Some(value) = config.repetition_penalty {
        payload.insert("repetition_penalty".to_string(), json!(value));
    }
    if let Some(value) = config.seed {
        payload.insert("seed".to_string(), json!(value));
    }
    if let Some(value) = config.cfg_scale {
        payload.insert("cfg_scale".to_string(), json!(value));
    }
    if let Some(value) = config.logprobs {
        payload.insert("logprobs".to_string(), json!(value));
    }
    if let Some(value) = config
        .reasoning_effort
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty())
    {
        payload.insert("reasoning_effort".to_string(), json!(value));
    }
    if let Some(value) = config.include_reasoning {
        payload.insert("include_reasoning".to_string(), json!(value));
    }
    Ok(payload)
}

pub fn parse_optional_u32(
    value: &Value,
    name: &str,
    minimum: u32,
    maximum: u32,
) -> Result<Option<u32>, String> {
    match value {
        Value::Null => Ok(None),
        Value::Number(number) => {
            let parsed = number
                .as_u64()
                .ok_or_else(|| format!("{name} 需要是整数"))?;
            if parsed < minimum as u64 || parsed > maximum as u64 {
                return Err(format!("{name} 需要在 {minimum} 到 {maximum} 之间"));
            }
            Ok(Some(parsed as u32))
        }
        Value::String(text) => {
            let trimmed = text.trim();
            if trimmed.is_empty() {
                return Ok(None);
            }
            let parsed: u32 = trimmed.parse().map_err(|_| format!("{name} 需要是整数"))?;
            if parsed < minimum || parsed > maximum {
                return Err(format!("{name} 需要在 {minimum} 到 {maximum} 之间"));
            }
            Ok(Some(parsed))
        }
        _ => Err(format!("{name} 需要是整数")),
    }
}

pub fn parse_optional_u64(
    value: &Value,
    name: &str,
    maximum: u64,
) -> Result<Option<u64>, String> {
    match value {
        Value::Null => Ok(None),
        Value::Number(number) => {
            let parsed = number
                .as_u64()
                .ok_or_else(|| format!("{name} 需要是非负整数"))?;
            if parsed > maximum {
                return Err(format!("{name} 超出范围"));
            }
            Ok(Some(parsed))
        }
        Value::String(text) => {
            let trimmed = text.trim();
            if trimmed.is_empty() {
                return Ok(None);
            }
            let parsed: u64 = trimmed
                .parse()
                .map_err(|_| format!("{name} 需要是非负整数"))?;
            if parsed > maximum {
                return Err(format!("{name} 超出范围"));
            }
            Ok(Some(parsed))
        }
        _ => Err(format!("{name} 需要是非负整数")),
    }
}

pub fn parse_optional_reasoning_effort(value: &Value) -> Result<Option<String>, String> {
    let raw = match value {
        Value::Null => return Ok(None),
        Value::String(text) => text.trim().to_ascii_lowercase(),
        _ => return Err("reasoning_effort 需要是字符串".to_string()),
    };
    if raw.is_empty() || raw == "auto" {
        return Ok(None);
    }
    match raw.as_str() {
        "none" | "min" | "minimum" | "minimal" | "low" | "medium" | "high" | "xhigh" | "max"
        | "maximum" => Ok(Some(raw)),
        _ => Err(
            "reasoning_effort 需要是 auto/none/minimal/low/medium/high/xhigh/max 之一".to_string(),
        ),
    }
}

pub fn parse_optional_bool(value: &Value, name: &str) -> Result<Option<bool>, String> {
    match value {
        Value::Null => Ok(None),
        Value::Bool(flag) => Ok(Some(*flag)),
        _ => Err(format!("{name} 需要是布尔值")),
    }
}

pub fn validate_custom_header(entry: &CustomHeaderEntry) -> Result<(String, String), String> {
    let name = entry.name.trim();
    if name.is_empty() {
        return Err("请求头名称不能为空".to_string());
    }
    if name.len() > 128 {
        return Err("请求头名称过长".to_string());
    }
    if !name
        .chars()
        .all(|character| character.is_ascii_alphanumeric() || "!#$%&'*+-.^_`|~".contains(character))
    {
        return Err(format!("请求头名称无效：{name}"));
    }
    if entry.value.chars().any(|character| {
        character == '\r' || character == '\n' || (character.is_control() && character != '\t')
    }) {
        return Err(format!("请求头 {name} 的值包含非法控制字符"));
    }
    if entry.value.len() > 4096 {
        return Err(format!("请求头 {name} 的值过长"));
    }
    Ok((name.to_string(), entry.value.trim().to_string()))
}

pub fn parse_custom_headers(value: &Value) -> Result<Vec<CustomHeaderEntry>, String> {
    let list = match value {
        Value::Null => return Ok(Vec::new()),
        Value::Array(list) => list,
        _ => return Err("custom_headers 需要是数组".to_string()),
    };
    if list.len() > 100 {
        return Err("自定义请求头不能超过 100 条".to_string());
    }
    let mut output = Vec::new();
    for item in list {
        let object = item
            .as_object()
            .ok_or_else(|| "custom_headers 的每一项都需要包含 name 和 value".to_string())?;
        let name = object
            .get("name")
            .and_then(Value::as_str)
            .unwrap_or("")
            .trim()
            .to_string();
        let value = object
            .get("value")
            .and_then(Value::as_str)
            .unwrap_or("")
            .to_string();
        if name.is_empty() && value.trim().is_empty() {
            continue;
        }
        let entry = CustomHeaderEntry { name, value };
        let (name, value) = validate_custom_header(&entry)?;
        output.push(CustomHeaderEntry { name, value });
    }
    Ok(output)
}

pub fn parse_extra_body(value: &Value) -> Result<Option<Value>, String> {
    let parsed = match value {
        Value::Null => return Ok(None),
        Value::Object(map) => {
            if map.is_empty() {
                return Ok(None);
            }
            Value::Object(map.clone())
        }
        Value::String(text) => {
            let trimmed = text.trim();
            if trimmed.is_empty() {
                return Ok(None);
            }
            serde_json::from_str::<Value>(trimmed)
                .map_err(|error| format!("额外请求体不是有效 JSON：{error}"))?
        }
        _ => return Err("额外请求体需要是 JSON 对象".to_string()),
    };
    let object = parsed
        .as_object()
        .ok_or_else(|| "额外请求体需要是 JSON 对象".to_string())?;
    if object.is_empty() {
        return Ok(None);
    }
    Ok(Some(parsed))
}

pub fn parse_optional_number(
    value: &Value,
    name: &str,
    minimum: f64,
    maximum: f64,
) -> Result<Option<f64>, String> {
    match value {
        Value::Null => Ok(None),
        Value::Number(number) => {
            let parsed = number
                .as_f64()
                .ok_or_else(|| format!("{name} 不是有效数字"))?;
            if !parsed.is_finite() || parsed < minimum || parsed > maximum {
                return Err(format!("{name} 需要在 {minimum} 到 {maximum} 之间"));
            }
            Ok(Some(parsed))
        }
        Value::String(text) => {
            let trimmed = text.trim();
            if trimmed.is_empty() {
                return Ok(None);
            }
            let parsed: f64 = trimmed
                .parse()
                .map_err(|_| format!("{name} 不是有效数字"))?;
            if !parsed.is_finite() || parsed < minimum || parsed > maximum {
                return Err(format!("{name} 需要在 {minimum} 到 {maximum} 之间"));
            }
            Ok(Some(parsed))
        }
        _ => Err(format!("{name} 不是有效数字")),
    }
}

pub fn parse_optional_max_tokens(value: &Value) -> Result<Option<u32>, String> {
    match value {
        Value::Null => Ok(None),
        Value::Number(number) => {
            let parsed = number
                .as_u64()
                .ok_or_else(|| "max_tokens 需要是正整数".to_string())?;
            if parsed == 0 {
                return Ok(None);
            }
            if parsed > 200_000 {
                return Err("max_tokens 不能超过 200000".to_string());
            }
            Ok(Some(parsed as u32))
        }
        Value::String(text) => {
            let trimmed = text.trim();
            if trimmed.is_empty() || trimmed == "0" {
                return Ok(None);
            }
            let parsed: u64 = trimmed
                .parse()
                .map_err(|_| "max_tokens 需要是正整数".to_string())?;
            if parsed > 200_000 {
                return Err("max_tokens 不能超过 200000".to_string());
            }
            Ok(Some(parsed as u32))
        }
        _ => Err("max_tokens 需要是正整数".to_string()),
    }
}

pub fn parse_world_book_list(value: &Value) -> Result<Vec<String>, String> {
    let list = value
        .as_array()
        .ok_or_else(|| "active_world_books 需要是数组".to_string())?;
    let mut output: Vec<String> = Vec::new();
    for item in list {
        let name = item
            .as_str()
            .ok_or_else(|| "active_world_books 只能包含字符串".to_string())?
            .trim();
        if name.is_empty() || output.iter().any(|existing| existing == name) {
            continue;
        }
        output.push(name.to_string());
    }
    Ok(output)
}

/// Merges a partial JSON object into a serializable settings value and
/// deserializes it, so patch callers can update one field at a time.
pub fn merge_settings<T>(current: &T, patch: &Value, name: &str) -> Result<T, String>
where
    T: Serialize + for<'de> Deserialize<'de>,
{
    let mut base = serde_json::to_value(current).map_err(|error| error.to_string())?;
    let patch_object = patch
        .as_object()
        .ok_or_else(|| format!("{name} 需要是对象"))?;
    let base_object = base
        .as_object_mut()
        .ok_or_else(|| format!("{name} 设置无效"))?;
    for (key, value) in patch_object {
        base_object.insert(key.clone(), value.clone());
    }
    serde_json::from_value(base).map_err(|error| format!("{name} 设置无效：{error}"))
}

pub fn normalize_instruct_role(raw: &str) -> Result<String, String> {
    match raw.trim().to_ascii_lowercase().as_str() {
        "system" => Ok("system".to_string()),
        "user" => Ok("user".to_string()),
        "assistant" => Ok("assistant".to_string()),
        other => Err(format!("Author's Note 角色无效：{other}")),
    }
}

pub fn normalize_stop_strings(value: &Value) -> Result<Vec<String>, String> {
    let list = match value {
        Value::Null => return Ok(Vec::new()),
        Value::Array(items) => items.clone(),
        Value::String(text) => text.lines().map(|line| json!(line)).collect(),
        _ => return Err("stop_strings 需要是字符串数组".to_string()),
    };
    let mut output: Vec<String> = Vec::new();
    for item in list {
        let text = item
            .as_str()
            .ok_or_else(|| "stop_strings 只能包含字符串".to_string())?
            .to_string();
        if text.is_empty() {
            continue;
        }
        if text.len() > 512 {
            return Err("单个停止词不能超过 512 字符".to_string());
        }
        if !output.contains(&text) {
            output.push(text);
        }
        if output.len() >= 32 {
            break;
        }
    }
    Ok(output)
}

fn draft_text_or(object: Option<&Map<String, Value>>, key: &str, fallback: &str) -> String {
    object
        .and_then(|object| object.get(key))
        .and_then(Value::as_str)
        .unwrap_or(fallback)
        .to_string()
}

fn draft_bool_or(object: Option<&Map<String, Value>>, key: &str, fallback: bool) -> bool {
    object
        .and_then(|object| object.get(key))
        .and_then(Value::as_bool)
        .unwrap_or(fallback)
}

fn draft_optional_u32(value: Option<&Value>) -> Option<u32> {
    let parsed = match value {
        Some(Value::Number(number)) => number.as_f64(),
        Some(Value::String(text)) if !text.trim().is_empty() => text.trim().parse::<f64>().ok(),
        _ => None,
    }?;
    (parsed.is_finite() && parsed >= 0.0).then(|| parsed.trunc() as u32)
}

fn draft_depth(value: Option<&Value>, fallback: u32) -> u32 {
    draft_optional_u32(value).unwrap_or(fallback).min(1000)
}

/// Normalizes the prompt-modules editor draft (text numbers, raw stop-string
/// textarea) into a typed options patch using Rust-owned defaults.
pub fn normalize_prompt_modules_draft(draft: &Value) -> Result<Value, String> {
    let source = draft
        .as_object()
        .ok_or_else(|| "提示词模块草稿需要是对象".to_string())?;
    let author = source.get("author_note").and_then(Value::as_object);
    let author_defaults = AuthorNoteSettings::default();
    let author_role = normalize_instruct_role(&draft_text_or(author, "role", &author_defaults.role))?;
    let context = source.get("context_template").and_then(Value::as_object);
    let instruct = source.get("instruct_mode").and_then(Value::as_object);
    let instruct_defaults = InstructModeSettings::default();
    let utility = source.get("utility_prompts").and_then(Value::as_object);
    let utility_defaults = UtilityPrompts::default();
    let summary = source.get("summary").and_then(Value::as_object);
    let summary_defaults = SummarySettings::default();
    let stop_strings: Vec<String> = match source.get("stop_strings") {
        None | Some(Value::Null) => Vec::new(),
        Some(Value::String(text)) => normalize_stop_strings(&Value::Array(
            text.lines()
                .map(str::trim)
                .filter(|line| !line.is_empty())
                .map(|line| json!(line))
                .collect(),
        ))?,
        Some(value) => normalize_stop_strings(value)?,
    };
    Ok(json!({
        "author_note": {
            "enabled": draft_bool_or(author, "enabled", author_defaults.enabled),
            "content": draft_text_or(author, "content", &author_defaults.content),
            "role": author_role,
            "depth": draft_depth(
                author.and_then(|object| object.get("depth")),
                author_defaults.depth
            ),
        },
        "context_template": {
            "enabled": draft_bool_or(context, "enabled", false),
            "max_messages": draft_optional_u32(
                context.and_then(|object| object.get("max_messages"))
            ),
            "context_window": draft_optional_u32(
                context.and_then(|object| object.get("context_window"))
            ),
        },
        "instruct_mode": {
            "enabled": draft_bool_or(instruct, "enabled", false),
            "system_sequence": draft_text_or(instruct, "system_sequence", &instruct_defaults.system_sequence),
            "user_sequence": draft_text_or(instruct, "user_sequence", &instruct_defaults.user_sequence),
            "assistant_sequence": draft_text_or(instruct, "assistant_sequence", &instruct_defaults.assistant_sequence),
            "system_suffix": draft_text_or(instruct, "system_suffix", &instruct_defaults.system_suffix),
            "user_suffix": draft_text_or(instruct, "user_suffix", &instruct_defaults.user_suffix),
            "assistant_suffix": draft_text_or(instruct, "assistant_suffix", &instruct_defaults.assistant_suffix),
            "system_name": draft_text_or(instruct, "system_name", &instruct_defaults.system_name),
            "user_name": draft_text_or(instruct, "user_name", &instruct_defaults.user_name),
            "assistant_name": draft_text_or(instruct, "assistant_name", &instruct_defaults.assistant_name),
            "stop_sequence": draft_text_or(instruct, "stop_sequence", &instruct_defaults.stop_sequence),
        },
        "utility_prompts": {
            "continue_prompt": draft_text_or(utility, "continue_prompt", &utility_defaults.continue_prompt),
            "impersonate_prompt": draft_text_or(utility, "impersonate_prompt", &utility_defaults.impersonate_prompt),
            "nudge_prompt": draft_text_or(utility, "nudge_prompt", &utility_defaults.nudge_prompt),
            "summarize_prompt": draft_text_or(utility, "summarize_prompt", &utility_defaults.summarize_prompt),
        },
        "stop_strings": stop_strings,
        "summary": {
            "enabled": draft_bool_or(summary, "enabled", summary_defaults.enabled),
            "depth": draft_depth(
                summary.and_then(|object| object.get("depth")),
                summary_defaults.depth
            ),
        },
    }))
}

pub fn normalize_global_variables(value: &Value) -> Result<BTreeMap<String, String>, String> {
    let object = value
        .as_object()
        .ok_or_else(|| "global_variables 需要是对象".to_string())?;
    let mut output = BTreeMap::new();
    for (key, item) in object {
        let name = key.trim();
        if name.is_empty() {
            continue;
        }
        let text = match item {
            Value::String(text) => text.clone(),
            Value::Number(number) => number.to_string(),
            Value::Bool(flag) => flag.to_string(),
            Value::Null => String::new(),
            _ => return Err(format!("变量 {name} 的值需要是字符串")),
        };
        if name.len() > 128 || text.len() > 16384 {
            return Err(format!("变量 {name} 过长"));
        }
        output.insert(name.to_string(), text);
    }
    Ok(output)
}

pub fn new_prompt_preset_id() -> String {
    let millis = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|duration| duration.as_millis())
        .unwrap_or(0);
    let seq = NEXT_PRESET_SEQUENCE.fetch_add(1, Ordering::Relaxed);
    format!("preset-{millis}-{seq}")
}

pub fn unique_prompt_preset_name(
    presets: &[PromptPresetRecord],
    raw_name: &str,
    ignore_id: Option<&str>,
) -> String {
    let base = raw_name.trim();
    let base = if base.is_empty() {
        "未命名预设"
    } else {
        base
    };
    let taken = |candidate: &str| {
        presets.iter().any(|record| {
            record.preset.name.trim() == candidate
                && ignore_id.map(|id| id != record.id).unwrap_or(true)
        })
    };
    if !taken(base) {
        return base.to_string();
    }
    let mut suffix = 2usize;
    loop {
        let candidate = format!("{base} ({suffix})");
        if !taken(&candidate) {
            return candidate;
        }
        suffix += 1;
    }
}

pub fn active_prompt_preset(config: &LlmConfig) -> Option<&PromptPreset> {
    let id = config.active_prompt_preset_id.as_deref()?;
    config
        .prompt_presets
        .iter()
        .find(|record| record.id == id)
        .map(|record| &record.preset)
}

pub fn upsert_prompt_preset(
    config: &mut LlmConfig,
    mut preset: PromptPreset,
    requested_id: &str,
) -> PromptPresetRecord {
    let requested_id = requested_id.trim();
    let existing_index = if requested_id.is_empty() {
        None
    } else {
        config
            .prompt_presets
            .iter()
            .position(|record| record.id == requested_id)
    };
    let ignore_id = existing_index.map(|index| config.prompt_presets[index].id.as_str());
    preset.name = unique_prompt_preset_name(&config.prompt_presets, &preset.name, ignore_id);
    let record = if let Some(index) = existing_index {
        let id = config.prompt_presets[index].id.clone();
        config.prompt_presets[index].preset = preset.clone();
        PromptPresetRecord { id, preset }
    } else {
        let id = new_prompt_preset_id();
        let record = PromptPresetRecord {
            id,
            preset: preset.clone(),
        };
        config.prompt_presets.push(record.clone());
        record
    };
    config.active_prompt_preset_id = Some(record.id.clone());
    record
}

pub fn activate_prompt_preset_in_config(
    config: &mut LlmConfig,
    preset_id: &str,
) -> Result<Option<PromptPresetRecord>, String> {
    let preset_id = preset_id.trim();
    if preset_id.is_empty() {
        config.active_prompt_preset_id = None;
        return Ok(None);
    }
    let record = config
        .prompt_presets
        .iter()
        .find(|record| record.id == preset_id)
        .cloned()
        .ok_or_else(|| "找不到提示词预设".to_string())?;
    config.active_prompt_preset_id = Some(record.id.clone());
    Ok(Some(record))
}

pub fn delete_prompt_preset_from_config(
    config: &mut LlmConfig,
    preset_id: &str,
) -> Result<(), String> {
    let preset_id = preset_id.trim();
    let before = config.prompt_presets.len();
    config
        .prompt_presets
        .retain(|record| record.id != preset_id);
    if config.prompt_presets.len() == before {
        return Err("找不到提示词预设".to_string());
    }
    if config.active_prompt_preset_id.as_deref() == Some(preset_id) {
        config.active_prompt_preset_id = None;
    }
    Ok(())
}

pub fn prompt_preset_library_json(config: &LlmConfig) -> Result<String, String> {
    serde_json::to_string(&json!({
        "active_id": config.active_prompt_preset_id,
        "presets": config.prompt_presets,
    }))
    .map_err(|error| error.to_string())
}
