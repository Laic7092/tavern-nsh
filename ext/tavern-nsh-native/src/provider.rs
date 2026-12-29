use std::collections::BTreeMap;
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};

use futures_util::StreamExt;
use serde_json::{Map, Value, json};

use crate::config::{
    CustomHeaderEntry, LlmConfig, ProviderSource, default_provider_base_url,
    is_local_provider, normalize_cache_ttl, normalize_provider, provider_api_format,
    provider_source, provider_status_base_url, validate_custom_header,
};

pub(crate) fn validate_endpoint_url(base_url: &str) -> Result<(), String> {
    let url = base_url.trim();
    if url.is_empty() {
        return Ok(());
    }
    if !url.starts_with("http://") && !url.starts_with("https://") {
        return Err("Base URL 必须以 http:// 或 https:// 开头".to_string());
    }
    Ok(())
}

pub(crate) fn extract_model_ids(body: &Value) -> Vec<String> {
    let items: Vec<&Value> = if let Some(array) = body.as_array() {
        array.iter().collect()
    } else if let Some(array) = body.get("data").and_then(Value::as_array) {
        array.iter().collect()
    } else if let Some(array) = body.get("models").and_then(Value::as_array) {
        array.iter().collect()
    } else {
        Vec::new()
    };
    let mut result: Vec<String> = Vec::new();
    for item in items {
        let id = match item {
            Value::String(text) => Some(text.trim().to_string()),
            Value::Object(object) => object
                .get("id")
                .and_then(Value::as_str)
                .or_else(|| object.get("name").and_then(Value::as_str))
                .map(|text| {
                    let trimmed = text.trim();
                    trimmed
                        .strip_prefix("models/")
                        .unwrap_or(trimmed)
                        .to_string()
                }),
            _ => None,
        };
        if let Some(id) = id
            && !id.is_empty()
            && !result.contains(&id)
        {
            result.push(id);
        }
    }
    result.sort();
    result.truncate(500);
    result
}

fn content_of(value: &Value) -> Option<String> {
    match value {
        Value::String(text) => Some(text.clone()),
        Value::Array(parts) => {
            let mut output = String::new();
            for part in parts {
                if let Some(text) = part.get("text").and_then(Value::as_str) {
                    output.push_str(text);
                }
            }
            Some(output)
        }
        _ => None,
    }
}

pub(crate) fn extract_delta(raw: &str) -> Option<String> {
    let raw = raw.trim();
    let raw = raw.strip_prefix("data:").map(str::trim).unwrap_or(raw);
    if raw.is_empty() || raw == "[DONE]" {
        return None;
    }
    let value: Value = serde_json::from_str(raw).ok()?;
    if let Some(choices) = value.get("choices").and_then(Value::as_array)
        && let Some(choice) = choices.first()
    {
        if let Some(content) = choice
            .get("delta")
            .and_then(|delta| delta.get("content"))
            .and_then(content_of)
            && !content.is_empty()
        {
            return Some(content);
        }
        if let Some(content) = choice
            .get("message")
            .and_then(|message| message.get("content"))
            .and_then(content_of)
            && !content.is_empty()
        {
            return Some(content);
        }
        if let Some(text) = choice.get("text").and_then(Value::as_str)
            && !text.is_empty()
        {
            return Some(text.to_string());
        }
    }
    if let Some(kind) = value.get("type").and_then(Value::as_str) {
        match kind {
            "content_block_delta" => {
                if let Some(delta) = value.get("delta")
                    && delta.get("type").and_then(Value::as_str) == Some("text_delta")
                    && let Some(text) = delta.get("text").and_then(Value::as_str)
                    && !text.is_empty()
                {
                    return Some(text.to_string());
                }
            }
            "content_block_start" => {
                if let Some(block) = value.get("content_block")
                    && block.get("type").and_then(Value::as_str) == Some("text")
                    && let Some(text) = block.get("text").and_then(Value::as_str)
                    && !text.is_empty()
                {
                    return Some(text.to_string());
                }
            }
            "response.output_text.delta" | "response.text.delta" | "response.refusal.delta" => {
                if let Some(text) = value.get("delta").and_then(Value::as_str)
                    && !text.is_empty()
                {
                    return Some(text.to_string());
                }
            }
            "candidates" => {}
            _ => {}
        }
    }
    if let Some(candidates) = value.get("candidates").and_then(Value::as_array) {
        let mut output = String::new();
        if let Some(candidate) = candidates.first()
            && let Some(parts) = candidate
                .get("content")
                .and_then(|content| content.get("parts"))
                .and_then(Value::as_array)
        {
            for part in parts {
                if part.get("thought").and_then(Value::as_bool) == Some(true) {
                    continue;
                }
                if let Some(text) = part.get("text").and_then(Value::as_str) {
                    output.push_str(text);
                }
            }
        }
        if !output.is_empty() {
            return Some(output);
        }
    }
    None
}

fn reasoning_text_of_value(value: &Value) -> String {
    match value {
        Value::String(text) => text.clone(),
        Value::Array(items) => {
            let mut output = String::new();
            for item in items {
                match item {
                    Value::String(text) => output.push_str(text),
                    Value::Object(object) => {
                        for key in ["text", "summary", "content", "reasoning"] {
                            if let Some(text) = object.get(key).and_then(Value::as_str) {
                                output.push_str(text);
                                break;
                            }
                        }
                    }
                    _ => {}
                }
            }
            output
        }
        Value::Object(object) => {
            for key in ["text", "summary", "content", "reasoning"] {
                if let Some(text) = object.get(key).and_then(Value::as_str) {
                    return text.to_string();
                }
            }
            String::new()
        }
        _ => String::new(),
    }
}

fn extract_reasoning_from_value(value: &Value) -> String {
    if let Some(choices) = value.get("choices").and_then(Value::as_array)
        && let Some(choice) = choices.first()
    {
        for container in [choice.get("delta"), choice.get("message"), Some(choice)] {
            if let Some(container) = container {
                for key in [
                    "reasoning_content",
                    "reasoning",
                    "thinking",
                    "reasoning_details",
                    "reasoning_content_delta",
                ] {
                    if let Some(item) = container.get(key) {
                        let text = reasoning_text_of_value(item);
                        if !text.is_empty() {
                            return text;
                        }
                    }
                }
            }
        }
    }
    if let Some(kind) = value.get("type").and_then(Value::as_str) {
        match kind {
            "content_block_delta" => {
                if let Some(delta) = value.get("delta")
                    && delta.get("type").and_then(Value::as_str) == Some("thinking_delta")
                    && let Some(text) = delta.get("thinking").and_then(Value::as_str)
                    && !text.is_empty()
                {
                    return text.to_string();
                }
            }
            "content_block_start" => {
                if let Some(block) = value.get("content_block")
                    && block.get("type").and_then(Value::as_str) == Some("thinking")
                    && let Some(text) = block.get("thinking").and_then(Value::as_str)
                    && !text.is_empty()
                {
                    return text.to_string();
                }
            }
            "response.reasoning_summary_text.delta" | "response.reasoning_text.delta" => {
                if let Some(text) = value.get("delta").and_then(Value::as_str)
                    && !text.is_empty()
                {
                    return text.to_string();
                }
            }
            _ => {}
        }
    }
    if let Some(content) = value.get("content").and_then(Value::as_array) {
        let mut output = String::new();
        for block in content {
            if block.get("type").and_then(Value::as_str) == Some("thinking")
                && let Some(text) = block.get("thinking").and_then(Value::as_str)
            {
                output.push_str(text);
            }
        }
        if !output.is_empty() {
            return output;
        }
    }
    if let Some(candidates) = value.get("candidates").and_then(Value::as_array)
        && let Some(candidate) = candidates.first()
        && let Some(parts) = candidate
            .pointer("/content/parts")
            .and_then(Value::as_array)
    {
        let mut output = String::new();
        for part in parts {
            if part.get("thought").and_then(Value::as_bool) != Some(true) {
                continue;
            }
            if let Some(text) = part.get("text").and_then(Value::as_str) {
                output.push_str(text);
            }
        }
        if !output.is_empty() {
            return output;
        }
    }
    String::new()
}

