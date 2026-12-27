use std::cell::RefCell;
use std::collections::HashMap;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};

static MACRO_RNG_SEQ: AtomicU64 = AtomicU64::new(1);

#[derive(Clone, Debug, Default)]
pub struct MacroContext {
    values: HashMap<String, String>,
    runtime: HashMap<String, String>,
    alternate_greetings: Vec<String>,
    variables: RefCell<HashMap<String, String>>,
    global_variables: RefCell<HashMap<String, String>>,
}

fn next_rng() -> u64 {
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_nanos() as u64)
        .unwrap_or(0);
    let seq = MACRO_RNG_SEQ.fetch_add(1, Ordering::Relaxed);
    let mut state = nanos.wrapping_add(seq.wrapping_mul(0x9E37_79B9_7F4A_7C15));
    state ^= state >> 30;
    state = state.wrapping_mul(0xBF58_476D_1CE4_E5B9);
    state ^= state >> 27;
    state = state.wrapping_mul(0x94D0_49BB_1331_11EB);
    state ^ (state >> 31)
}

fn fnv1a(text: &str) -> u64 {
    let mut hash = 1469598103934665603_u64;
    for byte in text.as_bytes() {
        hash ^= *byte as u64;
        hash = hash.wrapping_mul(1099511628211_u64);
    }
    hash
}

fn split_top_level_colon(text: &str) -> Vec<String> {
    let bytes = text.as_bytes();
    let mut parts = Vec::new();
    let mut start = 0usize;
    let mut depth = 0i32;
    let mut cursor = 0usize;
    while cursor + 1 < bytes.len() {
        match &bytes[cursor..cursor + 2] {
            b"{{" => {
                depth += 1;
                cursor += 2;
            }
            b"}}" => {
                depth -= 1;
                cursor += 2;
            }
            b"::" if depth <= 0 => {
                parts.push(text[start..cursor].to_string());
                cursor += 2;
                start = cursor;
            }
            _ => cursor += 1,
        }
    }
    if depth <= 0 {
        parts.push(text[start..].to_string());
    } else {
        parts.push(text.to_string());
    }
    parts
}

fn has_top_level_colon(text: &str) -> bool {
    split_top_level_colon(text).len() > 1
}

fn parse_expression(expression: &str) -> (String, Vec<String>) {
    let trimmed = expression.trim();
    let ends = trimmed
        .find(|ch: char| ch.is_whitespace() || ch == ':')
        .unwrap_or(trimmed.len());
    let name = trimmed[..ends].trim().to_ascii_lowercase();
    let rest = trimmed[ends..].trim();
    if rest.is_empty() {
        return (name, Vec::new());
    }
    let rest = if let Some(stripped) = rest.strip_prefix("::") {
        stripped
    } else if rest.starts_with(':') {
        rest.trim_start_matches(':').trim()
    } else {
        rest
    };
    let args = if has_top_level_colon(rest) {
        split_top_level_colon(rest)
            .into_iter()
            .map(|part| part.trim().to_string())
            .collect()
    } else if rest.contains(',') && matches!(name.as_str(), "random" | "pick") {
        rest.split(',')
            .map(|part| part.trim().replace("##COMMA##", ","))
            .collect()
    } else {
        vec![rest.to_string()]
    };
    (name, args)
}

fn find_macro_end(bytes: &[u8], open: usize) -> Option<usize> {
    let mut end = open + 2;
    let mut depth = 1i32;
    while end + 1 < bytes.len() && depth > 0 {
        match &bytes[end..end + 2] {
            b"{{" => {
                depth += 1;
                end += 2;
            }
            b"}}" => {
                depth -= 1;
                end += 2;
            }
            _ => end += 1,
        }
    }
    (depth == 0).then_some(end)
}

fn is_scoped_if_expression(expression: &str) -> bool {
    let trimmed = expression.trim();
    let Some(rest) = trimmed.strip_prefix("if").or_else(|| trimmed.strip_prefix("IF")) else {
        return false;
    };
    if rest.starts_with(|ch: char| !ch.is_whitespace()) {
        return false;
    }
    !has_top_level_colon(rest.trim())
}

