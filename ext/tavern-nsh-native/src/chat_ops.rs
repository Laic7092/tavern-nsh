use std::collections::HashSet;
use std::path::{Path, PathBuf};

use serde_json::{Map, Value, json};

use crate::model::{MESSAGE_VISIBILITY_HIDDEN, normalize_message_visibility};

/// Resolves a chat file under `default-user/chats` while rejecting traversal segments.
pub(crate) fn chat_file_path(root: &Path, character: &str, file: &str) -> Result<PathBuf, String> {
    for part in [character, file] {
        if part.trim().is_empty()
            || part.contains('/')
            || part.contains('\\')
            || part.contains("..")
        {
            return Err("聊天路径无效".to_string());
        }
    }
    let file_name = if file.to_ascii_lowercase().ends_with(".jsonl") {
        file.to_string()
    } else {
        format!("{file}.jsonl")
    };
    Ok(root
        .join("default-user")
        .join("chats")
        .join(character)
        .join(file_name))
}

pub(crate) fn fresh_chat_id(hash: u64) -> String {
    format!("chat-{hash:016x}")
}

/// Branch-tree identity stored under `chat_metadata.tavern_nsh`.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub(crate) struct ChatIdentity {
    pub id: Option<String>,
    pub parent_id: Option<String>,
    pub branch_index: Option<u64>,
    pub branch_label: Option<String>,
    pub created_at: Option<String>,
}

impl ChatIdentity {
    pub(crate) fn root(id: String, created_at: String) -> Self {
        Self {
            id: Some(id),
            created_at: Some(created_at),
            ..Self::default()
        }
    }

    pub(crate) fn branch(
        id: String,
        parent_id: String,
        branch_index: u64,
        branch_label: Option<String>,
        created_at: String,
    ) -> Self {
        Self {
            id: Some(id),
            parent_id: Some(parent_id),
            branch_index: Some(branch_index),
            branch_label,
            created_at: Some(created_at),
        }
    }
}

pub(crate) fn chat_identity_from_header(header: &Value) -> ChatIdentity {
    let namespace = header
        .get("chat_metadata")
        .and_then(|metadata| metadata.get("tavern_nsh"));
    let Some(namespace) = namespace.and_then(Value::as_object) else {
        return ChatIdentity::default();
    };
    let text = |key: &str| {
        namespace
            .get(key)
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|value| !value.is_empty())
            .map(str::to_string)
    };
    ChatIdentity {
        id: text("id"),
        parent_id: text("parent_id"),
        branch_index: namespace.get("branch_index").and_then(Value::as_u64),
        branch_label: text("branch_label"),
        created_at: text("created_at"),
    }
}

pub(crate) fn chat_identity_from_lines(lines: &[String]) -> ChatIdentity {
    let Some(header) = lines.first() else {
        return ChatIdentity::default();
    };
    let Ok(value) = serde_json::from_str::<Value>(header) else {
        return ChatIdentity::default();
    };
    chat_identity_from_header(&value)
}

/// Writes the branch-tree identity into a chat header value.
pub(crate) fn set_chat_identity_in_header(
    header: &mut Value,
    identity: &ChatIdentity,
) -> Result<(), String> {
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
    let mut namespace: Map<String, Value> = metadata_object
        .get("tavern_nsh")
        .and_then(Value::as_object)
        .cloned()
        .unwrap_or_default();
    for key in ["id", "parent_id", "branch_index", "branch_label", "created_at"] {
        namespace.remove(key);
    }
    if let Some(id) = identity.id.as_deref().map(str::trim).filter(|id| !id.is_empty()) {
        namespace.insert("id".to_string(), json!(id));
    }
    if let Some(parent_id) = identity
        .parent_id
        .as_deref()
        .map(str::trim)
        .filter(|id| !id.is_empty())
    {
        namespace.insert("parent_id".to_string(), json!(parent_id));
    }
    if let Some(branch_index) = identity.branch_index {
        namespace.insert("branch_index".to_string(), json!(branch_index));
    }
    if let Some(label) = identity
        .branch_label
        .as_deref()
        .map(str::trim)
        .filter(|label| !label.is_empty())
    {
        namespace.insert("branch_label".to_string(), json!(label));
    }
    if let Some(created_at) = identity
        .created_at
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty())
    {
        namespace.insert("created_at".to_string(), json!(created_at));
    }
    if namespace.is_empty() {
        metadata_object.remove("tavern_nsh");
    } else {
        metadata_object.insert("tavern_nsh".to_string(), Value::Object(namespace));
    }
    Ok(())
}

