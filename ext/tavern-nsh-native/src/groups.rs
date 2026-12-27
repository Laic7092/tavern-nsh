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
    #[serde(default)]
    pub speaker_mode: String,
    #[serde(default)]
    pub greeting: String,
    #[serde(default)]
    pub active_speaker: Option<String>,
    #[serde(default)]
    pub created_at: u64,
    /// SillyTavern group format fields. `activation_strategy` maps to
    /// `speaker_mode` (0 natural / 1 list / 2 manual / 3 pooled).
    #[serde(default = "default_activation_strategy")]
    pub activation_strategy: i32,
    #[serde(default)]
    pub generation_mode: i32,
    #[serde(default)]
    pub disabled_members: Vec<String>,
    #[serde(default)]
    pub chat_id: String,
    #[serde(default)]
    pub chats: Vec<String>,
    #[serde(default)]
    pub allow_self_responses: bool,
    #[serde(default = "default_auto_mode_delay")]
    pub auto_mode_delay: u32,
    #[serde(default)]
    pub auto_mode: bool,
    #[serde(default)]
    pub generation_mode_join_prefix: String,
    #[serde(default)]
    pub generation_mode_join_suffix: String,
    #[serde(default)]
    pub avatar_url: String,
    #[serde(default)]
    pub fav: bool,
}

fn default_activation_strategy() -> i32 {
    -1
}

fn default_auto_mode_delay() -> u32 {
    5
}

impl Default for Group {
    fn default() -> Self {
        Self {
            id: String::new(),
            name: String::new(),
            members: Vec::new(),
            speaker_mode: String::new(),
            greeting: String::new(),
            active_speaker: None,
            created_at: 0,
            activation_strategy: -1,
            generation_mode: 0,
            disabled_members: Vec::new(),
            chat_id: String::new(),
            chats: Vec::new(),
            allow_self_responses: false,
            auto_mode_delay: default_auto_mode_delay(),
            auto_mode: false,
            generation_mode_join_prefix: String::new(),
            generation_mode_join_suffix: String::new(),
            avatar_url: String::new(),
            fav: false,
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
        "round_robin" | "round-robin" | "roundrobin" | "rotate" | "rotation" | "list" => {
            Ok("round_robin".to_string())
        }
        "random" | "auto" | "automatic" | "pooled" => Ok("random".to_string()),
        "natural" | "natural_order" | "natural-order" => Ok("natural".to_string()),
        _ => Err("发言模式只能是 natural / manual / round_robin / random".to_string()),
    }
}

pub fn speaker_mode_from_strategy(strategy: i32) -> Option<&'static str> {
    match strategy {
        0 => Some("natural"),
        1 => Some("round_robin"),
        2 => Some("manual"),
        3 => Some("random"),
        _ => None,
    }
}

pub fn strategy_from_speaker_mode(mode: &str) -> i32 {
    match mode {
        "natural" => 0,
        "round_robin" => 1,
        "manual" => 2,
        "random" => 3,
        _ => 2,
    }
}

