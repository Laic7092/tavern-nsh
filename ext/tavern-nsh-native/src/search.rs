use serde_json::{Value, json};

use crate::storage::AppState;

pub(crate) fn snippet_for(text: &str) -> String {
    let clean = text.split_whitespace().collect::<Vec<_>>().join(" ");
    let mut chars: Vec<char> = clean.chars().collect();
    if chars.len() > 120 {
        chars.truncate(120);
        chars.push('…');
    }
    chars.into_iter().collect()
}

pub(crate) fn contains_query(text: &str, needle: &str) -> bool {
    !needle.is_empty() && text.to_lowercase().contains(needle)
}

pub(crate) fn first_chat_match(raw: &str, needle: &str) -> Option<String> {
    for line in raw.lines().skip(1) {
        let Ok(message) = serde_json::from_str::<Value>(line) else {
            continue;
        };
        let Some(text) = message.get("mes").and_then(Value::as_str) else {
            continue;
        };
        if contains_query(text, needle) {
            return Some(snippet_for(text));
        }
    }
    None
}

fn collect_search_chats(root: &std::path::Path, needle: &str, results: &mut Vec<Value>) {
    let chats_dir = root.join("default-user").join("chats");
    let Ok(character_entries) = std::fs::read_dir(&chats_dir) else {
        return;
    };
    let mut character_dirs: Vec<_> = character_entries
        .filter_map(Result::ok)
        .filter(|entry| entry.path().is_dir())
        .collect();
    character_dirs.sort_by_key(|entry| entry.path());
    for character_entry in character_dirs {
        if results.len() >= 80 {
            return;
        }
        let character = character_entry.file_name().to_string_lossy().to_string();
        let Ok(chat_entries) = std::fs::read_dir(character_entry.path()) else {
            continue;
        };
        let mut chat_files: Vec<_> = chat_entries
            .filter_map(Result::ok)
            .filter(|entry| {
                entry
                    .path()
                    .extension()
                    .and_then(|ext| ext.to_str())
                    .is_some_and(|ext| ext.eq_ignore_ascii_case("jsonl"))
            })
            .collect();
        chat_files.sort_by_key(|entry| entry.path());
        let mut tree_links: Vec<crate::chat_ops::ChatTreeLink> = Vec::new();
        for entry in &chat_files {
            let file_name = entry.file_name().to_string_lossy().to_string();
            let Ok(raw) = std::fs::read_to_string(entry.path()) else {
                continue;
            };
            let Some(header) = raw
                .lines()
                .next()
                .and_then(|line| serde_json::from_str::<Value>(line).ok())
            else {
                continue;
            };
            let identity = crate::chat_ops::chat_identity_from_header(&header);
            tree_links.push(crate::chat_ops::ChatTreeLink {
                file_name,
                id: identity.id,
                parent_id: identity.parent_id,
            });
        }
        for chat_entry in chat_files {
            if results.len() >= 80 {
                return;
            }
            let file_name = chat_entry.file_name().to_string_lossy().to_string();
            let Ok(raw) = std::fs::read_to_string(chat_entry.path()) else {
                continue;
            };
            let mut hits = 0;
            for (line_index, line) in raw.lines().enumerate().skip(1) {
                if hits >= 5 || results.len() >= 80 {
                    break;
                }
                let Ok(message) = serde_json::from_str::<Value>(line) else {
                    continue;
                };
                let Some(text) = message.get("mes").and_then(Value::as_str) else {
                    continue;
                };
                if !contains_query(text, needle) {
                    continue;
                }
                hits += 1;
                let sender = message.get("name").and_then(Value::as_str).unwrap_or("");
                let path = crate::chat_ops::chat_tree_path(&file_name, &tree_links);
                let path_suffix = if path.contains(" / ") {
                    format!(" · {path}")
                } else {
                    String::new()
                };
                let subtitle = if sender.is_empty() {
                    format!("聊天{path_suffix}")
                } else {
                    format!("聊天 · {sender}{path_suffix}")
                };
                results.push(json!({
                    "id": format!("chat:{character}:{file_name}:{}", line_index - 1),
                    "kind": "chat",
                    "title": format!("{character} · {file_name}"),
                    "subtitle": subtitle,
                    "snippet": snippet_for(text),
                    "character": character,
                    "file": file_name,
                    "path": path,
                    "message_index": line_index - 1
                }));
            }
        }
    }
}