pub(crate) fn extract_reasoning_delta(raw: &str) -> Option<String> {
    let raw = raw.trim();
    let raw = raw.strip_prefix("data:").map(str::trim).unwrap_or(raw);
    if raw.is_empty() || raw == "[DONE]" {
        return None;
    }
    let value: Value = serde_json::from_str(raw).ok()?;
    let text = extract_reasoning_from_value(&value);
    if text.is_empty() {
        None
    } else {
        Some(text)
    }
}

pub struct ProviderRequest {
    #[allow(dead_code)]
    pub include_path: bool,
    #[allow(dead_code)]
    pub endpoint_path: String,
    pub url: String,
    pub headers: Vec<(String, String)>,
    pub body: Value,
}

fn resolve_header_value(value: &str, session_id: Option<&str>) -> String {
    let Some(session) = session_id.map(str::trim).filter(|value| !value.is_empty()) else {
        return value.to_string();
    };
    value
        .replace("{{session_id}}", session)
        .replace("${session_id}", session)
        .replace("{session_id}", session)
}

fn apply_custom_headers(
    headers: &mut Vec<(String, String)>,
    custom: &[CustomHeaderEntry],
    session_id: Option<&str>,
    bind_opencode_session: bool,
) -> Result<(), String> {
    for entry in custom {
        let (name, raw_value) = validate_custom_header(entry)?;
        let mut value = resolve_header_value(&raw_value, session_id);
        if bind_opencode_session
            && name.eq_ignore_ascii_case("x-opencode-session")
            && let Some(session) = session_id.map(str::trim).filter(|value| !value.is_empty())
            && !raw_value.contains("session_id")
        {
            // A fixed value pins every chat to the same cache session; OpenCode Go's
            // session header must identify the current chat instead.
            value = session.to_string();
        }
        if let Some(existing) = headers
            .iter_mut()
            .find(|(current, _)| current.eq_ignore_ascii_case(&name))
        {
            existing.0 = name;
            existing.1 = value;
        } else {
            headers.push((name, value));
        }
    }
    Ok(())
}

fn apply_extra_body(body: &mut Value, extra: Option<&Value>) -> Result<(), String> {
    let Some(extra) = extra else {
        return Ok(());
    };
    if extra.is_null() {
        return Ok(());
    }
    let extra_map = extra
        .as_object()
        .ok_or_else(|| "额外请求体需要是 JSON 对象".to_string())?;
    let body_map = body
        .as_object_mut()
        .ok_or_else(|| "请求体不是 JSON 对象".to_string())?;
    for (key, value) in extra_map {
        body_map.insert(key.clone(), value.clone());
    }
    Ok(())
}

fn format_for(config: &LlmConfig) -> Result<&'static str, String> {
    provider_api_format(&config.provider, &config.api_format)
}

fn effective_base_url(config: &LlmConfig) -> Result<String, String> {
    let provider = normalize_provider(&config.provider)?;
    let base = config.base_url.trim();
    let base = if base.is_empty() && provider != "custom" {
        default_provider_base_url(&provider)
    } else {
        base.to_string()
    };
    if base.is_empty() {
        return Err("Base URL 不能为空".to_string());
    }
    if !base.starts_with("http://") && !base.starts_with("https://") {
        return Err("Base URL 必须以 http:// 或 https:// 开头".to_string());
    }
    Ok(base.trim_end_matches('/').to_string())
}

fn content_text(message: &Value) -> String {
    match message.get("content") {
        Some(Value::String(text)) => text.clone(),
        Some(Value::Array(parts)) => parts
            .iter()
            .filter_map(|part| {
                part.get("text")
                    .and_then(Value::as_str)
                    .map(str::to_string)
                    .or_else(|| part.as_str().map(str::to_string))
            })
            .collect::<Vec<_>>()
            .join(""),
        _ => String::new(),
    }
}

fn claude_content_value(message: &Value) -> Value {
    let Some(parts) = message.get("content").and_then(Value::as_array) else {
        return json!(content_text(message));
    };
    let mut blocks = Vec::new();
    for part in parts {
        match part.get("type").and_then(Value::as_str) {
            Some("text") => {
                if let Some(text) = part.get("text").and_then(Value::as_str)
                    && !text.is_empty()
                {
                    blocks.push(json!({ "type": "text", "text": text }));
                }
            }
            Some("image_url") => {
                let url = part
                    .get("image_url")
                    .and_then(|image| image.get("url"))
                    .and_then(Value::as_str)
                    .or_else(|| part.get("url").and_then(Value::as_str));
                let Some(url) = url else {
                    continue;
                };
                let Some(rest) = url.strip_prefix("data:") else {
                    continue;
                };
                let Some((meta, encoded)) = rest.split_once(',') else {
                    continue;
                };
                if !meta.contains(";base64") {
                    continue;
                }
                let media_type = meta.split(';').next().unwrap_or("image/png").trim();
                blocks.push(json!({
                    "type": "image",
                    "source": {
                        "type": "base64",
                        "media_type": media_type,
                        "data": encoded.trim()
                    }
                }));
            }
            _ => {}
        }
    }
    if blocks.is_empty() {
        json!(content_text(message))
    } else {
        Value::Array(blocks)
    }
}


#[derive(Clone, Debug, serde::Serialize)]
pub struct TokenAlternative {
    pub token: String,
    pub logprob: f64,
    pub probability: f64,
}

#[derive(Clone, Debug, serde::Serialize)]
pub struct TokenProbability {
    pub token: String,
    pub logprob: f64,
    pub probability: f64,
    pub top: Vec<TokenAlternative>,
}

fn probability_of(logprob: f64) -> f64 {
    logprob.exp().clamp(0.0, 1.0)
}

fn parse_probability_tokens(value: &Value) -> Vec<TokenProbability> {
    let content = value
        .pointer("/choices/0/logprobs/content")
        .or_else(|| value.pointer("/logprobs/content"))
        .and_then(Value::as_array);
    let Some(content) = content else {
        return Vec::new();
    };
    let mut output = Vec::new();
    for entry in content {
        let token = entry.get("token").and_then(Value::as_str).unwrap_or("");
        if token.is_empty() {
            continue;
        }
        let logprob = entry
            .get("logprob")
            .and_then(Value::as_f64)
            .unwrap_or(-1.0);
        let mut top = Vec::new();
        if let Some(items) = entry.get("top_logprobs").and_then(Value::as_array) {
            for item in items {
                if let (Some(token), Some(logprob)) = (
                    item.get("token").and_then(Value::as_str),
                    item.get("logprob").and_then(Value::as_f64),
                ) {
                    top.push(TokenAlternative {
                        token: token.to_string(),
                        logprob,
                        probability: probability_of(logprob),
                    });
                }
            }
        }
        output.push(TokenProbability {
            token: token.to_string(),
            logprob,
            probability: probability_of(logprob),
            top,
        });
    }
    output
}

