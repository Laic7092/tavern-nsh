use base64::{Engine as _, engine::general_purpose::STANDARD as BASE64};
use serde_json::Value;

const PNG_SIGNATURE: [u8; 8] = [0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A];

struct Chunk {
    kind: [u8; 4],
    data: Vec<u8>,
}

fn kind_is(kind: &[u8; 4], name: &[u8; 4]) -> bool {
    kind == name
}

fn read_chunks(bytes: &[u8]) -> Result<Vec<Chunk>, String> {
    if bytes.len() < 8 || bytes[..8] != PNG_SIGNATURE {
        return Err("不是有效的 PNG 文件".to_string());
    }
    let mut chunks = Vec::new();
    let mut cursor = 8usize;
    while cursor + 12 <= bytes.len() {
        let length = u32::from_be_bytes([
            bytes[cursor],
            bytes[cursor + 1],
            bytes[cursor + 2],
            bytes[cursor + 3],
        ]) as usize;
        let data_start = cursor + 8;
        let data_end = data_start
            .checked_add(length)
            .ok_or_else(|| "PNG 数据损坏".to_string())?;
        let end = data_end
            .checked_add(4)
            .ok_or_else(|| "PNG 数据损坏".to_string())?;
        if end > bytes.len() {
            return Err("PNG 数据损坏".to_string());
        }
        let mut kind = [0u8; 4];
        kind.copy_from_slice(&bytes[cursor + 4..cursor + 8]);
        chunks.push(Chunk {
            kind,
            data: bytes[data_start..data_end].to_vec(),
        });
        cursor = end;
        if kind_is(&kind, b"IEND") {
            break;
        }
    }
    if chunks.is_empty() {
        return Err("PNG 缺少数据块".to_string());
    }
    Ok(chunks)
}

fn crc32(bytes: &[u8]) -> u32 {
    let mut crc = 0xFFFF_FFFFu32;
    for byte in bytes {
        crc ^= *byte as u32;
        for _ in 0..8 {
            if crc & 1 != 0 {
                crc = (crc >> 1) ^ 0xEDB8_8320;
            } else {
                crc >>= 1;
            }
        }
    }
    !crc
}

fn push_chunk(output: &mut Vec<u8>, kind: &[u8; 4], data: &[u8]) {
    output.extend_from_slice(&(data.len() as u32).to_be_bytes());
    output.extend_from_slice(kind);
    output.extend_from_slice(data);
    let mut crc_input = Vec::with_capacity(4 + data.len());
    crc_input.extend_from_slice(kind);
    crc_input.extend_from_slice(data);
    output.extend_from_slice(&crc32(&crc_input).to_be_bytes());
}

fn text_chunk_value(kind: &[u8; 4], data: &[u8]) -> Option<(String, Vec<u8>)> {
    if kind_is(kind, b"tEXt") {
        let mut parts = data.splitn(2, |byte| *byte == 0);
        let keyword = String::from_utf8_lossy(parts.next()?).to_string();
        let value = parts.next()?.to_vec();
        return Some((keyword, value));
    }
    if kind_is(kind, b"iTXt") {
        let parts: Vec<&[u8]> = data.splitn(5, |byte| *byte == 0).collect();
        if parts.len() < 5 {
            return None;
        }
        let keyword = String::from_utf8_lossy(parts[0]).to_string();
        let compression_flag = *parts[1].first()?;
        if compression_flag != 0 {
            return None;
        }
        return Some((keyword, parts[4].to_vec()));
    }
    None
}

fn decode_card_value(raw: &[u8]) -> Option<Value> {
    let text = std::str::from_utf8(raw).ok()?.trim();
    if text.is_empty() {
        return None;
    }
    if text.starts_with('{') {
        return serde_json::from_str::<Value>(text).ok();
    }
    let decoded = BASE64.decode(text).ok()?;
    serde_json::from_slice::<Value>(&decoded).ok()
}

pub fn extract_card_from_png(bytes: &[u8]) -> Result<Value, String> {
    let chunks = read_chunks(bytes)?;
    let mut chara: Option<Value> = None;
    let mut ccv3: Option<Value> = None;
    for chunk in &chunks {
        let Some((keyword, value)) = text_chunk_value(&chunk.kind, &chunk.data) else {
            continue;
        };
        match keyword.as_str() {
            "chara" => {
                if let Some(card) = decode_card_value(&value) {
                    chara = Some(card);
                }
            }
            "ccv3" => {
                if let Some(card) = decode_card_value(&value) {
                    ccv3 = Some(card);
                }
            }
            _ => {}
        }
    }
    ccv3.or(chara)
        .ok_or_else(|| "PNG 中没有角色卡元数据".to_string())
}

fn is_v3_card(card: &Value) -> bool {
    card.get("spec")
        .and_then(Value::as_str)
        .is_some_and(|value| value == "chara_card_v3")
        || card
            .get("spec_version")
            .and_then(Value::as_str)
            .is_some_and(|value| value.trim().starts_with('3'))
}

