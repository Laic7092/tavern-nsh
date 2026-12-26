use std::path::{Component, Path};
use std::time::{SystemTime, UNIX_EPOCH};

use base64::{Engine as _, engine::general_purpose::STANDARD as BASE64};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use crate::storage::{CONFIG_RELATIVE_PATH, config_path_for};

const BACKUP_FORMAT: &str = "tavern-nsh-backup";
const BACKUP_VERSION: u32 = 1;

#[derive(Serialize, Deserialize)]
struct BackupFile {
    path: String,
    size: u64,
    data: String,
}

#[derive(Serialize, Deserialize)]
struct BackupBundle {
    format: String,
    version: u32,
    created_at: u64,
    files: Vec<BackupFile>,
}

fn backup_relative_path(root: &Path, path: &Path) -> Option<String> {
    let relative = path.strip_prefix(root).ok()?;
    let mut parts: Vec<String> = Vec::new();
    for component in relative.components() {
        match component {
            Component::Normal(part) => parts.push(part.to_string_lossy().to_string()),
            _ => return None,
        }
    }
    if parts.is_empty() {
        None
    } else {
        Some(parts.join("/"))
    }
}

fn collect_backup_dir(
    root: &Path,
    dir: &Path,
    files: &mut Vec<(String, Vec<u8>)>,
) -> Result<(), String> {
    let mut entries: Vec<_> = std::fs::read_dir(dir)
        .map_err(|error| error.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|error| error.to_string())?;
    entries.sort_by_key(|entry| entry.path());
    for entry in entries {
        let file_type = entry.file_type().map_err(|error| error.to_string())?;
        if file_type.is_symlink() {
            continue;
        }
        let path = entry.path();
        if file_type.is_dir() {
            collect_backup_dir(root, &path, files)?;
            continue;
        }
        if !file_type.is_file() {
            continue;
        }
        let Some(relative) = backup_relative_path(root, &path) else {
            continue;
        };
        if relative == "default-user/secrets.json" {
            continue;
        }
        let data = std::fs::read(&path).map_err(|error| error.to_string())?;
        files.push((relative, data));
    }
    Ok(())
}

pub(crate) fn export_bundle(root: &Path) -> Result<String, String> {
    let mut files: Vec<(String, Vec<u8>)> = Vec::new();
    let user_dir = root.join("default-user");
    if user_dir.is_dir() {
        collect_backup_dir(root, &user_dir, &mut files)?;
    }
    let config = config_path_for(root);
    if config.is_file()
        && let Some(relative) = backup_relative_path(root, &config)
    {
        let data = std::fs::read(&config).map_err(|error| error.to_string())?;
        files.push((relative, data));
    }
    let app_dir = root.join("tavern-nsh");
    if app_dir.is_dir() {
        collect_backup_dir(root, &app_dir, &mut files)?;
    }
    files.sort_by(|left, right| left.0.cmp(&right.0));
    let created_at = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_millis() as u64)
        .unwrap_or(0);
    let bundle = BackupBundle {
        format: BACKUP_FORMAT.to_string(),
        version: BACKUP_VERSION,
        created_at,
        files: files
            .into_iter()
            .map(|(path, data)| BackupFile {
                path,
                size: data.len() as u64,
                data: BASE64.encode(data),
            })
            .collect(),
    };
    serde_json::to_string(&bundle).map_err(|error| error.to_string())
}

pub(crate) fn validate_backup_path(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() || trimmed.contains('\\') || trimmed.contains('\0') {
        return Err("备份文件路径无效".to_string());
    }
    let path = Path::new(trimmed);
    let mut parts: Vec<String> = Vec::new();
    for component in path.components() {
        match component {
            Component::Normal(part) => parts.push(part.to_string_lossy().to_string()),
            _ => return Err("备份文件路径无效".to_string()),
        }
    }
    if parts.is_empty() {
        return Err("备份文件路径无效".to_string());
    }
    let normalized = parts.join("/");
    if normalized != CONFIG_RELATIVE_PATH
        && !normalized.starts_with("default-user/")
        && !normalized.starts_with("tavern-nsh/")
    {
        return Err("备份包含不允许的路径".to_string());
    }
    if normalized == "default-user/secrets.json" {
        return Err("备份不能覆盖密钥文件".to_string());
    }
    Ok(normalized)
}

fn parse_bundle(payload: &str) -> Result<BackupBundle, String> {
    let bundle: BackupBundle =
        serde_json::from_str(payload).map_err(|error| format!("备份文件格式无效：{error}"))?;
    if bundle.format != BACKUP_FORMAT {
        return Err("不是 Tavern NSH 备份文件".to_string());
    }
    if bundle.version != BACKUP_VERSION {
        return Err(format!("不支持的备份版本：{}", bundle.version));
    }
    Ok(bundle)
}

pub(crate) fn decode_bundle(payload: &str) -> Result<Vec<(String, Vec<u8>)>, String> {
    let bundle = parse_bundle(payload)?;
    let mut files: Vec<(String, Vec<u8>)> = Vec::new();
    for file in bundle.files {
        let path = validate_backup_path(&file.path)?;
        let data = BASE64
            .decode(file.data.trim())
            .map_err(|_| "备份文件内容损坏".to_string())?;
        files.push((path, data));
    }
    Ok(files)
}

pub fn summarize_bundle(payload: &str) -> Result<Value, String> {
    let bundle = parse_bundle(payload)?;
    let bytes = bundle.files.iter().map(|file| file.size).sum::<u64>();
    Ok(json!({
        "files": bundle.files.len(),
        "bytes": bytes,
        "created_at": bundle.created_at,
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn backup_bundle_roundtrip_and_safe_paths() {
        let root = std::env::temp_dir().join(format!("tavern-backup-{}", crate::next_id()));
        let user_dir = root.join("default-user").join("characters");
        std::fs::create_dir_all(&user_dir).expect("temp dir");
        std::fs::write(user_dir.join("sample.txt"), b"hello backup").expect("fixture");
        std::fs::write(root.join("default-user").join("secrets.json"), b"secret").expect("fixture");
        let bundle = export_bundle(&root).expect("bundle");
        assert!(!bundle.contains("secret"));
        let summary = summarize_bundle(&bundle).expect("summary");
        assert_eq!(summary["files"], json!(1));
        assert_eq!(summary["bytes"], json!(12));
        let files = decode_bundle(&bundle).expect("decode");
        assert_eq!(files.len(), 1);
        assert_eq!(files[0].0, "default-user/characters/sample.txt");
        assert_eq!(files[0].1, b"hello backup");
        assert!(validate_backup_path("../escape.json").is_err());
        assert!(validate_backup_path("default-user/../escape.json").is_err());
        assert!(validate_backup_path("default-user/secrets.json").is_err());
        assert_eq!(
            validate_backup_path("default-user/chats/a.jsonl").expect("path"),
            "default-user/chats/a.jsonl"
        );
        assert_eq!(
            validate_backup_path(CONFIG_RELATIVE_PATH).expect("config path"),
            CONFIG_RELATIVE_PATH
        );
        assert!(summarize_bundle("{}").is_err());
        let _ = std::fs::remove_dir_all(root);
    }
}
