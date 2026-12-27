use serde::Serialize;
use serde_json::{Map, Value, json};

#[cfg(test)]
use crate::world_info::world_book_path;

fn string_value(value: Option<&Value>) -> String {
    value
        .and_then(Value::as_str)
        .unwrap_or("")
        .trim()
        .to_string()
}

fn string_list(value: Option<&Value>) -> Vec<String> {
    match value {
        Some(Value::Array(items)) => items
            .iter()
            .filter_map(Value::as_str)
            .map(str::trim)
            .filter(|item| !item.is_empty())
            .map(ToString::to_string)
            .collect(),
        Some(Value::String(text)) => text
            .split([',', '，', '\n'])
            .map(str::trim)
            .filter(|item| !item.is_empty())
            .map(ToString::to_string)
            .collect(),
        _ => Vec::new(),
    }
}

fn bool_value(value: Option<&Value>) -> Option<bool> {
    match value {
        Some(Value::Bool(value)) => Some(*value),
        Some(Value::String(text)) => match text.trim().to_ascii_lowercase().as_str() {
            "true" | "1" | "yes" | "on" => Some(true),
            "false" | "0" | "no" | "off" => Some(false),
            _ => None,
        },
        Some(Value::Number(number)) => number.as_i64().map(|value| value != 0),
        _ => None,
    }
}

fn number_value(value: Option<&Value>) -> Option<f64> {
    match value {
        Some(Value::Number(number)) => number.as_f64(),
        Some(Value::String(text)) => text.trim().parse::<f64>().ok(),
        _ => None,
    }
}

fn position_number(entry: &Map<String, Value>, extensions: &Map<String, Value>) -> i64 {
    if let Some(value) = number_value(extensions.get("position")) {
        return value as i64;
    }
    match entry.get("position") {
        Some(Value::Number(number)) => number.as_i64().unwrap_or(0),
        Some(Value::String(text)) => match text.trim() {
            "after_char" | "after" => 1,
            _ => 0,
        },
        _ => 0,
    }
}

fn position_text(value: i64) -> String {
    if value == 0 {
        "before_char".to_string()
    } else {
        "after_char".to_string()
    }
}

fn extension_bool(extensions: &Map<String, Value>, values: &[&str]) -> Option<bool> {
    for key in values {
        if let Some(value) = bool_value(extensions.get(*key)) {
            return Some(value);
        }
    }
    None
}

fn extension_number(extensions: &Map<String, Value>, values: &[&str]) -> Option<f64> {
    for key in values {
        if let Some(value) = number_value(extensions.get(*key)) {
            return Some(value);
        }
    }
    None
}

fn extension_string(extensions: &Map<String, Value>, values: &[&str]) -> Option<String> {
    for key in values {
        if let Some(text) = extensions.get(*key).and_then(Value::as_str) {
            let trimmed = text.trim();
            if !trimmed.is_empty() {
                return Some(trimmed.to_string());
            }
        }
    }
    None
}