pub(crate) fn set_chat_identity_in_lines(
    lines: &mut [String],
    identity: &ChatIdentity,
) -> Result<(), String> {
    let first = lines
        .first_mut()
        .ok_or_else(|| "聊天文件为空".to_string())?;
    let mut header: Value =
        serde_json::from_str(first).map_err(|error| format!("聊天文件格式无效：{error}"))?;
    set_chat_identity_in_header(&mut header, identity)?;
    *first = serde_json::to_string(&header).map_err(|error| error.to_string())?;
    Ok(())
}

pub(crate) fn message_visibility(message: &Value) -> &'static str {
    normalize_message_visibility(
        message
            .get("extra")
            .and_then(|extra| extra.get("visibility"))
            .and_then(Value::as_str),
    )
}

pub(crate) fn is_message_prompt_visible(message: &Value) -> bool {
    message_visibility(message) != MESSAGE_VISIBILITY_HIDDEN
}

pub(crate) fn set_message_visibility(
    message: &mut Value,
    visibility: &str,
) -> Result<(), String> {
    let normalized = match visibility.trim() {
        "visible" => "visible",
        "hidden" => "hidden",
        "prompt_only" => "prompt_only",
        _ => return Err("消息可见性无效".to_string()),
    };
    let object = message
        .as_object_mut()
        .ok_or_else(|| "消息格式无效".to_string())?;
    let extra = object.entry("extra").or_insert_with(|| json!({}));
    if !extra.is_object() {
        *extra = json!({});
    }
    extra
        .as_object_mut()
        .expect("extra object")
        .insert("visibility".to_string(), json!(normalized));
    Ok(())
}

fn attachment_object(value: &Value, index: usize, id_prefix: &str) -> Result<Value, String> {
    let object = value
        .as_object()
        .ok_or_else(|| "附件需要是对象".to_string())?;
    let mut normalized = object.clone();
    let name = object
        .get("name")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|name| !name.is_empty())
        .ok_or_else(|| "附件名称不能为空".to_string())?
        .to_string();
    if name.chars().count() > 256 {
        return Err("附件名称过长".to_string());
    }
    normalized.insert("name".to_string(), json!(name));
    let mime = object
        .get("mime")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|mime| !mime.is_empty())
        .unwrap_or("application/octet-stream")
        .to_string();
    normalized.insert("mime".to_string(), json!(mime));
    let size = match object.get("size") {
        Some(Value::Number(number)) => number
            .as_u64()
            .or_else(|| {
                number
                    .as_f64()
                    .filter(|value| value.is_finite() && *value >= 0.0)
                    .map(|value| value as u64)
            })
            .ok_or_else(|| "附件大小无效".to_string())?,
        Some(Value::String(text)) => text
            .trim()
            .parse::<u64>()
            .map_err(|_| "附件大小无效".to_string())?,
        None | Some(Value::Null) => 0,
        _ => return Err("附件大小无效".to_string()),
    };
    normalized.insert("size".to_string(), json!(size));
    let data_url = object
        .get("data_url")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(str::to_string);
    let path = object
        .get("path")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(str::to_string);
    if data_url.is_none() && path.is_none() {
        return Err("附件缺少 data_url 或 path".to_string());
    }
    if let Some(value) = &data_url {
        normalized.insert("data_url".to_string(), json!(value));
    }
    if let Some(value) = &path {
        normalized.insert("path".to_string(), json!(value));
    }
    let id = object
        .get("id")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|id| !id.is_empty())
        .map(str::to_string)
        .unwrap_or_else(|| format!("{id_prefix}-{index}"));
    normalized.insert("id".to_string(), json!(id));
    Ok(Value::Object(normalized))
}

