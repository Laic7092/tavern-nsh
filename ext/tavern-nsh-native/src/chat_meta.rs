use std::collections::BTreeMap;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};

use serde_json::{Map, Value, json};

use crate::chat_ops::chat_file_path;
use crate::chat_store::{
    read_chat, read_chat_lines, read_chat_value, write_chat_lines,
};
use crate::storage::AppState;

static CHECKPOINT_SEQ: AtomicU64 = AtomicU64::new(1);

fn now_millis() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_millis() as u64)
        .unwrap_or(0)
}

fn namespace_ref(header: &Value) -> Option<&Map<String, Value>> {
    header
        .get("chat_metadata")
        .and_then(|metadata| metadata.get("tavern_nsh"))
        .and_then(Value::as_object)
}

fn metadata_object_mut(header: &mut Value) -> Result<&mut Map<String, Value>, String> {
    let object = header
        .as_object_mut()
        .ok_or_else(|| "聊天文件格式无效".to_string())?;
    let metadata = object
        .entry("chat_metadata".to_string())
        .or_insert_with(|| json!({}));
    if !metadata.is_object() {
        *metadata = json!({});
    }
    metadata
        .as_object_mut()
        .ok_or_else(|| "聊天元数据格式无效".to_string())
}

fn namespace_mut(header: &mut Value) -> Result<&mut Map<String, Value>, String> {
    let metadata = metadata_object_mut(header)?;
    let namespace = metadata
        .entry("tavern_nsh".to_string())
        .or_insert_with(|| json!({}));
    if !namespace.is_object() {
        *namespace = json!({});
    }
    namespace
        .as_object_mut()
        .ok_or_else(|| "聊天扩展元数据格式无效".to_string())
}

#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub(crate) struct ChatPromptMeta {
    pub summary: String,
    pub summary_updated_at: String,
    pub variables: BTreeMap<String, String>,
}

pub(crate) fn prompt_meta_from_header(header: &Value) -> ChatPromptMeta {
    let Some(namespace) = namespace_ref(header) else {
        return ChatPromptMeta::default();
    };
    let summary_object = namespace.get("summary");
    let summary = summary_object
        .and_then(|value| value.get("text"))
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_string();
    let summary_updated_at = summary_object
        .and_then(|value| value.get("updated_at"))
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_string();
    let variables = namespace
        .get("variables")
        .and_then(Value::as_object)
        .map(|object| {
            object
                .iter()
                .filter_map(|(key, value)| {
                    value
                        .as_str()
                        .map(|text| (key.clone(), text.to_string()))
                })
                .collect()
        })
        .unwrap_or_default();
    ChatPromptMeta {
        summary,
        summary_updated_at,
        variables,
    }
}

pub(crate) fn prompt_meta_from_lines(lines: &[String]) -> ChatPromptMeta {
    lines
        .first()
        .and_then(|line| serde_json::from_str::<Value>(line).ok())
        .map(|header| prompt_meta_from_header(&header))
        .unwrap_or_default()
}

pub(crate) async fn read_prompt_meta(
    state: &AppState,
    character: &str,
    file: &str,
) -> ChatPromptMeta {
    let Ok(path) = chat_file_path(&state.root, character, file) else {
        return ChatPromptMeta::default();
    };
    let Ok(lines) = read_chat_lines(&path).await else {
        return ChatPromptMeta::default();
    };
    prompt_meta_from_lines(&lines)
}

fn set_summary_in_header(header: &mut Value, text: &str) -> Result<(), String> {
    let namespace = namespace_mut(header)?;
    let trimmed = text.trim();
    if trimmed.is_empty() {
        namespace.remove("summary");
    } else {
        namespace.insert(
            "summary".to_string(),
            json!({
                "text": text.trim(),
                "updated_at": now_millis().to_string()
            }),
        );
    }
    Ok(())
}

fn set_variable_in_header(header: &mut Value, name: &str, value: &str) -> Result<(), String> {
    let name = name.trim();
    if name.is_empty() {
        return Err("变量名不能为空".to_string());
    }
    if name.len() > 128 || value.len() > 16384 {
        return Err("变量名或值过长".to_string());
    }
    let namespace = namespace_mut(header)?;
    let variables = namespace
        .entry("variables".to_string())
        .or_insert_with(|| json!({}));
    if !variables.is_object() {
        *variables = json!({});
    }
    variables
        .as_object_mut()
        .expect("variables object")
        .insert(name.to_string(), json!(value));
    Ok(())
}