pub fn normalize_character_book(value: &Value) -> Result<Value, String> {
    let object = value
        .as_object()
        .ok_or_else(|| "character_book 需要是对象".to_string())?;
    let raw_entries = object
        .get("entries")
        .and_then(Value::as_array)
        .ok_or_else(|| "character_book.entries 需要是数组".to_string())?;
    let mut entries = Vec::with_capacity(raw_entries.len());
    for (index, entry) in raw_entries.iter().enumerate() {
        let entry_object = entry
            .as_object()
            .ok_or_else(|| "character_book 条目需要是对象".to_string())?;
        let mut normalized = entry_object.clone();
        let id = entry_object
            .get("id")
            .or_else(|| entry_object.get("uid"))
            .and_then(Value::as_i64)
            .unwrap_or(index as i64);
        normalized.insert("id".to_string(), json!(id));
        let keys = string_list(entry_object.get("keys").or_else(|| entry_object.get("key")));
        normalized.insert("keys".to_string(), json!(keys));
        let secondary_keys = string_list(
            entry_object
                .get("secondary_keys")
                .or_else(|| entry_object.get("keysecondary"))
                .or_else(|| entry_object.get("secondaryKeys")),
        );
        normalized.insert("secondary_keys".to_string(), json!(secondary_keys));
        let comment = string_value(
            entry_object
                .get("comment")
                .or_else(|| entry_object.get("name")),
        );
        normalized.insert("comment".to_string(), json!(comment));
        let content = string_value(entry_object.get("content"));
        normalized.insert("content".to_string(), json!(content));
        let enabled = bool_value(entry_object.get("enabled"))
            .or_else(|| {
                bool_value(entry_object.get("disabled"))
                    .or_else(|| bool_value(entry_object.get("disable")))
                    .map(|disabled| !disabled)
            })
            .unwrap_or(true);
        normalized.insert("enabled".to_string(), json!(enabled));
        normalized.insert(
            "constant".to_string(),
            json!(bool_value(entry_object.get("constant")).unwrap_or(false)),
        );
        normalized.insert(
            "selective".to_string(),
            json!(bool_value(entry_object.get("selective")).unwrap_or(false)),
        );
        let order = number_value(
            entry_object
                .get("insertion_order")
                .or_else(|| entry_object.get("order")),
        )
        .unwrap_or(100.0);
        normalized.insert("insertion_order".to_string(), json!(order as i64));
        let mut extensions = entry_object
            .get("extensions")
            .and_then(Value::as_object)
            .cloned()
            .unwrap_or_default();
        let position = position_number(entry_object, &extensions);
        normalized.insert("position".to_string(), json!(position_text(position)));
        extensions.insert("position".to_string(), json!(position));
        extensions.insert(
            "depth".to_string(),
            json!(
                extension_number(&extensions, &["depth"])
                    .or_else(|| number_value(entry_object.get("depth")))
                    .unwrap_or(4.0) as i64
            ),
        );
        let probability = extension_number(&extensions, &["probability"])
            .or_else(|| number_value(entry_object.get("probability")))
            .unwrap_or(100.0)
            .clamp(0.0, 100.0);
        extensions.insert("probability".to_string(), json!(probability));
        extensions.insert(
            "useProbability".to_string(),
            json!(
                extension_bool(&extensions, &["useProbability", "use_probability"]).unwrap_or(true)
            ),
        );
        extensions.insert(
            "display_index".to_string(),
            json!(
                extension_number(&extensions, &["display_index", "displayIndex"])
                    .unwrap_or(index as f64) as i64
            ),
        );
        normalized.insert("extensions".to_string(), Value::Object(extensions));
        entries.push(Value::Object(normalized));
    }
    let mut book = object.clone();
    book.entry("entries".to_string())
        .or_insert_with(|| json!([]));
    book.insert("entries".to_string(), Value::Array(entries));
    if !book.get("extensions").is_some_and(Value::is_object) {
        book.insert("extensions".to_string(), json!({}));
    }
    if let Some(name) = book.get("name").and_then(Value::as_str) {
        book.insert("name".to_string(), json!(name.trim()));
    } else {
        book.insert("name".to_string(), json!(""));
    }
    if let Some(description) = book.get("description").and_then(Value::as_str) {
        book.insert("description".to_string(), json!(description.trim()));
    } else {
        book.insert("description".to_string(), json!(""));
    }
    Ok(Value::Object(book))
}