fn insert_advanced_sampling(body: &mut Map<String, Value>, config: &LlmConfig) {
    if config.logprobs == Some(true) {
        body.insert("logprobs".to_string(), json!(true));
        body.insert("top_logprobs".to_string(), json!(5));
    }
    if let Some(value) = config.min_p {
        body.insert("min_p".to_string(), json!(value));
    }
    if let Some(value) = config.top_a {
        body.insert("top_a".to_string(), json!(value));
    }
    if let Some(value) = config.typical_p {
        body.insert("typical_p".to_string(), json!(value));
    }
    if let Some(value) = config.repetition_penalty {
        body.insert("repetition_penalty".to_string(), json!(value));
    }
    if let Some(value) = config.seed {
        body.insert("seed".to_string(), json!(value));
    }
    if let Some(value) = config.cfg_scale {
        body.insert("cfg_scale".to_string(), json!(value));
    }
}

fn build_openai_body(
    config: &LlmConfig,
    messages: &[Value],
    stream: bool,
    tools: Option<&[Value]>,
) -> Value {
    let mut body = Map::new();
    body.insert("model".to_string(), json!(config.model.trim()));
    body.insert("messages".to_string(), Value::Array(messages.to_vec()));
    body.insert("stream".to_string(), json!(stream));
    let provider = normalize_provider(&config.provider).unwrap_or_default();
    if stream && provider != "custom" && !is_local_provider(&provider) {
        body.insert(
            "stream_options".to_string(),
            json!({ "include_usage": true }),
        );
    }
    if let Some(value) = config.temperature {
        body.insert("temperature".to_string(), json!(value));
    }
    if let Some(value) = config.max_tokens
        && value > 0
    {
        body.insert("max_tokens".to_string(), json!(value));
    }
    if let Some(value) = config.top_p {
        body.insert("top_p".to_string(), json!(value));
    }
    if let Some(value) = config.frequency_penalty {
        body.insert("frequency_penalty".to_string(), json!(value));
    }
    if let Some(value) = config.presence_penalty {
        body.insert("presence_penalty".to_string(), json!(value));
    }
    if let Some(value) = config.top_k
        && value > 0
    {
        body.insert("top_k".to_string(), json!(value));
    }
    insert_advanced_sampling(&mut body, config);
    if let Some(value) = config
        .reasoning_effort
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty())
    {
        body.insert("reasoning_effort".to_string(), json!(value));
    }
    if let Some(value) = config.include_reasoning {
        body.insert("include_reasoning".to_string(), json!(value));
    }
    if let Some(tools) = tools.filter(|items| !items.is_empty()) {
        body.insert("tools".to_string(), Value::Array(tools.to_vec()));
        body.insert("tool_choice".to_string(), json!("auto"));
    }
    Value::Object(body)
}

fn render_text_completion_prompt(messages: &[Value]) -> String {
    let mut prompt = String::new();
    for message in messages {
        let role = message.get("role").and_then(Value::as_str).unwrap_or("user");
        let text = content_text(message);
        if text.trim().is_empty() {
            continue;
        }
        if !prompt.is_empty() {
            prompt.push_str("\n\n");
        }
        let label = match role {
            "system" => "System",
            "assistant" => "Assistant",
            _ => "User",
        };
        prompt.push_str(label);
        prompt.push_str(":\n");
        prompt.push_str(text.trim());
    }
    if !prompt.is_empty() {
        prompt.push_str("\n\nAssistant:\n");
    }
    prompt
}

fn build_text_completion_body(config: &LlmConfig, messages: &[Value], stream: bool) -> Value {
    let mut body = Map::new();
    body.insert("model".to_string(), json!(config.model.trim()));
    body.insert("prompt".to_string(), json!(render_text_completion_prompt(messages)));
    body.insert("stream".to_string(), json!(stream));
    if let Some(value) = config.temperature {
        body.insert("temperature".to_string(), json!(value));
    }
    if let Some(value) = config.max_tokens
        && value > 0
    {
        body.insert("max_tokens".to_string(), json!(value));
    }
    if let Some(value) = config.top_p {
        body.insert("top_p".to_string(), json!(value));
    }
    if let Some(value) = config.frequency_penalty {
        body.insert("frequency_penalty".to_string(), json!(value));
    }
    if let Some(value) = config.presence_penalty {
        body.insert("presence_penalty".to_string(), json!(value));
    }
    if let Some(value) = config.top_k
        && value > 0
    {
        body.insert("top_k".to_string(), json!(value));
    }
    insert_advanced_sampling(&mut body, config);
    Value::Object(body)
}

fn build_responses_body(config: &LlmConfig, messages: &[Value], stream: bool) -> Value {
    let input: Vec<Value> = messages
        .iter()
        .map(|message| {
            json!({
                "role": message.get("role").and_then(Value::as_str).unwrap_or("user"),
                "content": content_text(message)
            })
        })
        .collect();
    let mut body = Map::new();
    body.insert("model".to_string(), json!(config.model.trim()));
    body.insert("input".to_string(), Value::Array(input));
    body.insert("stream".to_string(), json!(stream));
    if let Some(value) = config.temperature {
        body.insert("temperature".to_string(), json!(value));
    }
    if let Some(value) = config.max_tokens
        && value > 0
    {
        body.insert("max_output_tokens".to_string(), json!(value));
    }
    if let Some(value) = config.top_p {
        body.insert("top_p".to_string(), json!(value));
    }
    insert_advanced_sampling(&mut body, config);
    Value::Object(body)
}

fn build_claude_body(config: &LlmConfig, messages: &[Value], stream: bool) -> Value {
    let mut system_blocks: Vec<Value> = Vec::new();
    let mut converted: Vec<Value> = Vec::new();
    for message in messages {
        let role = message
            .get("role")
            .and_then(Value::as_str)
            .unwrap_or("user");
        let text = content_text(message);
        if role == "system" {
            if !text.trim().is_empty() {
                system_blocks.push(json!({ "type": "text", "text": text }));
            }
        } else {
            let role = if role == "assistant" {
                "assistant"
            } else {
                "user"
            };
            converted.push(json!({ "role": role, "content": claude_content_value(message) }));
        }
    }
    let cache_ttl = normalize_cache_ttl(&config.prompt_cache_ttl).unwrap_or("off");
    let custom_caching = normalize_provider(&config.provider)
        .map(|provider| provider == "custom")
        .unwrap_or(false)
        && cache_ttl != "off";
    let provider_caching = normalize_provider(&config.provider)
        .map(|provider| provider == "claude")
        .unwrap_or(false)
        && cache_ttl != "off";
    if (custom_caching || provider_caching)
        && let Some(last) = system_blocks.last_mut()
    {
        let mut control = Map::new();
        control.insert("type".to_string(), json!("ephemeral"));
        if cache_ttl == "1h" {
            control.insert("ttl".to_string(), json!("1h"));
        }
        last["cache_control"] = Value::Object(control);
    }
    let mut body = Map::new();
    body.insert("model".to_string(), json!(config.model.trim()));
    body.insert(
        "max_tokens".to_string(),
        json!(config.max_tokens.filter(|value| *value > 0).unwrap_or(4096)),
    );
    body.insert("stream".to_string(), json!(stream));
    body.insert("messages".to_string(), Value::Array(converted));
    if !system_blocks.is_empty() {
        body.insert("system".to_string(), Value::Array(system_blocks));
    }
    if let Some(value) = config.temperature {
        body.insert("temperature".to_string(), json!(value));
    }
    if let Some(value) = config.top_p {
        body.insert("top_p".to_string(), json!(value));
    }
    if let Some(value) = config.top_k
        && value > 0
    {
        body.insert("top_k".to_string(), json!(value));
    }
    insert_advanced_sampling(&mut body, config);
    Value::Object(body)
}