fn clear_variables_in_header(header: &mut Value) -> Result<(), String> {
    let namespace = namespace_mut(header)?;
    namespace.remove("variables");
    Ok(())
}

fn replace_variables_in_header(
    header: &mut Value,
    variables: &BTreeMap<String, String>,
) -> Result<(), String> {
    let namespace = namespace_mut(header)?;
    if variables.is_empty() {
        namespace.remove("variables");
    } else {
        let value = variables
            .iter()
            .map(|(key, value)| (key.clone(), Value::String(value.clone())))
            .collect::<Map<String, Value>>();
        namespace.insert("variables".to_string(), Value::Object(value));
    }
    Ok(())
}

fn message_text_preview(line: &str) -> String {
    let Ok(value) = serde_json::from_str::<Value>(line) else {
        return String::new();
    };
    let text = value
        .get("mes")
        .and_then(Value::as_str)
        .unwrap_or("")
        .trim();
    let mut preview: String = text.chars().take(60).collect();
    if text.chars().count() > 60 {
        preview.push('…');
    }
    preview
}

fn checkpoint_views(checkpoints: &[Value]) -> Vec<Value> {
    checkpoints
        .iter()
        .filter_map(|checkpoint| {
            let object = checkpoint.as_object()?;
            let id = object.get("id").and_then(Value::as_str)?;
            Some(json!({
                "id": id,
                "name": object.get("name").and_then(Value::as_str).unwrap_or(""),
                "created_at": object.get("created_at").and_then(Value::as_str).unwrap_or(""),
                "message_count": object.get("message_count").and_then(Value::as_u64).unwrap_or(0),
                "message_index": object.get("message_index").and_then(Value::as_i64).unwrap_or(-1),
                "preview": object.get("preview").and_then(Value::as_str).unwrap_or("")
            }))
        })
        .collect()
}

fn checkpoints_from_header(header: &Value) -> Vec<Value> {
    namespace_ref(header)
        .and_then(|namespace| namespace.get("checkpoints"))
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default()
}

fn set_checkpoints_in_header(header: &mut Value, checkpoints: &[Value]) -> Result<(), String> {
    let namespace = namespace_mut(header)?;
    if checkpoints.is_empty() {
        namespace.remove("checkpoints");
    } else {
        namespace.insert("checkpoints".to_string(), Value::Array(checkpoints.to_vec()));
    }
    Ok(())
}

/// Snapshots the chat metadata without recursively copying checkpoint payloads.
fn snapshot_metadata(header: &Value) -> Value {
    let mut metadata = header
        .get("chat_metadata")
        .cloned()
        .unwrap_or_else(|| json!({}));
    if let Some(namespace) = metadata
        .get_mut("tavern_nsh")
        .and_then(Value::as_object_mut)
    {
        namespace.remove("checkpoints");
    }
    metadata
}

/// Restores snapshot metadata while preserving the active chat identity and
/// the current checkpoint history.
fn apply_snapshot_metadata(header: &mut Value, snapshot: &Value) -> Result<(), String> {
    let current_metadata = header
        .get("chat_metadata")
        .cloned()
        .unwrap_or_else(|| json!({}));
    let current_namespace = current_metadata
        .get("tavern_nsh")
        .and_then(Value::as_object)
        .cloned()
        .unwrap_or_default();
    let mut merged = snapshot.as_object().cloned().unwrap_or_default();
    let mut snapshot_namespace = merged
        .get("tavern_nsh")
        .and_then(Value::as_object)
        .cloned()
        .unwrap_or_default();
    for key in ["id", "parent_id", "branch_index", "branch_label", "created_at"] {
        match current_namespace.get(key) {
            Some(value) => {
                snapshot_namespace.insert(key.to_string(), value.clone());
            }
            None => {
                snapshot_namespace.remove(key);
            }
        }
    }
    match current_namespace.get("checkpoints") {
        Some(value) => {
            snapshot_namespace.insert("checkpoints".to_string(), value.clone());
        }
        None => {
            snapshot_namespace.remove("checkpoints");
        }
    }
    if snapshot_namespace.is_empty() {
        merged.remove("tavern_nsh");
    } else {
        merged.insert(
            "tavern_nsh".to_string(),
            Value::Object(snapshot_namespace),
        );
    }
    let object = header
        .as_object_mut()
        .ok_or_else(|| "聊天文件格式无效".to_string())?;
    object.insert("chat_metadata".to_string(), Value::Object(merged));
    Ok(())
}