pub(crate) fn normalize_message_attachments(value: &Value) -> Result<Value, String> {
    let list = match value {
        Value::Null => return Ok(json!([])),
        Value::Array(list) => list,
        _ => return Err("附件列表需要是数组".to_string()),
    };
    if list.len() > 20 {
        return Err("单条消息最多附加 20 个附件".to_string());
    }
    let mut output = Vec::with_capacity(list.len());
    for (index, item) in list.iter().enumerate() {
        output.push(attachment_object(item, index, "att")?);
    }
    Ok(Value::Array(output))
}

pub(crate) fn set_message_attachments(
    message: &mut Value,
    attachments: &Value,
) -> Result<(), String> {
    let normalized = normalize_message_attachments(attachments)?;
    let object = message
        .as_object_mut()
        .ok_or_else(|| "消息格式无效".to_string())?;
    let extra = object.entry("extra").or_insert_with(|| json!({}));
    if !extra.is_object() {
        *extra = json!({});
    }
    let extra_object = extra.as_object_mut().expect("extra object");
    if normalized.as_array().is_some_and(|items| items.is_empty()) {
        extra_object.remove("attachments");
    } else {
        extra_object.insert("attachments".to_string(), normalized);
    }
    Ok(())
}

pub(crate) fn add_message_attachment(
    message: &mut Value,
    attachment: &Value,
) -> Result<(), String> {
    let current = message
        .get("extra")
        .and_then(|extra| extra.get("attachments"))
        .cloned()
        .unwrap_or_else(|| json!([]));
    let mut list = current.as_array().cloned().unwrap_or_default();
    let index = list.len();
    let normalized = attachment_object(attachment, index, "att")?;
    list.push(normalized);
    set_message_attachments(message, &Value::Array(list))
}

pub(crate) fn remove_message_attachment(
    message: &mut Value,
    attachment_id: &str,
) -> Result<(), String> {
    let id = attachment_id.trim();
    if id.is_empty() {
        return Err("附件 ID 不能为空".to_string());
    }
    let current = message
        .get("extra")
        .and_then(|extra| extra.get("attachments"))
        .cloned()
        .unwrap_or_else(|| json!([]));
    let list = current.as_array().cloned().unwrap_or_default();
    let before = list.len();
    let remaining: Vec<Value> = list
        .into_iter()
        .filter(|item| item.get("id").and_then(Value::as_str) != Some(id))
        .collect();
    if remaining.len() == before {
        return Err("找不到该附件".to_string());
    }
    set_message_attachments(message, &Value::Array(remaining))
}

pub(crate) fn set_message_translation(
    message: &mut Value,
    translation: &Value,
) -> Result<(), String> {
    let object = message
        .as_object_mut()
        .ok_or_else(|| "消息格式无效".to_string())?;
    let extra = object.entry("extra").or_insert_with(|| json!({}));
    if !extra.is_object() {
        *extra = json!({});
    }
    let extra_object = extra.as_object_mut().expect("extra object");
    if translation.is_null() {
        extra_object.remove("translation");
        return Ok(());
    }
    let translation_object = translation
        .as_object()
        .ok_or_else(|| "翻译内容需要是对象".to_string())?;
    let text = translation_object
        .get("text")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|text| !text.is_empty())
        .ok_or_else(|| "翻译文本不能为空".to_string())?;
    let mut normalized = translation_object.clone();
    normalized.insert("text".to_string(), json!(text));
    if let Some(language) = normalized.get("target_language").and_then(Value::as_str) {
        let language = language.trim();
        if !language.is_empty() {
            normalized.insert("target_language".to_string(), json!(language));
        }
    }
    extra_object.insert("translation".to_string(), Value::Object(normalized));
    Ok(())
}

/// Appends generated continuation text to the active swipe and `mes`.
pub(crate) fn append_to_message_content(
    message: &mut Value,
    extra_text: &str,
) -> Result<(), String> {
    let current = message
        .get("mes")
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_string();
    update_message_content(message, &format!("{current}{extra_text}"))
}

