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
    interpolate_text_with_pipe(
        text,
        chat_vars_json,
        global_vars_json,
        user_name,
        char_name,
        "",
    )
}

pub fn interpolate_text_with_pipe(
    text: &str,
    chat_vars_json: &str,
    global_vars_json: &str,
    user_name: &str,
    char_name: &str,
    pipe: &str,
) -> String {
    let mut ctx = MacroContext::default();
    ctx.set("user", if user_name.trim().is_empty() { "User" } else { user_name });
    ctx.set("char", if char_name.trim().is_empty() { "角色" } else { char_name });
    ctx.set("pipe", pipe);
    ctx.set_variables(parse_var_map(chat_vars_json));
    ctx.set_global_variables(parse_var_map(global_vars_json));
    ctx.render(text)
}

/// Splits a slash-command line on top-level `|` pipes, respecting quotes,
/// escaped pipes and `{: ... :}` closures.
pub fn split_pipes(line: &str) -> Vec<String> {
    let mut parts = Vec::new();
    let mut current = String::new();
    let mut quote: Option<char> = None;
    let mut escaped = false;
    let mut closure_depth = 0usize;
    let chars: Vec<char> = line.chars().collect();
    let mut index = 0usize;
    while index < chars.len() {
        let character = chars[index];
        if escaped {
            current.push(character);
            escaped = false;
            index += 1;
            continue;
        }
        if character == '\\' {
            escaped = true;
            current.push(character);
            index += 1;
            continue;
        }
        if let Some(active) = quote {
            current.push(character);
            if character == active {
                quote = None;
            }
            index += 1;
            continue;
        }
        if character == '"' || character == '\'' {
            quote = Some(character);
            current.push(character);
            index += 1;
            continue;
        }
        if character == '{' && chars.get(index + 1) == Some(&':') {
            closure_depth += 1;
            current.push(character);
            current.push(':');
            index += 2;
            continue;
        }
        if character == ':' && chars.get(index + 1) == Some(&'}') && closure_depth > 0 {
            closure_depth -= 1;
            current.push(character);
            current.push('}');
            index += 2;
            continue;
        }
        if character == '|' && closure_depth == 0 {
            let trimmed = current.trim();
            if !trimmed.is_empty() {
                parts.push(trimmed.to_string());
            }
            current.clear();
            index += 1;
            continue;
        }
        current.push(character);
        index += 1;
    }
    let trimmed = current.trim();
    if !trimmed.is_empty() {
        parts.push(trimmed.to_string());
    }
    parts
}