fn build_checkpoint(
    header: &Value,
    message_lines: &[String],
    include_count: usize,
    name: &str,
    existing_count: usize,
) -> Value {
    let include_count = include_count.min(message_lines.len());
    let snapshot_lines: Vec<Value> = message_lines[..include_count]
        .iter()
        .map(|line| json!(line))
        .collect();
    let id = format!(
        "cp-{}-{}",
        now_millis(),
        CHECKPOINT_SEQ.fetch_add(1, Ordering::Relaxed)
    );
    let trimmed_name = name.trim();
    let label = if trimmed_name.is_empty() {
        format!("检查点 {}", existing_count + 1)
    } else {
        trimmed_name.to_string()
    };
    let preview = message_lines
        .get(include_count.saturating_sub(1))
        .map(|line| message_text_preview(line))
        .unwrap_or_default();
    let last_index = if include_count == 0 {
        -1
    } else {
        include_count as i64 - 1
    };
    json!({
        "id": id,
        "name": label,
        "created_at": now_millis().to_string(),
        "message_index": last_index,
        "message_count": include_count,
        "preview": preview,
        "lines": snapshot_lines,
        "metadata": snapshot_metadata(header)
    })
}

fn list_from_header(header: &Value) -> String {
    let views = checkpoint_views(&checkpoints_from_header(header));
    serde_json::to_string(&views).unwrap_or_else(|_| "[]".to_string())
}

pub async fn list_checkpoints(
    state: &AppState,
    character: &str,
    file: &str,
) -> Result<String, String> {
    let path = chat_file_path(&state.root, character, file)?;
    let lines = read_chat_lines(&path).await?;
    let header: Value = lines
        .first()
        .ok_or_else(|| "聊天文件为空".to_string())
        .and_then(|line| {
            serde_json::from_str(line).map_err(|error| format!("聊天文件格式无效：{error}"))
        })?;
    Ok(list_from_header(&header))
}

pub async fn save_checkpoint(
    state: &AppState,
    character: &str,
    file: &str,
    name: &str,
    position: i64,
) -> Result<String, String> {
    let path = chat_file_path(&state.root, character, file)?;
    let mut lines = read_chat_lines(&path).await?;
    if lines.is_empty() {
        return Err("聊天文件为空".to_string());
    }
    let mut header: Value =
        serde_json::from_str(&lines[0]).map_err(|error| format!("聊天文件格式无效：{error}"))?;
    let message_lines: Vec<String> = lines
        .iter()
        .skip(1)
        .filter(|line| !line.trim().is_empty())
        .cloned()
        .collect();
    if message_lines.is_empty() {
        return Err("没有可保存的消息".to_string());
    }
    let include_count = if position < 0 {
        message_lines.len()
    } else {
        ((position as usize) + 1).min(message_lines.len())
    };
    if include_count == 0 {
        return Err("检查点位置无效".to_string());
    }
    let mut checkpoints = checkpoints_from_header(&header);
    let checkpoint = build_checkpoint(
        &header,
        &message_lines,
        include_count,
        name,
        checkpoints.len(),
    );
    checkpoints.insert(0, checkpoint);
    set_checkpoints_in_header(&mut header, &checkpoints)?;
    lines[0] = serde_json::to_string(&header).map_err(|error| error.to_string())?;
    write_chat_lines(&path, &lines).await?;
    Ok(list_from_header(&header))
}

