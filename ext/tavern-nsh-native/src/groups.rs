use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use crate::chat_ops::{ChatIdentity, fresh_chat_id, set_chat_identity_in_header};
use crate::chat_store::{
    fresh_chat_hash, read_chat_lines, read_chat_value, unique_chat_name, write_chat_lines,
};
use crate::model::{CharacterDto, ChatMessageDto};
use crate::storage::AppState;

static GROUP_SEQ: AtomicU64 = AtomicU64::new(1);

pub const GROUP_METADATA_KEY: &str = "tavern_nsh_group";

#[derive(Clone, Debug, Serialize, Deserialize, Default)]
pub struct GroupMember {
    #[serde(default, alias = "avatar")]
    pub character: String,
    #[serde(default)]
    pub name: String,
    #[serde(default, alias = "disabled")]
    pub muted: bool,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Group {
    #[serde(default)]
    pub id: String,
    #[serde(default)]
    pub name: String,
    #[serde(default)]
    pub members: Vec<GroupMember>,
    #[serde(default = "default_speaker_mode")]
    pub speaker_mode: String,
    #[serde(default)]
    pub greeting: String,
    #[serde(default)]
    pub active_speaker: Option<String>,
    #[serde(default)]
    pub created_at: u64,
}

fn default_speaker_mode() -> String {
    "manual".to_string()
}

impl Default for Group {
    fn default() -> Self {
        Self {
            id: String::new(),
            name: String::new(),
            members: Vec::new(),
            speaker_mode: default_speaker_mode(),
            greeting: String::new(),
            active_speaker: None,
            created_at: 0,
        }
    }
}

#[derive(Clone, Debug, Serialize, Deserialize, Default)]
pub struct GroupChatMeta {
    #[serde(default)]
    pub group_id: String,
    #[serde(default)]
    pub group_name: String,
    #[serde(default)]
    pub speaker_mode: String,
    #[serde(default)]
    pub active_speaker: Option<String>,
}

fn now_millis() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_millis() as u64)
        .unwrap_or(0)
}

fn groups_dir(root: &Path) -> PathBuf {
    root.join("default-user").join("groups")
}

fn validate_group_id(id: &str) -> Result<String, String> {
    let trimmed = id.trim();
    if trimmed.is_empty()
        || trimmed == "."
        || trimmed == ".."
        || trimmed.contains('/')
        || trimmed.contains('\\')
        || trimmed.contains("..")
    {
        return Err("群聊 ID 无效".to_string());
    }
    Ok(trimmed.to_string())
}

fn group_path(root: &Path, id: &str) -> Result<PathBuf, String> {
    let id = validate_group_id(id)?;
    Ok(groups_dir(root).join(format!("{id}.json")))
}

pub fn normalize_speaker_mode(raw: &str) -> Result<String, String> {
    match raw.trim().to_ascii_lowercase().as_str() {
        "" | "manual" => Ok("manual".to_string()),
        "round_robin" | "round-robin" | "roundrobin" | "rotate" | "rotation" => {
            Ok("round_robin".to_string())
        }
        "random" | "auto" | "automatic" => Ok("random".to_string()),
        _ => Err("发言模式只能是 manual / round_robin / random".to_string()),
    }
}

pub fn normalize_group_state(mut group: Group) -> Group {
    group.speaker_mode =
        normalize_speaker_mode(&group.speaker_mode).unwrap_or_else(|_| default_speaker_mode());
    if let Some(active) = group
        .active_speaker
        .as_deref()
        .map(str::trim)
        .filter(|id| !id.is_empty())
    {
        match find_member(&group, active) {
            Some(member) if !member.muted => {
                group.active_speaker = Some(member.character.clone());
            }
            _ => group.active_speaker = None,
        }
    } else {
        group.active_speaker = None;
    }
    group
}

