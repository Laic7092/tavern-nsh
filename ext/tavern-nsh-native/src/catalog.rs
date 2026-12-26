use std::sync::OnceLock;

use models_catalog::{CatalogSnapshot, ProviderProtocol, ProviderSpec};
use serde_json::{Value, json};

use crate::config::{normalize_provider, provider_api_format, provider_base_url};

static CATALOG: OnceLock<CatalogSnapshot> = OnceLock::new();

pub(crate) fn snapshot() -> &'static CatalogSnapshot {
    CATALOG.get_or_init(|| {
        CatalogSnapshot::bundled().expect("bundled models.dev provider catalog is valid")
    })
}

/// Exact catalog lookup by models.dev provider id, without alias normalization.
pub(crate) fn raw_provider(id: &str) -> Option<&'static ProviderSpec> {
    snapshot().get_provider(id)
}

/// Resolve a canonical app provider id (or legacy alias) to its catalog entry.
pub(crate) fn provider(provider: &str) -> Option<&'static ProviderSpec> {
    let normalized = normalize_provider(provider).ok()?;
    let catalog_id = match normalized.as_str() {
        "custom" => return None,
        "claude" => "anthropic",
        "gemini" => "google",
        other => other,
    };
    snapshot().get_provider(catalog_id)
}

fn supported_protocol(protocol: ProviderProtocol) -> bool {
    matches!(
        protocol,
        ProviderProtocol::Anthropic
            | ProviderProtocol::OpenAiCompatible
            | ProviderProtocol::OpenAiResponses
            | ProviderProtocol::Google
    )
}

fn public_id(catalog_id: &str) -> &str {
    match catalog_id {
        "anthropic" => "claude",
        "google" => "gemini",
        other => other,
    }
}

fn provider_entry(entry: &ProviderSpec) -> Value {
    let id = public_id(&entry.id);
    let name = match entry.id.as_str() {
        "anthropic" => "Claude",
        "google" => "Gemini",
        _ => entry.name.as_str(),
    };
    let api_format = provider_api_format(id, "openai_compat").unwrap_or("openai_compat");
    let base_url = provider_base_url(id);
    json!({
        "id": id,
        "name": name,
        "api_format": api_format,
        "base_url": base_url,
        "default_model": entry.default_model_id,
        "models": entry.sorted_model_ids,
    })
}

/// Provider catalog JSON for the settings UI, backed by the bundled models.dev snapshot.
pub(crate) fn provider_catalog_json() -> Result<String, String> {
    let snapshot = snapshot();
    let mut entries: Vec<&ProviderSpec> = snapshot
        .providers
        .values()
        .filter(|entry| supported_protocol(entry.protocol))
        .filter(|entry| entry.base_url.as_deref().is_some_and(|url| !url.trim().is_empty()))
        .filter(|entry| {
            !entry
                .base_url
                .as_deref()
                .is_some_and(|url| url.contains("${") || url.contains("{{"))
        })
        .collect();
    entries.sort_by(|left, right| {
        left.name
            .to_lowercase()
            .cmp(&right.name.to_lowercase())
            .then_with(|| left.id.cmp(&right.id))
    });

    let mut providers = vec![
        json!({
            "id": "custom",
            "name": "自定义接口",
            "api_format": "openai_compat",
            "base_url": "",
            "default_model": "",
            "models": [],
        }),
        json!({
            "id": "ollama",
            "name": "Ollama",
            "api_format": "openai_compat",
            "base_url": "http://localhost:11434/v1",
            "default_model": "llama3.1",
            "models": [],
        }),
        json!({
            "id": "lmstudio",
            "name": "LM Studio",
            "api_format": "openai_compat",
            "base_url": "http://localhost:1234/v1",
            "default_model": "local-model",
            "models": [],
        }),
        json!({
            "id": "llamacpp",
            "name": "llama.cpp",
            "api_format": "openai_compat",
            "base_url": "http://localhost:8080/v1",
            "default_model": "local-model",
            "models": [],
        }),
        json!({
            "id": "vllm",
            "name": "vLLM",
            "api_format": "openai_compat",
            "base_url": "http://localhost:8000/v1",
            "default_model": "local-model",
            "models": [],
        }),
    ];
    providers.extend(entries.into_iter().map(provider_entry));
    serde_json::to_string(&json!({
        "providers": providers,
    }))
    .map_err(|error| error.to_string())
}
