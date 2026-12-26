use std::path::{Path, PathBuf};

use serde::Serialize;
use serde_json::{Value, json};

use crate::storage::safe_stem;

#[derive(Clone, Debug, Serialize)]
pub(crate) struct QuickReplyItemView {
    pub id: String,
    pub label: String,
    pub message: String,
    pub enabled: bool,
}

#[derive(Clone, Debug, Serialize)]
pub(crate) struct QuickReplySetView {
    pub name: String,
    pub file_name: String,
    pub items: Vec<QuickReplyItemView>,
}

fn sets_dir(root: &Path) -> PathBuf {
    root.join("default-user").join("QuickReplies")
}

/// Converts the editor's simple `{ name, items }` payload (or an already
/// SillyTavern-shaped `qrList` payload) into the persisted ST quick-reply shape.
pub fn normalize_quick_reply_set(value: &Value) -> Result<(String, Value), String> {
    let object = value
        .as_object()
        .ok_or_else(|| "快捷回复集格式无效".to_string())?;
    let name = object
        .get("name")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|name| !name.is_empty())
        .ok_or_else(|| "快捷回复集名称不能为空".to_string())?
        .to_string();
    let input_items = object
        .get("qrList")
        .or_else(|| object.get("qr_list"))
        .or_else(|| object.get("items"))
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default();
    let mut output = object.clone();
    output.remove("items");
    output.remove("qr_list");
    output.insert("name".to_string(), json!(name));
    for field in ["disableSend", "placeBeforeInput", "injectInput"] {
        output
            .entry(field.to_string())
            .or_insert_with(|| json!(false));
    }
    let items: Vec<Value> = input_items
        .iter()
        .enumerate()
        .filter_map(|(index, item)| {
            let item = item.as_object()?;
            Some(json!({
                "id": index + 1,
                "label": item
                    .get("label")
                    .and_then(Value::as_str)
                    .unwrap_or("")
                    .trim(),
                "message": item
                    .get("message")
                    .and_then(Value::as_str)
                    .unwrap_or(""),
                "enabled": item
                    .get("enabled")
                    .and_then(Value::as_bool)
                    .unwrap_or(true),
            }))
        })
        .collect();
    output.insert("qrList".to_string(), Value::Array(items));
    Ok((name, Value::Object(output)))
}

pub fn next_quick_reply_item_id(items: &Value) -> String {
    let highest = items
        .as_array()
        .map(|items| {
            items
                .iter()
                .filter_map(|item| {
                    let id = item.get("id")?;
                    match id {
                        Value::Number(number) => number.as_f64(),
                        Value::String(text) => text.trim().parse::<f64>().ok(),
                        _ => None,
                    }
                    .filter(|value| value.is_finite())
                })
                .fold(0.0_f64, f64::max)
        })
        .unwrap_or(0.0);
    if highest.fract() == 0.0 {
        (highest as i64 + 1).to_string()
    } else {
        (highest + 1.0).to_string()
    }
}

pub(crate) fn quick_reply_set_from_value(
    value: &Value,
    fallback_name: &str,
) -> Option<QuickReplySetView> {
    let object = value.as_object()?;
    let name = object
        .get("name")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|name| !name.is_empty())
        .unwrap_or(fallback_name)
        .to_string();
    let items = object
        .get("qrList")
        .or_else(|| object.get("qr_list"))
        .and_then(Value::as_array)
        .map(|list| {
            list.iter()
                .enumerate()
                .filter_map(|(index, item)| {
                    let item = item.as_object()?;
                    let id = match item.get("id") {
                        Some(Value::String(text)) => text.clone(),
                        Some(Value::Number(number)) => number.to_string(),
                        _ => (index + 1).to_string(),
                    };
                    let label = item
                        .get("label")
                        .and_then(Value::as_str)
                        .unwrap_or("")
                        .to_string();
                    let message = item
                        .get("message")
                        .and_then(Value::as_str)
                        .unwrap_or("")
                        .to_string();
                    let enabled = item.get("enabled").and_then(Value::as_bool).unwrap_or(true);
                    Some(QuickReplyItemView {
                        id,
                        label,
                        message,
                        enabled,
                    })
                })
                .collect()
        })
        .unwrap_or_default();
    Some(QuickReplySetView {
        name,
        file_name: String::new(),
        items,
    })
}