/// Scans from `start` for a matching `{{/name}}`, returning
/// `(close_start, close_end, top_level_else)`.
fn find_block_end(
    text: &str,
    start: usize,
    block_name: &str,
) -> Option<(usize, usize, Option<(usize, usize)>)> {
    let bytes = text.as_bytes();
    let mut cursor = start;
    let mut depth = 1usize;
    let mut else_span: Option<(usize, usize)> = None;
    while let Some(offset) = text[cursor..].find("{{") {
        let open = cursor + offset;
        let Some(end) = find_macro_end(bytes, open) else {
            break;
        };
        let inner = text[open + 2..end - 2].trim();
        if inner.eq_ignore_ascii_case(&format!("/{block_name}")) {
            depth -= 1;
            if depth == 0 {
                return Some((open, end, else_span));
            }
        } else if block_name == "if" && inner.eq_ignore_ascii_case("else") && depth == 1 {
            else_span = Some((open, end));
        } else if block_name == "if" && depth > 0 && is_scoped_if_expression(inner) {
            depth += 1;
        }
        cursor = end;
    }
    None
}

fn truthy(text: &str) -> bool {
    let trimmed = text.trim();
    !matches!(
        trimmed.to_ascii_lowercase().as_str(),
        "" | "false" | "0" | "no" | "off" | "null" | "undefined"
    )
}

fn days_from_civil(y: i64, m: i64, d: i64) -> i64 {
    let y = y - if m <= 2 { 1 } else { 0 };
    let era = if y >= 0 { y } else { y - 399 } / 400;
    let yoe = y - era * 400;
    let doy = (153 * (m + if m > 2 { -3 } else { 9 }) + 2) / 5 + d - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146097 + doe - 719468
}

fn civil_from_days(z: i64) -> (i64, i64, i64) {
    let z = z + 719468;
    let era = if z >= 0 { z } else { z - 146096 } / 146097;
    let doe = z - era * 146097;
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365;
    let y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = mp + if mp < 10 { 3 } else { -9 };
    (y + if m <= 2 { 1 } else { 0 }, m, d)
}

fn unix_parts(seconds: i64, offset_minutes: i64) -> (i64, i64, i64, i64, i64, i64, usize) {
    let local = seconds + offset_minutes * 60;
    let days = local.div_euclid(86_400);
    let secs = local.rem_euclid(86_400);
    let (year, month, day) = civil_from_days(days);
    let hour = secs / 3600;
    let minute = (secs % 3600) / 60;
    let second = secs % 60;
    let weekday = ((days + 4).rem_euclid(7)) as usize;
    (year, month, day, hour, minute, second, weekday)
}

fn parse_utc_offset(spec: &str) -> i64 {
    let trimmed = spec.trim().to_ascii_uppercase();
    let Some(rest) = trimmed.strip_prefix("UTC") else {
        return 0;
    };
    let rest = rest.trim();
    let Ok(hours) = rest.parse::<i64>() else {
        return 0;
    };
    hours * 60
}

