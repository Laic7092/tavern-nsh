use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};

use serde_json::{Value, json};

use crate::chat_ops::{
    ChatIdentity, ChatTreeLink, branch_chat_lines, chat_descendant_files, chat_file_path,
    chat_identity_from_header, chat_identity_from_lines, fresh_chat_id, prepare_chat_lines,
    promote_child_parents, set_chat_identity_in_header, set_chat_identity_in_lines,
};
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

fn now_millis() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_millis() as u64)
        .unwrap_or(0)
}

/// Canonical human-readable timestamp used in chat file names (UTC).
pub(crate) fn timestamp_name(millis: u64) -> String {
    let total_seconds = millis / 1000;
    let days = (total_seconds / 86_400) as i64;
    let rem = total_seconds % 86_400;
    let hour = rem / 3_600;
    let minute = (rem % 3_600) / 60;
    let second = rem % 60;
    let z = days + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = (z - era * 146_097) as u64;
    let yoe = (doe - doe / 1_460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let day = doy - (153 * mp + 2) / 5 + 1;
    let month = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = yoe as i64 + era * 400 + if month <= 2 { 1 } else { 0 };
    format!(
        "{year:04}-{month:02}-{day:02}@{hour:02}h{minute:02}m{second:02}s"
    )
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
        let identity = chat_identity_from_lines(&lines);
        let header = lines
            .first()
            .and_then(|line| serde_json::from_str::<Value>(line).ok());
        let header_user = header
            .as_ref()
            .and_then(|value| value.get("user_name"))
            .and_then(Value::as_str)
            .unwrap_or("User");
        let header_char = header
            .as_ref()
            .and_then(|value| value.get("character_name"))
            .and_then(Value::as_str)
            .unwrap_or(character);
        let mut count = 0usize;
        let mut last_message = String::new();
        for line in lines.iter().skip(1) {
            let Ok(value) = serde_json::from_str::<Value>(line) else {
                continue;
            };
            if crate::model::is_message_block_entry(&value) {
                continue;
            }
            count += 1;
            if let Some(text) = value.get("mes").and_then(Value::as_str) {
                last_message = crate::macros::expand_names(text, header_user, header_char);
            }
        }
        rows.push((
            modified,
            json!({
                "file_name": file_name,
                "chat_items": count,
                "last_message": last_message,
                "last_message_date": modified,
                "chat_id": identity.id,
                "parent_id": identity.parent_id,
                "branch_index": identity.branch_index,
                "branch_label": identity.branch_label
            }),
        ));
    }
    rows.sort_by(|left, right| right.0.cmp(&left.0));
    Ok(rows.into_iter().map(|(_, value)| value).collect())
}

pub async fn character_chats_json(state: &AppState, character: &str) -> Result<String, String> {
    serde_json::to_string(&list_chats(state, character).await?).map_err(|error| error.to_string())
}