fn world_entry_from_book_entry(entry: &Value, index: usize) -> Result<(String, Value), String> {
    let object = entry
        .as_object()
        .ok_or_else(|| "character_book 条目需要是对象".to_string())?;
    let extensions = object
        .get("extensions")
        .and_then(Value::as_object)
        .cloned()
        .unwrap_or_default();
    let id = object
        .get("id")
        .or_else(|| object.get("uid"))
        .and_then(Value::as_i64)
        .unwrap_or(index as i64);
    let position = position_number(object, &extensions);
    let comment = string_value(object.get("comment").or_else(|| object.get("name")));
    let content = string_value(object.get("content"));
    let enabled = bool_value(object.get("enabled"))
        .or_else(|| {
            bool_value(object.get("disabled"))
                .or_else(|| bool_value(object.get("disable")))
                .map(|disabled| !disabled)
        })
        .unwrap_or(true);
    let mut world_entry = json!({
        "uid": id,
        "key": string_list(object.get("keys").or_else(|| object.get("key"))),
        "keysecondary": string_list(
            object
                .get("secondary_keys")
                .or_else(|| object.get("keysecondary"))
                .or_else(|| object.get("secondaryKeys"))
        ),
        "comment": comment,
        "content": content,
        "constant": bool_value(object.get("constant")).unwrap_or(false),
        "selective": bool_value(object.get("selective")).unwrap_or(false),
        "selectiveLogic": extension_number(&extensions, &["selectiveLogic", "selective_logic"]).unwrap_or(0.0) as i64,
        "order": number_value(object.get("insertion_order").or_else(|| object.get("order"))).unwrap_or(100.0) as i64,
        "position": position,
        "disable": !enabled,
        "addMemo": !comment.is_empty(),
        "probability": extension_number(&extensions, &["probability"])
            .or_else(|| number_value(object.get("probability")))
            .unwrap_or(100.0)
            .clamp(0.0, 100.0),
        "useProbability": extension_bool(&extensions, &["useProbability", "use_probability"]).unwrap_or(true),
        "depth": extension_number(&extensions, &["depth"])
            .or_else(|| number_value(object.get("depth")))
            .unwrap_or(4.0) as i64,
        "displayIndex": extension_number(&extensions, &["display_index", "displayIndex"]).unwrap_or(index as f64) as i64,
        "group": extension_string(&extensions, &["group"]).unwrap_or_default(),
        "groupOverride": extension_bool(&extensions, &["groupOverride", "group_override"]).unwrap_or(false),
        "groupWeight": extension_number(&extensions, &["groupWeight", "group_weight"]).unwrap_or(100.0),
        "role": extension_number(&extensions, &["role"]).unwrap_or(0.0) as i64,
        "ignoreBudget": extension_bool(&extensions, &["ignoreBudget", "ignore_budget"]).unwrap_or(false),
        "excludeRecursion": extension_bool(&extensions, &["exclude_recursion", "excludeRecursion"]).unwrap_or(false),
        "preventRecursion": extension_bool(&extensions, &["prevent_recursion", "preventRecursion"]).unwrap_or(false),
        "delayUntilRecursion": extension_bool(&extensions, &["delay_until_recursion", "delayUntilRecursion"]).unwrap_or(false)
    });
    if let Some(value) = extension_bool(&extensions, &["case_sensitive", "caseSensitive"]) {
        world_entry["caseSensitive"] = json!(value);
    }
    if let Some(value) = extension_bool(&extensions, &["match_whole_words", "matchWholeWords"]) {
        world_entry["matchWholeWords"] = json!(value);
    }
    if let Some(value) = extension_bool(&extensions, &["use_regex", "useRegex"]) {
        world_entry["useRegex"] = json!(value);
    }
    if let Some(value) = extension_number(&extensions, &["scan_depth", "scanDepth"]) {
        world_entry["scanDepth"] = json!(value as i64);
    }
    Ok((id.to_string(), world_entry))
}

pub fn book_to_world_document(book: &Value, existing: Option<&Value>) -> Result<Value, String> {
    let book = normalize_character_book(book)?;
    let entries = book
        .get("entries")
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default();
    let mut world_entries = Map::new();
    for (index, entry) in entries.iter().enumerate() {
        let (id, world_entry) = world_entry_from_book_entry(entry, index)?;
        world_entries.insert(id, world_entry);
    }
    let mut document = existing
        .and_then(Value::as_object)
        .cloned()
        .unwrap_or_default();
    document.insert("entries".to_string(), Value::Object(world_entries));
    document.insert("originalData".to_string(), book.clone());
    if let Some(name) = book.get("name").and_then(Value::as_str)
        && !name.trim().is_empty()
    {
        document.insert("name".to_string(), json!(name.trim()));
    }
    Ok(Value::Object(document))
}

pub fn apply_character_book(card: &mut Value, book: &Value) -> Result<(), String> {
    let normalized = normalize_character_book(book)?;
    let object = card
        .as_object_mut()
        .ok_or_else(|| "角色卡格式无效".to_string())?;
    if let Some(data) = object.get_mut("data").and_then(Value::as_object_mut) {
        data.insert("character_book".to_string(), normalized);
        return Ok(());
    }
    object.insert("character_book".to_string(), normalized);
    Ok(())
}

pub fn linked_world_name(card: &Value) -> Option<String> {
    let name = card
        .pointer("/data/extensions/world")
        .and_then(Value::as_str)
        .or_else(|| card.pointer("/extensions/world").and_then(Value::as_str))
        .map(str::trim)
        .filter(|name| !name.is_empty())?;
    Some(name.to_string())
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CharacterBookEntryDraft {
    pub id: String,
    pub comment: String,
    pub keys: Vec<String>,
    pub secondary_keys: Vec<String>,
    pub content: String,
    pub enabled: bool,
    pub constant: bool,
    pub selective: bool,
    pub order: f64,
    pub position: i32,
    pub depth: f64,
    pub probability: f64,
    pub raw: Value,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CharacterBookDraft {
    pub name: String,
    pub description: String,
    pub scan_depth: Option<f64>,
    pub token_budget: Option<f64>,
    pub recursive_scanning: bool,
    pub entries: Vec<CharacterBookEntryDraft>,
    pub raw: Value,
}

fn draft_record(value: Option<&Value>) -> Map<String, Value> {
    value
        .and_then(Value::as_object)
        .cloned()
        .unwrap_or_default()
}

fn draft_present<'a>(object: &'a Map<String, Value>, key: &str) -> Option<&'a Value> {
    object.get(key).filter(|value| !value.is_null())
}