fn format_datetime(format: &str, offset_minutes: i64) -> String {
    let seconds = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_secs() as i64)
        .unwrap_or(0);
    let (year, month, day, hour, minute, second, weekday) =
        unix_parts(seconds, offset_minutes);
    let weekdays = [
        "Sunday",
        "Monday",
        "Tuesday",
        "Wednesday",
        "Thursday",
        "Friday",
        "Saturday",
    ];
    let months = [
        "January",
        "February",
        "March",
        "April",
        "May",
        "June",
        "July",
        "August",
        "September",
        "October",
        "November",
        "December",
    ];
    let hour12 = match hour % 12 {
        0 => 12,
        value => value,
    };
    let tokens = [
        "YYYY", "YY", "MMMM", "MMM", "MM", "M", "DD", "D", "dddd", "ddd", "dd", "d",
        "HH", "H", "hh", "h", "mm", "m", "ss", "s", "A", "a", "X", "x", "LLLL", "LLL", "LL", "L",
    ];
    let bytes = format.as_bytes();
    let mut output = String::new();
    let mut index = 0usize;
    while index < bytes.len() {
        if bytes[index] == b'%' {
            index += 1;
            continue;
        }
        let mut matched = false;
        for token in tokens {
            if format[index..].starts_with(token) {
                match token {
                    "YYYY" => output.push_str(&format!("{year:04}")),
                    "YY" => output.push_str(&format!("{:02}", year.rem_euclid(100))),
                    "MMMM" => output.push_str(months[(month - 1).clamp(0, 11) as usize]),
                    "MMM" => {
                        let name = months[(month - 1).clamp(0, 11) as usize];
                        output.push_str(&name[..3]);
                    }
                    "MM" => output.push_str(&format!("{month:02}")),
                    "M" => output.push_str(&month.to_string()),
                    "DD" => output.push_str(&format!("{day:02}")),
                    "D" => output.push_str(&day.to_string()),
                    "dddd" => output.push_str(weekdays[weekday.min(6)]),
                    "ddd" => output.push_str(&weekdays[weekday.min(6)][..3]),
                    "dd" => output.push_str(&weekdays[weekday.min(6)][..2]),
                    "d" => output.push_str(&weekdays[weekday.min(6)][..1]),
                    "HH" => output.push_str(&format!("{hour:02}")),
                    "H" => output.push_str(&hour.to_string()),
                    "hh" => output.push_str(&format!("{hour12:02}")),
                    "h" => output.push_str(&hour12.to_string()),
                    "mm" => output.push_str(&format!("{minute:02}")),
                    "m" => output.push_str(&minute.to_string()),
                    "ss" => output.push_str(&format!("{second:02}")),
                    "s" => output.push_str(&second.to_string()),
                    "A" => output.push_str(if hour < 12 { "AM" } else { "PM" }),
                    "a" => output.push_str(if hour < 12 { "am" } else { "pm" }),
                    "X" => output.push_str(&seconds.to_string()),
                    "x" => output.push_str(&(seconds * 1000).to_string()),
                    "LLLL" => output.push_str(&format!(
                        "{} {}, {}",
                        months[(month - 1).clamp(0, 11) as usize],
                        day,
                        year
                    )),
                    "LLL" => output.push_str(&format!(
                        "{} {}, {}",
                        &months[(month - 1).clamp(0, 11) as usize][..3],
                        day,
                        year
                    )),
                    "LL" => output.push_str(&format!(
                        "{} {}, {}",
                        months[(month - 1).clamp(0, 11) as usize],
                        day,
                        year
                    )),
                    "L" => output.push_str(&format!("{month:02}/{day:02}/{year:04}")),
                    _ => {}
                }
                index += token.len();
                matched = true;
                break;
            }
        }
        if !matched {
            let ch = format[index..].chars().next().unwrap_or(' ');
            output.push(ch);
            index += ch.len_utf8();
        }
    }
    output
}

impl MacroContext {
    pub fn set(&mut self, name: &str, value: impl Into<String>) {
        self.values.insert(name.to_ascii_lowercase(), value.into());
    }

    pub fn set_runtime(&mut self, name: &str, value: impl Into<String>) {
        self.runtime.insert(name.to_ascii_lowercase(), value.into());
    }

    pub fn set_alternate_greetings(&mut self, greetings: Vec<String>) {
        self.alternate_greetings = greetings;
    }

    pub fn set_variables(&mut self, variables: HashMap<String, String>) {
        self.variables = RefCell::new(variables);
    }

    pub fn set_global_variables(&mut self, variables: HashMap<String, String>) {
        self.global_variables = RefCell::new(variables);
    }

    fn value_or_alias(&self, name: &str) -> Option<&str> {
        let alias = match name {
            "chardescription" => Some("description"),
            "charpersonality" => Some("personality"),
            "charscenario" => Some("scenario"),
            "charcreatornotes" => Some("creatornotes"),
            "charversion" => Some("version"),
            "charfirstmessage" => Some("firstmessage"),
            "charprompt" => Some("systemprompt"),
            "charinstruction" | "charjailbreak" => Some("posthistory"),
            "worldinfo" | "staticworld" => Some("world"),
            "dynamicworldinfo" => Some("dynamicworld"),
            "mesexamplesraw" => Some("mesexamples"),
            "charmessage" => Some("firstmessage"),
            _ => None,
        };
        self.values
            .get(name)
            .or_else(|| alias.and_then(|key| self.values.get(key)))
            .or_else(|| self.runtime.get(name))
            .map(String::as_str)
    }

    fn read_var(&self, scope_global: bool, name: &str) -> Option<String> {
        let map = if scope_global {
            self.global_variables.borrow()
        } else {
            self.variables.borrow()
        };
        map.get(name).cloned()
    }

    fn mutate_var<F: FnOnce(&mut HashMap<String, String>)>(&self, scope_global: bool, f: F) {
        if scope_global {
            f(&mut self.global_variables.borrow_mut());
        } else {
            f(&mut self.variables.borrow_mut());
        }
    }