fn project_message_value(message: &mut Value, text_total: usize, text_index: &mut usize) {
    let entry_type = crate::model::message_entry_type_from_value(message).to_string();
    let is_block_entry = matches!(entry_type.as_str(), "tool_call" | "tool_result" | "reasoning");
    let visibility = crate::model::message_visibility_from_value(message);
    let prompt_visible = !is_block_entry && crate::model::is_message_prompt_visible(message);
    let display_visible =
        is_block_entry || crate::model::is_message_display_visible(message);
    if let Some(object) = message.as_object_mut() {
        object.insert("entry_type".to_string(), json!(entry_type));
        object.insert("visibility".to_string(), json!(visibility));
        object.insert("prompt_visible".to_string(), json!(prompt_visible));
        object.insert("display_visible".to_string(), json!(display_visible));
        let is_assistant = !is_block_entry
            && !object
                .get("is_user")
                .and_then(Value::as_bool)
                .unwrap_or(false)
            && !object
                .get("is_system")
                .and_then(Value::as_bool)
                .unwrap_or(false);
        if is_assistant {
            let mes = object
                .get("mes")
                .and_then(Value::as_str)
                .unwrap_or("")
                .to_string();
            let (clean, reasoning) = crate::model::split_reasoning(&mes);
            if let Some(reasoning) = reasoning {
                object.insert("mes".to_string(), json!(clean));
                let extra = object.entry("extra".to_string()).or_insert_with(|| json!({}));
                if !extra.is_object() {
                    *extra = json!({});
                }
                if let Some(extra_object) = extra.as_object_mut() {
                    extra_object.insert("reasoning".to_string(), json!(reasoning));
                }
            }
        }
    }
    let entry_type = message
        .get("entry_type")
        .and_then(Value::as_str)
        .unwrap_or("message");
    let is_block_entry = matches!(entry_type, "tool_call" | "tool_result" | "reasoning");
    let is_user = message
        .get("is_user")
        .and_then(Value::as_bool)
        .unwrap_or(false);
    let placement = if is_block_entry {
        0
    } else {
        crate::regex_scripts::placement_for_is_user(is_user)
    };
    let depth = if is_block_entry {
        0
    } else {
        let depth = crate::regex_scripts::depth_for_index(*text_index, text_total);
        *text_index += 1;
        depth
    };
    if let Some(object) = message.as_object_mut() {
        object.insert("display_placement".to_string(), json!(placement));
        object.insert("display_depth".to_string(), json!(depth));
    }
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
    let identity = chat_identity_from_header(&header);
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
    let text_total = messages
        .iter()
        .filter(|message| !crate::model::is_message_block_entry(message))
        .count();
    let mut text_index = 0usize;
    for message in messages.iter_mut() {
        project_message_value(message, text_total, &mut text_index);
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
    let prompt_meta = crate::chat_meta::prompt_meta_from_header(&header);
    let checkpoint_count = header
        .get("chat_metadata")
        .and_then(|metadata| metadata.get("tavern_nsh"))
        .and_then(|namespace| namespace.get("checkpoints"))
        .and_then(Value::as_array)
        .map(Vec::len)
        .unwrap_or(0);
    let mut value = json!({
        "character_name": character_name,
        "user_name": user_name,
        "file_name": file_name,
        "chat_id": identity.id,
        "parent_id": identity.parent_id,
        "branch_index": identity.branch_index,
        "branch_label": identity.branch_label,
        "summary": prompt_meta.summary,
        "summary_updated_at": prompt_meta.summary_updated_at,
        "variables": prompt_meta.variables,
        "checkpoint_count": checkpoint_count,
        "messages": messages
    });
    if let Some(create_date) = header.get("create_date") {
        value["create_date"] = create_date.clone();
    }
    if let Some(group) = header
        .get("chat_metadata")
        .and_then(|metadata| metadata.get("tavern_nsh_group"))
        .filter(|value| value.is_object())
    {
        if let Some(group_id) = group.get("group_id").and_then(Value::as_str) {
            value["group_id"] = json!(group_id);
        }
        if let Some(group_name) = group
            .get("group_name")
            .or_else(|| group.get("name"))
            .and_then(Value::as_str)
        {
            value["group_name"] = json!(group_name);
        }
        if let Some(speaker) = group.get("active_speaker").and_then(Value::as_str) {
            value["group_speaker"] = json!(speaker);
        }
        value["group"] = group.clone();
    }
    let continuation_target =
        crate::model::continue_target_index(&messages_from_chat_value(&value));
    value["continuation_target_index"] = json!(continuation_target);
    Ok(value)
}

pub async fn read_chat(state: &AppState, character: &str, file: &str) -> Result<String, String> {
    serde_json::to_string(&read_chat_value(state, character, file).await?)
        .map_err(|error| error.to_string())
}

fn stable_chat_session_hash(character: &str, file: &str) -> u64 {
    let mut hash = 0xcbf29ce484222325u64;
    for byte in character
        .as_bytes()
        .iter()
        .chain(b"\0")
        .chain(file.as_bytes())
    {
        hash ^= u64::from(*byte);
        hash = hash.wrapping_mul(0x100000001b3);
    }
    hash
}

/// Stable cache/session identity for one chat branch. New chats persist this in
/// `chat_metadata.tavern_nsh.id`; legacy/imported files fall back to their hash
/// or a deterministic character+file id so every conversation keeps its own cache.
pub async fn chat_session_id(
    state: &AppState,
    character: &str,
    file: &str,
) -> Result<String, String> {
    let path = chat_file_path(&state.root, character, file)?;
    let lines = read_chat_lines(&path).await?;
    if let Some(first) = lines.first()
        && let Ok(header) = serde_json::from_str::<Value>(first)
    {
        let identity = chat_identity_from_header(&header);
        if let Some(id) = identity.id.filter(|id| !id.trim().is_empty()) {
            return Ok(id);
        }
        if let Some(hash) = header
            .get("chat_metadata")
            .and_then(|metadata| metadata.get("chat_id_hash"))
            .and_then(Value::as_u64)
        {
            return Ok(fresh_chat_id(hash));
        }
    }
    Ok(fresh_chat_id(stable_chat_session_hash(character, file)))
}

pub(crate) async fn unique_chat_name(state: &AppState, character: &str, base: &str) -> Result<String, String> {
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
    let millis = now_millis();
    let file = unique_chat_name(
        state,
        &character_name,
        &format!("{character_name} - {}", timestamp_name(millis)),
    )
    .await?;
    let path = chat_file_path(&state.root, &character_name, &file)?;
    let user_name = if user.trim().is_empty() {
        "User"
    } else {
        user.trim()
    };
    let mut header = json!({
        "character_name": character_name,
        "user_name": user_name,
        "create_date": format!("{millis}"),
        "chat_metadata": {
            "chat_id_hash": fresh_chat_hash()
        }
    });
    let identity = ChatIdentity::root(
        fresh_chat_id(fresh_chat_hash()),
        format!("{millis}"),
    );
    set_chat_identity_in_header(&mut header, &identity)?;
    let mut records = vec![serde_json::to_string(&header).map_err(|error| error.to_string())?];
    if !first_message.is_empty() {
        let mut raw_greetings: Vec<&str> = Vec::new();
        for greeting in std::iter::once(character_dto.first_mes.as_str())
            .chain(character_dto.alternate_greetings.iter().map(String::as_str))
        {
            if greeting.trim().is_empty() || raw_greetings.contains(&greeting) {
                continue;
            }
            raw_greetings.push(greeting);
        }
        let mut ordered: Vec<&str> = Vec::new();
        if let Some(position) = raw_greetings
            .iter()
            .position(|greeting| *greeting == first_message)
        {
            ordered.push(raw_greetings[position]);
            for (index, greeting) in raw_greetings.iter().enumerate() {
                if index != position {
                    ordered.push(greeting);
                }
            }
        } else {
            ordered.push(first_message);
        }
        let expanded: Vec<String> = ordered
            .into_iter()
            .map(|greeting| {
                crate::macros::expand_names(greeting, user_name, &character_dto.name)
            })
            .collect();
        let extra = if expanded.len() > 1 {
            json!({
                "swipes": expanded.clone(),
                "swipe_id": 0,
                "swipe_info": expanded.iter().map(|_| json!({})).collect::<Vec<_>>()
            })
        } else {
            json!({})
        };
        let message = json!({
            "name": character_dto.name,
            "is_user": false,
            "is_system": false,
            "send_date": "",
            "mes": expanded.first().cloned().unwrap_or_default(),
            "extra": extra
        });
        records.push(serde_json::to_string(&message).map_err(|error| error.to_string())?);
    }
    write_chat_lines(&path, &records).await?;
    read_chat(state, &character_name, &file).await
}

pub(crate) fn set_generation_action(message: &mut Value, action: Option<&str>) {
    let Some(action) = action.map(str::trim).filter(|value| !value.is_empty()) else {
        return;
    };
    let Some(object) = message.as_object_mut() else {
        return;
    };
    let extra = object.entry("extra").or_insert_with(|| json!({}));
    if !extra.is_object() {
        *extra = json!({});
    }
    extra
        .as_object_mut()
        .expect("extra object")
        .insert("generation_action".to_string(), json!(action));
}

pub async fn add_role_message(
    state: &AppState,
    character: &str,
    file: &str,
    name: &str,
    is_user: bool,
    is_system: bool,
    content: &str,
) -> Result<Value, String> {
    let path = chat_file_path(&state.root, character, file)?;
    let mut lines = read_chat_lines(&path).await?;
    if lines.is_empty() {
        return Err("聊天文件为空".to_string());
    }
    let content = content.trim();
    if content.is_empty() {
        return Err("消息不能为空".to_string());
    }
    let message = json!({
        "name": name.trim(),
        "is_user": is_user,
        "is_system": is_system,
        "send_date": "",
        "mes": content,
        "extra": {}
    });
    lines.push(serde_json::to_string(&message).map_err(|error| error.to_string())?);
    write_chat_lines(&path, &lines).await?;
    read_chat_value(state, character, file).await
}

async fn add_message_record(
    state: &AppState,
    character: &str,
    file: &str,
    is_user: bool,
    content: &str,
    generation_action: Option<&str>,
    attachments: Option<&Value>,
) -> Result<Value, String> {
    add_message_with_speaker_inner(
        state,
        character,
        file,
        is_user,
        content,
        generation_action,
        None,
        attachments,
    )
    .await
}

pub async fn add_message_with_speaker(
    state: &AppState,
    character: &str,
    file: &str,
    is_user: bool,
    content: &str,
    generation_action: Option<&str>,
    speaker: Option<(&str, &str)>,
) -> Result<Value, String> {
    add_message_with_speaker_inner(
        state,
        character,
        file,
        is_user,
        content,
        generation_action,
        speaker,
        None,
    )
    .await
}

async fn add_message_with_speaker_inner(
    state: &AppState,
    character: &str,
    file: &str,
    is_user: bool,
    content: &str,
    generation_action: Option<&str>,
    speaker: Option<(&str, &str)>,
    attachments: Option<&Value>,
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
    } else if let Some((_, speaker_name)) = speaker {
        speaker_name.to_string()
    } else {
        state
            .get_character(character)
            .await
            .map(|character| character.name)
            .unwrap_or_else(|_| character.to_string())
    };
    let mut message = json!({
        "name": character_name,
        "is_user": is_user,
        "is_system": false,
        "send_date": "",
        "mes": content,
        "extra": {}
    });
    if let Some((speaker_id, speaker_name)) = speaker
        && !is_user
    {
        if let Some(object) = message.as_object_mut() {
            object.insert(
                "original_avatar".to_string(),
                json!(crate::groups::st_avatar_name(speaker_id)),
            );
        }
        if let Some(extra) = message.get_mut("extra").and_then(Value::as_object_mut) {
            extra.insert("tavern_nsh_speaker".to_string(), json!(speaker_id));
            extra.insert("tavern_nsh_speaker_name".to_string(), json!(speaker_name));
        }
    }
    set_generation_action(&mut message, generation_action);
    if let Some(attachments) = attachments {
        let normalized = crate::chat_ops::normalize_message_attachments(attachments)?;
        if normalized
            .as_array()
            .is_some_and(|items| !items.is_empty())
        {
            message["extra"]["attachments"] = normalized;
        }
    }
    let mut lines = lines;
    lines.push(serde_json::to_string(&message).map_err(|error| error.to_string())?);
    write_chat_lines(&path, &lines).await?;
    read_chat_value(state, character, file).await
}