pub async fn list_groups(state: &AppState) -> Result<Vec<Group>, String> {
    let dir = groups_dir(&state.root);
    let mut entries = match tokio::fs::read_dir(&dir).await {
        Ok(entries) => entries,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(Vec::new()),
        Err(error) => return Err(error.to_string()),
    };
    let mut groups = Vec::new();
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
                .is_some_and(|ext| ext.eq_ignore_ascii_case("json"))
        {
            continue;
        }
        let Ok(raw) = tokio::fs::read_to_string(&path).await else {
            continue;
        };
        let Ok(mut group) = serde_json::from_str::<Group>(&raw) else {
            continue;
        };
        if group.id.trim().is_empty() {
            group.id = path
                .file_stem()
                .and_then(|stem| stem.to_str())
                .unwrap_or("")
                .to_string();
        }
        groups.push(normalize_group_state(group));
    }
    groups.sort_by(|left, right| {
        left.name
            .to_lowercase()
            .cmp(&right.name.to_lowercase())
            .then_with(|| left.id.cmp(&right.id))
    });
    Ok(groups)
}

pub async fn list_groups_json(state: &AppState) -> Result<String, String> {
    serde_json::to_string(&list_groups(state).await?).map_err(|error| error.to_string())
}

pub fn group_exists(state: &AppState, id: &str) -> bool {
    group_path(&state.root, id).map(|path| path.is_file()).unwrap_or(false)
}

pub async fn load_group(state: &AppState, id: &str) -> Result<Group, String> {
    let path = group_path(&state.root, id)?;
    let raw = tokio::fs::read_to_string(&path)
        .await
        .map_err(|_| "找不到群聊".to_string())?;
    let mut group: Group = serde_json::from_str(&raw).map_err(|error| error.to_string())?;
    if group.id.trim().is_empty() {
        group.id = id.trim().to_string();
    }
    Ok(normalize_group_state(group))
}

fn member_display(member: &GroupMember) -> String {
    if !member.name.trim().is_empty() {
        member.name.trim().to_string()
    } else {
        member.character.trim().to_string()
    }
}

pub fn unmuted_members(group: &Group) -> Vec<GroupMember> {
    group
        .members
        .iter()
        .filter(|member| !member.muted)
        .cloned()
        .collect()
}

pub fn find_member<'a>(group: &'a Group, id: &str) -> Option<&'a GroupMember> {
    let id = id.trim();
    if id.is_empty() {
        return None;
    }
    group.members.iter().find(|member| {
        member.character == id
            || member.name == id
            || member.character.eq_ignore_ascii_case(id)
    })
}

pub async fn save_group(state: &AppState, group_json: &str) -> Result<Group, String> {
    let value: Value =
        serde_json::from_str(group_json).map_err(|error| format!("群聊数据无效：{error}"))?;
    let mut group: Group =
        serde_json::from_value(value).map_err(|error| format!("群聊数据无效：{error}"))?;
    let name = group.name.trim().to_string();
    if name.is_empty() {
        return Err("群聊名称不能为空".to_string());
    }
    if name.contains('/') || name.contains('\\') {
        return Err("群聊名称不能包含路径分隔符".to_string());
    }
    group.name = name;
    group.speaker_mode = normalize_speaker_mode(&group.speaker_mode)?;
    if group.members.is_empty() {
        return Err("群聊至少需要一个成员".to_string());
    }
    let mut seen = std::collections::HashSet::new();
    let mut members = Vec::new();
    for raw_member in group.members {
        let id = raw_member.character.trim().to_string();
        if id.is_empty() {
            continue;
        }
        if !seen.insert(id.clone()) {
            continue;
        }
        let display = match state.get_character(&id).await {
            Ok(character) => character.name,
            Err(_) => {
                if raw_member.name.trim().is_empty() {
                    return Err(format!("找不到群聊成员角色：{id}"));
                }
                raw_member.name.trim().to_string()
            }
        };
        members.push(GroupMember {
            character: id,
            name: display,
            muted: raw_member.muted,
        });
    }
    if members.is_empty() {
        return Err("群聊至少需要一个有效成员".to_string());
    }
    group.members = members;
    if let Some(active) = group.active_speaker.as_deref().map(str::trim).filter(|id| !id.is_empty()) {
        match find_member(&group, active) {
            Some(member) if !member.muted => {
                group.active_speaker = Some(member.character.clone());
            }
            _ => group.active_speaker = None,
        }
    } else {
        group.active_speaker = None;
    }
    if group.id.trim().is_empty() {
        let millis = now_millis();
        let seq = GROUP_SEQ.fetch_add(1, Ordering::Relaxed);
        group.id = format!("group-{millis}-{seq}");
    } else {
        group.id = validate_group_id(&group.id)?;
    }
    if group.created_at == 0 {
        group.created_at = now_millis();
    }
    let path = group_path(&state.root, &group.id)?;
    if let Some(parent) = path.parent() {
        tokio::fs::create_dir_all(parent)
            .await
            .map_err(|error| error.to_string())?;
    }
    let raw = serde_json::to_string_pretty(&group).map_err(|error| error.to_string())?;
    tokio::fs::write(&path, raw)
        .await
        .map_err(|error| error.to_string())?;
    Ok(group)
}

