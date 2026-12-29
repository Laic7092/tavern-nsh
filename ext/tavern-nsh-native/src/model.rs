use serde::{Deserialize, Serialize};
use serde_json::{Map, Value, json};

#[derive(Clone, Debug, Serialize, Deserialize, Default)]
pub struct CharacterAsset {
    #[serde(rename = "type", default)]
    pub asset_type: String,
    #[serde(default)]
    pub uri: String,
    #[serde(default)]
    pub name: String,
    #[serde(default)]
    pub ext: String,
}

#[derive(Clone, Debug, Serialize, Deserialize, Default)]
pub struct CharacterDto {
    #[serde(default)]
    pub shallow: bool,
    #[serde(default)]
    pub name: String,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub personality: String,
    #[serde(default)]
    pub scenario: String,
    #[serde(default)]
    pub first_mes: String,
    #[serde(default)]
    pub mes_example: String,
    #[serde(default)]
    pub avatar: String,
    #[serde(default)]
    pub chat: String,
    #[serde(default)]
    pub creator: String,
    #[serde(default)]
    pub creator_notes: String,
    #[serde(default)]
    pub character_version: String,
    #[serde(default)]
    pub tags: Vec<String>,
    #[serde(default)]
    pub create_date: String,
    #[serde(default)]
    pub talkativeness: f64,
    #[serde(default)]
    pub fav: bool,
    #[serde(default)]
    pub chat_size: u64,
    #[serde(default)]
    pub data_size: u64,
    #[serde(default)]
    pub date_added: u64,
    #[serde(default)]
    pub date_last_chat: u64,
    #[serde(default)]
    pub alternate_greetings: Vec<String>,
    #[serde(default)]
    pub system_prompt: String,
    #[serde(default)]
    pub post_history_instructions: String,
    #[serde(default)]
    pub extensions: Option<Value>,
    #[serde(default)]
    pub character_book: Option<Value>,
    #[serde(default)]
    pub json_data: Option<Value>,
    #[serde(default)]
    pub spec: String,
    #[serde(default)]
    pub spec_version: String,
    #[serde(default)]
    pub nickname: String,
    #[serde(default)]
    pub creator_notes_multilingual: std::collections::HashMap<String, String>,
    #[serde(default)]
    pub source: Vec<String>,
    #[serde(default)]
    pub group_only_greetings: Vec<String>,
    #[serde(default)]
    pub assets: Vec<CharacterAsset>,
    #[serde(default)]
    pub creation_date: Option<i64>,
    #[serde(default)]
    pub modification_date: Option<i64>,
}

#[derive(Clone, Debug, Serialize, Deserialize, Default)]
pub struct ChatMessageDto {
    #[serde(default)]
    pub name: String,
    #[serde(default)]
    pub is_user: bool,
    #[serde(default)]
    pub is_system: bool,
    #[serde(default)]
    pub send_date: String,
    #[serde(default)]
    pub mes: String,
    #[serde(default)]
    pub extra: Value,
    /// Transcript entry discriminator: "message" (default), "reasoning",
    /// "tool_call", or "tool_result".
    #[serde(default)]
    pub entry_type: String,
    #[serde(flatten)]
    pub rest: Map<String, Value>,
}

pub const MESSAGE_VISIBILITY_VISIBLE: &str = "visible";
pub const MESSAGE_VISIBILITY_HIDDEN: &str = "hidden";
pub const MESSAGE_VISIBILITY_PROMPT_ONLY: &str = "prompt_only";

pub fn normalize_message_visibility(raw: Option<&str>) -> &'static str {
    match raw.map(str::trim).unwrap_or("") {
        MESSAGE_VISIBILITY_HIDDEN => MESSAGE_VISIBILITY_HIDDEN,
        MESSAGE_VISIBILITY_PROMPT_ONLY => MESSAGE_VISIBILITY_PROMPT_ONLY,
        _ => MESSAGE_VISIBILITY_VISIBLE,
    }
}