fn draft_string(value: Option<&Value>) -> String {
    value.and_then(Value::as_str).unwrap_or("").to_string()
}

fn draft_number(value: Option<&Value>, fallback: f64) -> f64 {
    match value {
        Some(Value::Number(number)) => number
            .as_f64()
            .filter(|value| value.is_finite())
            .unwrap_or(fallback),
        Some(Value::String(text)) if !text.trim().is_empty() => text
            .trim()
            .parse::<f64>()
            .ok()
            .filter(|value| value.is_finite())
            .unwrap_or(fallback),
        _ => fallback,
    }
}

fn draft_optional_number(value: Option<&Value>) -> Option<f64> {
    match value {
        Some(Value::Number(number)) => number.as_f64().filter(|value| value.is_finite()),
        Some(Value::String(text)) if !text.trim().is_empty() => text
            .trim()
            .parse::<f64>()
            .ok()
            .filter(|value| value.is_finite()),
        _ => None,
    }
}

fn draft_bool(value: Option<&Value>, fallback: bool) -> bool {
    match value {
        Some(Value::Bool(value)) => *value,
        Some(Value::Number(number)) => number.as_f64().is_some_and(|value| value != 0.0),
        Some(Value::String(text)) => match text.trim().to_ascii_lowercase().as_str() {
            "true" | "1" | "yes" => true,
            "false" | "0" | "no" => false,
            _ => fallback,
        },
        _ => fallback,
    }
}

fn draft_string_list(value: Option<&Value>) -> Vec<String> {
    match value {
        Some(Value::Array(items)) => items
            .iter()
            .map(|item| match item {
                Value::String(text) => text.trim().to_string(),
                Value::Number(number) => number.to_string(),
                Value::Bool(value) => value.to_string(),
                Value::Null => String::new(),
                _ => String::new(),
            })
            .filter(|item| !item.is_empty())
            .collect(),
        Some(Value::String(text)) => text
            .split([',', '，', '\n'])
            .map(str::trim)
            .filter(|item| !item.is_empty())
            .map(ToString::to_string)
            .collect(),
        _ => Vec::new(),
    }
}

fn draft_scalar_text(value: Option<&Value>, fallback: &str) -> String {
    match value {
        Some(Value::String(text)) => text.clone(),
        Some(Value::Number(number)) => number.to_string(),
        Some(Value::Bool(value)) => value.to_string(),
        _ => fallback.to_string(),
    }
}

fn draft_position(raw_position: Option<&Value>, extensions: &Map<String, Value>) -> i32 {
    match raw_position {
        Some(Value::String(text)) => {
            if text.trim() == "after_char" {
                1
            } else {
                0
            }
        }
        Some(Value::Number(number)) => number
            .as_f64()
            .filter(|value| value.is_finite())
            .map(|value| value.trunc() as i32)
            .unwrap_or(0),
        _ => draft_number(extensions.get("position"), 0.0).trunc() as i32,
    }
}