pub async fn add_message(
    state: &AppState,
    character: &str,
    file: &str,
    is_user: bool,
    content: &str,
    generation_action: Option<&str>,
) -> Result<Value, String> {
    add_message_record(
        state,
        character,
        file,
        is_user,
        content,
        generation_action,
        None,
    )
    .await
}

pub async fn add_message_with_attachments(
    state: &AppState,
    character: &str,
    file: &str,
    is_user: bool,
    content: &str,
    generation_action: Option<&str>,
    attachments: &Value,
) -> Result<Value, String> {
    add_message_record(
        state,
        character,
        file,
        is_user,
        content,
        generation_action,
        Some(attachments),
    )
    .await
}


#[allow(dead_code)]
pub async fn append_transcript_entries(
    state: &AppState,
    character: &str,
    file: &str,
    entries: &[Value],
) -> Result<Value, String> {
    let path = chat_file_path(&state.root, character, file)?;
    let mut lines = read_chat_lines(&path).await?;
    if lines.is_empty() {
        return Err("聊天文件为空".to_string());
    }
    for entry in entries {
        if !entry.is_object() {
            return Err("消息格式无效".to_string());
        }
        lines.push(serde_json::to_string(entry).map_err(|error| error.to_string())?);
    }
    write_chat_lines(&path, &lines).await?;
    read_chat_value(state, character, file).await
}