/// Links used to reconstruct branch paths without relying on file names.
#[derive(Clone, Debug, PartialEq, Eq)]
pub(crate) struct ChatTreeLink {
    pub file_name: String,
    pub id: Option<String>,
    pub parent_id: Option<String>,
}

fn chat_stem(file_name: &str) -> String {
    file_name
        .strip_suffix(".jsonl")
        .unwrap_or(file_name)
        .to_string()
}

/// Returns `root / branch / leaf` for a chat, falling back to its file stem.
pub(crate) fn chat_tree_path(file_name: &str, links: &[ChatTreeLink]) -> String {
    let mut chain: Vec<String> = Vec::new();
    let mut current = file_name.to_string();
    let mut visited: HashSet<String> = HashSet::new();
    for _ in 0..64 {
        if !visited.insert(current.clone()) {
            break;
        }
        let Some(link) = links.iter().find(|link| link.file_name == current) else {
            break;
        };
        chain.push(chat_stem(&link.file_name));
        let Some(parent_id) = link.parent_id.as_deref() else {
            break;
        };
        let Some(parent) = links
            .iter()
            .find(|link| link.id.as_deref() == Some(parent_id))
        else {
            break;
        };
        if parent.file_name == current {
            break;
        }
        current = parent.file_name.clone();
    }
    if chain.is_empty() {
        return chat_stem(file_name);
    }
    chain.reverse();
    chain.join(" / ")
}

/// Files that should be deleted when removing a whole branch tree.
pub(crate) fn chat_descendant_files(file_name: &str, links: &[ChatTreeLink]) -> Vec<String> {
    let Some(target) = links.iter().find(|link| link.file_name == file_name) else {
        return Vec::new();
    };
    let Some(target_id) = target.id.as_deref() else {
        return Vec::new();
    };
    let mut deleted = vec![file_name.to_string()];
    let mut frontier = vec![target_id.to_string()];
    let mut visited: HashSet<String> = HashSet::new();
    visited.insert(target_id.to_string());
    while let Some(parent_id) = frontier.pop() {
        for link in links {
            if link.parent_id.as_deref() != Some(parent_id.as_str()) {
                continue;
            }
            let Some(id) = link.id.as_deref() else {
                continue;
            };
            if !visited.insert(id.to_string()) {
                continue;
            }
            deleted.push(link.file_name.clone());
            frontier.push(id.to_string());
        }
    }
    deleted
}

/// Children of a branch and the parent they should point to after promotion.
pub(crate) fn promote_child_parents(
    file_name: &str,
    links: &[ChatTreeLink],
) -> Vec<(String, Option<String>)> {
    let Some(target) = links.iter().find(|link| link.file_name == file_name) else {
        return Vec::new();
    };
    let Some(target_id) = target.id.as_deref() else {
        return Vec::new();
    };
    links
        .iter()
        .filter(|link| link.parent_id.as_deref() == Some(target_id))
        .map(|link| (link.file_name.clone(), target.parent_id.clone()))
        .collect()
}

pub(crate) fn export_chat_txt_value(chat: &Value) -> String {
    let character = chat
        .get("character_name")
        .and_then(Value::as_str)
        .unwrap_or("角色");
    let user = chat
        .get("user_name")
        .and_then(Value::as_str)
        .unwrap_or("User");
    let mut output = format!("{character} 与 {user} 的聊天记录\n\n");
    let messages = chat
        .get("messages")
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default();
    for message in messages {
        let text = message
            .get("mes")
            .and_then(Value::as_str)
            .unwrap_or("");
        if text.trim().is_empty() {
            continue;
        }
        let name = message
            .get("name")
            .and_then(Value::as_str)
            .filter(|name| !name.trim().is_empty())
            .unwrap_or_else(|| {
                if message
                    .get("is_user")
                    .and_then(Value::as_bool)
                    .unwrap_or(false)
                {
                    user
                } else {
                    character
                }
            });
        let marker = match message_visibility(&message) {
            "hidden" => "[隐藏] ",
            "prompt_only" => "[仅提示词] ",
            _ => "",
        };
        output.push_str(&format!("{marker}{name}: {text}\n\n"));
    }
    output.trim_end().to_string() + "\n"
}