/// Reads the normalized visibility flag from a raw chat message value.
pub fn message_visibility_from_value(message: &Value) -> &'static str {
    normalize_message_visibility(
        message
            .get("extra")
            .and_then(|extra| extra.get("visibility"))
            .and_then(Value::as_str),
    )
}

pub fn message_entry_type_from_value(message: &Value) -> &str {
    message
        .get("entry_type")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .unwrap_or("message")
}

pub fn is_message_tool_entry(message: &Value) -> bool {
    matches!(
        message_entry_type_from_value(message),
        "tool_call" | "tool_result"
    )
}

/// Whether the entry is a non-message transcript block (reasoning or tool).
pub fn is_message_block_entry(message: &Value) -> bool {
    is_message_tool_entry(message)
        || message_entry_type_from_value(message) == "reasoning"
}

/// Whether a raw message participates in prompt assembly (`hidden` excluded).
pub fn is_message_prompt_visible(message: &Value) -> bool {
    !is_message_block_entry(message)
        && message_visibility_from_value(message) != MESSAGE_VISIBILITY_HIDDEN
}

/// Whether a raw message is shown in the normal chat transcript.
pub fn is_message_display_visible(message: &Value) -> bool {
    message_visibility_from_value(message) == MESSAGE_VISIBILITY_VISIBLE
}

/// Writes a validated visibility flag into a raw message value.
pub fn set_message_visibility_in_value(
    message: &mut Value,
    visibility: &str,
) -> Result<(), String> {
    let normalized = match visibility.trim() {
        MESSAGE_VISIBILITY_VISIBLE => MESSAGE_VISIBILITY_VISIBLE,
        MESSAGE_VISIBILITY_HIDDEN => MESSAGE_VISIBILITY_HIDDEN,
        MESSAGE_VISIBILITY_PROMPT_ONLY => MESSAGE_VISIBILITY_PROMPT_ONLY,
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

/// Index of the most recent message that still participates in prompt assembly.
pub fn last_prompt_visible_index(messages: &[ChatMessageDto]) -> Option<usize> {
    messages.iter().rposition(ChatMessageDto::is_prompt_visible)
}

/// Index of the last assistant/character reply that `continue` should extend.
/// When the latest prompt-visible message is from the user, there is no reply
/// to continue and a new assistant message is appended instead.
pub fn continue_target_index(messages: &[ChatMessageDto]) -> Option<usize> {
    let index = last_prompt_visible_index(messages)?;
    (!messages[index].is_user).then_some(index)
}

impl ChatMessageDto {
    /// Returns the Tavern visibility flag stored in `extra.visibility`.
    pub fn visibility(&self) -> &'static str {
        normalize_message_visibility(
            self.extra
                .get("visibility")
                .and_then(Value::as_str),
        )
    }

    pub fn is_tool_entry(&self) -> bool {
        matches!(self.entry_type.trim(), "tool_call" | "tool_result")
    }

    pub fn is_block_entry(&self) -> bool {
        self.is_tool_entry() || self.entry_type.trim() == "reasoning"
    }

    /// Whether this message participates in prompt assembly.
    pub fn is_prompt_visible(&self) -> bool {
        !self.is_block_entry() && self.visibility() != MESSAGE_VISIBILITY_HIDDEN
    }

    pub fn from_value(value: &Value) -> Option<Self> {
        let object = value.as_object()?;
        let mut dto: ChatMessageDto = serde_json::from_value(Value::Object(object.clone())).ok()?;
        // Ensure `name` is never unexpectedly empty when a SillyTavern card omits it.
        if dto.name.trim().is_empty() {
            dto.name = if dto.is_user {
                "User".to_string()
            } else {
                String::new()
            };
        }
        Some(dto)
    }
}


/// One ordered text or reasoning segment parsed from model output.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct TextBlock {
    pub reasoning: bool,
    pub text: String,
}