pub(crate) async fn list_sets_from_dir(dir: &Path) -> Result<Vec<QuickReplySetView>, String> {
    let mut sets: Vec<QuickReplySetView> = Vec::new();
    let mut entries = match tokio::fs::read_dir(dir).await {
        Ok(entries) => entries,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(sets),
        Err(error) => return Err(error.to_string()),
    };
    while let Some(entry) = entries
        .next_entry()
        .await
        .map_err(|error| error.to_string())?
    {
        let path = entry.path();
        if path
            .extension()
            .and_then(|ext| ext.to_str())
            .map(|ext| !ext.eq_ignore_ascii_case("json"))
            .unwrap_or(true)
        {
            continue;
        }
        let Ok(raw) = tokio::fs::read_to_string(&path).await else {
            continue;
        };
        let Ok(value) = serde_json::from_str::<Value>(&raw) else {
            continue;
        };
        let file_name = path
            .file_name()
            .and_then(|name| name.to_str())
            .unwrap_or("")
            .to_string();
        let fallback = path
            .file_stem()
            .and_then(|name| name.to_str())
            .unwrap_or("")
            .to_string();
        if let Some(mut view) = quick_reply_set_from_value(&value, &fallback) {
            view.file_name = file_name;
            sets.push(view);
        }
    }
    sets.sort_by(|left, right| {
        left.name
            .cmp(&right.name)
            .then_with(|| left.file_name.cmp(&right.file_name))
    });
    Ok(sets)
}

pub async fn list_sets(root: &Path) -> Result<String, String> {
    let sets = list_sets_from_dir(&sets_dir(root)).await?;
    serde_json::to_string(&sets).map_err(|error| error.to_string())
}

pub async fn save_set(root: &Path, value: Value) -> Result<String, String> {
    let (name, normalized) = normalize_quick_reply_set(&value)?;
    let dir = sets_dir(root);
    tokio::fs::create_dir_all(&dir)
        .await
        .map_err(|error| error.to_string())?;
    let file_name = format!("{}.json", safe_stem(&name, "quick-reply"));
    let output = serde_json::to_string_pretty(&normalized).map_err(|error| error.to_string())?;
    tokio::fs::write(dir.join(file_name), output)
        .await
        .map_err(|error| error.to_string())?;
    let sets = list_sets_from_dir(&dir).await?;
    serde_json::to_string(&sets).map_err(|error| error.to_string())
}

pub async fn delete_set(root: &Path, name: &str) -> Result<String, String> {
    let dir = sets_dir(root);
    let sets = list_sets_from_dir(&dir).await?;
    let mut removed = false;
    for set in sets {
        if set.name == name || set.file_name == name {
            let path = dir.join(&set.file_name);
            if tokio::fs::remove_file(&path).await.is_ok() {
                removed = true;
                break;
            }
        }
    }
    if !removed {
        let path = dir.join(format!("{}.json", safe_stem(name, "quick-reply")));
        if tokio::fs::remove_file(&path).await.is_ok() {
            removed = true;
        }
    }
    if !removed {
        return Err("找不到快捷回复集".to_string());
    }
    let sets = list_sets_from_dir(&dir).await?;
    serde_json::to_string(&sets).map_err(|error| error.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalizes_sillytavern_shape_and_ids() {
        let (name, payload) = normalize_quick_reply_set(&json!({
            "name": " 常用 ",
            "items": [
                { "id": "9", "label": " 招呼 ", "message": "你好", "enabled": true },
                { "id": "3", "label": "告别", "message": "再见", "enabled": false }
            ]
        }))
        .expect("normalized");
        assert_eq!(name, "常用");
        assert_eq!(payload["name"], "常用");
        assert_eq!(payload["disableSend"], false);
        assert_eq!(payload["qrList"][0]["id"], 1);
        assert_eq!(payload["qrList"][0]["label"], "招呼");
        assert_eq!(payload["qrList"][1]["id"], 2);
        assert_eq!(payload["qrList"][1]["enabled"], false);
        assert!(payload.get("items").is_none());
    }

    #[test]
    fn next_id_matches_numeric_entries() {
        assert_eq!(
            next_quick_reply_item_id(&json!([{ "id": "1" }, { "id": 4 }, { "id": "x" }])),
            "5"
        );
        assert_eq!(next_quick_reply_item_id(&json!([])), "1");
    }

    #[tokio::test]
    async fn saves_and_lists_quick_reply_sets() {
        let root = std::env::temp_dir().join(format!("tavern-qr-{}", crate::next_id()));
        let saved = save_set(
            &root,
            json!({
                "name": "测试集",
                "items": [{ "label": "嗨", "message": "你好", "enabled": true }]
            }),
        )
        .await
        .expect("save");
        assert!(saved.contains("测试集"));
        assert!(saved.contains("\"id\":\"1\""));
        let listed = list_sets(&root).await.expect("list");
        assert!(listed.contains("嗨"));
        let remaining = delete_set(&root, "测试集").await.expect("delete");
        assert_eq!(remaining, "[]");
        let _ = tokio::fs::remove_dir_all(root).await;
    }
}