fn v2_compatible_card(card: &Value) -> Value {
    if !is_v3_card(card) {
        return card.clone();
    }
    let mut fallback = card.clone();
    if let Some(root) = fallback.as_object_mut() {
        root.insert("spec".to_string(), serde_json::json!("chara_card_v2"));
        root.insert("spec_version".to_string(), serde_json::json!("2.0"));
    }
    if let Some(data) = fallback.get_mut("data").and_then(Value::as_object_mut) {
        for key in [
            "assets",
            "nickname",
            "creator_notes_multilingual",
            "source",
            "group_only_greetings",
            "creation_date",
            "modification_date",
        ] {
            data.remove(key);
        }
    }
    fallback
}

fn write_metadata_chunk(output: &mut Vec<u8>, keyword: &str, card: &Value) -> Result<(), String> {
    let card_text = serde_json::to_vec(card).map_err(|error| error.to_string())?;
    let encoded = BASE64.encode(card_text);
    let mut data = Vec::with_capacity(keyword.len() + 1 + encoded.len());
    data.extend_from_slice(keyword.as_bytes());
    data.push(0);
    data.extend_from_slice(encoded.as_bytes());
    push_chunk(output, b"tEXt", &data);
    Ok(())
}

pub fn embed_card_in_png(base_png: &[u8], card: &Value) -> Result<Vec<u8>, String> {
    let chunks = read_chunks(base_png)?;
    let v3 = is_v3_card(card);
    let mut output = Vec::with_capacity(base_png.len() * 2 + 128);
    output.extend_from_slice(&PNG_SIGNATURE);
    let mut wrote_metadata = false;
    for chunk in chunks {
        if kind_is(&chunk.kind, b"tEXt") {
            if let Some((keyword, _)) = text_chunk_value(&chunk.kind, &chunk.data)
                && (keyword == "chara" || keyword == "ccv3")
            {
                continue;
            }
        }
        if kind_is(&chunk.kind, b"IEND") && !wrote_metadata {
            write_metadata_chunk(&mut output, "chara", &v2_compatible_card(card))?;
            if v3 {
                write_metadata_chunk(&mut output, "ccv3", card)?;
            }
            wrote_metadata = true;
        }
        push_chunk(&mut output, &chunk.kind, &chunk.data);
    }
    if !wrote_metadata {
        write_metadata_chunk(&mut output, "chara", &v2_compatible_card(card))?;
        if v3 {
            write_metadata_chunk(&mut output, "ccv3", card)?;
        }
        push_chunk(&mut output, b"IEND", &[]);
    }
    Ok(output)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn card_metadata_roundtrips_through_png_chunks() {
        let base =
            include_bytes!("../../../demo-data/default-user/characters/default_Seraphina.png");
        let card = json!({
            "spec": "chara_card_v2",
            "spec_version": "2.0",
            "data": { "name": "测试角色", "description": "简介" }
        });
        let png = embed_card_in_png(base, &card).expect("embed");
        let extracted = extract_card_from_png(&png).expect("extract");
        assert_eq!(extracted["data"]["name"], "测试角色");
        assert_eq!(extracted["data"]["description"], "简介");
        assert!(extract_card_from_png(b"not a png").is_err());
    }

    #[test]
    fn v3_cards_roundtrip_with_ccv3_and_v2_backfill_chunks() {
        let base =
            include_bytes!("../../../demo-data/default-user/characters/default_Seraphina.png");
        let card = json!({
            "spec": "chara_card_v3",
            "spec_version": "3.0",
            "data": {
                "name": "V3角色",
                "description": "简介",
                "group_only_greetings": ["群聊专用"],
                "nickname": "小V",
                "assets": [{ "type": "icon", "uri": "ccdefault:", "name": "main", "ext": "png" }],
                "creation_date": 1700000000000_i64,
                "modification_date": 1700000001000_i64
            }
        });
        let png = embed_card_in_png(base, &card).expect("embed");
        let extracted = extract_card_from_png(&png).expect("extract");
        assert_eq!(extracted["spec"], "chara_card_v3");
        assert_eq!(extracted["data"]["nickname"], "小V");
        assert_eq!(extracted["data"]["assets"][0]["type"], "icon");
        let chunks = read_chunks(&png).expect("chunks");
        let chara = chunks
            .iter()
            .find_map(|chunk| {
                let (keyword, value) = text_chunk_value(&chunk.kind, &chunk.data)?;
                (keyword == "chara")
                    .then(|| decode_card_value(&value))
                    .flatten()
            })
            .expect("chara chunk");
        assert_eq!(chara["spec"], "chara_card_v2");
        assert!(chara["data"].get("assets").is_none());
        assert_eq!(chara["data"]["name"], "V3角色");
    }
}