fn collect_search_worlds(root: &std::path::Path, needle: &str, results: &mut Vec<Value>) {
    let worlds_dir = root.join("default-user").join("worlds");
    let Ok(entries) = std::fs::read_dir(&worlds_dir) else {
        return;
    };
    let mut files: Vec<_> = entries
        .filter_map(Result::ok)
        .filter(|entry| {
            entry
                .path()
                .extension()
                .and_then(|ext| ext.to_str())
                .is_some_and(|ext| ext.eq_ignore_ascii_case("json"))
        })
        .collect();
    files.sort_by_key(|entry| entry.path());
    for file_entry in files {
        if results.len() >= 80 {
            return;
        }
        let path = file_entry.path();
        let book_name = path
            .file_stem()
            .and_then(|stem| stem.to_str())
            .unwrap_or("")
            .to_string();
        let Ok(raw) = std::fs::read_to_string(&path) else {
            continue;
        };
        let Ok(document) = serde_json::from_str::<Value>(&raw) else {
            continue;
        };
        let Some(entries_value) = document.get("entries") else {
            continue;
        };
        let mut values: Vec<&Value> = Vec::new();
        match entries_value {
            Value::Array(list) => values.extend(list.iter()),
            Value::Object(map) => values.extend(map.values()),
            _ => continue,
        }
        for (index, entry) in values.into_iter().enumerate() {
            if results.len() >= 80 {
                return;
            }
            let comment = entry
                .get("comment")
                .or_else(|| entry.get("name"))
                .and_then(Value::as_str)
                .unwrap_or("");
            let content = entry.get("content").and_then(Value::as_str).unwrap_or("");
            let keys: Vec<String> = entry
                .get("key")
                .or_else(|| entry.get("keys"))
                .map(|value| match value {
                    Value::Array(list) => list
                        .iter()
                        .filter_map(Value::as_str)
                        .map(str::to_string)
                        .collect(),
                    Value::String(text) => text
                        .split(',')
                        .map(|key| key.trim().to_string())
                        .filter(|key| !key.is_empty())
                        .collect(),
                    _ => Vec::new(),
                })
                .unwrap_or_default();
            let matched = if contains_query(comment, needle) {
                Some(comment)
            } else if contains_query(content, needle) {
                Some(content)
            } else {
                keys.iter()
                    .find(|key| contains_query(key, needle))
                    .map(String::as_str)
            };
            let Some(matched) = matched else {
                continue;
            };
            let entry_id = entry
                .get("uid")
                .and_then(|value| {
                    value
                        .as_str()
                        .map(str::to_string)
                        .or_else(|| value.as_i64().map(|uid| uid.to_string()))
                })
                .unwrap_or_else(|| index.to_string());
            results.push(json!({
                "id": format!("world:{book_name}:{entry_id}"),
                "kind": "world",
                "title": if comment.trim().is_empty() { format!("{book_name} · #{entry_id}") } else { comment.to_string() },
                "subtitle": format!("世界书 · {book_name}"),
                "snippet": snippet_for(if content.trim().is_empty() { matched } else { content }),
                "book": book_name,
                "entry_id": entry_id
            }));
        }
    }
}

fn collect_search_quick_replies(root: &std::path::Path, needle: &str, results: &mut Vec<Value>) {
    let dir = root.join("default-user").join("QuickReplies");
    let Ok(entries) = std::fs::read_dir(&dir) else {
        return;
    };
    let mut files: Vec<_> = entries
        .filter_map(Result::ok)
        .filter(|entry| {
            entry
                .path()
                .extension()
                .and_then(|ext| ext.to_str())
                .is_some_and(|ext| ext.eq_ignore_ascii_case("json"))
        })
        .collect();
    files.sort_by_key(|entry| entry.path());
    for file_entry in files {
        if results.len() >= 80 {
            return;
        }
        let path = file_entry.path();
        let file_name = path
            .file_name()
            .and_then(|name| name.to_str())
            .unwrap_or("")
            .to_string();
        let Ok(raw) = std::fs::read_to_string(&path) else {
            continue;
        };
        let Ok(value) = serde_json::from_str::<Value>(&raw) else {
            continue;
        };
        let Some(set) = crate::quick_replies::quick_reply_set_from_value(&value, &file_name) else {
            continue;
        };
        for item in set.items {
            if results.len() >= 80 {
                return;
            }
            if !contains_query(&item.label, needle) && !contains_query(&item.message, needle) {
                continue;
            }
            results.push(json!({
                "id": format!("quickreply:{}:{}", set.name, item.id),
                "kind": "quickreply",
                "title": if item.label.trim().is_empty() { item.message.clone() } else { format!("{} · {}", set.name, item.label) },
                "subtitle": format!("快捷回复 · {}", set.name),
                "snippet": snippet_for(if contains_query(&item.label, needle) && !contains_query(&item.message, needle) { &item.label } else { &item.message }),
                "set_name": set.name,
                "qr_id": item.id
            }));
        }
    }
}

pub(crate) async fn build_global_search_results(
    state: &AppState,
    query: &str,
) -> Result<Vec<Value>, String> {
    let needle = query.trim().to_lowercase();
    if needle.is_empty() {
        return Ok(Vec::new());
    }
    let mut results: Vec<Value> = Vec::new();
    let characters = state.list_characters().await?;
    for character in characters {
        if results.len() >= 80 {
            break;
        }
        let fields: [&str; 8] = [
            &character.name,
            &character.description,
            &character.personality,
            &character.scenario,
            &character.creator,
            &character.creator_notes,
            &character.system_prompt,
            &character.first_mes,
        ];
        let mut matched = fields
            .iter()
            .copied()
            .find(|field| contains_query(field, &needle));
        if matched.is_none() {
            matched = character
                .tags
                .iter()
                .find(|tag| contains_query(tag, &needle))
                .map(String::as_str);
        }
        let Some(text) = matched else {
            continue;
        };
        results.push(json!({
            "id": format!("character:{}", character.avatar),
            "kind": "character",
            "title": character.name,
            "subtitle": "角色",
            "snippet": snippet_for(if text.trim().is_empty() { &character.name } else { text }),
            "avatar": character.avatar
        }));
    }
    collect_search_chats(&state.root, &needle, &mut results);
    collect_search_worlds(&state.root, &needle, &mut results);
    collect_search_quick_replies(&state.root, &needle, &mut results);
    Ok(results)
}