fn build_gemini_body(config: &LlmConfig, messages: &[Value], stream: bool) -> Value {
    let mut system_text = String::new();
    let mut contents: Vec<Value> = Vec::new();
    for message in messages {
        let role = message
            .get("role")
            .and_then(Value::as_str)
            .unwrap_or("user");
        let text = content_text(message);
        if role == "system" {
            if !system_text.is_empty() {
                system_text.push('\n');
            }
            system_text.push_str(&text);
        } else {
            let gemini_role = if role == "assistant" { "model" } else { "user" };
            contents.push(json!({
                "role": gemini_role,
                "parts": [{ "text": text }]
            }));
        }
    }
    let mut body = Map::new();
    body.insert("contents".to_string(), Value::Array(contents));
    if !system_text.trim().is_empty() {
        body.insert(
            "systemInstruction".to_string(),
            json!({ "parts": [{ "text": system_text }] }),
        );
    }
    let mut generation = Map::new();
    if let Some(value) = config.temperature {
        generation.insert("temperature".to_string(), json!(value));
    }
    if let Some(value) = config.max_tokens
        && value > 0
    {
        generation.insert("maxOutputTokens".to_string(), json!(value));
    }
    if let Some(value) = config.top_p {
        generation.insert("topP".to_string(), json!(value));
    }
    if let Some(value) = config.top_k
        && value > 0
    {
        generation.insert("topK".to_string(), json!(value));
    }
    if let Some(value) = config.min_p {
        generation.insert("minP".to_string(), json!(value));
    }
    if let Some(value) = config.top_a {
        generation.insert("topA".to_string(), json!(value));
    }
    if let Some(value) = config.typical_p {
        generation.insert("typicalP".to_string(), json!(value));
    }
    if let Some(value) = config.repetition_penalty {
        generation.insert("repetitionPenalty".to_string(), json!(value));
    }
    if let Some(value) = config.seed {
        generation.insert("seed".to_string(), json!(value));
    }
    if let Some(value) = config.cfg_scale {
        generation.insert("cfgScale".to_string(), json!(value));
    }
    if !generation.is_empty() {
        body.insert("generationConfig".to_string(), Value::Object(generation));
    }
    if stream {
        // streamGenerateContent is selected by URL; no extra field is required.
    }
    Value::Object(body)
}

#[cfg(test)]
pub fn build_wire_request(
    config: &LlmConfig,
    api_key: &str,
    messages: &[Value],
) -> Result<ProviderRequest, String> {
    build_wire_request_with_session(config, api_key, messages, None)
}

pub fn build_wire_request_with_session(
    config: &LlmConfig,
    api_key: &str,
    messages: &[Value],
    session_id: Option<&str>,
) -> Result<ProviderRequest, String> {
    build_wire_request_with_tools(config, api_key, messages, session_id, None)
}

pub fn build_wire_request_with_tools(
    config: &LlmConfig,
    api_key: &str,
    messages: &[Value],
    session_id: Option<&str>,
    tools: Option<&[Value]>,
) -> Result<ProviderRequest, String> {
    let format = format_for(config)?;
    let provider = normalize_provider(&config.provider)?;
    let base = effective_base_url(config)?;
    let model = config.model.trim();
    if model.is_empty() {
        return Err("模型名称不能为空".to_string());
    }
    let has_tools = tools.is_some_and(|items| !items.is_empty());
    if has_tools && format != "openai_compat" {
        return Err(format!(
            "当前 API 格式（{format}）不支持 ToolCall，请切换到 OpenAI Chat Completions 接口"
        ));
    }
    let mut headers = vec![
        ("content-type".to_string(), "application/json".to_string()),
        ("accept".to_string(), "text/event-stream".to_string()),
    ];
    if provider == "opencode-go"
        && let Some(session) = session_id.map(str::trim).filter(|value| !value.is_empty())
    {
        headers.push(("x-opencode-session".to_string(), session.to_string()));
    }
    let (url, include_path, endpoint_path, mut body) = match format {
        "openai_compat" => {
            if !api_key.trim().is_empty() {
                headers.push((
                    "authorization".to_string(),
                    format!("Bearer {}", api_key.trim()),
                ));
            }
            (
                format!("{base}/chat/completions"),
                true,
                "/chat/completions".to_string(),
                build_openai_body(config, messages, true, tools),
            )
        }
        "openai_responses" => {
            if !api_key.trim().is_empty() {
                headers.push((
                    "authorization".to_string(),
                    format!("Bearer {}", api_key.trim()),
                ));
            }
            (
                format!("{base}/responses"),
                true,
                "/responses".to_string(),
                build_responses_body(config, messages, true),
            )
        }
        "text_completion" => {
            if !api_key.trim().is_empty() {
                headers.push((
                    "authorization".to_string(),
                    format!("Bearer {}", api_key.trim()),
                ));
            }
            let url = if base.ends_with("/completions") {
                base.clone()
            } else {
                format!("{base}/completions")
            };
            (
                url,
                true,
                "/completions".to_string(),
                build_text_completion_body(config, messages, true),
            )
        }
        "claude_messages" => {
            if !api_key.trim().is_empty() {
                headers.push(("x-api-key".to_string(), api_key.trim().to_string()));
            }
            headers.push(("anthropic-version".to_string(), "2023-06-01".to_string()));
            (
                format!("{base}/messages"),
                true,
                "/messages".to_string(),
                build_claude_body(config, messages, true),
            )
        }
        "gemini_generate_content" | "gemini_interactions" => {
            let mut url_base = base.clone();
            if !url_base.contains("/v1beta") {
                url_base.push_str("/v1beta");
            }
            let mut url = format!("{url_base}/models/{}:streamGenerateContent?alt=sse", model);
            if !api_key.trim().is_empty() {
                url.push_str("&key=");
                url.push_str(&urlencoding(api_key.trim()));
            }
            let include_path = false;
            (
                url,
                include_path,
                format!("/v1beta/models/{model}:streamGenerateContent"),
                build_gemini_body(config, messages, true),
            )
        }
        other => return Err(format!("不支持的 API 格式：{other}")),
    };
    apply_extra_body(&mut body, config.extra_body.as_ref())?;
    apply_custom_headers(
        &mut headers,
        &config.custom_headers,
        session_id,
        provider == "opencode-go",
    )?;
    Ok(ProviderRequest {
        include_path,
        endpoint_path,
        url,
        headers,
        body,
    })
}

