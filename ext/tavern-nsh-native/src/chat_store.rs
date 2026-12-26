use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};

use serde_json::{Value, json};

use crate::chat_ops::{branch_chat_lines, chat_file_path, prepare_chat_lines};
use crate::model::ChatMessageDto;
use crate::search::{contains_query, first_chat_match, snippet_for};
use crate::storage::AppState;

static CHAT_ID_SEQ: AtomicU64 = AtomicU64::new(1);

pub(crate) fn fresh_chat_hash() -> u64 {
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_nanos() as u64)
        .unwrap_or(0);
    let seq = CHAT_ID_SEQ.fetch_add(1, Ordering::Relaxed);
    nanos.rotate_left(17) ^ seq.wrapping_mul(0x9E37_79B9_7F4A_7C15)
}

pub(crate) async fn read_chat_lines(path: &std::path::Path) -> Result<Vec<String>, String> {
    let raw = tokio::fs::read_to_string(path)
        .await
        .map_err(|error| error.to_string())?;
    Ok(raw.lines().map(str::to_string).collect())
}

pub(crate) async fn write_chat_lines(
    path: &std::path::Path,
    lines: &[String],
) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        tokio::fs::create_dir_all(parent)
            .await
            .map_err(|error| error.to_string())?;
    }
    let mut output = lines.join("\n");
    if !output.is_empty() {
        output.push('\n');
    }
    tokio::fs::write(path, output)
        .await
        .map_err(|error| error.to_string())
}

fn chat_dir(state: &AppState, character: &str) -> Result<std::path::PathBuf, String> {
    let character = crate::validate_name(
        character.strip_suffix(".png").unwrap_or(character),
        "角色名称",
    )?;
    Ok(state
        .root
        .join("default-user")
        .join("chats")
        .join(character))
}

pub async fn list_chats(state: &AppState, character: &str) -> Result<Vec<Value>, String> {
    let dir = chat_dir(state, character)?;
    let mut entries = match tokio::fs::read_dir(&dir).await {
        Ok(entries) => entries,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(Vec::new()),
        Err(error) => return Err(error.to_string()),
    };
    let mut rows = Vec::new();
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
                .is_some_and(|ext| ext.eq_ignore_ascii_case("jsonl"))
        {
            continue;
        }
        let file_name = path
            .file_name()
            .and_then(|name| name.to_str())
            .unwrap_or("")
            .to_string();
        let modified = tokio::fs::metadata(&path)
            .await
            .ok()
            .and_then(|meta| meta.modified().ok())
            .and_then(|time| time.duration_since(std::time::UNIX_EPOCH).ok())
            .map(|duration| duration.as_millis() as u64)
            .unwrap_or(0);
        let Ok(lines) = read_chat_lines(&path).await else {
            continue;
        };
        let mut count = 0usize;
        let mut last_message = String::new();
        for line in lines.iter().skip(1) {
            let Ok(value) = serde_json::from_str::<Value>(line) else {
                continue;
            };
            count += 1;
            if let Some(text) = value.get("mes").and_then(Value::as_str) {
                last_message = text.to_string();
            }
        }
        rows.push((
            modified,
            json!({
                "file_name": file_name,
                "chat_items": count,
                "last_message": last_message,
                "last_message_date": modified
            }),
        ));
    }
    rows.sort_by(|left, right| right.0.cmp(&left.0));
    Ok(rows.into_iter().map(|(_, value)| value).collect())
}

pub async fn character_chats_json(state: &AppState, character: &str) -> Result<String, String> {
    serde_json::to_string(&list_chats(state, character).await?).map_err(|error| error.to_string())
}

pub async fn read_chat_value(
    state: &AppState,
    character: &str,
    file: &str,
) -> Result<Value, String> {
    let path = chat_file_path(&state.root, character, file)?;
    let lines = read_chat_lines(&path).await?;
    if lines.is_empty() {
        return Err("聊天文件为空".to_string());
    }
    let header: Value =
        serde_json::from_str(&lines[0]).map_err(|error| format!("聊天文件格式无效：{error}"))?;
    if !header.is_object() {
        return Err("聊天文件格式无效".to_string());
    }
    let mut messages = Vec::with_capacity(lines.len().saturating_sub(1));
    for line in lines.iter().skip(1) {
        if line.trim().is_empty() {
            continue;
        }
        let message: Value =
            serde_json::from_str(line).map_err(|error| format!("聊天文件格式无效：{error}"))?;
        if !message.is_object() {
            return Err("聊天文件格式无效".to_string());
        }
        messages.push(message);
    }
    let file_name = path
        .file_name()
        .and_then(|name| name.to_str())
        .unwrap_or(file)
        .to_string();
    let character_name = header
        .get("character_name")
        .and_then(Value::as_str)
        .filter(|value| !value.trim().is_empty())
        .unwrap_or(character)
        .to_string();
    let user_name = header
        .get("user_name")
        .and_then(Value::as_str)
        .filter(|value| !value.trim().is_empty())
        .unwrap_or("User")
        .to_string();
    let mut value = json!({
        "character_name": character_name,
        "user_name": user_name,
        "file_name": file_name,
        "messages": messages
    });
    if let Some(create_date) = header.get("create_date") {
        value["create_date"] = create_date.clone();
    }
    Ok(value)
}