pub fn normalize_group_state(mut group: Group) -> Group {
    let raw_mode = group.speaker_mode.trim().to_ascii_lowercase();
    if raw_mode.is_empty() {
        group.speaker_mode = speaker_mode_from_strategy(group.activation_strategy)
            .unwrap_or("manual")
            .to_string();
    } else {
        group.speaker_mode =
            normalize_speaker_mode(&raw_mode).unwrap_or_else(|_| "manual".to_string());
        group.activation_strategy = strategy_from_speaker_mode(&group.speaker_mode);
    }
    if !(0..=3).contains(&group.activation_strategy) {
        group.activation_strategy = strategy_from_speaker_mode(&group.speaker_mode);
    }
    group.generation_mode = group.generation_mode.clamp(0, 2);
    group.auto_mode_delay = group.auto_mode_delay.clamp(1, 3600);
    let disabled: std::collections::HashSet<String> = group
        .disabled_members
        .iter()
        .map(|id| internal_member_id(id))
        .collect();
    for member in &mut group.members {
        if disabled.contains(&member.character) {
            member.muted = true;
        }
    }
    group.disabled_members = group
        .members
        .iter()
        .filter(|member| member.muted)
        .map(|member| member.character.clone())
        .collect();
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

pub fn st_avatar_name(id: &str) -> String {
    let trimmed = id.trim();
    let lower = trimmed.to_ascii_lowercase();
    if lower.ends_with(".png") || lower.ends_with(".json") {
        trimmed.to_string()
    } else if trimmed.is_empty() {
        String::new()
    } else {
        format!("{trimmed}.png")
    }
}

fn internal_member_id(raw: &str) -> String {
    let trimmed = raw.trim();
    let lower = trimmed.to_ascii_lowercase();
    if let Some(stem) = lower.strip_suffix(".png") {
        trimmed[..stem.len()].to_string()
    } else if let Some(stem) = lower.strip_suffix(".json") {
        trimmed[..stem.len()].to_string()
    } else {
        trimmed.to_string()
    }
}

fn string_list_value(value: Option<&Value>) -> Vec<String> {
    value
        .and_then(Value::as_array)
        .map(|items| {
            items
                .iter()
                .filter_map(Value::as_str)
                .map(ToString::to_string)
                .collect()
        })
        .unwrap_or_default()
}

/// Parses both SillyTavern group files (string member avatars, numeric
/// activation strategy, `disabled_members`) and legacy NSH group JSON
/// (member objects, `speaker_mode`).
fn parse_group_value(value: Value) -> Result<Group, String> {
    let object = value
        .as_object()
        .ok_or_else(|| "群聊数据无效：需要是 JSON 对象".to_string())?;
    let mut group = Group::default();
    group.id = object
        .get("id")
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_string();
    group.name = object
        .get("name")
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_string();
    group.speaker_mode = object
        .get("speaker_mode")
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_string();
    group.greeting = object
        .get("greeting")
        .or_else(|| object.get("first_message"))
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_string();
    group.active_speaker = object
        .get("active_speaker")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|id| !id.is_empty())
        .map(internal_member_id);
    group.created_at = object
        .get("created_at")
        .or_else(|| object.get("date_last_chat"))
        .and_then(Value::as_u64)
        .unwrap_or(0);
    group.activation_strategy = object
        .get("activation_strategy")
        .and_then(|value| match value {
            Value::Number(number) => number.as_i64().map(|v| v as i32),
            Value::String(text) => text.trim().parse::<i32>().ok(),
            _ => None,
        })
        .unwrap_or(-1);
    group.generation_mode = object
        .get("generation_mode")
        .and_then(|value| match value {
            Value::Number(number) => number.as_i64().map(|v| v as i32),
            Value::String(text) => text.trim().parse::<i32>().ok(),
            _ => None,
        })
        .unwrap_or(0);
    group.chat_id = object
        .get("chat_id")
        .and_then(|value| match value {
            Value::String(text) => Some(text.clone()),
            Value::Number(number) => Some(number.to_string()),
            _ => None,
        })
        .unwrap_or_default();
    group.chats = string_list_value(object.get("chats"));
    group.allow_self_responses = object
        .get("allow_self_responses")
        .and_then(Value::as_bool)
        .unwrap_or(false);
    group.auto_mode_delay = object
        .get("auto_mode_delay")
        .and_then(Value::as_u64)
        .map(|value| value as u32)
        .unwrap_or(default_auto_mode_delay());
    group.auto_mode = object
        .get("auto_mode")
        .and_then(Value::as_bool)
        .unwrap_or(false);
    group.generation_mode_join_prefix = object
        .get("generation_mode_join_prefix")
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_string();
    group.generation_mode_join_suffix = object
        .get("generation_mode_join_suffix")
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_string();
    group.avatar_url = object
        .get("avatar_url")
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_string();
    group.fav = object.get("fav").and_then(Value::as_bool).unwrap_or(false);
    let disabled_raw = string_list_value(object.get("disabled_members"));
    let disabled: std::collections::HashSet<String> =
        disabled_raw.iter().map(|id| internal_member_id(id)).collect();
    let names = object
        .get("tavern_nsh_member_names")
        .and_then(Value::as_object)
        .cloned()
        .unwrap_or_default();
    let mut members = Vec::new();
    if let Some(items) = object.get("members").and_then(Value::as_array) {
        for item in items {
            match item {
                Value::String(raw) => {
                    let character = internal_member_id(raw);
                    if character.is_empty() {
                        continue;
                    }
                    let name = names
                        .get(&character)
                        .or_else(|| names.get(raw))
                        .and_then(Value::as_str)
                        .unwrap_or("")
                        .to_string();
                    members.push(GroupMember {
                        muted: disabled.contains(&character) || disabled.contains(raw),
                        character,
                        name,
                    });
                }
                Value::Object(member) => {
                    let raw = member
                        .get("character")
                        .or_else(|| member.get("avatar"))
                        .and_then(Value::as_str)
                        .unwrap_or("");
                    let character = internal_member_id(raw);
                    if character.is_empty() {
                        continue;
                    }
                    let name = member
                        .get("name")
                        .and_then(Value::as_str)
                        .unwrap_or("")
                        .to_string();
                    let muted = member
                        .get("muted")
                        .or_else(|| member.get("disabled"))
                        .and_then(Value::as_bool)
                        .unwrap_or(false)
                        || disabled.contains(&character)
                        || disabled.contains(raw);
                    members.push(GroupMember {
                        character,
                        name,
                        muted,
                    });
                }
                _ => {}
            }
        }
    }
    group.members = members;
    Ok(normalize_group_state(group))
}