fn urlencoding(value: &str) -> String {
    let mut output = String::new();
    for byte in value.bytes() {
        if byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_' | b'.' | b'~') {
            output.push(byte as char);
        } else {
            output.push_str(&format!("%{byte:02X}"));
        }
    }
    output
}

fn extract_full_text(value: &Value) -> String {
    if let Some(choices) = value.get("choices").and_then(Value::as_array)
        && let Some(choice) = choices.first()
    {
        for pointer in ["/message/content", "/delta/content", "/text"] {
            if let Some(item) = choice.pointer(pointer) {
                return content_of_value(item);
            }
        }
    }
    if let Some(content) = value.get("content").and_then(Value::as_array) {
        let text: String = content
            .iter()
            .filter(|block| block.get("type").and_then(Value::as_str) == Some("text"))
            .filter_map(|block| block.get("text").and_then(Value::as_str))
            .collect();
        if !text.is_empty() {
            return text;
        }
    }
    if let Some(candidates) = value.get("candidates").and_then(Value::as_array)
        && let Some(candidate) = candidates.first()
    {
        if let Some(parts) = candidate
            .pointer("/content/parts")
            .and_then(Value::as_array)
        {
            let mut output = String::new();
            for part in parts {
                if part.get("thought").and_then(Value::as_bool) == Some(true) {
                    continue;
                }
                if let Some(text) = part.get("text").and_then(Value::as_str) {
                    output.push_str(text);
                }
            }
            if !output.is_empty() {
                return output;
            }
        }
        if let Some(parts) = candidate.get("output").and_then(Value::as_array) {
            let mut output = String::new();
            for part in parts {
                if let Some(text) = part.get("text").and_then(Value::as_str) {
                    output.push_str(text);
                }
            }
            if !output.is_empty() {
                return output;
            }
        }
    }
    if let Some(output) = value.get("output").and_then(Value::as_array) {
        let mut text = String::new();
        for item in output {
            if let Some(content) = item.get("content").and_then(Value::as_array) {
                for part in content {
                    if part.get("type").and_then(Value::as_str) == Some("output_text")
                        && let Some(value) = part.get("text").and_then(Value::as_str)
                    {
                        text.push_str(value);
                    }
                }
            }
        }
        if !text.is_empty() {
            return text;
        }
    }
    String::new()
}

fn content_of_value(value: &Value) -> String {
    match value {
        Value::String(text) => text.clone(),
        Value::Array(parts) => parts
            .iter()
            .map(|part| {
                part.as_str()
                    .map(str::to_string)
                    .or_else(|| part.get("text").and_then(Value::as_str).map(str::to_string))
                    .unwrap_or_default()
            })
            .collect(),
        _ => String::new(),
    }
}

fn line_payload(line: &str) -> Option<(String, Vec<TokenProbability>)> {
    let trimmed = line.trim();
    let data = trimmed
        .strip_prefix("data:")
        .map(str::trim)
        .unwrap_or(trimmed);
    if data.is_empty() || data == "[DONE]" {
        return None;
    }
    let value: Value = serde_json::from_str(data).ok()?;
    let tokens = parse_probability_tokens(&value);
    if let Some(delta) = extract_delta(data) {
        if !delta.is_empty() {
            return Some((delta, tokens));
        }
    }
    let full = extract_full_text(&value);
    if !full.is_empty() || !tokens.is_empty() {
        Some((full, tokens))
    } else {
        None
    }
}


#[derive(Clone, Debug, Default)]
pub struct ToolCall {
    pub id: String,
    pub name: String,
    pub arguments: String,
}

#[derive(Clone, Debug, Default)]
pub struct StreamUsage {
    pub prompt_tokens: Option<u64>,
    pub cached_tokens: Option<u64>,
    pub completion_tokens: Option<u64>,
}

impl StreamUsage {
    pub fn is_empty(&self) -> bool {
        self.prompt_tokens.is_none()
            && self.cached_tokens.is_none()
            && self.completion_tokens.is_none()
    }

    pub fn cache_hit_rate(&self) -> Option<f64> {
        let prompt = self.prompt_tokens?;
        if prompt == 0 {
            return None;
        }
        let cached = self.cached_tokens?;
        Some(cached as f64 / prompt as f64)
    }

    fn apply(&mut self, usage: &Value) {
        let number = |key: &str| usage.get(key).and_then(Value::as_u64);
        let input_tokens = number("input_tokens");
        let cache_read = number("cache_read_input_tokens");
        let cache_creation = number("cache_creation_input_tokens");
        if let Some(prompt) = number("prompt_tokens") {
            self.prompt_tokens = Some(prompt);
        } else if input_tokens.is_some() || cache_read.is_some() || cache_creation.is_some() {
            let input = input_tokens.unwrap_or(0);
            self.prompt_tokens =
                Some(input + cache_read.unwrap_or(0) + cache_creation.unwrap_or(0));
        } else if let Some(prompt) = number("promptTokenCount") {
            self.prompt_tokens = Some(prompt);
        }
        if let Some(cached) = usage
            .get("prompt_tokens_details")
            .and_then(|details| details.get("cached_tokens"))
            .and_then(Value::as_u64)
        {
            self.cached_tokens = Some(cached);
        }
        if let Some(cached) = usage
            .get("input_tokens_details")
            .and_then(|details| details.get("cached_tokens"))
            .and_then(Value::as_u64)
        {
            self.cached_tokens = Some(cached);
        }
        if let Some(cached) = number("prompt_cache_hit_tokens") {
            self.cached_tokens = Some(cached);
        }
        if let Some(cached) = cache_read {
            self.cached_tokens = Some(cached);
        }
        if let Some(cached) = number("cachedContentTokenCount") {
            self.cached_tokens = Some(cached);
        }
        if self.prompt_tokens.is_none()
            && let (Some(hit), Some(miss)) = (
                number("prompt_cache_hit_tokens"),
                number("prompt_cache_miss_tokens"),
            )
        {
            self.prompt_tokens = Some(hit + miss);
        }
        if let Some(completion) = number("completion_tokens") {
            self.completion_tokens = Some(completion);
        } else if let Some(completion) = number("output_tokens") {
            self.completion_tokens = Some(completion);
        } else if let Some(completion) = number("candidatesTokenCount") {
            self.completion_tokens = Some(completion);
        }
    }

    fn collect_from_value(&mut self, value: &Value) {
        for usage in [
            value.get("usage"),
            value.get("usageMetadata"),
            value.pointer("/message/usage"),
            value.pointer("/response/usage"),
        ]
        .into_iter()
        .flatten()
        {
            self.apply(usage);
        }
    }
}

fn collect_usage_from_line(line: &str, usage: &mut StreamUsage) {
    let trimmed = line.trim();
    let data = trimmed
        .strip_prefix("data:")
        .map(str::trim)
        .unwrap_or(trimmed);
    if data.is_empty() || data == "[DONE]" {
        return;
    }
    if let Ok(value) = serde_json::from_str::<Value>(data) {
        usage.collect_from_value(&value);
    }
}

pub struct StreamOutcome {
    pub text: String,
    pub cancelled: bool,
    pub logprobs: Vec<TokenProbability>,
    pub tool_calls: Vec<ToolCall>,
    pub usage: StreamUsage,
}