    fn numeric_add(current: Option<&str>, delta: f64, append: Option<&str>) -> Result<String, String> {
        let base = current.unwrap_or("0").trim();
        if let Ok(number) = base.parse::<f64>() {
            return Ok(format_number(number + delta));
        }
        if let Some(append) = append {
            return Ok(format!("{}{}", current.unwrap_or(""), append));
        }
        Err("变量不是数字".to_string())
    }

    fn apply_variable_macro(&self, name: &str, args: &[String]) -> Option<String> {
        let (scope_global, op) = match name {
            "getvar" => (false, "get"),
            "hasvar" | "varexists" => (false, "has"),
            "setvar" => (false, "set"),
            "addvar" => (false, "add"),
            "incvar" => (false, "inc"),
            "decvar" => (false, "dec"),
            "deletevar" | "flushvar" => (false, "delete"),
            "setvarkey" | "setvarindex" => (false, "setkey"),
            "getvarkey" | "getvarindex" => (false, "getkey"),
            "getglobalvar" => (true, "get"),
            "hasglobalvar" => (true, "has"),
            "setglobalvar" => (true, "set"),
            "addglobalvar" => (true, "add"),
            "incglobalvar" => (true, "inc"),
            "decglobalvar" => (true, "dec"),
            "deleteglobalvar" | "flushglobalvar" => (true, "delete"),
            "setglobalvarkey" | "setglobalvarindex" => (true, "setkey"),
            "getglobalvarkey" | "getglobalvarindex" => (true, "getkey"),
            _ => return None,
        };
        let var_name = args.first().cloned().unwrap_or_default();
        if var_name.trim().is_empty() {
            return Some(String::new());
        }
        match op {
            "get" => Some(self.read_var(scope_global, &var_name).unwrap_or_default()),
            "has" => Some(
                if self.read_var(scope_global, &var_name).is_some() {
                    "true".to_string()
                } else {
                    "false".to_string()
                },
            ),
            "set" => {
                let value = args.get(1).cloned().unwrap_or_default();
                self.mutate_var(scope_global, |map| {
                    map.insert(var_name.clone(), value);
                });
                Some(String::new())
            }
            "add" => {
                let value = args.get(1).cloned().unwrap_or_default();
                let existing = self.read_var(scope_global, &var_name);
                let result = if let Some(current) = existing.as_deref() {
                    if let (Ok(left), Ok(right)) = (current.trim().parse::<f64>(), value.trim().parse::<f64>()) {
                        format_number(left + right)
                    } else {
                        format!("{current}{value}")
                    }
                } else {
                    value.clone()
                };
                self.mutate_var(scope_global, |map| {
                    map.insert(var_name.clone(), result);
                });
                Some(String::new())
            }
            "inc" | "dec" => {
                let delta = if op == "inc" { 1.0 } else { -1.0 };
                let amount = args
                    .get(1)
                    .and_then(|value| value.trim().parse::<f64>().ok())
                    .unwrap_or(1.0);
                let existing = self.read_var(scope_global, &var_name);
                let next = Self::numeric_add(existing.as_deref(), delta * amount, None)
                    .unwrap_or_else(|_| format_number(delta * amount));
                self.mutate_var(scope_global, |map| {
                    map.insert(var_name.clone(), next.clone());
                });
                Some(next)
            }
            "delete" => {
                self.mutate_var(scope_global, |map| {
                    map.remove(&var_name);
                });
                Some(String::new())
            }
            "setkey" | "getkey" => {
                let key = args.get(1).cloned().unwrap_or_default();
                let existing = self.read_var(scope_global, &var_name);
                if op == "getkey" {
                    let Some(raw) = existing else {
                        return Some(String::new());
                    };
                    let Ok(value) = serde_json::from_str::<serde_json::Value>(&raw) else {
                        return Some(String::new());
                    };
                    let result = match value {
                        serde_json::Value::Object(map) => map.get(&key).cloned(),
                        serde_json::Value::Array(items) => key
                            .parse::<usize>()
                            .ok()
                            .and_then(|index| items.get(index).cloned()),
                        _ => None,
                    };
                    return Some(match result {
                        Some(serde_json::Value::String(text)) => text,
                        Some(other) => other.to_string(),
                        None => String::new(),
                    });
                }
                let value = args.get(2).cloned().unwrap_or_default();
                let mut container = existing
                    .as_deref()
                    .and_then(|raw| serde_json::from_str::<serde_json::Value>(raw).ok())
                    .unwrap_or_else(|| {
                        if key.trim().parse::<usize>().is_ok() {
                            serde_json::json!([])
                        } else {
                            serde_json::json!({})
                        }
                    });
                match &mut container {
                    serde_json::Value::Object(map) => {
                        map.insert(key, parse_json_or_string(&value));
                    }
                    serde_json::Value::Array(items) => {
                        if let Ok(index) = key.trim().parse::<usize>() {
                            if items.len() <= index {
                                items.resize(index + 1, serde_json::Value::Null);
                            }
                            items[index] = parse_json_or_string(&value);
                        }
                    }
                    _ => {
                        container = if key.trim().parse::<usize>().is_ok() {
                            let mut items = vec![serde_json::Value::Null; key.trim().parse::<usize>().unwrap_or(0) + 1];
                            if let Some(slot) = items.last_mut() {
                                *slot = parse_json_or_string(&value);
                            }
                            serde_json::json!(items)
                        } else {
                            serde_json::json!({ key: parse_json_or_string(&value) })
                        };
                    }
                }
                let serialized = container.to_string();
                self.mutate_var(scope_global, |map| {
                    map.insert(var_name.clone(), serialized);
                });
                Some(String::new())
            }
            _ => None,
        }
    }