pub async fn append_transcript_entries_projected(
    state: &AppState,
    character: &str,
    file: &str,
    entries: &[Value],
) -> Result<Vec<Value>, String> {
    let path = chat_file_path(&state.root, character, file)?;
    let mut lines = read_chat_lines(&path).await?;
    if lines.is_empty() {
        return Err("聊天文件为空".to_string());
    }
    let mut existing_text_count = 0usize;
    for line in lines.iter().skip(1) {
        if line.trim().is_empty() {
            continue;
        }
        if let Ok(value) = serde_json::from_str::<Value>(line) {
            if !crate::model::is_message_block_entry(&value) {
                existing_text_count += 1;
            }
        }
    }
    let mut new_values = Vec::with_capacity(entries.len());
    for entry in entries {
        if !entry.is_object() {
            return Err("消息格式无效".to_string());
        }
        new_values.push(entry.clone());
        lines.push(serde_json::to_string(entry).map_err(|error| error.to_string())?);
    }
    write_chat_lines(&path, &lines).await?;
    let new_text_count = new_values
        .iter()
        .filter(|value| !crate::model::is_message_block_entry(value))
        .count();
    let text_total = existing_text_count + new_text_count;
    let mut text_index = existing_text_count;
    for message in new_values.iter_mut() {
        project_message_value(message, text_total, &mut text_index);
    }
    Ok(new_values)
}