fn draft_entry(value: &Value, index: usize) -> CharacterBookEntryDraft {
    let record = draft_record(Some(value));
    let extensions = draft_record(record.get("extensions"));
    let position = draft_position(
        record.get("position").filter(|value| !value.is_null()),
        &extensions,
    );
    let enabled = match record.get("enabled") {
        Some(Value::Bool(value)) => *value,
        _ => {
            !(draft_bool(draft_present(&record, "disabled"), false)
                || draft_bool(draft_present(&record, "disable"), false))
        }
    };
    let id = match draft_present(&record, "id").or_else(|| draft_present(&record, "uid")) {
        Some(value) => draft_scalar_text(Some(value), &index.to_string()),
        None => index.to_string(),
    };
    let comment_value = record
        .get("comment")
        .filter(|value| !value.is_null())
        .or_else(|| record.get("name").filter(|value| !value.is_null()));
    let keys_value = record
        .get("keys")
        .filter(|value| !value.is_null())
        .or_else(|| record.get("key").filter(|value| !value.is_null()));
    let secondary_value = ["secondary_keys", "keysecondary", "secondaryKeys"]
        .iter()
        .find_map(|key| draft_present(&record, key));
    let depth_value =
        draft_present(&extensions, "depth").or_else(|| draft_present(&record, "depth"));
    let probability_value =
        draft_present(&extensions, "probability").or_else(|| draft_present(&record, "probability"));
    let order_value =
        draft_present(&record, "insertion_order").or_else(|| draft_present(&record, "order"));
    CharacterBookEntryDraft {
        id,
        comment: draft_string(comment_value),
        keys: draft_string_list(keys_value),
        secondary_keys: draft_string_list(secondary_value),
        content: draft_string(draft_present(&record, "content")),
        enabled,
        constant: draft_bool(draft_present(&record, "constant"), false),
        selective: draft_bool(draft_present(&record, "selective"), false),
        order: draft_number(order_value, 100.0),
        position,
        depth: draft_number(depth_value, 4.0),
        probability: draft_number(probability_value, 100.0),
        raw: Value::Object(record),
    }
}

/// Converts a SillyTavern/character-card book value into the editor draft model.
pub fn character_book_draft_from_value(book: &Value, character_name: &str) -> CharacterBookDraft {
    let record = match book.as_object() {
        Some(object) => object.clone(),
        None => {
            return CharacterBookDraft {
                name: format!("{character_name} 的世界书"),
                description: String::new(),
                scan_depth: None,
                token_budget: None,
                recursive_scanning: false,
                entries: Vec::new(),
                raw: json!({ "extensions": {} }),
            };
        }
    };
    let entries_values: Vec<&Value> = match record.get("entries") {
        Some(Value::Array(items)) => items.iter().collect(),
        Some(Value::Object(map)) => map.values().collect(),
        _ => Vec::new(),
    };
    let name = {
        let raw_name = draft_string(draft_present(&record, "name"));
        if raw_name.is_empty() {
            format!("{character_name} 的世界书")
        } else {
            raw_name
        }
    };
    let scan_depth = draft_optional_number(
        draft_present(&record, "scan_depth").or_else(|| draft_present(&record, "scanDepth")),
    );
    let token_budget = draft_optional_number(
        draft_present(&record, "token_budget").or_else(|| draft_present(&record, "tokenBudget")),
    );
    let recursive_scanning = draft_bool(
        draft_present(&record, "recursive_scanning")
            .or_else(|| draft_present(&record, "recursiveScanning")),
        false,
    );
    CharacterBookDraft {
        name,
        description: draft_string(draft_present(&record, "description")),
        scan_depth,
        token_budget,
        recursive_scanning,
        entries: entries_values
            .into_iter()
            .enumerate()
            .map(|(index, value)| draft_entry(value, index))
            .collect(),
        raw: Value::Object(record),
    }
}