pub async fn delete_group(state: &AppState, id: &str) -> Result<(), String> {
    let id = validate_group_id(id)?;
    let path = group_path(&state.root, &id)?;
    if !path.exists() {
        return Err("找不到群聊".to_string());
    }
    tokio::fs::remove_file(&path)
        .await
        .map_err(|error| error.to_string())?;
    let chats = state
        .root
        .join("default-user")
        .join("chats")
        .join(&id);
    if chats.exists() {
        let _ = tokio::fs::remove_dir_all(chats).await;
    }
    Ok(())
}

pub async fn set_group_speaker(
    state: &AppState,
    group_id: &str,
    file: &str,
    speaker_id: &str,
) -> Result<Group, String> {
    let mut group = load_group(state, group_id).await?;
    let member = find_member(&group, speaker_id)
        .cloned()
        .ok_or_else(|| "找不到群聊成员".to_string())?;
    if member.muted {
        return Err("该成员已静音，无法设为发言者".to_string());
    }
    group.active_speaker = Some(member.character.clone());
    let saved = save_group_raw(state, &group).await?;
    if !file.trim().is_empty() {
        write_chat_group_speaker(state, group_id, file, &member.character, &saved).await?;
    }
    Ok(saved)
}

async fn save_group_raw(state: &AppState, group: &Group) -> Result<Group, String> {
    let path = group_path(&state.root, &group.id)?;
    if let Some(parent) = path.parent() {
        tokio::fs::create_dir_all(parent)
            .await
            .map_err(|error| error.to_string())?;
    }
    let raw = serde_json::to_string_pretty(group).map_err(|error| error.to_string())?;
    tokio::fs::write(&path, raw)
        .await
        .map_err(|error| error.to_string())?;
    Ok(group.clone())
}

pub fn group_meta_from_header(header: &Value) -> Option<GroupChatMeta> {
    let meta = header
        .get("chat_metadata")
        .and_then(|metadata| metadata.get(GROUP_METADATA_KEY))?
        .as_object()?;
    let group_id = meta
        .get("group_id")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|id| !id.is_empty())?
        .to_string();
    let active = meta
        .get("active_speaker")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|id| !id.is_empty())
        .map(str::to_string);
    Some(GroupChatMeta {
        group_id,
        group_name: meta
            .get("group_name")
            .or_else(|| meta.get("name"))
            .and_then(Value::as_str)
            .unwrap_or("")
            .to_string(),
        speaker_mode: meta
            .get("speaker_mode")
            .and_then(Value::as_str)
            .unwrap_or("manual")
            .to_string(),
        active_speaker: active,
    })
}

fn group_meta_value(group: &Group, speaker_id: &str) -> Value {
    json!({
        "group_id": group.id,
        "group_name": group.name,
        "speaker_mode": group.speaker_mode,
        "active_speaker": speaker_id,
    })
}