pub async fn read_chat(state: &AppState, character: &str, file: &str) -> Result<String, String> {
    serde_json::to_string(&read_chat_value(state, character, file).await?)
        .map_err(|error| error.to_string())
}

async fn unique_chat_name(state: &AppState, character: &str, base: &str) -> Result<String, String> {
    let stem = base
        .trim()
        .strip_suffix(".jsonl")
        .unwrap_or(base.trim())
        .to_string();
    let mut counter = 1u32;
    loop {
        let candidate = if counter == 1 {
            format!("{stem}.jsonl")
        } else {
            format!("{stem} ({counter}).jsonl")
        };
        let path = chat_file_path(&state.root, character, &candidate)?;
        if !path.exists() {
            return Ok(candidate);
        }
        counter += 1;
    }
}

pub async fn create_chat(
    state: &AppState,
    character: &str,
    user: &str,
    first_message: &str,
) -> Result<String, String> {
    let character_name = crate::validate_name(
        character.strip_suffix(".png").unwrap_or(character),
        "角色名称",
    )?;
    let character_dto = state.get_character(&character_name).await?;
    let millis = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|duration| duration.as_millis())
        .unwrap_or(0);
    let file = unique_chat_name(
        state,
        &character_name,
        &format!("{character_name} - {millis}"),
    )
    .await?;
    let path = chat_file_path(&state.root, &character_name, &file)?;
    let user_name = if user.trim().is_empty() {
        "User"
    } else {
        user.trim()
    };
    let header = json!({
        "character_name": character_name,
        "user_name": user_name,
        "create_date": format!("{millis}"),
        "chat_metadata": {
            "chat_id_hash": fresh_chat_hash()
        }
    });
    let mut records = vec![serde_json::to_string(&header).map_err(|error| error.to_string())?];
    if !first_message.is_empty() {
        let message = json!({
            "name": character_dto.name,
            "is_user": false,
            "is_system": false,
            "send_date": "",
            "mes": first_message,
            "extra": {}
        });
        records.push(serde_json::to_string(&message).map_err(|error| error.to_string())?);
    }
    write_chat_lines(&path, &records).await?;
    read_chat(state, &character_name, &file).await
}

pub async fn add_message(
    state: &AppState,
    character: &str,
    file: &str,
    is_user: bool,
    content: &str,
) -> Result<Value, String> {
    let path = chat_file_path(&state.root, character, file)?;
    let lines = read_chat_lines(&path).await?;
    if lines.is_empty() {
        return Err("聊天文件为空".to_string());
    }
    let header: Value =
        serde_json::from_str(&lines[0]).map_err(|error| format!("聊天文件格式无效：{error}"))?;
    let user_name = header
        .get("user_name")
        .and_then(Value::as_str)
        .unwrap_or("User")
        .to_string();
    let character_name = if is_user {
        user_name
    } else {
        state
            .get_character(character)
            .await
            .map(|character| character.name)
            .unwrap_or_else(|_| character.to_string())
    };
    let message = json!({
        "name": character_name,
        "is_user": is_user,
        "is_system": false,
        "send_date": "",
        "mes": content,
        "extra": {}
    });
    let mut lines = lines;
    lines.push(serde_json::to_string(&message).map_err(|error| error.to_string())?);
    write_chat_lines(&path, &lines).await?;
    read_chat_value(state, character, file).await
}

pub async fn delete_chat(state: &AppState, character: &str, file: &str) -> Result<(), String> {
    let path = chat_file_path(&state.root, character, file)?;
    tokio::fs::remove_file(path)
        .await
        .map_err(|error| error.to_string())
}

pub async fn rename_chat(
    state: &AppState,
    character: &str,
    old_file: &str,
    new_name: &str,
) -> Result<String, String> {
    let trimmed = new_name.trim();
    if trimmed.is_empty()
        || trimmed.contains('/')
        || trimmed.contains('\\')
        || trimmed.contains("..")
    {
        return Err("聊天名称无效".to_string());
    }
    let new_file = if trimmed.to_ascii_lowercase().ends_with(".jsonl") {
        trimmed.to_string()
    } else {
        format!("{trimmed}.jsonl")
    };
    let old_path = chat_file_path(&state.root, character, old_file)?;
    let new_path = chat_file_path(&state.root, character, &new_file)?;
    if old_path == new_path {
        return Ok(new_file);
    }
    if new_path.exists() {
        return Err("目标聊天已存在".to_string());
    }
    tokio::fs::rename(old_path, new_path)
        .await
        .map_err(|error| error.to_string())?;
    Ok(new_file)
}