pub(crate) fn message_swipes(message: &Value) -> Vec<String> {
    let mes = message
        .get("mes")
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_string();
    let swipes: Vec<String> = message
        .get("extra")
        .and_then(|extra| extra.get("swipes"))
        .and_then(Value::as_array)
        .map(|items| {
            items
                .iter()
                .map(|item| item.as_str().unwrap_or("").to_string())
                .collect()
        })
        .unwrap_or_default();
    if swipes.is_empty() { vec![mes] } else { swipes }
}

pub(crate) fn message_swipe_index(message: &Value, count: usize) -> usize {
    if count == 0 {
        return 0;
    }
    let raw = message
        .get("extra")
        .and_then(|extra| extra.get("swipe_id"))
        .and_then(Value::as_u64)
        .unwrap_or(0) as usize;
    raw.min(count - 1)
}

pub(crate) fn insert_swipe_into_message(message: &mut Value, text: &str) -> Result<usize, String> {
    let mut swipes = message_swipes(message);
    let active = message_swipe_index(message, swipes.len());
    let has_swipes = message
        .get("extra")
        .and_then(|extra| extra.get("swipes"))
        .and_then(Value::as_array)
        .is_some_and(|items| !items.is_empty());
    if !has_swipes {
        swipes = vec![swipes[active].clone()];
    }
    let old_len = swipes.len();
    swipes.push(text.to_string());
    let new_index = swipes.len() - 1;
    let object = message
        .as_object_mut()
        .ok_or_else(|| "消息格式无效".to_string())?;
    let extra = object.entry("extra").or_insert_with(|| json!({}));
    if !extra.is_object() {
        *extra = json!({});
    }
    let extra_object = extra.as_object_mut().expect("extra object");
    extra_object.insert("swipes".to_string(), json!(swipes));
    extra_object.insert("swipe_id".to_string(), json!(new_index));
    if let Some(info) = extra_object
        .get_mut("swipe_info")
        .and_then(Value::as_array_mut)
    {
        while info.len() < old_len {
            info.push(json!({}));
        }
        info.truncate(old_len);
        info.push(json!({}));
    }
    object.insert("mes".to_string(), json!(text));
    Ok(new_index)
}

pub(crate) fn switch_swipe_in_message(message: &mut Value, target: usize) -> Result<(), String> {
    let swipes = message_swipes(message);
    let content = swipes
        .get(target)
        .cloned()
        .ok_or_else(|| "候选回复不存在".to_string())?;
    let object = message
        .as_object_mut()
        .ok_or_else(|| "消息格式无效".to_string())?;
    let extra = object.entry("extra").or_insert_with(|| json!({}));
    if !extra.is_object() {
        *extra = json!({});
    }
    let extra_object = extra.as_object_mut().expect("extra object");
    extra_object.insert("swipes".to_string(), json!(swipes));
    extra_object.insert("swipe_id".to_string(), json!(target));
    object.insert("mes".to_string(), json!(content));
    Ok(())
}

pub(crate) fn delete_swipe_from_message(message: &mut Value, target: usize) -> Result<(), String> {
    let mut swipes = message_swipes(message);
    if swipes.len() <= 1 {
        return Err("至少保留一个候选回复".to_string());
    }
    if target >= swipes.len() {
        return Err("候选回复不存在".to_string());
    }
    let active = message_swipe_index(message, swipes.len());
    swipes.remove(target);
    let next_active = if active == target {
        target.min(swipes.len() - 1)
    } else if active > target {
        active - 1
    } else {
        active
    };
    let content = swipes[next_active].clone();
    let object = message
        .as_object_mut()
        .ok_or_else(|| "消息格式无效".to_string())?;
    let extra = object.entry("extra").or_insert_with(|| json!({}));
    if !extra.is_object() {
        *extra = json!({});
    }
    let extra_object = extra.as_object_mut().expect("extra object");
    extra_object.insert("swipes".to_string(), json!(swipes));
    extra_object.insert("swipe_id".to_string(), json!(next_active));
    if let Some(info) = extra_object
        .get_mut("swipe_info")
        .and_then(Value::as_array_mut)
        && target < info.len()
    {
        info.remove(target);
    }
    object.insert("mes".to_string(), json!(content));
    Ok(())
}