pub async fn write_chat_group_speaker(
    state: &AppState,
    group_id: &str,
    file: &str,
    speaker_id: &str,
    group: &Group,
) -> Result<(), String> {
    let path = crate::chat_ops::chat_file_path(&state.root, group_id, file)?;
    let mut lines = read_chat_lines(&path).await?;
    if lines.is_empty() {
        return Err("聊天文件为空".to_string());
    }
    let mut header: Value =
        serde_json::from_str(&lines[0]).map_err(|error| error.to_string())?;
    let object = header
        .as_object_mut()
        .ok_or_else(|| "聊天文件格式无效".to_string())?;
    let metadata = object
        .entry("chat_metadata")
        .or_insert_with(|| json!({}));
    if !metadata.is_object() {
        *metadata = json!({});
    }
    metadata
        .as_object_mut()
        .expect("metadata object")
        .insert(
            GROUP_METADATA_KEY.to_string(),
            group_meta_value(group, speaker_id),
        );
    lines[0] = serde_json::to_string(&header).map_err(|error| error.to_string())?;
    write_chat_lines(&path, &lines).await
}

fn last_assistant_speaker(
    messages: &[ChatMessageDto],
    group: &Group,
) -> Option<String> {
    for message in messages.iter().rev() {
        if message.is_user || message.is_system {
            continue;
        }
        if let Some(id) = message
            .extra
            .get("tavern_nsh_speaker")
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|id| !id.is_empty())
        {
            if let Some(member) = find_member(group, id) {
                return Some(member.character.clone());
            }
        }
        if let Some(member) = group.members.iter().find(|member| {
            member.name == message.name
                || member.character == message.name
                || member_display(member) == message.name
        }) {
            return Some(member.character.clone());
        }
    }
    None
}

fn pick_speaker(
    group: &Group,
    available: &[GroupMember],
    meta: Option<GroupChatMeta>,
    messages: &[ChatMessageDto],
    _requested: Option<&str>,
) -> Result<GroupMember, String> {
    if available.is_empty() {
        return Err("群聊没有可用成员（全部已静音）".to_string());
    }
    let active_from_meta = meta
        .as_ref()
        .and_then(|meta| meta.active_speaker.as_deref())
        .and_then(|id| find_member(group, id))
        .filter(|member| !member.muted)
        .map(|member| member.character.clone());
    let active_from_group = group
        .active_speaker
        .as_deref()
        .and_then(|id| find_member(group, id))
        .filter(|member| !member.muted)
        .map(|member| member.character.clone());
    match group.speaker_mode.as_str() {
        "round_robin" => {
            let last = last_assistant_speaker(messages, group);
            let index = last
                .and_then(|id| available.iter().position(|member| member.character == id));
            let next = match index {
                Some(index) => (index + 1) % available.len(),
                None => 0,
            };
            Ok(available[next].clone())
        }
        "random" => {
            let seed = now_millis()
                .wrapping_add((messages.len() as u64 + 1).wrapping_mul(0x9E37_79B9_7F4A_7C15));
            let index = (seed % available.len() as u64) as usize;
            Ok(available[index].clone())
        }
        _ => {
            let chosen = active_from_meta
                .or(active_from_group)
                .unwrap_or_else(|| available[0].character.clone());
            Ok(available
                .iter()
                .find(|member| member.character == chosen)
                .cloned()
                .unwrap_or_else(|| available[0].clone()))
        }
    }
}