    fn lookup(&self, name: &str, args: &[String], depth: usize) -> Option<String> {
        let arg = args.first().map(String::as_str).unwrap_or("");
        let first = |index: usize| args.get(index).cloned().unwrap_or_default();
        if let Some(value) = self.apply_variable_macro(name, args) {
            return Some(value);
        }
        let value = match name {
            "space" => {
                let count = arg.trim().parse::<usize>().unwrap_or(1).clamp(1, 128);
                " ".repeat(count)
            }
            "newline" | "nl" => {
                let count = arg.trim().parse::<usize>().unwrap_or(1).clamp(1, 128);
                "\n".repeat(count)
            }
            "noop" => String::new(),
            "trim" => String::new(),
            "//" => String::new(),
            "banned" => String::new(),
            "outlet" => String::new(),
            "else" => String::new(),
            "greeting" | "charfirstmessage" => {
                if arg.is_empty() || arg.trim() == "0" {
                    self.values.get("greeting").cloned().unwrap_or_default()
                } else if let Ok(index) = arg.trim().parse::<usize>() {
                    if index == 0 {
                        self.values.get("greeting").cloned().unwrap_or_default()
                    } else {
                        match self.alternate_greetings.get(index - 1) {
                            Some(value) => value.clone(),
                            None => return None,
                        }
                    }
                } else {
                    return None;
                }
            }
            "group" => self.value_or_alias("group").unwrap_or("").to_string(),
            "groupnotmuted" => self.value_or_alias("groupnotmuted").unwrap_or("").to_string(),
            "notchar" => self.value_or_alias("notchar").unwrap_or("").to_string(),
            "ismobile" => self.value_or_alias("ismobile").unwrap_or("false").to_string(),
            "hasextension" => self
                .value_or_alias(&format!("hasextension::{}", arg.trim().to_ascii_lowercase()))
                .or_else(|| self.runtime.get(&format!("hasextension::{}", arg.trim().to_ascii_lowercase())).map(String::as_str))
                .unwrap_or("false")
                .to_string(),
            "input" => self
                .runtime
                .get("input")
                .or_else(|| self.values.get("input"))
                .cloned()
                .unwrap_or_default(),
            "original" => self
                .runtime
                .get("original")
                .or_else(|| self.values.get("original"))
                .cloned()
                .unwrap_or_default(),
            "lastgenerationtype" => self
                .runtime
                .get("lastgenerationtype")
                .cloned()
                .unwrap_or_default(),
            "maxprompt" => self
                .values
                .get("maxprompt")
                .cloned()
                .unwrap_or_default(),
            "maxcontext" => self
                .values
                .get("maxcontext")
                .cloned()
                .unwrap_or_default(),
            "maxresponse" => self
                .values
                .get("maxresponse")
                .cloned()
                .unwrap_or_default(),
            "reverse" => arg.chars().rev().collect::<String>(),
            "random" => pick_random(args, false, "random", depth),
            "pick" => pick_random(args, true, "pick", depth),
            "roll" => {
                let formula = arg.trim();
                let result = crate::slash::roll_dice(formula).ok()?;
                let value: serde_json::Value = serde_json::from_str(&result).ok()?;
                value.get("total")?.as_i64()?.to_string()
            }
            "time" => {
                let offset = if arg.trim().is_empty() {
                    0
                } else {
                    parse_utc_offset(arg)
                };
                let seconds = SystemTime::now()
                    .duration_since(UNIX_EPOCH)
                    .map(|duration| duration.as_secs() as i64)
                    .unwrap_or(0);
                let (_, _, _, hour, minute, _, _) = unix_parts(seconds, offset);
                format!("{hour:02}:{minute:02}")
            }
            "date" => format_datetime("MMMM D, YYYY", 0),
            "weekday" => format_datetime("dddd", 0),
            "isotime" => format_datetime("HH:mm", 0),
            "isodate" => format_datetime("YYYY-MM-DD", 0),
            "datetimeformat" => format_datetime(arg, 0),
            "idleduration" | "idle_duration" => self
                .runtime
                .get("idleduration")
                .cloned()
                .unwrap_or_else(|| "just now".to_string()),
            "timediff" => {
                let left = first(0);
                let right = first(1);
                if arg.trim().is_empty() && args.len() < 2 {
                    String::new()
                } else {
                    humanize_time_diff(&left, &right)
                }
            }
            "if" => {
                if args.len() >= 2 {
                    let condition = truthy(arg);
                    if condition {
                        args[1].clone()
                    } else {
                        args.get(2).cloned().unwrap_or_default()
                    }
                } else {
                    if truthy(arg) { "true".to_string() } else { "false".to_string() }
                }
            }
            _ => return self.value_or_alias(name).map(ToString::to_string),
        };
        Some(value)
    }