pub(crate) fn update_message_content(message: &mut Value, content: &str) -> Result<(), String> {
    let swipes = message_swipes(message);
    let active = message_swipe_index(message, swipes.len());
    let has_swipes = message
        .get("extra")
        .and_then(|extra| extra.get("swipes"))
        .and_then(Value::as_array)
        .is_some_and(|items| !items.is_empty());
    let object = message
        .as_object_mut()
        .ok_or_else(|| "消息格式无效".to_string())?;
    if has_swipes
        && let Some(items) = object
            .get_mut("extra")
            .and_then(|extra| extra.get_mut("swipes"))
            .and_then(Value::as_array_mut)
        && let Some(slot) = items.get_mut(active)
    {
        *slot = json!(content);
    }
    object.insert("mes".to_string(), json!(content));
    Ok(())
}

/// Normalizes JSON/JSONL/message-array input into ST-compatible chat lines.
pub(crate) fn prepare_chat_lines(
    content: &str,
    character: &str,
    chat_hash: u64,
) -> Result<Vec<String>, String> {
    let trimmed = content.trim();
    if trimmed.is_empty() {
        return Err("聊天文件为空".to_string());
    }
    let mut records: Vec<Value> = Vec::new();
    if let Ok(document) = serde_json::from_str::<Value>(trimmed) {
        match document {
            Value::Array(items) => {
                records.push(json!({
                    "character_name": character,
                    "user_name": "User",
                    "chat_metadata": {}
                }));
                records.extend(items);
            }
            Value::Object(mut object) => {
                if let Some(messages) = object.remove("messages") {
                    let items = messages
                        .as_array()
                        .cloned()
                        .ok_or_else(|| "聊天文件格式无效".to_string())?;
                    records.push(Value::Object(object));
                    records.extend(items);
                } else if object.contains_key("mes") && object.contains_key("is_user") {
                    records.push(json!({
                        "character_name": character,
                        "user_name": "User",
                        "chat_metadata": {}
                    }));
                    records.push(Value::Object(object));
                } else if object.contains_key("chat_metadata")
                    || object.contains_key("character_name")
                    || object.contains_key("user_name")
                {
                    records.push(Value::Object(object));
                } else {
                    return Err("聊天文件格式无效".to_string());
                }
            }
            _ => return Err("聊天文件格式无效".to_string()),
        }
    } else {
        for line in trimmed.lines() {
            let line = line.trim();
            if line.is_empty() {
                continue;
            }
            let value: Value =
                serde_json::from_str(line).map_err(|error| format!("聊天文件格式无效：{error}"))?;
            if !value.is_object() {
                return Err("聊天文件格式无效".to_string());
            }
            records.push(value);
        }
    }
    if records.is_empty() {
        return Err("聊天文件为空".to_string());
    }
    let header = records[0]
        .as_object_mut()
        .ok_or_else(|| "聊天文件格式无效".to_string())?;
    header.insert("character_name".to_string(), json!(character));
    let user_name_ok = header
        .get("user_name")
        .and_then(Value::as_str)
        .is_some_and(|name| !name.trim().is_empty());
    if !user_name_ok {
        header.insert("user_name".to_string(), json!("User"));
    }
    match header.get_mut("chat_metadata") {
        Some(Value::Object(metadata)) => {
            metadata.insert("chat_id_hash".to_string(), json!(chat_hash));
            // Imported/duplicated/branched chats receive a fresh identity while
            // headered by the caller; never inherit the source tree relationship
            // or the source chat's checkpoint snapshots, but preserve chat-level
            // summary/variables metadata in the extension namespace.
            let mut empty_namespace = false;
            if let Some(namespace) = metadata
                .get_mut("tavern_nsh")
                .and_then(Value::as_object_mut)
            {
                for key in [
                    "id",
                    "parent_id",
                    "branch_index",
                    "branch_label",
                    "created_at",
                    "checkpoints",
                ] {
                    namespace.remove(key);
                }
                empty_namespace = namespace.is_empty();
            }
            if empty_namespace {
                metadata.remove("tavern_nsh");
            }
        }
        _ => {
            header.insert(
                "chat_metadata".to_string(),
                json!({ "chat_id_hash": chat_hash }),
            );
        }
    }
    for record in records.iter().skip(1) {
        if record
            .as_object()
            .and_then(|object| object.get("mes"))
            .and_then(Value::as_str)
            .is_none()
        {
            return Err("聊天消息格式无效".to_string());
        }
    }
    let mut lines = Vec::with_capacity(records.len());
    for record in records {
        lines.push(serde_json::to_string(&record).map_err(|error| error.to_string())?);
    }
    Ok(lines)
}