fn tool_call_slot<'a>(
    calls: &'a mut BTreeMap<usize, ToolCall>,
    index: usize,
) -> &'a mut ToolCall {
    calls.entry(index).or_insert_with(|| ToolCall {
        id: format!("call_{index}"),
        name: String::new(),
        arguments: String::new(),
    })
}

fn collect_tool_calls_from_line(line: &str, calls: &mut BTreeMap<usize, ToolCall>) {
    let trimmed = line.trim();
    let data = trimmed
        .strip_prefix("data:")
        .map(str::trim)
        .unwrap_or(trimmed);
    if data.is_empty() || data == "[DONE]" {
        return;
    }
    let Ok(value) = serde_json::from_str::<Value>(data) else {
        return;
    };
    let Some(choice) = value
        .get("choices")
        .and_then(Value::as_array)
        .and_then(|choices| choices.first())
    else {
        return;
    };
    if let Some(items) = choice
        .pointer("/delta/tool_calls")
        .and_then(Value::as_array)
    {
        for (position, item) in items.iter().enumerate() {
            let index = item
                .get("index")
                .and_then(Value::as_u64)
                .unwrap_or(position as u64) as usize;
            let slot = tool_call_slot(calls, index);
            if let Some(id) = item
                .get("id")
                .and_then(Value::as_str)
                .map(str::trim)
                .filter(|value| !value.is_empty())
            {
                slot.id = id.to_string();
            }
            if let Some(function) = item.get("function") {
                if let Some(name) = function
                    .get("name")
                    .and_then(Value::as_str)
                    .filter(|value| !value.trim().is_empty())
                {
                    if slot.name.is_empty() {
                        slot.name = name.to_string();
                    } else if slot.name != name {
                        slot.name.push_str(name);
                    }
                }
                if let Some(arguments) = function.get("arguments").and_then(Value::as_str) {
                    slot.arguments.push_str(arguments);
                }
            }
        }
    }
    if let Some(items) = choice
        .pointer("/message/tool_calls")
        .and_then(Value::as_array)
    {
        for (position, item) in items.iter().enumerate() {
            let index = item
                .get("index")
                .and_then(Value::as_u64)
                .unwrap_or(position as u64) as usize;
            let slot = tool_call_slot(calls, index);
            if let Some(id) = item
                .get("id")
                .and_then(Value::as_str)
                .map(str::trim)
                .filter(|value| !value.is_empty())
            {
                slot.id = id.to_string();
            }
            if let Some(function) = item.get("function") {
                if let Some(name) = function.get("name").and_then(Value::as_str) {
                    slot.name = name.trim().to_string();
                }
                if let Some(arguments) = function.get("arguments").and_then(Value::as_str) {
                    slot.arguments = arguments.to_string();
                }
            }
        }
    }
}

fn into_tool_calls(calls: BTreeMap<usize, ToolCall>) -> Vec<ToolCall> {
    calls
        .into_values()
        .filter(|call| !call.name.trim().is_empty())
        .map(|mut call| {
            if call.arguments.trim().is_empty() {
                call.arguments = "{}".to_string();
            }
            call
        })
        .collect()
}

pub(crate) fn stop_strings_for(config: &LlmConfig) -> Vec<String> {
    config
        .stop_strings
        .iter()
        .map(|item| item.to_string())
        .filter(|item| !item.is_empty())
        .collect()
}

pub(crate) fn find_stop_cut(text: &str, stops: &[String]) -> Option<usize> {
    stops.iter().filter_map(|stop| text.find(stop)).min()
}

fn pending_stop_suffix_len(text: &str, stops: &[String]) -> usize {
    let mut longest = 0usize;
    for stop in stops {
        let max = stop.len().min(text.len());
        for end in 1..=max {
            if !stop.is_char_boundary(end) {
                continue;
            }
            if text.ends_with(&stop[..end]) {
                longest = longest.max(end);
            }
        }
    }
    longest
}

struct StopFilter<'a> {
    stops: &'a [String],
    text: String,
    emitted: usize,
}

impl<'a> StopFilter<'a> {
    fn new(stops: &'a [String]) -> Self {
        Self {
            stops,
            text: String::new(),
            emitted: 0,
        }
    }

    /// Appends a delta and emits only text that can no longer become part of a
    /// configured stop sequence. Returns true when a stop sequence was hit.
    fn push(&mut self, delta: &str, on_delta: &mut dyn FnMut(&str)) -> bool {
        if self.stops.is_empty() {
            self.text.push_str(delta);
            self.emitted = self.text.len();
            on_delta(delta);
            return false;
        }
        self.text.push_str(delta);
        if let Some(cut) = find_stop_cut(&self.text, self.stops) {
            self.text.truncate(cut);
            if self.text.len() > self.emitted {
                let piece = self.text[self.emitted..].to_string();
                on_delta(&piece);
                self.emitted = self.text.len();
            }
            return true;
        }
        let pending = pending_stop_suffix_len(&self.text, self.stops).min(self.text.len());
        let safe_len = self.text.len() - pending;
        if safe_len > self.emitted {
            let piece = self.text[self.emitted..safe_len].to_string();
            on_delta(&piece);
            self.emitted = safe_len;
        }
        false
    }

    fn flush(&mut self, on_delta: &mut dyn FnMut(&str)) {
        if self.text.len() > self.emitted {
            let piece = self.text[self.emitted..].to_string();
            on_delta(&piece);
            self.emitted = self.text.len();
        }
    }
}

fn feed_stream_line(
    line: &str,
    filter: &mut StopFilter,
    on_delta: &mut dyn FnMut(&str),
    in_reasoning: &mut bool,
    logprobs: &mut Vec<TokenProbability>,
) -> bool {
    if let Some(reasoning) = extract_reasoning_delta(line) {
        if !*in_reasoning {
            if filter.push("<think>", on_delta) {
                return true;
            }
            *in_reasoning = true;
        }
        if filter.push(&reasoning, on_delta) {
            return true;
        }
    }
    if let Some((delta, tokens)) = line_payload(line) {
        logprobs.extend(tokens);
        if !delta.is_empty() {
            if *in_reasoning {
                if filter.push("</think>", on_delta) {
                    return true;
                }
                *in_reasoning = false;
            }
            if filter.push(&delta, on_delta) {
                return true;
            }
        }
    }
    false
}