pub async fn choose_speaker_for_chat(
    state: &AppState,
    group: &Group,
    file: &str,
    requested: Option<&str>,
) -> Result<GroupMember, String> {
    if let Some(requested) = requested.map(str::trim).filter(|id| !id.is_empty()) {
        let member = find_member(group, requested)
            .cloned()
            .ok_or_else(|| "找不到指定的群聊发言者".to_string())?;
        if member.muted {
            return Err("指定的群聊发言者已静音".to_string());
        }
        return Ok(member);
    }
    let available = unmuted_members(group);
    if available.is_empty() {
        return Err("群聊没有可用成员（全部已静音）".to_string());
    }
    if file.trim().is_empty() {
        return Ok(available[0].clone());
    }
    let path = crate::chat_ops::chat_file_path(&state.root, &group.id, file)?;
    let lines = read_chat_lines(&path).await?;
    let header: Value = lines
        .first()
        .and_then(|line| serde_json::from_str::<Value>(line).ok())
        .unwrap_or(Value::Null);
    let meta = group_meta_from_header(&header);
    let messages: Vec<ChatMessageDto> = lines
        .iter()
        .skip(1)
        .filter_map(|line| serde_json::from_str::<Value>(line).ok())
        .filter_map(|value| ChatMessageDto::from_value(&value))
        .collect();
    pick_speaker(group, &available, meta, &messages, requested)
}

pub fn speaker_from_message<'a>(group: &'a Group, message: &ChatMessageDto) -> Option<&'a GroupMember> {
    if let Some(id) = message
        .extra
        .get("tavern_nsh_speaker")
        .and_then(Value::as_str)
        .and_then(|id| find_member(group, id))
    {
        return Some(id);
    }
    group.members.iter().find(|member| {
        member.name == message.name || member.character == message.name
    })
}

pub async fn persist_active_speaker(
    state: &AppState,
    group: &Group,
    file: &str,
    speaker: &GroupMember,
) -> Result<Group, String> {
    let mut updated = group.clone();
    updated.active_speaker = Some(speaker.character.clone());
    let saved = save_group_raw(state, &updated).await?;
    if !file.trim().is_empty() {
        let _ = write_chat_group_speaker(state, &group.id, file, &speaker.character, &saved).await;
    }
    Ok(saved)
}

pub async fn create_group_chat(
    state: &AppState,
    group_id: &str,
    first_message: Option<&str>,
    user_name: &str,
) -> Result<String, String> {
    let group = load_group(state, group_id).await?;
    let speaker = choose_speaker_for_chat(state, &group, "", group.active_speaker.as_deref()).await?;
    let millis = now_millis();
    let base = format!("{} - {millis}", crate::storage::safe_stem(&group.name, "群聊"));
    let file = unique_chat_name(state, &group.id, &base).await?;
    let path = crate::chat_ops::chat_file_path(&state.root, &group.id, &file)?;
    let user_name = if user_name.trim().is_empty() {
        "User"
    } else {
        user_name.trim()
    };
    let mut header = json!({
        "character_name": group.name,
        "user_name": user_name,
        "create_date": format!("{millis}"),
        "chat_metadata": {
            "chat_id_hash": fresh_chat_hash(),
            GROUP_METADATA_KEY: group_meta_value(&group, &speaker.character),
        }
    });
    let identity = ChatIdentity::root(
        fresh_chat_id(fresh_chat_hash()),
        format!("{millis}"),
    );
    set_chat_identity_in_header(&mut header, &identity)?;
    let mut records = vec![serde_json::to_string(&header).map_err(|error| error.to_string())?];
    let greeting = match first_message {
        Some(text) => text.trim().to_string(),
        None => {
            let group_text = group.greeting.trim().to_string();
            if !group_text.is_empty() {
                group_text
            } else {
                state
                    .get_character(&speaker.character)
                    .await
                    .map(|character| character.first_mes.trim().to_string())
                    .unwrap_or_default()
            }
        }
    };
    if !greeting.is_empty() {
        let expanded = crate::macros::expand_names(&greeting, user_name, &speaker.name);
        let message = json!({
            "name": speaker.name,
            "is_user": false,
            "is_system": false,
            "send_date": "",
            "mes": expanded,
            "extra": {
                "tavern_nsh_speaker": speaker.character,
                "tavern_nsh_speaker_name": speaker.name,
            }
        });
        records.push(serde_json::to_string(&message).map_err(|error| error.to_string())?);
    }
    write_chat_lines(&path, &records).await?;
    let chat = read_chat_value(state, &group.id, &file).await?;
    serde_json::to_string(&chat).map_err(|error| error.to_string())
}