pub async fn restore_checkpoint(
    state: &AppState,
    character: &str,
    file: &str,
    checkpoint_id: &str,
) -> Result<String, String> {
    let path = chat_file_path(&state.root, character, file)?;
    let lines = read_chat_lines(&path).await?;
    if lines.is_empty() {
        return Err("聊天文件为空".to_string());
    }
    let mut header: Value =
        serde_json::from_str(&lines[0]).map_err(|error| format!("聊天文件格式无效：{error}"))?;
    let mut checkpoints = checkpoints_from_header(&header);
    let Some(index) = checkpoints.iter().position(|checkpoint| {
        checkpoint.get("id").and_then(Value::as_str) == Some(checkpoint_id)
    }) else {
        return Err("找不到检查点".to_string());
    };
    let checkpoint = checkpoints[index].clone();
    let snapshot_lines: Vec<String> = checkpoint
        .get("lines")
        .and_then(Value::as_array)
        .map(|items| {
            items
                .iter()
                .filter_map(Value::as_str)
                .map(str::to_string)
                .collect()
        })
        .unwrap_or_default();
    let current_messages: Vec<String> = lines
        .iter()
        .skip(1)
        .filter(|line| !line.trim().is_empty())
        .cloned()
        .collect();
    let backup = build_checkpoint(
        &header,
        &current_messages,
        current_messages.len(),
        "恢复前自动备份",
        checkpoints.len(),
    );
    checkpoints.insert(0, backup);
    // Apply the snapshot metadata first, then keep the updated checkpoint list.
    if let Some(metadata) = checkpoint.get("metadata") {
        apply_snapshot_metadata(&mut header, metadata)?;
    }
    set_checkpoints_in_header(&mut header, &checkpoints)?;
    let mut output_lines = Vec::with_capacity(snapshot_lines.len() + 1);
    output_lines.push(serde_json::to_string(&header).map_err(|error| error.to_string())?);
    output_lines.extend(snapshot_lines);
    write_chat_lines(&path, &output_lines).await?;
    read_chat(state, character, file).await
}

pub async fn delete_checkpoint(
    state: &AppState,
    character: &str,
    file: &str,
    checkpoint_id: &str,
) -> Result<String, String> {
    let path = chat_file_path(&state.root, character, file)?;
    let mut lines = read_chat_lines(&path).await?;
    if lines.is_empty() {
        return Err("聊天文件为空".to_string());
    }
    let mut header: Value =
        serde_json::from_str(&lines[0]).map_err(|error| format!("聊天文件格式无效：{error}"))?;
    let mut checkpoints = checkpoints_from_header(&header);
    let before = checkpoints.len();
    checkpoints.retain(|checkpoint| {
        checkpoint.get("id").and_then(Value::as_str) != Some(checkpoint_id)
    });
    if checkpoints.len() == before {
        return Err("找不到检查点".to_string());
    }
    set_checkpoints_in_header(&mut header, &checkpoints)?;
    lines[0] = serde_json::to_string(&header).map_err(|error| error.to_string())?;
    write_chat_lines(&path, &lines).await?;
    Ok(list_from_header(&header))
}

pub async fn save_summary(
    state: &AppState,
    character: &str,
    file: &str,
    text: &str,
) -> Result<String, String> {
    let path = chat_file_path(&state.root, character, file)?;
    let mut lines = read_chat_lines(&path).await?;
    if lines.is_empty() {
        return Err("聊天文件为空".to_string());
    }
    let mut header: Value =
        serde_json::from_str(&lines[0]).map_err(|error| format!("聊天文件格式无效：{error}"))?;
    set_summary_in_header(&mut header, text)?;
    lines[0] = serde_json::to_string(&header).map_err(|error| error.to_string())?;
    write_chat_lines(&path, &lines).await?;
    read_chat(state, character, file).await
}

pub async fn clear_summary(
    state: &AppState,
    character: &str,
    file: &str,
) -> Result<String, String> {
    save_summary(state, character, file, "").await
}

pub async fn get_summary(
    state: &AppState,
    character: &str,
    file: &str,
) -> Result<String, String> {
    let meta = read_prompt_meta(state, character, file).await;
    serde_json::to_string(&json!({
        "text": meta.summary,
        "updated_at": meta.summary_updated_at
    }))
    .map_err(|error| error.to_string())
}

pub async fn get_variables(
    state: &AppState,
    character: &str,
    file: &str,
) -> Result<String, String> {
    let meta = read_prompt_meta(state, character, file).await;
    serde_json::to_string(&meta.variables).map_err(|error| error.to_string())
}