pub fn evaluate_condition(
    condition: &str,
    chat_vars_json: &str,
    global_vars_json: &str,
    user_name: &str,
    char_name: &str,
) -> bool {
    let mut ctx = MacroContext::default();
    ctx.set("user", if user_name.trim().is_empty() { "User" } else { user_name });
    ctx.set("char", if char_name.trim().is_empty() { "角色" } else { char_name });
    ctx.set_variables(parse_var_map(chat_vars_json));
    ctx.set_global_variables(parse_var_map(global_vars_json));
    ctx.evaluate_condition(condition)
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

fn format_number(value: f64) -> String {
    if value.fract() == 0.0 {
        format!("{}", value as i64)
    } else {
        let text = format!("{value}");
        text.trim_end_matches('0').trim_end_matches('.').to_string()
    }
}

fn json_or_string(value: &str) -> Value {
    serde_json::from_str::<Value>(value).unwrap_or_else(|_| Value::String(value.to_string()))
}

/// Applies a SillyTavern variable operation (`get`/`has`/`set`/`add`/`inc`/
/// `dec`/`delete`/`setkey`/`getkey`) to a JSON string map and returns the
/// updated map plus the operation's output value.
pub fn apply_variable_op(op: &str, variables_json: &str, args_json: &str) -> Result<String, String> {
    let mut variables: HashMap<String, String> =
        serde_json::from_str(variables_json).unwrap_or_default();
    let args: Vec<String> = serde_json::from_str(args_json).unwrap_or_default();
    let op = op.trim().to_ascii_lowercase();
    if !matches!(
        op.as_str(),
        "get" | "has" | "set" | "add" | "inc" | "dec" | "delete" | "getkey" | "setkey"
    ) {
        return Err(format!("不支持的变量操作：{op}"));
    }
    let name = args.first().map(|value| value.trim().to_string()).unwrap_or_default();
    let mut changed = false;
    let mut deleted = false;
    let mut value = String::new();
    let mut exists = variables.contains_key(&name);
    let current = variables.get(&name).cloned();
    if !name.is_empty() || matches!(op.as_str(), "get" | "has" | "delete") {
        match op.as_str() {
            "get" => value = current.unwrap_or_default(),
            "has" => value = if exists { "true".to_string() } else { "false".to_string() },
            "set" => {
                if name.is_empty() {
                    return Err("变量名不能为空".to_string());
                }
                value = args.get(1).cloned().unwrap_or_default();
                variables.insert(name.clone(), value.clone());
                changed = true;
                exists = true;
            }
            "add" => {
                if name.is_empty() {
                    return Err("变量名不能为空".to_string());
                }
                let addition = args.get(1).cloned().unwrap_or_default();
                let next = match current.as_deref() {
                    Some(existing) => {
                        match (existing.trim().parse::<f64>(), addition.trim().parse::<f64>()) {
                            (Ok(left), Ok(right)) => format_number(left + right),
                            _ => format!("{existing}{addition}"),
                        }
                    }
                    None => addition,
                };
                variables.insert(name.clone(), next.clone());
                value = next;
                changed = true;
                exists = true;
            }
            "inc" | "dec" => {
                if name.is_empty() {
                    return Err("变量名不能为空".to_string());
                }
                let direction = if op == "inc" { 1.0 } else { -1.0 };
                let amount = args
                    .get(1)
                    .and_then(|item| item.trim().parse::<f64>().ok())
                    .unwrap_or(1.0);
                let base = current
                    .as_deref()
                    .and_then(|item| item.trim().parse::<f64>().ok())
                    .unwrap_or(0.0);
                let next = format_number(base + direction * amount);
                variables.insert(name.clone(), next.clone());
                value = next;
                changed = true;
                exists = true;
            }
            "delete" => {
                if name.is_empty() {
                    return Err("变量名不能为空".to_string());
                }
                deleted = variables.remove(&name).is_some();
                changed = deleted;
                exists = false;
            }
            "getkey" => {
                let key = args.get(1).cloned().unwrap_or_default();
                let Some(raw) = current else {
                    value = String::new();
                    return Ok(json!({
                        "variables": variables, "name": name, "value": value,
                        "exists": false, "changed": false, "deleted": false
                    }).to_string());
                };
                let parsed: Value = serde_json::from_str(&raw).unwrap_or(Value::Null);
                let found = match parsed {
                    Value::Object(map) => map.get(&key).cloned(),
                    Value::Array(items) => key
                        .trim()
                        .parse::<usize>()
                        .ok()
                        .and_then(|index| items.get(index).cloned()),
                    _ => None,
                };
                value = match found {
                    Some(Value::String(text)) => text,
                    Some(other) => other.to_string(),
                    None => String::new(),
                };
                exists = !value.is_empty();
            }
            "setkey" => {
                if name.is_empty() {
                    return Err("变量名不能为空".to_string());
                }
                let key = args.get(1).cloned().unwrap_or_default();
                let new_value = args.get(2).cloned().unwrap_or_default();
                let mut container = current
                    .as_deref()
                    .and_then(|raw| serde_json::from_str::<Value>(raw).ok())
                    .unwrap_or_else(|| {
                        if key.trim().parse::<usize>().is_ok() {
                            json!([])
                        } else {
                            json!({})
                        }
                    });
                match &mut container {
                    Value::Object(map) => {
                        map.insert(key, json_or_string(&new_value));
                    }
                    Value::Array(items) => {
                        if let Ok(index) = key.trim().parse::<usize>() {
                            if items.len() <= index {
                                items.resize(index + 1, Value::Null);
                            }
                            items[index] = json_or_string(&new_value);
                        }
                    }
                    _ => {
                        container = if let Ok(index) = key.trim().parse::<usize>() {
                            let mut items = vec![Value::Null; index + 1];
                            items[index] = json_or_string(&new_value);
                            json!(items)
                        } else {
                            json!({ key: json_or_string(&new_value) })
                        };
                    }
                }
                let serialized = container.to_string();
                variables.insert(name.clone(), serialized);
                changed = true;
                exists = true;
            }
            _ => return Err(format!("不支持的变量操作：{op}")),
        }
    }
    Ok(json!({
        "variables": variables,
        "name": name,
        "value": value,
        "exists": exists,
        "changed": changed,
        "deleted": deleted,
    })
    .to_string())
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

/// Returns a random integer in the inclusive range `[min, max]`.
pub fn random_range(min: i64, max: i64) -> Result<i64, String> {
    if min > max {
        return Err("随机数范围无效：最小值不能大于最大值".to_string());
    }
    let span = (max - min) as u64 + 1;
    Ok(min + (next_random() % span) as i64)
}

/// Picks one random option from comma/newline separated text.
pub fn pick_option(raw: &str) -> Result<String, String> {
    let options: Vec<&str> = raw
        .split([',', '\n', '，'])
        .map(str::trim)
        .filter(|item| !item.is_empty())
        .collect();
    if options.is_empty() {
        return Err("用法：/pick <选项1,选项2>".to_string());
    }
    let index = (next_random() % options.len() as u64) as usize;
    Ok(options[index].to_string())
}

/// Canonical slash-command help text (declared once in Rust).
pub fn help_text() -> &'static str {
    "可用命令：/help、/echo <文本>、/send <文本>、/gen <文本>、/sys <文本>、/narrate <文本>、/comment <文本>、/pass <文本>、/continue、/regenerate、/impersonate、/nudge、/stop、/newchat、/rename <名称>、/delchat、/checkpoint [名称]、/preset <名称>、/profile <名称>、/persona [name <名称>|人设]、/char <角色名>、/settemp <值>、/settop_p <值>、/settop_k <值>、/setmax <值>、/setmodel <模型>、/reset [global]、/setvar、/getvar、/addvar、/incvar、/decvar、/hasvar、/delvar、/setvarkey、/getvarkey，以及对应的 setglobalvar/getglobalvar/addglobalvar/incglobalvar/decglobalvar/hasglobalvar/delglobalvar/setglobalvarkey/getglobalvarkey；/roll [NdM±修正]、/random <最小> <最大>、/pick <选项1,选项2>。支持 {{getvar::名}}、{{getglobalvar::名}}、{{pipe}}、{{if 条件}}...{{else}}...{{/if}}、{{random::a::b}}、{{pick::a::b}}、{{roll::1d20}}、{{time}} 等宏，命令之间可用 | 管道连接，支持 {: ... :} 嵌套片段。"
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
    fn applies_variable_operations_with_numeric_and_key_semantics() {
        let base = r#"{"hp":"3"}"#;
        let state = |result: &str| -> String {
            let value: Value = serde_json::from_str(result).expect("json");
            value["variables"].to_string()
        };
        let set = apply_variable_op("add", base, r#"["hp","2"]"#).expect("add");
        let value: Value = serde_json::from_str(&set).expect("json");
        assert_eq!(value["value"], "5");
        assert_eq!(value["variables"]["hp"], "5");
        let inc = apply_variable_op("inc", &state(&set), r#"["hp"]"#).expect("inc");
        let value: Value = serde_json::from_str(&inc).expect("json");
        assert_eq!(value["value"], "6");
        let key = apply_variable_op("setkey", &state(&inc), r#"["bag","key","值"]"#).expect("setkey");
        let keyed = apply_variable_op("getkey", &state(&key), r#"["bag","key"]"#).expect("getkey");
        let value: Value = serde_json::from_str(&keyed).expect("json");
        assert_eq!(value["value"], "值");
        let deleted = apply_variable_op("delete", &state(&keyed), r#"["bag"]"#).expect("delete");
        let value: Value = serde_json::from_str(&deleted).expect("json");
        assert_eq!(value["deleted"], true);
        assert!(value["variables"].get("bag").is_none());
        assert!(apply_variable_op("bogus", base, "[]").is_err());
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


    #[test]
    fn splits_pipes_respecting_quotes_and_closures() {
        assert_eq!(
            split_pipes(r#"/echo "a|b" | /setvar x {{pipe}} | /if {{getvar::x}} | /echo ok"#),
            vec![
                r#"/echo "a|b""#.to_string(),
                "/setvar x {{pipe}}".to_string(),
                "/if {{getvar::x}}".to_string(),
                "/echo ok".to_string(),
            ]
        );
        assert_eq!(
            split_pipes("/echo {: /pick a,b :} | /send {{pipe}}"),
            vec![
                "/echo {: /pick a,b :}".to_string(),
                "/send {{pipe}}".to_string(),
            ]
        );
        let rendered = interpolate_text_with_pipe(
            "值={{pipe}}",
            "{}",
            "{}",
            "User",
            "Char",
            "42",
        );
        assert_eq!(rendered, "值=42");
    }

}