pub async fn stream_completion(
    config: &LlmConfig,
    api_key: &str,
    messages: &[Value],
    tools: Option<&[Value]>,
    session_id: Option<&str>,
    cancel: Arc<AtomicBool>,
    mut on_delta: impl FnMut(&str),
) -> Result<StreamOutcome, String> {
    let request =
        build_wire_request_with_tools(config, api_key, messages, session_id, tools)?;
    let stops = stop_strings_for(config);
    let client = reqwest::Client::builder()
        .user_agent("TavernNSH/0.1")
        .connect_timeout(std::time::Duration::from_secs(30))
        .build()
        .map_err(|error| error.to_string())?;
    let mut builder = client.post(&request.url);
    for (name, value) in &request.headers {
        builder = builder.header(name, value);
    }
    let response = builder
        .json(&request.body)
        .send()
        .await
        .map_err(|error| error.to_string())?;
    let status = response.status();
    if !status.is_success() {
        let text = response.text().await.unwrap_or_default();
        let excerpt: String = text.chars().take(400).collect();
        return Err(format!("请求失败（{status}）：{excerpt}"));
    }
    let mut stream = response.bytes_stream();
    let mut buffer = String::new();
    let mut raw_body = String::new();
    let mut filter = StopFilter::new(&stops);
    let mut logprobs: Vec<TokenProbability> = Vec::new();
    let mut tool_calls_map: BTreeMap<usize, ToolCall> = BTreeMap::new();
    let mut usage = StreamUsage::default();
    let mut stopped = false;
    let mut in_reasoning = false;
    let close_reasoning = |filter: &mut StopFilter,
                           on_delta: &mut dyn FnMut(&str),
                           in_reasoning: &mut bool| {
        if *in_reasoning {
            let _ = filter.push("</think>", on_delta);
            *in_reasoning = false;
        }
    };
    'stream: while let Some(chunk) = stream.next().await {
        if cancel.load(Ordering::Relaxed) {
            close_reasoning(&mut filter, &mut on_delta, &mut in_reasoning);
            filter.flush(&mut on_delta);
            return Ok(StreamOutcome {
                text: filter.text,
                cancelled: true,
                logprobs,
                tool_calls: into_tool_calls(tool_calls_map),
                usage: usage.clone(),
            });
        }
        let bytes = chunk.map_err(|error| error.to_string())?;
        let piece = String::from_utf8_lossy(&bytes);
        raw_body.push_str(&piece);
        buffer.push_str(&piece);
        while let Some(index) = buffer.find('\n') {
            let line = buffer[..index].trim_end_matches('\r').to_string();
            buffer.drain(..=index);
            collect_tool_calls_from_line(&line, &mut tool_calls_map);
            collect_usage_from_line(&line, &mut usage);
            if feed_stream_line(
                &line,
                &mut filter,
                &mut on_delta,
                &mut in_reasoning,
                &mut logprobs,
            ) {
                stopped = true;
                break 'stream;
            }
        }
    }
    if cancel.load(Ordering::Relaxed) {
        close_reasoning(&mut filter, &mut on_delta, &mut in_reasoning);
        filter.flush(&mut on_delta);
        return Ok(StreamOutcome {
            text: filter.text,
            cancelled: true,
            logprobs,
            tool_calls: into_tool_calls(tool_calls_map),
            usage: usage.clone(),
        });
    }
    if stopped {
        close_reasoning(&mut filter, &mut on_delta, &mut in_reasoning);
        return Ok(StreamOutcome {
            text: filter.text,
            cancelled: false,
            logprobs,
            tool_calls: into_tool_calls(tool_calls_map),
            usage: usage.clone(),
        });
    }
    if !buffer.trim().is_empty() {
        collect_tool_calls_from_line(&buffer, &mut tool_calls_map);
        collect_usage_from_line(&buffer, &mut usage);
    }
    if !buffer.trim().is_empty()
        && feed_stream_line(
            &buffer,
            &mut filter,
            &mut on_delta,
            &mut in_reasoning,
            &mut logprobs,
        )
    {
        close_reasoning(&mut filter, &mut on_delta, &mut in_reasoning);
        return Ok(StreamOutcome {
            text: filter.text,
            cancelled: false,
            logprobs,
            tool_calls: into_tool_calls(tool_calls_map),
            usage: usage.clone(),
        });
    }
    if filter.text.is_empty() {
        for line in raw_body.lines() {
            if feed_stream_line(
                line,
                &mut filter,
                &mut on_delta,
                &mut in_reasoning,
                &mut logprobs,
            ) {
                break;
            }
        }
        if filter.text.is_empty()
            && let Ok(value) = serde_json::from_str::<Value>(&raw_body)
        {
            usage.collect_from_value(&value);
            logprobs.extend(parse_probability_tokens(&value));
            let reasoning = extract_reasoning_from_value(&value);
            if !reasoning.is_empty() {
                filter.push("<think>", &mut on_delta);
                filter.push(&reasoning, &mut on_delta);
                filter.push("</think>", &mut on_delta);
            }
            let full = extract_full_text(&value);
            if !full.is_empty() {
                filter.push(&full, &mut on_delta);
            }
        }
    }
    close_reasoning(&mut filter, &mut on_delta, &mut in_reasoning);
    filter.flush(&mut on_delta);
    Ok(StreamOutcome {
        text: filter.text,
        cancelled: false,
        logprobs,
        tool_calls: into_tool_calls(tool_calls_map),
        usage,
    })
}

pub async fn complete_text(
    config: &LlmConfig,
    api_key: &str,
    messages: &[Value],
    session_id: Option<&str>,
) -> Result<String, String> {
    let cancel = Arc::new(AtomicBool::new(false));
    let outcome = stream_completion(
        config,
        api_key,
        messages,
        None,
        session_id,
        cancel,
        |_delta| {},
    )
    .await?;
    let (clean, _) = crate::model::split_reasoning(&outcome.text);
    let text = clean.trim().to_string();
    if text.is_empty() {
        return Err("模型没有返回内容".to_string());
    }
    Ok(text)
}