    pub fn render(&self, text: &str) -> String {
        self.render_depth(text, 0)
    }

    pub fn evaluate_condition(&self, condition: &str) -> bool {
        let trimmed = condition.trim();
        let (inverted, body) = match trimmed.strip_prefix('!') {
            Some(rest) => (true, rest.trim()),
            None => (false, trimmed),
        };
        let rendered = if body.contains("{{") {
            self.render_depth(body, 0)
        } else {
            self.resolve_condition(body, 0)
        };
        let mut result = truthy(&rendered);
        if inverted {
            result = !result;
        }
        result
    }

    fn render_depth(&self, text: &str, depth: usize) -> String {
        if depth > 24 {
            return text.to_string();
        }
        let bytes = text.as_bytes();
        let mut cursor = 0usize;
        let mut copied = 0usize;
        let mut output: Option<String> = None;
        while let Some(offset) = text[cursor..].find("{{") {
            let open = cursor + offset;
            let Some(end) = find_macro_end(bytes, open) else {
                break;
            };
            let inner_raw = &text[open + 2..end - 2];
            let (name, mut args) = parse_expression(inner_raw);
            let slashes = bytes[..open]
                .iter()
                .rev()
                .take_while(|&&byte| byte == b'\\')
                .count();
            if slashes % 2 == 0 && name == "if" && depth < 24 && is_scoped_if_expression(inner_raw) {
                if let Some((close_start, close_end, else_span)) =
                    find_block_end(text, end, "if")
                {
                    let (then_slice, else_slice) = match else_span {
                        Some((else_start, else_end)) => (
                            &text[end..else_start],
                            &text[else_end..close_start],
                        ),
                        None => (&text[end..close_start], ""),
                    };
                    let condition_raw = inner_raw
                        .trim()
                        .strip_prefix("if")
                        .or_else(|| inner_raw.trim().strip_prefix("IF"))
                        .unwrap_or("")
                        .trim();
                    let condition = self.render_depth(condition_raw, depth + 1);
                    let inverted = condition.trim_start().starts_with('!');
                    let cleaned = condition.trim_start().trim_start_matches('!').trim();
                    let resolved_condition = self.resolve_condition(cleaned, depth + 1);
                    let mut is_true = truthy(&resolved_condition);
                    if inverted {
                        is_true = !is_true;
                    }
                    let chosen = if is_true { then_slice } else { else_slice };
                    let rendered = self.render_depth(chosen, depth + 1);
                    let out = output.get_or_insert_with(String::new);
                    out.push_str(&text[copied..open]);
                    out.push_str(&rendered);
                    copied = close_end;
                    cursor = close_end;
                    continue;
                }
            }
            if slashes % 2 == 0 && name == "trim" && args.is_empty() && depth < 24 {
                if let Some((close_start, close_end, _)) =
                    find_block_end(text, end, "trim")
                {
                    let rendered = self.render_depth(&text[end..close_start], depth + 1);
                    let out = output.get_or_insert_with(String::new);
                    out.push_str(&text[copied..open]);
                    out.push_str(rendered.trim());
                    copied = close_end;
                    cursor = close_end;
                    continue;
                }
            }
            if slashes % 2 == 0 && (name == "//" || inner_raw.trim_start().starts_with("//")) {
                let out = output.get_or_insert_with(String::new);
                out.push_str(&text[copied..open]);
                copied = end;
                cursor = end;
                continue;
            }
            let value = if slashes % 2 == 0 {
                for value in args.iter_mut() {
                    *value = self.render_depth(value, depth + 1);
                }
                self.lookup(&name, &args, depth + 1)
            } else {
                None
            };
            if slashes > 0 || value.is_some() {
                let out = output.get_or_insert_with(String::new);
                out.push_str(&text[copied..open - slashes]);
                out.push_str(&text[open - slashes..open - slashes + slashes / 2]);
                out.push_str(value.as_deref().unwrap_or(&text[open..end]));
                copied = end;
            }
            cursor = end;
        }
        match output {
            Some(mut out) => {
                out.push_str(&text[copied..]);
                out
            }
            None => text.to_string(),
        }
    }