pub async fn set_variable(
    state: &AppState,
    character: &str,
    file: &str,
    name: &str,
    value: &str,
) -> Result<String, String> {
    let path = chat_file_path(&state.root, character, file)?;
    let mut lines = read_chat_lines(&path).await?;
    if lines.is_empty() {
        return Err("聊天文件为空".to_string());
    }
    let mut header: Value =
        serde_json::from_str(&lines[0]).map_err(|error| format!("聊天文件格式无效：{error}"))?;
    set_variable_in_header(&mut header, name, value)?;
    lines[0] = serde_json::to_string(&header).map_err(|error| error.to_string())?;
    write_chat_lines(&path, &lines).await?;
    serde_json::to_string(&read_chat_value(state, character, file).await?)
        .map_err(|error| error.to_string())
}

pub async fn clear_variables(
    state: &AppState,
    character: &str,
    file: &str,
) -> Result<String, String> {
    let path = chat_file_path(&state.root, character, file)?;
    let mut lines = read_chat_lines(&path).await?;
    if lines.is_empty() {
        return Err("聊天文件为空".to_string());
    }
    let mut header: Value =
        serde_json::from_str(&lines[0]).map_err(|error| format!("聊天文件格式无效：{error}"))?;
    clear_variables_in_header(&mut header)?;
    lines[0] = serde_json::to_string(&header).map_err(|error| error.to_string())?;
    write_chat_lines(&path, &lines).await?;
    serde_json::to_string(&read_chat_value(state, character, file).await?)
        .map_err(|error| error.to_string())
}