async fn chat_tree_links(state: &AppState, character: &str) -> Result<Vec<ChatTreeLink>, String> {
    let dir = chat_dir(state, character)?;
    let mut entries = match tokio::fs::read_dir(&dir).await {
        Ok(entries) => entries,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(Vec::new()),
        Err(error) => return Err(error.to_string()),
    };
    let mut links = Vec::new();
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
        let Ok(lines) = read_chat_lines(&path).await else {
            continue;
        };
        let Some(header) = lines.first().and_then(|line| serde_json::from_str::<Value>(line).ok())
        else {
            continue;
        };
        let identity = chat_identity_from_header(&header);
        links.push(ChatTreeLink {
            file_name: entry.file_name().to_string_lossy().to_string(),
            id: identity.id,
            parent_id: identity.parent_id,
        });
    }
    Ok(links)
}

pub async fn delete_chat(state: &AppState, character: &str, file: &str) -> Result<(), String> {
    let path = chat_file_path(&state.root, character, file)?;
    tokio::fs::remove_file(path)
        .await
        .map_err(|error| error.to_string())
}

/// Deletes a branch node, either promoting children one level or removing the
/// whole subtree. The target file itself is always removed.
pub async fn delete_chat_with_mode(
    state: &AppState,
    character: &str,
    file: &str,
    mode: &str,
) -> Result<(), String> {
    let target_path = chat_file_path(&state.root, character, file)?;
    if !target_path.exists() {
        return Err("聊天不存在".to_string());
    }
    let links = chat_tree_links(state, character).await?;
    match mode {
        "promote" => {
            for (child_file, new_parent) in promote_child_parents(file, &links) {
                let child_path = chat_file_path(&state.root, character, &child_file)?;
                let mut lines = read_chat_lines(&child_path).await?;
                let mut identity = chat_identity_from_lines(&lines);
                identity.parent_id = new_parent;
                set_chat_identity_in_lines(&mut lines, &identity)?;
                write_chat_lines(&child_path, &lines).await?;
            }
        }
        "tree" => {
            for descendant in chat_descendant_files(file, &links) {
                if descendant == file {
                    continue;
                }
                let child_path = chat_file_path(&state.root, character, &descendant)?;
                let _ = tokio::fs::remove_file(child_path).await;
            }
        }
        _ => return Err("删除模式无效".to_string()),
    }
    tokio::fs::remove_file(target_path)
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
    let mut lines = prepare_chat_lines(&content, character, fresh_chat_hash())?;
    let identity = ChatIdentity::root(
        fresh_chat_id(fresh_chat_hash()),
        format!("{}", now_millis()),
    );
    set_chat_identity_in_lines(&mut lines, &identity)?;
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
    if state.get_character(character).await.is_err() && !crate::groups::group_exists(state, character) {
        return Err("找不到角色".to_string());
    }
    let source_path = chat_file_path(&state.root, character, file)?;
    let content = tokio::fs::read_to_string(&source_path)
        .await
        .map_err(|error| error.to_string())?;
    let source_lines = read_chat_lines(&source_path).await?;
    let mut parent_identity = chat_identity_from_lines(&source_lines);
    if parent_identity.id.is_none() {
        parent_identity.id = Some(fresh_chat_id(fresh_chat_hash()));
        if parent_identity.created_at.is_none() {
            parent_identity.created_at = Some(now_millis().to_string());
        }
        let mut updated = source_lines.clone();
        set_chat_identity_in_lines(&mut updated, &parent_identity)?;
        write_chat_lines(&source_path, &updated).await?;
    }
    let mut lines = branch_chat_lines(&content, character, index as usize, fresh_chat_hash())?;
    let target_name = new_name.trim();
    let child_identity = ChatIdentity::branch(
        fresh_chat_id(fresh_chat_hash()),
        parent_identity.id.unwrap_or_default(),
        index as u64,
        if target_name.is_empty() {
            None
        } else {
            Some(target_name.to_string())
        },
        now_millis().to_string(),
    );
    set_chat_identity_in_lines(&mut lines, &child_identity)?;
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
    if state.get_character(character).await.is_err() && !crate::groups::group_exists(state, character) {
        return Err("找不到角色".to_string());
    }
    let mut lines = prepare_chat_lines(content, character, fresh_chat_hash())?;
    let identity = ChatIdentity::root(
        fresh_chat_id(fresh_chat_hash()),
        format!("{}", now_millis()),
    );
    set_chat_identity_in_lines(&mut lines, &identity)?;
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

#[cfg(test)]
mod tests {
    use super::*;
    use crate::storage::AppState;
    use std::sync::atomic::{AtomicU64, Ordering};

    static TEST_SEQ: AtomicU64 = AtomicU64::new(1);

    fn temp_root() -> std::path::PathBuf {
        let seq = TEST_SEQ.fetch_add(1, Ordering::Relaxed);
        std::env::temp_dir().join(format!(
            "tavern-nsh-chat-store-{}-{seq}",
            std::process::id()
        ))
    }

    #[tokio::test]
    async fn read_chat_projects_visibility_and_continue_target() {
        let root = temp_root();
        let state = AppState::new(root.clone());
        state.initialize().await.expect("initialize");
        let character = "default_Seraphina";
        let created = create_chat(&state, character, "User", "可见开场")
            .await
            .expect("create");
        let created_json: Value = serde_json::from_str(&created).expect("chat json");
        let file = created_json["file_name"]
            .as_str()
            .expect("file name")
            .to_string();
        let path = chat_file_path(&state.root, character, &file).expect("path");
        let mut lines = read_chat_lines(&path).await.expect("lines");
        for visibility in ["prompt_only", "hidden"] {
            lines.push(
                serde_json::to_string(&json!({
                    "name": "Seraphina",
                    "is_user": false,
                    "mes": visibility,
                    "extra": { "visibility": visibility }
                }))
                .expect("line"),
            );
        }
        write_chat_lines(&path, &lines).await.expect("write");

        let chat = read_chat_value(&state, character, &file)
            .await
            .expect("read chat");
        assert_eq!(chat["messages"][0]["visibility"], "visible");
        assert_eq!(chat["messages"][0]["prompt_visible"], true);
        assert_eq!(chat["messages"][0]["display_visible"], true);
        assert_eq!(chat["messages"][1]["visibility"], "prompt_only");
        assert_eq!(chat["messages"][1]["display_visible"], false);
        assert_eq!(chat["messages"][2]["visibility"], "hidden");
        assert_eq!(chat["messages"][2]["prompt_visible"], false);
        assert_eq!(chat["messages"][0]["display_placement"], 2);
        assert_eq!(chat["messages"][0]["display_depth"], 2);
        assert_eq!(chat["messages"][1]["display_placement"], 2);
        assert_eq!(chat["messages"][1]["display_depth"], 1);
        assert_eq!(chat["messages"][2]["display_depth"], 0);
        assert_eq!(chat["continuation_target_index"], 1);
        let _ = tokio::fs::remove_dir_all(root).await;
    }

    #[tokio::test]
    async fn transcript_entries_project_tool_steps_without_prompt_history() {
        let root = temp_root();
        let state = AppState::new(root.clone());
        state.initialize().await.expect("initialize");
        let character = "default_Seraphina";
        let created = create_chat(&state, character, "User", "开场")
            .await
            .expect("create");
        let created_json: Value = serde_json::from_str(&created).expect("chat json");
        let file = created_json["file_name"]
            .as_str()
            .expect("file name")
            .to_string();
        let entries = vec![
            json!({
                "entry_type": "reasoning",
                "name": "酒馆助手",
                "is_user": false,
                "is_system": false,
                "send_date": "",
                "mes": "先检查状态",
                "extra": {}
            }),
            json!({
                "name": "酒馆助手",
                "is_user": false,
                "is_system": false,
                "send_date": "",
                "mes": "好，我会调工具",
                "extra": {}
            }),
            json!({
                "entry_type": "tool_call",
                "tool_call_id": "call_1",
                "tool_name": "read",
                "arguments": "{\"path\":\"/status.json\"}",
                "name": "",
                "is_user": false,
                "is_system": false,
                "send_date": "",
                "mes": "",
                "extra": {}
            }),
            json!({
                "entry_type": "tool_result",
                "tool_call_id": "call_1",
                "tool_name": "read",
                "content": "{\"ok\":true}",
                "ok": true,
                "name": "",
                "is_user": false,
                "is_system": false,
                "send_date": "",
                "mes": "",
                "extra": {}
            }),
            json!({
                "name": "酒馆助手",
                "is_user": false,
                "is_system": false,
                "send_date": "",
                "mes": "工具结果读完了",
                "extra": {}
            }),
        ];
        let chat = append_transcript_entries(&state, character, &file, &entries)
            .await
            .expect("append entries");
        let messages = chat["messages"].as_array().expect("messages");
        assert_eq!(messages.len(), 6);
        assert_eq!(messages[1]["entry_type"], "reasoning");
        assert_eq!(messages[1]["prompt_visible"], false);
        assert_eq!(messages[1]["display_visible"], true);
        assert_eq!(messages[2]["entry_type"], "message");
        assert_eq!(messages[3]["entry_type"], "tool_call");
        assert_eq!(messages[3]["prompt_visible"], false);
        assert_eq!(messages[4]["entry_type"], "tool_result");
        assert_eq!(messages[4]["prompt_visible"], false);
        assert_eq!(messages[5]["entry_type"], "message");
        assert_eq!(messages[5]["display_depth"], 0);
        let dto = messages_from_chat_value(&chat);
        assert!(dto[1].is_block_entry());
        assert!(!dto[1].is_prompt_visible());
        assert!(dto[3].is_tool_entry());
        assert!(!dto[3].is_prompt_visible());
        assert_eq!(crate::model::last_prompt_visible_index(&dto), Some(5));
        assert_eq!(crate::model::continue_target_index(&dto), Some(5));
        let listed = list_chats(&state, character).await.expect("list");
        assert_eq!(listed[0]["chat_items"], 3);
        assert_eq!(listed[0]["last_message"], "工具结果读完了");
        let _ = tokio::fs::remove_dir_all(root).await;
    }

    #[tokio::test]
    async fn branch_metadata_rename_and_delete_modes_work() {
        let root = temp_root();
        let state = AppState::new(root.clone());
        state.initialize().await.expect("initialize");
        let character = "default_Seraphina";

        let created = create_chat(&state, character, "User", "开场")
            .await
            .expect("create");
        let created_json: Value = serde_json::from_str(&created).expect("chat json");
        let root_file = created_json["file_name"]
            .as_str()
            .expect("file name")
            .to_string();
        let root_id = created_json["chat_id"]
            .as_str()
            .expect("stable chat id")
            .to_string();

        let branch_file = branch_chat(&state, character, &root_file, 0, "")
            .await
            .expect("branch");
        let branch_json = read_chat_value(&state, character, &branch_file)
            .await
            .expect("branch chat");
        let branch_id = branch_json["chat_id"].as_str().expect("branch id").to_string();
        assert_eq!(branch_json["parent_id"], root_id);
        assert_eq!(branch_json["branch_index"], 0);

        let nested_file = branch_chat(&state, character, &branch_file, 0, "")
            .await
            .expect("nested branch");
        let nested_json = read_chat_value(&state, character, &nested_file)
            .await
            .expect("nested chat");
        assert_eq!(nested_json["parent_id"], branch_id);

        // Renaming the file must not break the stable id/parent relationship.
        let renamed = rename_chat(&state, character, &root_file, "主对话")
            .await
            .expect("rename");
        let rows = list_chats(&state, character).await.expect("list");
        let renamed_row = rows
            .iter()
            .find(|row| row["file_name"] == renamed)
            .expect("renamed row");
        assert_eq!(renamed_row["chat_id"], root_id);
        let branch_after_rename = read_chat_value(&state, character, &branch_file)
            .await
            .expect("branch after rename");
        assert_eq!(branch_after_rename["parent_id"], root_id);

        // Promote delete: children move one level up, nested branch stays linked.
        delete_chat_with_mode(&state, character, &renamed, "promote")
            .await
            .expect("promote delete");
        let promoted = read_chat_value(&state, character, &branch_file)
            .await
            .expect("promoted branch");
        assert!(promoted["parent_id"].is_null());
        let nested_after_promote = read_chat_value(&state, character, &nested_file)
            .await
            .expect("nested after promote");
        assert_eq!(nested_after_promote["parent_id"], branch_id);

        // Tree delete removes the whole subtree.
        delete_chat_with_mode(&state, character, &branch_file, "tree")
            .await
            .expect("tree delete");
        assert!(
            read_chat_value(&state, character, &nested_file)
                .await
                .is_err()
        );
        assert!(list_chats(&state, character).await.expect("list").is_empty());
        let _ = tokio::fs::remove_dir_all(root).await;
    }
}