fn push_text_block(blocks: &mut Vec<TextBlock>, reasoning: bool, buffer: &mut String) {
    let text = buffer.trim();
    if !text.is_empty() {
        blocks.push(TextBlock {
            reasoning,
            text: text.to_string(),
        });
    }
    buffer.clear();
}

/// Splits model text into ordered reasoning/text blocks without merging
/// non-adjacent segments together.
pub fn split_text_blocks(text: &str) -> Vec<TextBlock> {
    let Ok(pattern) = regex::Regex::new(
        r"(?is)<(?:think|thinking|reasoning|thought)>|</(?:think|thinking|reasoning|thought)>",
    ) else {
        return vec![TextBlock {
            reasoning: false,
            text: text.trim().to_string(),
        }];
    };
    let mut blocks = Vec::new();
    let mut current = String::new();
    let mut reasoning = false;
    let mut cursor = 0usize;
    for found in pattern.find_iter(text) {
        current.push_str(&text[cursor..found.start()]);
        cursor = found.end();
        let tag = found.as_str();
        if tag.starts_with("</") {
            if reasoning {
                push_text_block(&mut blocks, true, &mut current);
                reasoning = false;
            } else {
                current.push_str(tag);
            }
        } else if !reasoning {
            push_text_block(&mut blocks, false, &mut current);
            reasoning = true;
        } else {
            current.push_str(tag);
        }
    }
    current.push_str(&text[cursor..]);
    push_text_block(&mut blocks, reasoning, &mut current);
    blocks
}

