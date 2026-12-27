use std::collections::HashMap;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};

use regex::Regex;
use serde_json::{Value, json};

use crate::macros::MacroContext;

static DICE_SEQ: AtomicU64 = AtomicU64::new(1);

pub fn parse_args(raw: &str) -> Vec<String> {
    let mut args = Vec::new();
    let mut current = String::new();
    let mut quote: Option<char> = None;
    let mut escaped = false;
    for character in raw.chars() {
        if escaped {
            current.push(character);
            escaped = false;
            continue;
        }
        if character == '\\' && quote.is_some() {
            escaped = true;
            continue;
        }
        if let Some(active) = quote {
            if character == active {
                quote = None;
            } else {
                current.push(character);
            }
            continue;
        }
        if character == '"' || character == '\'' {
            quote = Some(character);
            continue;
        }
        if character.is_whitespace() {
            if !current.is_empty() {
                args.push(std::mem::take(&mut current));
            }
            continue;
        }
        current.push(character);
    }
    if !current.is_empty() || quote.is_some() {
        args.push(current);
    }
    args
}

fn parse_var_map(raw: &str) -> HashMap<String, String> {
    serde_json::from_str::<HashMap<String, String>>(raw).unwrap_or_default()
}

pub fn interpolate_text(
    text: &str,
    chat_vars_json: &str,
    global_vars_json: &str,
    user_name: &str,
    char_name: &str,
) -> String {
    let mut ctx = MacroContext::default();
    ctx.set("user", if user_name.trim().is_empty() { "User" } else { user_name });
    ctx.set("char", if char_name.trim().is_empty() { "角色" } else { char_name });
    ctx.set_variables(parse_var_map(chat_vars_json));
    ctx.set_global_variables(parse_var_map(global_vars_json));
    ctx.render(text)
}

fn next_random() -> u64 {
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_nanos() as u64)
        .unwrap_or(0);
    let seq = DICE_SEQ.fetch_add(1, Ordering::Relaxed);
    let mut state = nanos.wrapping_add(seq.wrapping_mul(0x9E37_79B9_7F4A_7C15));
    state ^= state >> 30;
    state = state.wrapping_mul(0xBF58_476D_1CE4_E5B9);
    state ^= state >> 27;
    state = state.wrapping_mul(0x94D0_49BB_1331_11EB);
    state ^ (state >> 31)
}

fn roll_inclusive(sides: u64) -> u64 {
    if sides <= 1 {
        0
    } else {
        next_random() % sides
    }
}

fn dice_result(total: i64, detail: String) -> String {
    serde_json::to_string(&json!({ "total": total, "detail": detail }))
        .unwrap_or_else(|_| "{}".to_string())
}

/// Parses `/roll` expressions and returns `{ total, detail }`.
pub fn roll_dice(expression: &str) -> Result<String, String> {
    let trimmed = expression.trim().to_ascii_lowercase();
    if trimmed.is_empty() {
        let value = roll_inclusive(100) + 1;
        return Ok(dice_result(value as i64, format!("1d100={value}")));
    }
    let pattern = Regex::new(r"^(\d*)d(\d+)([+-]\d+)?$").map_err(|error| error.to_string())?;
    if let Some(captures) = pattern.captures(&trimmed) {
        let count = captures
            .get(1)
            .map(|value| value.as_str())
            .filter(|value| !value.is_empty())
            .map(|value| value.parse::<u64>().unwrap_or(1))
            .unwrap_or(1);
        let sides = captures
            .get(2)
            .and_then(|value| value.as_str().parse::<u64>().ok())
            .unwrap_or(0);
        let modifier = captures
            .get(3)
            .and_then(|value| value.as_str().parse::<i64>().ok())
            .unwrap_or(0);
        if !(1..=100).contains(&count) {
            return Err("骰子数量需在 1 到 100 之间".to_string());
        }
        if !(1..=100_000).contains(&sides) {
            return Err("骰子面数无效".to_string());
        }
        let mut rolls = Vec::with_capacity(count as usize);
        for _ in 0..count {
            rolls.push((roll_inclusive(sides) + 1) as i64);
        }
        let total = rolls.iter().sum::<i64>() + modifier;
        let suffix = if modifier == 0 {
            String::new()
        } else if modifier > 0 {
            format!("+{modifier}")
        } else {
            modifier.to_string()
        };
        let joined = rolls
            .iter()
            .map(|value| value.to_string())
            .collect::<Vec<_>>()
            .join("+");
        return Ok(dice_result(
            total,
            format!("{count}d{sides}{suffix}={joined}{suffix}"),
        ));
    }
    let sides = trimmed
        .parse::<f64>()
        .ok()
        .filter(|value| value.is_finite() && *value >= 1.0)
        .map(|value| value.floor() as u64)
        .ok_or_else(|| "掷骰表达式无效，例如 /roll 1d20 或 /roll 6".to_string())?;
    let value = roll_inclusive(sides) + 1;
    Ok(dice_result(value as i64, format!("1d{sides}={value}")))
}