/// Converts an editor draft back into a normalized character-book object.
pub fn character_book_value_from_draft(draft: &Value) -> Result<Value, String> {
    let object = draft
        .as_object()
        .ok_or_else(|| "角色世界书草稿需要是对象".to_string())?;
    let raw = draft_record(object.get("raw"));
    let mut book = raw.clone();
    let name = draft_string(object.get("name")).trim().to_string();
    let description = draft_string(object.get("description")).trim().to_string();
    let recursive_scanning = draft_bool(
        object
            .get("recursiveScanning")
            .or_else(|| object.get("recursive_scanning")),
        false,
    );
    let extensions = draft_record(raw.get("extensions"));
    let mut entries = Vec::new();
    if let Some(items) = object.get("entries").and_then(Value::as_array) {
        for (index, item) in items.iter().enumerate() {
            let entry = item
                .as_object()
                .ok_or_else(|| "角色世界书条目需要是对象".to_string())?;
            let entry_raw = draft_record(entry.get("raw"));
            let extension_raw = draft_record(entry_raw.get("extensions"));
            let mut output = entry_raw.clone();
            let numeric_id = match draft_present(entry, "id") {
                Some(Value::Number(number)) => number.as_f64(),
                Some(Value::String(text)) => {
                    let trimmed = text.trim();
                    if trimmed.is_empty() {
                        Some(0.0)
                    } else {
                        trimmed.parse::<f64>().ok()
                    }
                }
                _ => None,
            };
            let id = match numeric_id {
                Some(value) if value.is_finite() && value.fract() == 0.0 => {
                    json!(value as i64)
                }
                _ => json!(index),
            };
            let comment = draft_string(entry.get("comment"));
            let keys = draft_string_list(entry.get("keys"));
            let secondary_keys = draft_string_list(entry.get("secondaryKeys"));
            let content = draft_string(entry.get("content"));
            let enabled = draft_bool(entry.get("enabled"), false);
            let constant = draft_bool(entry.get("constant"), false);
            let selective = draft_bool(entry.get("selective"), false);
            let order = draft_number(entry.get("order"), 100.0).trunc() as i64;
            let position_number = draft_number(entry.get("position"), 0.0).trunc() as i64;
            let position = if position_number == 0 {
                "before_char"
            } else {
                "after_char"
            };
            let depth = draft_number(entry.get("depth"), 4.0).trunc() as i64;
            let probability = draft_number(entry.get("probability"), 100.0);
            let mut extensions_out = extension_raw.clone();
            extensions_out.insert("position".to_string(), json!(position_number));
            extensions_out.insert("depth".to_string(), json!(depth));
            extensions_out.insert("probability".to_string(), json!(probability));
            extensions_out.insert("useProbability".to_string(), json!(true));
            let display_index = extension_raw
                .get("display_index")
                .filter(|value| value.is_number())
                .cloned()
                .unwrap_or_else(|| json!(index));
            extensions_out.insert("display_index".to_string(), display_index);
            output.insert("id".to_string(), id);
            output.insert("name".to_string(), json!(comment));
            output.insert("comment".to_string(), json!(comment));
            output.insert("keys".to_string(), json!(keys));
            output.insert("secondary_keys".to_string(), json!(secondary_keys));
            output.insert("content".to_string(), json!(content));
            output.insert("enabled".to_string(), json!(enabled));
            output.insert("constant".to_string(), json!(constant));
            output.insert("selective".to_string(), json!(selective));
            output.insert("insertion_order".to_string(), json!(order));
            output.insert("position".to_string(), json!(position));
            output.insert("extensions".to_string(), Value::Object(extensions_out));
            entries.push(Value::Object(output));
        }
    }
    book.insert("name".to_string(), json!(name));
    book.insert("description".to_string(), json!(description));
    book.insert("recursive_scanning".to_string(), json!(recursive_scanning));
    book.insert("extensions".to_string(), Value::Object(extensions));
    book.insert("entries".to_string(), Value::Array(entries));
    if object.get("scanDepth").is_none_or(Value::is_null) {
        book.remove("scan_depth");
    } else {
        let value = draft_number(object.get("scanDepth"), 0.0).trunc() as i64;
        book.insert("scan_depth".to_string(), json!(value));
    }
    if object.get("tokenBudget").is_none_or(Value::is_null) {
        book.remove("token_budget");
    } else {
        let value = draft_number(object.get("tokenBudget"), 0.0).trunc() as i64;
        book.insert("token_budget".to_string(), json!(value));
    }
    Ok(Value::Object(book))
}

/// Normalizes the character-book entry editor draft (raw text inputs) into a
/// typed `CharacterBookEntryDraft`-compatible value.
pub fn normalize_character_book_entry_draft(value: &Value) -> Result<Value, String> {
    let object = value
        .as_object()
        .ok_or_else(|| "角色世界书条目草稿需要是对象".to_string())?;
    let text = |key: &str| -> String { draft_string(object.get(key)) };
    let keys = draft_string_list(object.get("keys").or_else(|| object.get("key")));
    let secondary_keys = draft_string_list(
        object
            .get("secondaryKeys")
            .or_else(|| object.get("secondary_keys"))
            .or_else(|| object.get("keysecondary")),
    );
    let order = draft_number(object.get("order"), 100.0).trunc() as i64;
    let depth = draft_number(object.get("depth"), 4.0).trunc() as i64;
    let probability = draft_number(object.get("probability"), 100.0);
    let position = draft_number(object.get("position"), 0.0).trunc() as i64;
    Ok(json!({
        "id": text("id"),
        "comment": text("comment").trim(),
        "keys": keys,
        "secondaryKeys": secondary_keys,
        "content": text("content"),
        "enabled": draft_bool(object.get("enabled"), true),
        "constant": draft_bool(object.get("constant"), false),
        "selective": draft_bool(object.get("selective"), false),
        "order": order,
        "position": position,
        "depth": depth,
        "probability": probability,
        "raw": Value::Object(draft_record(object.get("raw"))),
    }))
}