pub async fn duplicate_chat(
    state: &AppState,
    character: &str,
    file: &str,
    new_name: &str,
) -> Result<String, String> {
    let source_path = chat_file_path(&state.root, character, file)?;
    let content = tokio::fs::read_to_string(&source_path)
        .await
        .map_err(|error| error.to_string())?;
    let lines = prepare_chat_lines(&content, character, fresh_chat_hash())?;
    let target_name = new_name.trim();
    let base_name = if target_name.is_empty() {
        let source_stem = std::path::Path::new(file)
            .file_stem()
            .and_then(|value| value.to_str())
            .unwrap_or("chat");
        format!("{source_stem} 副本")
    } else {
        target_name.to_string()
    };
    let target_file = unique_chat_name(state, character, &base_name).await?;
    let target_path = chat_file_path(&state.root, character, &target_file)?;
    write_chat_lines(&target_path, &lines).await?;
    Ok(target_file)
}

pub async fn branch_chat(
    state: &AppState,
    character: &str,
    file: &str,
    index: u32,
    new_name: &str,
) -> Result<String, String> {
    state.get_character(character).await?;
    let source_path = chat_file_path(&state.root, character, file)?;
    let content = tokio::fs::read_to_string(&source_path)
        .await
        .map_err(|error| error.to_string())?;
    let lines = branch_chat_lines(&content, character, index as usize, fresh_chat_hash())?;
    let target_name = new_name.trim();
    let base_name = if target_name.is_empty() {
        let source_stem = std::path::Path::new(file)
            .file_stem()
            .and_then(|value| value.to_str())
            .unwrap_or("chat");
        format!("{source_stem} 分支")
    } else {
        target_name.to_string()
    };
    let target_file = unique_chat_name(state, character, &base_name).await?;
    let target_path = chat_file_path(&state.root, character, &target_file)?;
    write_chat_lines(&target_path, &lines).await?;
    Ok(target_file)
}

pub async fn export_chat(state: &AppState, character: &str, file: &str) -> Result<String, String> {
    let path = chat_file_path(&state.root, character, file)?;
    tokio::fs::read_to_string(path)
        .await
        .map_err(|error| error.to_string())
}

pub async fn import_chat(
    state: &AppState,
    character: &str,
    name: &str,
    content: &str,
) -> Result<String, String> {
    state.get_character(character).await?;
    let lines = prepare_chat_lines(content, character, fresh_chat_hash())?;
    let raw_stem = std::path::Path::new(name)
        .file_stem()
        .and_then(|value| value.to_str())
        .unwrap_or("")
        .trim();
    let base_name = if raw_stem.is_empty() {
        "导入聊天".to_string()
    } else {
        raw_stem.to_string()
    };
    let target_file = unique_chat_name(state, character, &base_name).await?;
    let target_path = chat_file_path(&state.root, character, &target_file)?;
    write_chat_lines(&target_path, &lines).await?;
    Ok(target_file)
}

pub async fn search_chats(
    state: &AppState,
    character: &str,
    query: &str,
) -> Result<String, String> {
    let needle = query.trim().to_lowercase();
    if needle.is_empty() {
        return Ok("[]".to_string());
    }
    let list = list_chats(state, character).await?;
    let mut output = Vec::new();
    for mut item in list {
        let file_name = item
            .get("file_name")
            .and_then(Value::as_str)
            .unwrap_or("")
            .to_string();
        let last_message = item
            .get("last_message")
            .and_then(Value::as_str)
            .unwrap_or("")
            .to_string();
        let mut snippet: Option<String> = None;
        if contains_query(&file_name, &needle) || contains_query(&last_message, &needle) {
            snippet = Some(snippet_for(&last_message));
        } else if let Ok(path) = chat_file_path(&state.root, character, &file_name)
            && let Ok(raw) = tokio::fs::read_to_string(&path).await
        {
            snippet = first_chat_match(&raw, &needle);
        }
        let Some(snippet) = snippet else {
            continue;
        };
        if let Some(object) = item.as_object_mut() {
            object.insert("snippet".to_string(), json!(snippet));
        }
        output.push(item);
    }
    serde_json::to_string(&output).map_err(|error| error.to_string())
}

pub fn messages_from_chat_value(chat: &Value) -> Vec<ChatMessageDto> {
    chat.get("messages")
        .and_then(Value::as_array)
        .map(|items| {
            items
                .iter()
                .filter_map(ChatMessageDto::from_value)
                .collect()
        })
        .unwrap_or_default()
}