/// Splits model reasoning blocks (`...`, `<thinking>`,
/// `<reasoning>`, `<thought>`) from visible message content.
pub fn split_reasoning(text: &str) -> (String, Option<String>) {
    let Ok(pattern) = regex::Regex::new(
        r"(?is)<(think|thinking|reasoning|thought)>(.*?)</(?:think|thinking|reasoning|thought)>",
    ) else {
        return (text.to_string(), None);
    };
    let mut reasoning = Vec::new();
    let mut spans = Vec::new();
    for captures in pattern.captures_iter(text) {
        if let (Some(full), Some(inner)) = (captures.get(0), captures.get(2)) {
            let trimmed = inner.as_str().trim();
            if !trimmed.is_empty() {
                reasoning.push(trimmed.to_string());
            }
            spans.push((full.start(), full.end()));
        }
    }
    if spans.is_empty() {
        return (text.to_string(), None);
    }
    let mut clean = String::with_capacity(text.len());
    let mut cursor = 0usize;
    for (start, end) in spans {
        if start > cursor {
            clean.push_str(&text[cursor..start]);
        }
        cursor = end;
    }
    if cursor < text.len() {
        clean.push_str(&text[cursor..]);
    }
    let mut normalized = String::with_capacity(clean.len());
    let mut newline_run = 0usize;
    for character in clean.chars() {
        if character == '\n' {
            newline_run += 1;
            if newline_run <= 2 {
                normalized.push(character);
            }
        } else {
            newline_run = 0;
            normalized.push(character);
        }
    }
    let clean = normalized
        .lines()
        .map(str::trim_end)
        .collect::<Vec<_>>()
        .join("\n")
        .trim()
        .to_string();
    (clean, Some(reasoning.join("\n\n")))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn message(is_user: bool, visibility: Option<&str>) -> ChatMessageDto {
        let mut extra = Map::new();
        if let Some(visibility) = visibility {
            extra.insert("visibility".to_string(), json!(visibility));
        }
        let mut value = json!({
            "name": if is_user { "User" } else { "Seraphina" },
            "is_user": is_user,
            "mes": "hello",
            "extra": Value::Object(extra),
        });
        if let Some(object) = value.as_object_mut() {
            object.insert("visibility".to_string(), json!("visible"));
        }
        ChatMessageDto::from_value(&value).expect("message")
    }

    #[test]
    fn visibility_predicates_share_one_rule() {
        let visible = message(false, None);
        let prompt_only = message(false, Some("prompt_only"));
        let hidden = message(false, Some("hidden"));
        assert_eq!(visible.visibility(), "visible");
        assert!(visible.is_prompt_visible());
        assert_eq!(prompt_only.visibility(), "prompt_only");
        assert!(prompt_only.is_prompt_visible());
        assert_eq!(hidden.visibility(), "hidden");
        assert!(!hidden.is_prompt_visible());

        let mut raw = json!({ "mes": "x", "extra": {} });
        assert!(is_message_display_visible(&raw));
        set_message_visibility_in_value(&mut raw, "hidden").expect("set hidden");
        assert!(!is_message_prompt_visible(&raw));
        assert!(!is_message_display_visible(&raw));
        assert!(set_message_visibility_in_value(&mut raw, "bogus").is_err());
    }

    #[test]
    fn tool_entries_are_not_prompt_visible() {
        let call = json!({
            "entry_type": "tool_call",
            "tool_call_id": "call_1",
            "tool_name": "read",
            "arguments": "{}",
            "is_user": false,
            "mes": "",
            "extra": {}
        });
        assert!(!is_message_prompt_visible(&call));
        let dto = ChatMessageDto::from_value(&call).expect("tool dto");
        assert!(dto.is_tool_entry());
        assert!(!dto.is_prompt_visible());
    }

    #[test]
    fn continue_target_skips_hidden_and_user_tail() {
        let messages = vec![
            message(true, None),
            message(false, Some("hidden")),
            message(false, Some("prompt_only")),
        ];
        assert_eq!(last_prompt_visible_index(&messages), Some(2));
        assert_eq!(continue_target_index(&messages), Some(2));

        let user_tail = vec![message(false, None), message(true, None)];
        assert_eq!(last_prompt_visible_index(&user_tail), Some(1));
        assert_eq!(continue_target_index(&user_tail), None);

        let hidden_only = vec![message(false, Some("hidden"))];
        assert_eq!(last_prompt_visible_index(&hidden_only), None);
        assert_eq!(continue_target_index(&hidden_only), None);
    }

    #[test]
    fn splits_ordered_reasoning_and_text_blocks() {
        let raw = format!(
            "{}{}{}{}{}",
            "先想",
            "<thinking>步骤一</thinking>",
            "中间",
            "<thinking>步骤二</thinking>",
            "最后"
        );
        let blocks = split_text_blocks(&raw);
        assert_eq!(
            blocks,
            vec![
                TextBlock {
                    reasoning: false,
                    text: "先想".to_string(),
                },
                TextBlock {
                    reasoning: true,
                    text: "步骤一".to_string(),
                },
                TextBlock {
                    reasoning: false,
                    text: "中间".to_string(),
                },
                TextBlock {
                    reasoning: true,
                    text: "步骤二".to_string(),
                },
                TextBlock {
                    reasoning: false,
                    text: "最后".to_string(),
                },
            ]
        );
    }

    #[test]
    fn reasoning_entries_are_not_prompt_visible() {
        let reasoning = json!({
            "entry_type": "reasoning",
            "name": "酒馆助手",
            "mes": "先检查文件",
            "extra": {}
        });
        assert!(!is_message_prompt_visible(&reasoning));
        let dto = ChatMessageDto::from_value(&reasoning).expect("reasoning dto");
        assert!(dto.is_block_entry());
        assert!(!dto.is_prompt_visible());
    }

    #[test]
    fn splits_reasoning_blocks_from_visible_content() {
        let (clean, reasoning) = split_reasoning(
            " premises first\n<thinking>step 1\nstep 2</thinking>\n\nFinal answer",
        );
        assert_eq!(clean, "premises first\n\nFinal answer");
        assert_eq!(reasoning.as_deref(), Some("step 1\nstep 2"));
        let (plain, none) = split_reasoning("just text");
        assert_eq!(plain, "just text");
        assert!(none.is_none());
        let (clean, reasoning) =
            split_reasoning("<reasoning>内部</reasoning>回复");
        assert_eq!(clean, "回复");
        assert_eq!(reasoning.as_deref(), Some("内部"));
    }

}