    fn resolve_condition(&self, condition: &str, depth: usize) -> String {
        let trimmed = condition.trim();
        if trimmed.is_empty() {
            return String::new();
        }
        if let Some(name) = trimmed.strip_prefix('$') {
            return self
                .read_var(true, name)
                .unwrap_or_default();
        }
        if let Some(name) = trimmed.strip_prefix('.') {
            return self
                .read_var(false, name)
                .unwrap_or_default();
        }
        if trimmed.starts_with("{{") && trimmed.ends_with("}}") {
            return self.render_depth(trimmed, depth + 1);
        }
        // ST resolves bare macro names as condition values when the macro exists.
        if self.value_or_alias(&trimmed.to_ascii_lowercase()).is_some() {
            return self
                .value_or_alias(&trimmed.to_ascii_lowercase())
                .unwrap_or("")
                .to_string();
        }
        trimmed.to_string()
    }
}

fn parse_json_or_string(value: &str) -> serde_json::Value {
    serde_json::from_str::<serde_json::Value>(value)
        .unwrap_or_else(|_| serde_json::Value::String(value.to_string()))
}

fn format_number(value: f64) -> String {
    if value.fract() == 0.0 {
        format!("{}", value as i64)
    } else {
        let text = format!("{value}");
        text.trim_end_matches('0').trim_end_matches('.').to_string()
    }
}

fn pick_random(args: &[String], stable: bool, macro_name: &str, depth: usize) -> String {
    let items: Vec<&str> = args
        .iter()
        .map(|item| item.trim())
        .filter(|item| !item.is_empty())
        .collect();
    if items.is_empty() {
        return String::new();
    }
    if items.len() == 1 {
        return items[0].to_string();
    }
    let index = if stable {
        let seed = format!("{}:{macro_name}:{depth}:{}", items.join("::"), args.len());
        (fnv1a(&seed) % items.len() as u64) as usize
    } else {
        (next_rng() % items.len() as u64) as usize
    };
    items[index].to_string()
}

fn parse_date_seconds(text: &str) -> Option<i64> {
    let trimmed = text.trim();
    if let Ok(value) = trimmed.parse::<i64>() {
        return Some(if value > 10_000_000_000 { value / 1000 } else { value });
    }
    let date_part = trimmed.split(['T', ' ']).next()?;
    let mut segments = date_part.split(['-', '/']);
    let year = segments.next()?.parse::<i64>().ok()?;
    let month = segments.next()?.parse::<i64>().ok()?;
    let day = segments.next()?.parse::<i64>().ok()?;
    let mut hour = 0i64;
    let mut minute = 0i64;
    let mut second = 0i64;
    if let Some(time_part) = trimmed.split(['T', ' ']).nth(1) {
        let mut parts = time_part.split(':');
        hour = parts.next().and_then(|v| v.parse().ok()).unwrap_or(0);
        minute = parts.next().and_then(|v| v.parse().ok()).unwrap_or(0);
        second = parts.next().and_then(|v| v.parse().ok()).unwrap_or(0);
    }
    Some(days_from_civil(year, month, day) * 86_400 + hour * 3600 + minute * 60 + second)
}