pub(crate) fn branch_chat_lines(
    content: &str,
    character: &str,
    upto_index: usize,
    chat_hash: u64,
) -> Result<Vec<String>, String> {
    let lines = prepare_chat_lines(content, character, chat_hash)?;
    let message_count = lines.len().saturating_sub(1);
    if message_count == 0 || upto_index >= message_count {
        return Err("消息不存在".to_string());
    }
    let mut selected = Vec::with_capacity(upto_index + 2);
    selected.push(lines[0].clone());
    selected.extend(lines[1..=upto_index + 1].iter().cloned());
    Ok(selected)
}

pub(crate) fn insert_message_line(
    lines: &mut Vec<String>,
    index: usize,
    message_json: &str,
) -> Result<(), String> {
    let message: Value =
        serde_json::from_str(message_json).map_err(|error| format!("消息格式无效：{error}"))?;
    let object = message
        .as_object()
        .ok_or_else(|| "消息格式无效".to_string())?;
    if object.get("mes").and_then(Value::as_str).is_none() {
        return Err("消息格式无效".to_string());
    }
    let line_index = index + 1;
    if line_index > lines.len() {
        return Err("消息位置无效".to_string());
    }
    lines.insert(
        line_index,
        serde_json::to_string(&message).map_err(|error| error.to_string())?,
    );
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn chat_identity_roundtrips_and_prepare_clears_inherited_tree() {
        let source = [
            json!({
                "character_name": "Seraphina",
                "user_name": "User",
                "chat_metadata": {
                    "chat_id_hash": 1,
                    "tavern_nsh": {
                        "id": "chat-parent",
                        "parent_id": "chat-grand",
                        "branch_index": 2,
                        "branch_label": "旧分支"
                    }
                }
            })
            .to_string(),
            json!({ "name": "Seraphina", "is_user": false, "mes": "欢迎" }).to_string(),
        ]
        .join("\n");
        let prepared = prepare_chat_lines(&source, "Seraphina", 42).expect("prepare");
        let header: Value = serde_json::from_str(&prepared[0]).expect("header");
        assert!(header["chat_metadata"].get("tavern_nsh").is_none());
        assert_eq!(header["chat_metadata"]["chat_id_hash"], 42);

        let mut lines = prepared.clone();
        let identity = ChatIdentity::branch(
            "chat-child".to_string(),
            "chat-parent".to_string(),
            3,
            Some("新分支".to_string()),
            "1000".to_string(),
        );
        set_chat_identity_in_lines(&mut lines, &identity).expect("set identity");
        let parsed = chat_identity_from_lines(&lines);
        assert_eq!(parsed.id.as_deref(), Some("chat-child"));
        assert_eq!(parsed.parent_id.as_deref(), Some("chat-parent"));
        assert_eq!(parsed.branch_index, Some(3));
        assert_eq!(parsed.branch_label.as_deref(), Some("新分支"));

        let mut header: Value = serde_json::from_str(&lines[0]).expect("header");
        let root = ChatIdentity::root("chat-root".to_string(), "2000".to_string());
        set_chat_identity_in_header(&mut header, &root).expect("root identity");
        let parsed = chat_identity_from_header(&header);
        assert_eq!(parsed.id.as_deref(), Some("chat-root"));
        assert!(parsed.parent_id.is_none());
        assert!(parsed.branch_index.is_none());
    }

    #[test]
    fn message_visibility_defaults_and_filters_prompt() {
        let mut message = json!({ "mes": "hi", "extra": {} });
        assert_eq!(message_visibility(&message), "visible");
        assert!(is_message_prompt_visible(&message));

        set_message_visibility(&mut message, "hidden").expect("hidden");
        assert_eq!(message_visibility(&message), "hidden");
        assert!(!is_message_prompt_visible(&message));

        set_message_visibility(&mut message, "prompt_only").expect("prompt only");
        assert_eq!(message_visibility(&message), "prompt_only");
        assert!(is_message_prompt_visible(&message));

        assert!(set_message_visibility(&mut message, "bogus").is_err());
    }

    #[test]
    fn tree_links_build_paths_and_delete_plans() {
        let links = vec![
            ChatTreeLink {
                file_name: "root.jsonl".to_string(),
                id: Some("root".to_string()),
                parent_id: None,
            },
            ChatTreeLink {
                file_name: "branch-a.jsonl".to_string(),
                id: Some("a".to_string()),
                parent_id: Some("root".to_string()),
            },
            ChatTreeLink {
                file_name: "branch-a1.jsonl".to_string(),
                id: Some("a1".to_string()),
                parent_id: Some("a".to_string()),
            },
            ChatTreeLink {
                file_name: "branch-b.jsonl".to_string(),
                id: Some("b".to_string()),
                parent_id: Some("root".to_string()),
            },
        ];
        assert_eq!(
            chat_tree_path("branch-a1.jsonl", &links),
            "root / branch-a / branch-a1"
        );
        assert_eq!(chat_tree_path("root.jsonl", &links), "root");

        let mut descendants = chat_descendant_files("branch-a.jsonl", &links);
        descendants.sort();
        assert_eq!(
            descendants,
            vec![
                "branch-a.jsonl".to_string(),
                "branch-a1.jsonl".to_string()
            ]
        );
        assert!(chat_descendant_files("root.jsonl", &links).len() == 4);
        assert_eq!(
            promote_child_parents("branch-a.jsonl", &links),
            vec![("branch-a1.jsonl".to_string(), Some("root".to_string()))]
        );
        assert_eq!(
            promote_child_parents("root.jsonl", &links),
            vec![
                ("branch-a.jsonl".to_string(), None),
                ("branch-b.jsonl".to_string(), None)
            ]
        );
    }

    #[test]
    fn export_txt_keeps_visibility_markers_and_appends_continuation() {
        let chat = json!({
            "character_name": "Seraphina",
            "user_name": "User",
            "messages": [
                { "name": "User", "is_user": true, "mes": "你好", "extra": {} },
                { "name": "Seraphina", "is_user": false, "mes": "欢迎", "extra": {} },
                { "name": "Seraphina", "is_user": false, "mes": "隐藏设定", "extra": { "visibility": "hidden" } },
                { "name": "Seraphina", "is_user": false, "mes": "仅提示词", "extra": { "visibility": "prompt_only" } }
            ]
        });
        let text = export_chat_txt_value(&chat);
        assert!(text.contains("User: 你好"));
        assert!(text.contains("[隐藏] Seraphina: 隐藏设定"));
        assert!(text.contains("[仅提示词] Seraphina: 仅提示词"));

        let mut message = json!({
            "mes": "前半句",
            "extra": { "swipe_id": 1, "swipes": ["候选", "前半句"] }
        });
        append_to_message_content(&mut message, "后半句").expect("continue");
        assert_eq!(message["mes"], "前半句后半句");
        assert_eq!(message["extra"]["swipes"][1], "前半句后半句");
    }
}
