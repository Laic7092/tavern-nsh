use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};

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
    #[serde(flatten)]
    pub rest: Map<String, Value>,
}

impl ChatMessageDto {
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