pub async fn fetch_models(
    provider: &str,
    api_format: &str,
    base_url: &str,
    api_key: &str,
    custom_headers: &[CustomHeaderEntry],
) -> Result<Value, String> {
    let provider = normalize_provider(provider)?;
    let source: ProviderSource = if provider == "custom" {
        crate::config::api_format_model_list_source(api_format)?
    } else {
        provider_source(&provider)?
    };
    let base = {
        let trimmed = base_url.trim().trim_end_matches('/');
        if trimmed.is_empty() {
            if provider == "custom" {
                return Err("Base URL 不能为空".to_string());
            }
            provider_status_base_url(&provider)
        } else {
            trimmed.to_string()
        }
    };
    if !base.starts_with("http://") && !base.starts_with("https://") {
        return Err("Base URL 必须以 http:// 或 https:// 开头".to_string());
    }
    let client = reqwest::Client::builder()
        .user_agent("TavernNSH/0.1")
        .connect_timeout(std::time::Duration::from_secs(5))
        .timeout(std::time::Duration::from_secs(20))
        .build()
        .map_err(|error| error.to_string())?;
    let mut headers: Vec<(String, String)> = vec![("accept".to_string(), "application/json".to_string())];
    let url = match source {
        ProviderSource::Makersuite => {
            let mut url_base = base.to_string();
            if !url_base.contains("/v1beta") {
                url_base.push_str("/v1beta");
            }
            let mut url = format!("{url_base}/models");
            if !api_key.trim().is_empty() {
                url.push_str("?key=");
                url.push_str(&urlencoding(api_key.trim()));
            }
            url
        }
        ProviderSource::Claude => {
            headers.push(("anthropic-version".to_string(), "2023-06-01".to_string()));
            if !api_key.trim().is_empty() {
                headers.push(("x-api-key".to_string(), api_key.trim().to_string()));
            }
            format!("{base}/models")
        }
        _ => {
            if !api_key.trim().is_empty() {
                headers.push((
                    "authorization".to_string(),
                    format!("Bearer {}", api_key.trim()),
                ));
            }
            format!("{base}/models")
        }
    };
    apply_custom_headers(&mut headers, custom_headers, None, false)?;
    let mut request = client.get(url);
    for (name, value) in &headers {
        request = request.header(name, value);
    }
    let response = request.send().await.map_err(|error| error.to_string())?;
    let status = response.status();
    let bytes = response.bytes().await.map_err(|error| error.to_string())?;
    if !status.is_success() {
        let excerpt: String = String::from_utf8_lossy(&bytes).chars().take(400).collect();
        return Err(format!("请求模型列表失败（{status}）：{excerpt}"));
    }
    serde_json::from_slice::<Value>(&bytes).map_err(|error| format!("模型列表响应无效：{error}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn stop_filter_holds_back_partial_sequences_and_trims_matches() {
        let stops = vec!["STOP".to_string(), "###".to_string()];
        assert_eq!(find_stop_cut("你好STOP世界", &stops), Some("你好".len()));
        assert_eq!(find_stop_cut("没有停止词", &stops), None);
        assert_eq!(pending_stop_suffix_len("abcST", &stops), 2);
        assert_eq!(pending_stop_suffix_len("abcSTO", &stops), 3);
        let mut emitted = String::new();
        let mut filter = StopFilter::new(&stops);
        {
            let mut on_delta = |piece: &str| emitted.push_str(piece);
            assert!(!filter.push("你好ST", &mut on_delta));
            assert!(filter.push("OP世界", &mut on_delta));
        }
        assert_eq!(filter.text, "你好");
        assert_eq!(emitted, "你好");
    }

    #[tokio::test]
    async fn streaming_completion_stops_on_custom_stop_string() {
        use std::io::{Read, Write};
        let listener = std::net::TcpListener::bind("127.0.0.1:0").expect("listener");
        let address = listener.local_addr().expect("address");
        let server = std::thread::spawn(move || {
            let (mut socket, _) = listener.accept().expect("accept");
            let mut buffer = [0_u8; 4096];
            let _ = socket.read(&mut buffer);
            let body = concat!(
                "data: {\"choices\":[{\"delta\":{\"content\":\"你好ST\"}}]}\n\n",
                "data: {\"choices\":[{\"delta\":{\"content\":\"OP世界\"}}]}\n\n",
                "data: [DONE]\n\n"
            );
            let response = format!(
                "HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\nConnection: close\r\n\r\n{}",
                body
            );
            let _ = socket.write_all(response.as_bytes());
        });
        let mut config = LlmConfig::default();
        config.provider = "custom".to_string();
        config.base_url = format!("http://{address}/v1");
        config.model = "demo".to_string();
        config.stop_strings = vec!["STOP".to_string()];
        let mut streamed = String::new();
        let outcome = stream_completion(
            &config,
            "",
            &[json!({"role":"user","content":"hi"})],
            None,
            None,
            Arc::new(AtomicBool::new(false)),
            |delta| streamed.push_str(delta),
        )
        .await
        .expect("stream");
        assert_eq!(outcome.text, "你好");
        assert_eq!(streamed, "你好");
        assert!(!outcome.cancelled);
        let _ = server.join();
    }

    #[test]
    fn extracts_reasoning_deltas_from_provider_formats() {
        assert_eq!(
            extract_reasoning_delta(
                r#"{"choices":[{"delta":{"reasoning_content":"先想","content":null}}]}"#
            ),
            Some("先想".to_string())
        );
        assert_eq!(
            extract_reasoning_delta(
                r#"{"choices":[{"delta":{"reasoning":"想一下"}}]}"#
            ),
            Some("想一下".to_string())
        );
        assert_eq!(
            extract_reasoning_delta(
                r#"{"type":"content_block_delta","delta":{"type":"thinking_delta","thinking":"思考"}}"#
            ),
            Some("思考".to_string())
        );
        assert_eq!(
            extract_reasoning_delta(
                r#"{"candidates":[{"content":{"parts":[{"thought":true,"text":"推理"},{"text":"答案"}]}}]}"#
            ),
            Some("推理".to_string())
        );
        assert_eq!(extract_delta(r#"{"choices":[{"delta":{"content":null}}]}"#), None);
        assert_eq!(
            extract_delta(r#"{"choices":[{"delta":{"reasoning_content":"想"}}]}"#),
            None
        );
    }

    #[test]
    fn parses_openai_logprobs_stream_entries() {
        let value = json!({
            "choices": [{
                "logprobs": {
                    "content": [{
                        "token": "hi",
                        "logprob": -0.2,
                        "top_logprobs": [
                            { "token": "hi", "logprob": -0.2 },
                            { "token": "hello", "logprob": -1.6 }
                        ]
                    }]
                }
            }]
        });
        let tokens = parse_probability_tokens(&value);
        assert_eq!(tokens.len(), 1);
        assert_eq!(tokens[0].token, "hi");
        assert!(tokens[0].probability > 0.8);
        assert_eq!(tokens[0].top.len(), 2);
        let line = format!("data: {}", value);
        let (text, parsed) = line_payload(&line).expect("payload");
        assert_eq!(text, "");
        assert_eq!(parsed.len(), 1);
    }

    #[test]
    fn collects_usage_from_provider_stream_shapes() {
        let mut openai = StreamUsage::default();
        collect_usage_from_line(
            r#"data: {"usage":{"prompt_tokens":1000,"prompt_tokens_details":{"cached_tokens":400},"completion_tokens":20}}"#,
            &mut openai,
        );
        assert_eq!(openai.prompt_tokens, Some(1000));
        assert_eq!(openai.cached_tokens, Some(400));
        assert_eq!(openai.completion_tokens, Some(20));
        assert!((openai.cache_hit_rate().unwrap() - 0.4).abs() < 1e-9);

        let mut deepseek = StreamUsage::default();
        collect_usage_from_line(
            r#"data: {"usage":{"prompt_tokens":1000,"completion_tokens":30,"prompt_cache_hit_tokens":600,"prompt_cache_miss_tokens":400}}"#,
            &mut deepseek,
        );
        assert_eq!(deepseek.prompt_tokens, Some(1000));
        assert_eq!(deepseek.cached_tokens, Some(600));
        assert!((deepseek.cache_hit_rate().unwrap() - 0.6).abs() < 1e-9);

        let mut claude = StreamUsage::default();
        collect_usage_from_line(
            r#"data: {"type":"message_start","message":{"usage":{"input_tokens":100,"cache_read_input_tokens":800,"cache_creation_input_tokens":100,"output_tokens":1}}}"#,
            &mut claude,
        );
        collect_usage_from_line(
            r#"data: {"type":"message_delta","usage":{"output_tokens":50}}"#,
            &mut claude,
        );
        assert_eq!(claude.prompt_tokens, Some(1000));
        assert_eq!(claude.cached_tokens, Some(800));
        assert_eq!(claude.completion_tokens, Some(50));
        assert!((claude.cache_hit_rate().unwrap() - 0.8).abs() < 1e-9);

        let mut gemini = StreamUsage::default();
        collect_usage_from_line(
            r#"data: {"usageMetadata":{"promptTokenCount":2000,"cachedContentTokenCount":1500,"candidatesTokenCount":30}}"#,
            &mut gemini,
        );
        assert_eq!(gemini.prompt_tokens, Some(2000));
        assert_eq!(gemini.cached_tokens, Some(1500));
        assert_eq!(gemini.completion_tokens, Some(30));
        assert!((gemini.cache_hit_rate().unwrap() - 0.75).abs() < 1e-9);
    }
}