pub async fn apply_variable_op(
    state: &AppState,
    character: &str,
    file: &str,
    op: &str,
    args_json: &str,
) -> Result<String, String> {
    let path = chat_file_path(&state.root, character, file)?;
    let mut lines = read_chat_lines(&path).await?;
    if lines.is_empty() {
        return Err("聊天文件为空".to_string());
    }
    let mut header: Value =
        serde_json::from_str(&lines[0]).map_err(|error| format!("聊天文件格式无效：{error}"))?;
    let meta = prompt_meta_from_header(&header);
    let variables_json = serde_json::to_string(&meta.variables).map_err(|error| error.to_string())?;
    let result_json = crate::slash::apply_variable_op(op, &variables_json, args_json)?;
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
                    .collect::<BTreeMap<String, String>>()
            })
            .unwrap_or_default();
        replace_variables_in_header(&mut header, &updated)?;
        lines[0] = serde_json::to_string(&header).map_err(|error| error.to_string())?;
        write_chat_lines(&path, &lines).await?;
    }
    let chat = read_chat_value(state, character, file).await?;
    serde_json::to_string(&json!({ "chat": chat, "result": result }))
        .map_err(|error| error.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn header_meta_roundtrips_summary_and_variables() {
        let mut header = json!({
            "character_name": "Seraphina",
            "user_name": "User",
            "chat_metadata": {
                "tavern_nsh": {
                    "id": "chat-1",
                    "parent_id": "chat-root",
                    "summary": { "text": "旧摘要", "updated_at": "10" },
                    "variables": { "hero": "阿明" },
                    "checkpoints": [{ "id": "cp-1", "name": "起点" }]
                }
            }
        });
        let meta = prompt_meta_from_header(&header);
        assert_eq!(meta.summary, "旧摘要");
        assert_eq!(meta.variables.get("hero").map(String::as_str), Some("阿明"));
        set_summary_in_header(&mut header, "新摘要").expect("summary");
        set_variable_in_header(&mut header, "mood", "紧张").expect("var");
        let meta = prompt_meta_from_header(&header);
        assert_eq!(meta.summary, "新摘要");
        assert_eq!(meta.variables.get("mood").map(String::as_str), Some("紧张"));
        // Existing namespace entries are preserved by unrelated updates.
        let checkpoints = checkpoints_from_header(&header);
        assert_eq!(checkpoints.len(), 1);
        set_summary_in_header(&mut header, "").expect("clear summary");
        assert!(prompt_meta_from_header(&header).summary.is_empty());
    }

    #[tokio::test]
    async fn checkpoint_save_restore_backup_and_delete() {
        let root = std::env::temp_dir().join(format!(
            "tavern-nsh-checkpoint-{}-{}",
            std::process::id(),
            CHECKPOINT_SEQ.fetch_add(1, Ordering::Relaxed)
        ));
        let state = AppState::new(root.clone());
        state.initialize().await.expect("init");
        let created = crate::chat_store::create_chat(&state, "default_Seraphina", "User", "开场")
            .await
            .expect("chat");
        let created_json: Value = serde_json::from_str(&created).expect("chat json");
        let file = created_json["file_name"]
            .as_str()
            .expect("file")
            .to_string();
        crate::chat_store::add_message(&state, "default_Seraphina", &file, true, "第二句", None)
            .await
            .expect("second");
        let saved = save_checkpoint(&state, "default_Seraphina", &file, "存档一", -1)
            .await
            .expect("save");
        let list: Value = serde_json::from_str(&saved).expect("list");
        assert_eq!(list.as_array().map(Vec::len), Some(1));
        let id = list[0]["id"].as_str().expect("id").to_string();
        assert_eq!(list[0]["message_count"], 2);
        assert_eq!(list[0]["name"], "存档一");

        // Mutate the chat after saving, then restore from checkpoint.
        let edited = crate::chat_store::read_chat_value(&state, "default_Seraphina", &file)
            .await
            .expect("read");
        let mut lines = read_chat_lines(&chat_file_path(&state.root, "default_Seraphina", &file).unwrap())
            .await
            .unwrap();
        let mut message: Value = serde_json::from_str(&lines[2]).unwrap();
        message["mes"] = json!("被改写");
        lines[2] = serde_json::to_string(&message).unwrap();
        write_chat_lines(&chat_file_path(&state.root, "default_Seraphina", &file).unwrap(), &lines)
            .await
            .unwrap();
        assert_eq!(edited["messages"].as_array().unwrap().len(), 2);

        let restored = restore_checkpoint(&state, "default_Seraphina", &file, &id)
            .await
            .expect("restore");
        let restored_json: Value = serde_json::from_str(&restored).expect("restored");
        assert_eq!(restored_json["messages"][1]["mes"], "第二句");
        let after: Value = serde_json::from_str(
            &list_checkpoints(&state, "default_Seraphina", &file)
                .await
                .expect("list"),
        )
        .expect("json");
        assert!(
            after
                .as_array()
                .unwrap()
                .iter()
                .any(|item| item["name"] == "恢复前自动备份")
        );

        let remaining = delete_checkpoint(&state, "default_Seraphina", &file, &id)
            .await
            .expect("delete");
        let remaining_json: Value = serde_json::from_str(&remaining).expect("list");
        assert!(
            !remaining_json
                .as_array()
                .unwrap()
                .iter()
                .any(|item| item["id"] == id.as_str())
        );
        let _ = tokio::fs::remove_dir_all(root).await;
    }

    #[tokio::test]
    async fn summary_and_variables_persist_and_clear() {
        let root = std::env::temp_dir().join(format!(
            "tavern-nsh-meta-{}-{}",
            std::process::id(),
            CHECKPOINT_SEQ.fetch_add(1, Ordering::Relaxed)
        ));
        let state = AppState::new(root.clone());
        state.initialize().await.expect("init");
        let created = crate::chat_store::create_chat(&state, "default_Seraphina", "User", "开场")
            .await
            .expect("chat");
        let file: Value = serde_json::from_str(&created).expect("json");
        let file = file["file_name"].as_str().expect("file").to_string();
        let chat = save_summary(&state, "default_Seraphina", &file, "记忆摘要")
            .await
            .expect("summary");
        let chat: Value = serde_json::from_str(&chat).expect("chat");
        assert_eq!(chat["summary"], "记忆摘要");
        let chat = set_variable(&state, "default_Seraphina", &file, "hero", "阿明")
            .await
            .expect("var");
        let chat: Value = serde_json::from_str(&chat).expect("chat");
        assert_eq!(chat["variables"]["hero"], "阿明");
        let meta = read_prompt_meta(&state, "default_Seraphina", &file).await;
        assert_eq!(meta.summary, "记忆摘要");
        assert_eq!(meta.variables.get("hero").map(String::as_str), Some("阿明"));
        let cleared = clear_summary(&state, "default_Seraphina", &file)
            .await
            .expect("clear");
        let cleared: Value = serde_json::from_str(&cleared).expect("chat");
        assert_eq!(cleared["summary"], "");
        let cleared = clear_variables(&state, "default_Seraphina", &file)
            .await
            .expect("clear vars");
        let cleared: Value = serde_json::from_str(&cleared).expect("chat");
        assert!(cleared["variables"].as_object().is_some_and(|map| map.is_empty()));
        let _ = tokio::fs::remove_dir_all(root).await;
    }
}
