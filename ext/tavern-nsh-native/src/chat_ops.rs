use std::path::{Path, PathBuf};

use serde_json::{Value, json};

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