/// Canonical slash-command help text (declared once in Rust).
pub fn help_text() -> &'static str {
    "可用命令：/help、/send <文本>、/sys <文本>、/comment <文本>、/pass <文本>、/continue、/regenerate、/impersonate、/stop、/persona [name <名称>|人设]、/char <角色名>、/reset、/setvar <名> <值>、/getvar <名>、/setglobalvar <名> <值>、/getglobalvar <名>、/roll [NdM 或面数]。支持 {{getvar::名}}、{{getglobalvar::名}}、{{user}}、{{char}}。"
}

/// Parses a slash-command line into `{ is_command, command, raw_args }`.
pub fn parse_invocation(line: &str) -> Value {
    let trimmed = line.trim();
    if !trimmed.starts_with('/') {
        return json!({ "is_command": false, "command": "", "raw_args": "" });
    }
    let without_slash = &trimmed[1..];
    let first_space = without_slash.find(char::is_whitespace);
    let command = first_space
        .map(|index| &without_slash[..index])
        .unwrap_or(without_slash)
        .to_lowercase();
    let raw_args = first_space
        .map(|index| without_slash[index..].trim())
        .unwrap_or("");
    json!({
        "is_command": true,
        "command": command,
        "raw_args": raw_args,
    })
}

/// Serializes a command result while keeping errors structured for TS.
pub fn parse_args_json(raw: &str) -> String {
    Value::Array(parse_args(raw).into_iter().map(Value::String).collect())
        .to_string()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_quotes_and_escapes() {
        assert_eq!(
            parse_args(r#"one "two three" 'four five' six\ seven"#),
            vec!["one", "two three", "four five", "six\\", "seven"]
        );
        assert_eq!(parse_args(r#""a \"b\" c""#), vec!["a \"b\" c"]);
        assert_eq!(parse_args("   "), Vec::<String>::new());
    }

    #[test]
    fn interpolates_slash_macros() {
        let text = interpolate_text(
            "{{user}}/{{char}} {{getvar::mood}} {{getglobalvar::day}} {{unknown}}",
            r#"{"mood":"平静"}"#,
            r#"{"day":"周一"}"#,
            "旅人",
            "小明",
        );
        assert_eq!(text, "旅人/小明 平静 周一 {{unknown}}");
    }

    #[test]
    fn rolls_dice_with_expected_shape_and_validation() {
        let value: Value = serde_json::from_str(&roll_dice("2d6+3").expect("roll")).expect("json");
        let total = value["total"].as_i64().expect("total");
        assert!((5..=15).contains(&total));
        assert!(value["detail"].as_str().unwrap_or("").starts_with("2d6+3="));
        assert!(roll_dice("0d6").is_err());
        assert!(roll_dice("2d0").is_err());
        assert!(roll_dice("bad").is_err());
        let single: Value = serde_json::from_str(&roll_dice("").expect("default roll")).expect("json");
        assert!(single["total"].as_i64().unwrap_or(0) >= 1);
    }
    #[test]
    fn parses_slash_invocations() {
        let invocation = parse_invocation("  /SETVAR hero 阿明  ");
        assert_eq!(invocation["is_command"], true);
        assert_eq!(invocation["command"], "setvar");
        assert_eq!(invocation["raw_args"], "hero 阿明");
        let plain = parse_invocation("  普通文本 ");
        assert_eq!(plain["is_command"], false);
        assert_eq!(plain["command"], "");
    }

}