fn group_to_file_value(group: &Group) -> Value {
    let members: Vec<String> = group
        .members
        .iter()
        .map(|member| st_avatar_name(&member.character))
        .collect();
    let disabled: Vec<String> = group
        .members
        .iter()
        .filter(|member| member.muted)
        .map(|member| st_avatar_name(&member.character))
        .collect();
    let names: serde_json::Map<String, Value> = group
        .members
        .iter()
        .map(|member| (member.character.clone(), json!(member.name)))
        .collect();
    json!({
        "id": group.id,
        "name": group.name,
        "members": members,
        "avatar_url": group.avatar_url,
        "allow_self_responses": group.allow_self_responses,
        "activation_strategy": group.activation_strategy,
        "generation_mode": group.generation_mode,
        "disabled_members": disabled,
        "fav": group.fav,
        "chat_id": group.chat_id,
        "chats": group.chats,
        "auto_mode_delay": group.auto_mode_delay,
        "auto_mode": group.auto_mode,
        "generation_mode_join_prefix": group.generation_mode_join_prefix,
        "generation_mode_join_suffix": group.generation_mode_join_suffix,
        "speaker_mode": group.speaker_mode,
        "greeting": group.greeting,
        "active_speaker": group.active_speaker,
        "created_at": group.created_at,
        "tavern_nsh_member_names": names
    })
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
        let Ok(value) = serde_json::from_str::<Value>(&raw) else {
            continue;
        };
        let Ok(mut group) = parse_group_value(value) else {
            continue;
        };
        if group.id.trim().is_empty() {
            group.id = path
                .file_stem()
                .and_then(|stem| stem.to_str())
                .unwrap_or("")
                .to_string();
        }
        for member in &mut group.members {
            if member.name.trim().is_empty()
                && let Ok(character) = state.get_character(&member.character).await
            {
                member.name = character.name;
            }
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
    let value: Value = serde_json::from_str(&raw).map_err(|error| error.to_string())?;
    let mut group = parse_group_value(value)?;
    if group.id.trim().is_empty() {
        group.id = id.trim().to_string();
    }
    for member in &mut group.members {
        if member.name.trim().is_empty()
            && let Ok(character) = state.get_character(&member.character).await
        {
            member.name = character.name;
        }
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
    let mut group = parse_group_value(value)?;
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
    group = normalize_group_state(group);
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
    let raw = serde_json::to_string_pretty(&group_to_file_value(&group))
        .map_err(|error| error.to_string())?;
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
    let raw = serde_json::to_string_pretty(&group_to_file_value(group))
        .map_err(|error| error.to_string())?;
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
        "activation_strategy": group.activation_strategy,
        "generation_mode": group.generation_mode,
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
        if let Some(id) = message
            .rest
            .get("original_avatar")
            .and_then(Value::as_str)
            .map(internal_member_id)
        {
            if let Some(member) = find_member(group, &id) {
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
        "natural" => {
            let last_speaker = last_assistant_speaker(messages, group);
            let candidates: Vec<&GroupMember> = if group.allow_self_responses {
                available.iter().collect()
            } else {
                available
                    .iter()
                    .filter(|member| last_speaker.as_deref() != Some(member.character.as_str()))
                    .collect()
            };
            let candidates = if candidates.is_empty() {
                available.iter().collect::<Vec<_>>()
            } else {
                candidates
            };
            // Mention-based activation first, then natural round-robin fallback.
            if let Some(last) = messages.last() {
                let text = last.mes.to_lowercase();
                for member in &candidates {
                    let name = member_display(member).to_lowercase();
                    if !name.is_empty() && text.contains(&name) {
                        return Ok((*member).clone());
                    }
                }
            }
            let last = last_assistant_speaker(messages, group);
            let index = last
                .and_then(|id| candidates.iter().position(|member| member.character == id));
            let next = match index {
                Some(index) => (index + 1) % candidates.len(),
                None => 0,
            };
            Ok(candidates[next].clone())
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
    if let Some(id) = message
        .rest
        .get("original_avatar")
        .and_then(Value::as_str)
        .map(internal_member_id)
        .and_then(|id| find_member(group, &id))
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
    let base = format!(
        "{} - {}",
        crate::storage::safe_stem(&group.name, "群聊"),
        crate::chat_store::timestamp_name(millis)
    );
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
                    .map(|character| {
                        character
                            .group_only_greetings
                            .iter()
                            .map(|value| value.trim())
                            .find(|value| !value.is_empty())
                            .map(ToString::to_string)
                            .unwrap_or_else(|| character.first_mes.trim().to_string())
                    })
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
            "original_avatar": st_avatar_name(&speaker.character),
            "mes": expanded,
            "extra": {
                "tavern_nsh_speaker": speaker.character,
                "tavern_nsh_speaker_name": speaker.name,
            }
        });
        records.push(serde_json::to_string(&message).map_err(|error| error.to_string())?);
    }
    write_chat_lines(&path, &records).await?;
    let mut updated = group.clone();
    updated.chat_id = file.clone();
    if !updated.chats.iter().any(|item| item == &file) {
        updated.chats.insert(0, file.clone());
    }
    let _ = save_group_raw(state, &updated).await;
    let chat = read_chat_value(state, &group.id, &file).await?;
    serde_json::to_string(&chat).map_err(|error| error.to_string())
}

fn transform_group_field(text: &str, field_name: &str, member_name: &str) -> String {
    text.replace("<FIELDNAME>", field_name)
        .replace("<fieldname>", field_name)
        .replace("<FIELD_NAME>", field_name)
        .replace("{{char}}", member_name)
        .replace("{{Char}}", member_name)
        .replace("<char>", member_name)
        .replace("<bot>", member_name)
}

fn apply_group_join(
    group: &Group,
    field_name: &str,
    member_name: &str,
    value: &str,
) -> String {
    let trimmed = value.trim();
    if trimmed.is_empty() {
        return String::new();
    }
    let prefix = transform_group_field(
        &group.generation_mode_join_prefix,
        field_name,
        member_name,
    );
    let suffix = transform_group_field(
        &group.generation_mode_join_suffix,
        field_name,
        member_name,
    );
    format!("{prefix}{trimmed}{suffix}")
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
    let append_mode = group.generation_mode != 0;
    let mut combined_examples = Vec::new();
    if !append_mode {
        if !speaker.description.trim().is_empty() {
            description.push('\n');
            description.push_str(speaker.description.trim());
        }
        if !speaker.personality.trim().is_empty() {
            description.push_str("\n性格：");
            description.push_str(speaker.personality.trim());
        }
        if !speaker.scenario.trim().is_empty() {
            description.push_str("\n场景：");
            description.push_str(speaker.scenario.trim());
        }
        if !speaker.mes_example.trim().is_empty() {
            combined_examples.push(speaker.mes_example.trim().to_string());
        }
    } else {
        for group_member in &group.members {
            if group_member.muted && group.generation_mode != 2 {
                continue;
            }
            let character = match state.get_character(&group_member.character).await {
                Ok(character) => character,
                Err(_) => continue,
            };
            let member_name = if character.name.trim().is_empty() {
                group_member.character.clone()
            } else {
                character.name.clone()
            };
            description.push_str(&format!(
                "\n【{}】{}",
                member_name,
                if group_member.muted { "（暂不发言）" } else { "" }
            ));
            let description_text = apply_group_join(
                group,
                "Description",
                &member_name,
                &character.description,
            );
            if !description_text.is_empty() {
                description.push('\n');
                description.push_str(&description_text);
            }
            let personality_text = apply_group_join(
                group,
                "Personality",
                &member_name,
                &character.personality,
            );
            if !personality_text.is_empty() {
                description.push_str("\n");
                description.push_str(&personality_text);
            }
            let scenario_text = apply_group_join(
                group,
                "Scenario",
                &member_name,
                &character.scenario,
            );
            if !scenario_text.is_empty() {
                description.push_str("\n");
                description.push_str(&scenario_text);
            }
            let examples_text = apply_group_join(
                group,
                "Example Messages",
                &member_name,
                &character.mes_example,
            );
            if !examples_text.is_empty() {
                combined_examples.push(examples_text);
            }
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
    let mes_example = combined_examples.join("\n");
    let character = CharacterDto {
        name: speaker_name,
        description,
        system_prompt,
        mes_example,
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

pub fn export_group_json(state: &AppState, id: &str) -> Result<String, String> {
    let path = group_path(&state.root, id)?;
    let raw = std::fs::read_to_string(path).map_err(|_| "找不到群聊".to_string())?;
    let value: Value = serde_json::from_str(&raw).map_err(|error| error.to_string())?;
    let group = parse_group_value(value)?;
    serde_json::to_string_pretty(&group_to_file_value(&group)).map_err(|error| error.to_string())
}

pub async fn import_group_json(state: &AppState, raw: &str) -> Result<Group, String> {
    let value: Value =
        serde_json::from_str(raw).map_err(|error| format!("群聊数据无效：{error}"))?;
    let mut object = value
        .as_object()
        .cloned()
        .ok_or_else(|| "群聊数据需要是 JSON 对象".to_string())?;
    // Imported groups are always created as new entries so existing groups are
    // never overwritten by a shared export.
    object.remove("id");
    let group = save_group(state, &Value::Object(object).to_string()).await?;
    Ok(group)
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

    #[test]
    fn parses_sillytavern_group_format_and_roundtrips() {
        let parsed = parse_group_value(json!({
            "id": "g-st",
            "name": "ST 群聊",
            "members": ["alice.png", "bob.png"],
            "disabled_members": ["bob.png"],
            "activation_strategy": 3,
            "generation_mode": 2,
            "allow_self_responses": true,
            "auto_mode_delay": 9,
            "generation_mode_join_prefix": "<FIELDNAME>: ",
            "generation_mode_join_suffix": "\n",
            "fav": true,
            "chat_id": "chat-1",
            "chats": ["chat-1", "chat-2"],
            "avatar_url": "https://example.com/group.png",
            "tavern_nsh_member_names": { "alice": "爱丽丝", "bob": "鲍勃" }
        }))
        .expect("parse st group");
        assert_eq!(parsed.speaker_mode, "random");
        assert_eq!(parsed.activation_strategy, 3);
        assert_eq!(parsed.generation_mode, 2);
        assert_eq!(parsed.members.len(), 2);
        assert_eq!(parsed.members[0].character, "alice");
        assert_eq!(parsed.members[0].name, "爱丽丝");
        assert!(!parsed.members[0].muted);
        assert_eq!(parsed.members[1].character, "bob");
        assert!(parsed.members[1].muted);
        assert_eq!(parsed.disabled_members, vec!["bob".to_string()]);
        assert!(parsed.allow_self_responses);
        assert_eq!(parsed.auto_mode_delay, 9);
        assert!(parsed.fav);
        assert_eq!(parsed.chat_id, "chat-1");
        assert_eq!(parsed.chats, vec!["chat-1".to_string(), "chat-2".to_string()]);

        let file = group_to_file_value(&parsed);
        assert_eq!(file["members"], json!(["alice.png", "bob.png"]));
        assert_eq!(file["disabled_members"], json!(["bob.png"]));
        assert_eq!(file["activation_strategy"], 3);
        assert_eq!(file["generation_mode"], 2);
        assert_eq!(file["chat_id"], "chat-1");
        let reparsed = parse_group_value(file).expect("reparse");
        assert_eq!(reparsed.members[0].name, "爱丽丝");
        assert_eq!(reparsed.speaker_mode, "random");
        assert!(reparsed.members[1].muted);
    }

    #[test]
    fn natural_and_manual_strategies_stay_in_sync_with_speaker_mode() {
        let manual = parse_group_value(json!({ "name": "m", "members": [], "speaker_mode": "manual" }))
            .expect("manual");
        assert_eq!(manual.activation_strategy, 2);
        assert_eq!(manual.generation_mode, 0);
        assert_eq!(manual.auto_mode_delay, 5);
        let natural = normalize_group_state(Group {
            speaker_mode: "natural".to_string(),
            ..Group::default()
        });
        assert_eq!(natural.activation_strategy, 0);
    }
}