pub fn next_character_book_entry_id(entries: &Value) -> String {
    let mut highest = -1_i64;
    if let Some(items) = entries.as_array() {
        for entry in items {
            let parsed = match entry.get("id") {
                Some(Value::Number(number)) => number.as_f64(),
                Some(Value::String(text)) => {
                    let trimmed = text.trim();
                    if trimmed.is_empty() {
                        Some(0.0)
                    } else {
                        trimmed.parse::<f64>().ok()
                    }
                }
                _ => None,
            };
            if let Some(value) = parsed
                && value.is_finite()
                && value.fract() == 0.0
            {
                highest = highest.max(value as i64);
            }
        }
    }
    (highest + 1).to_string()
}

#[cfg(test)]
pub async fn save_world_sync(
    root: &std::path::Path,
    card: &Value,
    book: &Value,
) -> Result<Option<String>, String> {
    let Some(world_name) = linked_world_name(card) else {
        return Ok(None);
    };
    let path = world_book_path(root, &world_name)?;
    let existing = match tokio::fs::read_to_string(&path).await {
        Ok(raw) => serde_json::from_str::<Value>(&raw).ok(),
        Err(_) => None,
    };
    let document = book_to_world_document(book, existing.as_ref())?;
    if let Some(parent) = path.parent() {
        tokio::fs::create_dir_all(parent)
            .await
            .map_err(|error| error.to_string())?;
    }
    let output = serde_json::to_string_pretty(&document).map_err(|error| error.to_string())?;
    tokio::fs::write(&path, output)
        .await
        .map_err(|error| error.to_string())?;
    Ok(Some(world_name))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_book() -> Value {
        json!({
            "name": "遗迹世界书",
            "description": "测试用",
            "scan_depth": 4,
            "token_budget": 512,
            "recursive_scanning": false,
            "extensions": { "custom": true },
            "entries": [
                {
                    "id": 7,
                    "keys": ["遗迹", "ruins"],
                    "secondary_keys": ["夜晚"],
                    "comment": "遗迹入口",
                    "content": "古老的遗迹在薄雾中若隐若现。",
                    "enabled": true,
                    "constant": false,
                    "selective": true,
                    "insertion_order": 120,
                    "position": "after_char",
                    "extensions": {
                        "position": 1,
                        "depth": 3,
                        "probability": 80,
                        "useProbability": true,
                        "selectiveLogic": 2,
                        "group": "地点",
                        "group_weight": 200
                    }
                }
            ]
        })
    }

    #[test]
    fn normalization_preserves_fields_and_fills_defaults() {
        let book = normalize_character_book(&json!({
            "name": " 名称 ",
            "entries": [
                {
                    "keys": "a, b",
                    "content": "内容",
                    "disable": true,
                    "order": 42
                }
            ]
        }))
        .expect("normalized");
        assert_eq!(book["name"], "名称");
        assert_eq!(book["description"], "");
        assert!(book["extensions"].is_object());
        let entry = &book["entries"][0];
        assert_eq!(entry["keys"], json!(["a", "b"]));
        assert_eq!(entry["enabled"], false);
        assert_eq!(entry["insertion_order"], 42);
        assert_eq!(entry["position"], "before_char");
        assert_eq!(entry["extensions"]["depth"], 4);
        assert!(normalize_character_book(&json!({"entries": {}})).is_err());
    }

    #[test]
    fn card_book_update_preserves_other_card_fields() {
        let mut card = json!({
            "spec": "chara_card_v2",
            "spec_version": "2.0",
            "data": {
                "name": "角色",
                "description": "简介",
                "extensions": { "world": "遗迹世界书" },
                "character_book": null
            }
        });
        let book = normalize_character_book(&sample_book()).expect("book");
        apply_character_book(&mut card, &book).expect("apply");
        assert_eq!(card["data"]["name"], "角色");
        assert_eq!(card["data"]["extensions"]["world"], "遗迹世界书");
        assert_eq!(card["data"]["character_book"]["entries"][0]["id"], 7);
        assert_eq!(linked_world_name(&card).as_deref(), Some("遗迹世界书"));
    }

    #[test]
    fn book_converts_to_world_entries_compatible_with_world_parser() {
        let book = sample_book();
        let world = book_to_world_document(&book, None).expect("world");
        let entries = crate::world_info::parse_world_entries(&world, "遗迹世界书");
        assert_eq!(entries.len(), 1);
        let entry = &entries[0];
        assert_eq!(entry.uid, "7");
        assert_eq!(entry.comment, "遗迹入口");
        assert_eq!(entry.content, "古老的遗迹在薄雾中若隐若现。");
        assert_eq!(entry.keys, vec!["遗迹", "ruins"]);
        assert_eq!(entry.secondary_keys, vec!["夜晚"]);
        assert_eq!(entry.order, 120.0);
        assert_eq!(entry.position, 1);
        assert_eq!(entry.depth, 3);
        assert_eq!(entry.probability, 80.0);
        assert_eq!(entry.selective_logic, 2);
        assert_eq!(entry.group, "地点");
        assert_eq!(entry.group_weight, 200.0);
        assert!(!entry.disabled);
        assert!(entry.selective);
        assert_eq!(world["originalData"]["name"], "遗迹世界书");
    }

    #[tokio::test]
    async fn world_sync_updates_linked_file() {
        let root = std::env::temp_dir().join(format!("tavern-book-{}", crate::next_id()));
        let card = json!({
            "spec": "chara_card_v2",
            "spec_version": "2.0",
            "data": {
                "name": "角色",
                "extensions": { "world": "同步世界书" }
            }
        });
        let book = sample_book();
        let world = save_world_sync(&root, &card, &book)
            .await
            .expect("sync")
            .expect("linked");
        assert_eq!(world, "同步世界书");
        let path = world_book_path(&root, &world).expect("path");
        let raw = tokio::fs::read_to_string(&path).await.expect("world file");
        let document: Value = serde_json::from_str(&raw).expect("world json");
        let entries = crate::world_info::parse_world_entries(&document, &world);
        assert_eq!(entries.len(), 1);
        assert_eq!(entries[0].comment, "遗迹入口");
        let no_world = save_world_sync(&root, &json!({"data": {"extensions": {}}}), &book)
            .await
            .expect("no world");
        assert!(no_world.is_none());
        let _ = tokio::fs::remove_dir_all(root).await;
    }

    #[test]
    fn draft_roundtrip_serializes_extensions_and_optional_depth() {
        let book = json!({
            "name": " 书 ",
            "description": " 描述 ",
            "scan_depth": 6,
            "token_budget": null,
            "recursive_scanning": true,
            "extensions": { "custom": 1 },
            "entries": [
                {
                    "id": 2,
                    "name": "旧名",
                    "comment": "条目",
                    "keys": "a, b",
                    "secondary_keys": ["c"],
                    "content": "内容",
                    "disable": true,
                    "order": 7,
                    "position": "after_char",
                    "extensions": { "depth": 3, "probability": 55, "display_index": 9 }
                }
            ]
        });
        let draft = character_book_draft_from_value(&book, "角色");
        assert_eq!(draft.name, " 书 ");
        assert_eq!(draft.entries.len(), 1);
        assert_eq!(draft.entries[0].id, "2");
        assert_eq!(draft.entries[0].keys, vec!["a", "b"]);
        assert_eq!(draft.entries[0].position, 1);
        assert!(!draft.entries[0].enabled);
        let draft_value = serde_json::to_value(&draft).expect("draft json");
        let serialized = character_book_value_from_draft(&draft_value).expect("serialized");
        assert_eq!(serialized["name"], "书");
        assert_eq!(serialized["description"], "描述");
        assert_eq!(serialized["scan_depth"], 6);
        assert!(serialized.get("token_budget").is_none());
        assert_eq!(serialized["recursive_scanning"], true);
        assert_eq!(serialized["extensions"]["custom"], 1);
        let entry = &serialized["entries"][0];
        assert_eq!(entry["id"], 2);
        assert_eq!(entry["name"], "条目");
        assert_eq!(entry["keys"], json!(["a", "b"]));
        assert_eq!(entry["secondary_keys"], json!(["c"]));
        assert_eq!(entry["insertion_order"], 7);
        assert_eq!(entry["position"], "after_char");
        assert_eq!(entry["enabled"], false);
        assert_eq!(entry["extensions"]["depth"], 3);
        assert_eq!(entry["extensions"]["probability"], 55.0);
        assert_eq!(entry["extensions"]["useProbability"], true);
        assert_eq!(entry["extensions"]["display_index"], 9);
        assert_eq!(
            next_character_book_entry_id(&json!([{ "id": "2" }, { "id": 5 }, { "id": "x" }])),
            "6"
        );
        let empty = character_book_draft_from_value(&Value::Null, "角色");
        assert_eq!(empty.name, "角色 的世界书");
        assert_eq!(next_character_book_entry_id(&json!([])), "0");
    }
}