fn humanize_time_diff(left: &str, right: &str) -> String {
    let (Some(left), Some(right)) = (parse_date_seconds(left), parse_date_seconds(right)) else {
        return String::new();
    };
    let seconds = (left - right).abs();
    let units = [
        (31_536_000, "year"),
        (2_592_000, "month"),
        (604_800, "week"),
        (86_400, "day"),
        (3600, "hour"),
        (60, "minute"),
        (1, "second"),
    ];
    for (size, name) in units {
        if seconds >= size {
            let count = seconds / size;
            return format!("{count} {name}{}", if count == 1 { "" } else { "s" });
        }
    }
    "a few seconds".to_string()
}

/// Expand basic identity macros ({{user}} / {{char}}) with fixed names.
pub fn expand_names(text: &str, user_name: &str, char_name: &str) -> String {
    let mut ctx = MacroContext::default();
    ctx.set("user", if user_name.trim().is_empty() { "User" } else { user_name.trim() });
    ctx.set("char", char_name.trim());
    ctx.render(text)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn expands_aliases_once_and_keeps_unknown_literal() {
        let mut ctx = MacroContext::default();
        ctx.set("user", "旅人");
        ctx.set("char", "小明");
        ctx.set("description", "{{char}} 的第二行");
        ctx.set_alternate_greetings(vec!["备选一".to_string(), "备选二".to_string()]);
        ctx.set("greeting", "开场");
        assert_eq!(
            ctx.render("{{USER}} 与 {{charDescription}} / {{greeting::2}} / {{unknown}}"),
            "旅人 与 {{char}} 的第二行 / 备选二 / {{unknown}}"
        );
        assert_eq!(ctx.render(r"\{{char}} \\{{char}}"), r"{{char}} \小明");
        assert_eq!(ctx.render("{{char"), "{{char");
        assert_eq!(ctx.render("{{newline}}{{space}}{{noop}}"), "\n ");
    }

    #[test]
    fn runtime_values_are_isolated_from_stable_context() {
        let mut stable = MacroContext::default();
        stable.set("char", "小明");
        assert_eq!(stable.render("{{lastMessage}}"), "{{lastMessage}}");
        let mut tail = stable.clone();
        tail.set_runtime("lastMessage", "你好");
        assert_eq!(tail.render("{{lastmessage}}"), "你好");
        assert_eq!(tail.render("{{char}}:{{lastMessage}}"), "小明:你好");
        assert_eq!(tail.render("{{greeting::99}}"), "{{greeting::99}}");
    }

    #[test]
    fn supports_core_macros_conditionals_and_variables() {
        let mut ctx = MacroContext::default();
        ctx.set("user", "旅人");
        ctx.set("char", "小明");
        ctx.set("personality", "冷静");
        ctx.set_variables(HashMap::from([("mood".to_string(), "平静".to_string())]));
        ctx.set_global_variables(HashMap::from([("day".to_string(), "3".to_string())]));
        assert_eq!(
            ctx.render("{{if personality}}有性格{{else}}无{{/if}}"),
            "有性格"
        );
        assert_eq!(
            ctx.render("{{if user}}可以{{/if}}/{{if .mood}}本地{{/if}}/{{if $day}}全局{{/if}}"),
            "可以/本地/全局"
        );
        assert_eq!(
            ctx.render("{{setvar::hp::3}}{{incvar::hp}}|{{addvar::hp::点}}{{getvar::hp}}"),
            "4|4点"
        );
        assert_eq!(ctx.render("{{setvarkey::bag::key::值}}{{getvarkey::bag::key}}"), "值");
        assert_eq!(ctx.render("{{trim}}  内容  {{/trim}}"), "内容");
        assert_eq!(ctx.render("{{// 注释}}保留"), "保留");
        assert_eq!(ctx.render("{{reverse::abc}}"), "cba");
        assert_eq!(ctx.render("{{random::甲::乙}}").len() > 0, true);
        let roll: i64 = ctx.render("{{roll::1d1}}").parse().unwrap_or(0);
        assert_eq!(roll, 1);
        assert_eq!(ctx.render(r"\{{trim}}  x  {{/trim}}"), "{{trim}}  x  {{/trim}}");
        assert!(ctx.render("{{isodate}}").chars().filter(|ch| *ch == '-').count() >= 2);
        assert!(ctx.render("{{datetimeformat::YYYY}}").len() == 4);
    }
}