pub async fn group_character_for_speaker(
    state: &AppState,
    group: &Group,
    speaker_id: Option<&str>,
) -> Result<(CharacterDto, GroupMember), String> {
    let member = match speaker_id
        .map(str::trim)
        .filter(|id| !id.is_empty())
        .and_then(|id| find_member(group, id))
        .cloned()
    {
        Some(member) => member,
        None => {
            let meta_choice = group
                .active_speaker
                .as_deref()
                .and_then(|id| find_member(group, id))
                .filter(|member| !member.muted)
                .cloned();
            meta_choice
                .or_else(|| unmuted_members(group).into_iter().next())
                .ok_or_else(|| "群聊没有可用成员（全部已静音）".to_string())?
        }
    };
    let speaker = state.get_character(&member.character).await?;
    let speaker_name = if speaker.name.trim().is_empty() {
        member_display(&member)
    } else {
        speaker.name.clone()
    };
    let mut description = format!(
        "这是一场多角色群聊「{}」。你当前扮演的角色是「{}」。\n",
        group.name, speaker_name
    );
    for group_member in &group.members {
        let character = match state.get_character(&group_member.character).await {
            Ok(character) => character,
            Err(_) => continue,
        };
        description.push_str(&format!(
            "\n【{}】{}",
            if character.name.trim().is_empty() {
                group_member.character.clone()
            } else {
                character.name.clone()
            },
            if group_member.muted { "（暂不发言）" } else { "" }
        ));
        if !character.description.trim().is_empty() {
            description.push('\n');
            description.push_str(character.description.trim());
        }
        if !character.personality.trim().is_empty() {
            description.push_str("\n性格：");
            description.push_str(character.personality.trim());
        }
        if !character.scenario.trim().is_empty() {
            description.push_str("\n场景：");
            description.push_str(character.scenario.trim());
        }
    }
    description.push_str(&format!(
        "\n\n群聊规则：只以「{}」的身份和口吻回复，不要代替其他角色或用户行动；其他成员会由各自角色在后续发言。",
        speaker_name
    ));
    let system_prompt = {
        let base = speaker.system_prompt.trim();
        if base.is_empty() {
            String::new()
        } else {
            format!(
                "{base}\n你正在参与群聊「{}」，当前发言角色为「{}」。",
                group.name, speaker_name
            )
        }
    };
    let character = CharacterDto {
        name: speaker_name,
        description,
        system_prompt,
        avatar: speaker.avatar,
        ..speaker
    };
    Ok((character, member))
}

pub fn group_history_messages(
    messages: &[ChatMessageDto],
    speaker_name: &str,
) -> Vec<ChatMessageDto> {
    messages
        .iter()
        .map(|message| {
            let mut message = message.clone();
            if !message.is_user && !message.is_system && !message.mes.trim().is_empty() {
                let name = if message.name.trim().is_empty() {
                    speaker_name
                } else {
                    message.name.trim()
                };
                if !message.mes.starts_with(&format!("[{}]:", name)) {
                    message.mes = format!("[{}]: {}", name, message.mes);
                }
            }
            message
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn speaker_modes_and_active_speaker_are_normalized_on_load() {
        assert_eq!(normalize_speaker_mode("round-robin").as_deref(), Ok("round_robin"));
        assert_eq!(normalize_speaker_mode("auto").as_deref(), Ok("random"));
        assert_eq!(normalize_speaker_mode("bad").is_err(), true);
        let group = Group {
            id: "g1".to_string(),
            name: "群".to_string(),
            members: vec![
                GroupMember {
                    character: "a".to_string(),
                    name: "A".to_string(),
                    muted: false,
                },
                GroupMember {
                    character: "b".to_string(),
                    name: "B".to_string(),
                    muted: true,
                },
            ],
            speaker_mode: "ROTATE".to_string(),
            active_speaker: Some("b".to_string()),
            ..Group::default()
        };
        let normalized = normalize_group_state(group);
        assert_eq!(normalized.speaker_mode, "round_robin");
        assert_eq!(normalized.active_speaker, None);
    }
}
