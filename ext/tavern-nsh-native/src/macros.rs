use std::collections::HashMap;

#[derive(Clone, Debug, Default)]
pub struct MacroContext {
    values: HashMap<String, String>,
    runtime: HashMap<String, String>,
    alternate_greetings: Vec<String>,
    variables: HashMap<String, String>,
    global_variables: HashMap<String, String>,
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
        self.variables = variables;
    }

    pub fn set_global_variables(&mut self, variables: HashMap<String, String>) {
        self.global_variables = variables;
    }

    fn lookup(&self, expression: &str) -> Option<&str> {
        let (name, argument) = match expression.split_once("::") {
            Some((name, argument)) if !argument.contains("::") => {
                (name.trim(), Some(argument.trim()))
            }
            Some(_) => return None,
            None => (expression.trim(), None),
        };
        let name = name.to_ascii_lowercase();
        let Some(argument) = argument else {
            return match name.as_str() {
                "space" => Some(" "),
                "newline" => Some("\n"),
                "noop" => Some(""),
                _ => {
                    let alias = match name.as_str() {
                        "chardescription" => Some("description"),
                        "charpersonality" => Some("personality"),
                        "charscenario" => Some("scenario"),
                        "charcreatornotes" => Some("creatornotes"),
                        "charversion" => Some("version"),
                        "charfirstmessage" => Some("firstmessage"),
                        "charprompt" => Some("systemprompt"),
                        "charinstruction" | "charjailbreak" => Some("posthistory"),
                        "worldinfo" => Some("world"),
                        "staticworld" => Some("world"),
                        "dynamicworldinfo" => Some("dynamicworld"),
                        _ => None,
                    };
                    self.values
                        .get(name.as_str())
                        .or_else(|| alias.and_then(|key| self.values.get(key)))
                        .or_else(|| self.runtime.get(name.as_str()))
                        .map(String::as_str)
                }
            };
        };
        match name.as_str() {
            "greeting" | "charfirstmessage" => {
                let digits = argument.strip_prefix('-').unwrap_or(argument);
                if digits.is_empty() || !digits.bytes().all(|byte| byte.is_ascii_digit()) {
                    return None;
                }
                if argument.parse::<i64>() == Ok(0) {
                    return self.values.get("greeting").map(String::as_str);
                }
                if self.alternate_greetings.is_empty() {
                    return None;
                }
                Some(
                    argument
                        .parse::<usize>()
                        .ok()
                        .and_then(|index| index.checked_sub(1))
                        .and_then(|index| self.alternate_greetings.get(index))
                        .map(String::as_str)
                        .unwrap_or(""),
                )
            }
            "getvar" => Some(
                self.variables
                    .get(argument)
                    .map(String::as_str)
                    .unwrap_or(""),
            ),
            "getglobalvar" => Some(
                self.global_variables
                    .get(argument)
                    .map(String::as_str)
                    .unwrap_or(""),
            ),
            _ => None,
        }
    }

    pub fn render(&self, text: &str) -> String {
        let bytes = text.as_bytes();
        let mut cursor = 0;
        let mut copied = 0;
        let mut output: Option<String> = None;
        while let Some(offset) = text[cursor..].find("{{") {
            let open = cursor + offset;
            let mut end = open + 2;
            let mut depth = 1;
            let mut nested = false;
            while end + 1 < bytes.len() && depth > 0 {
                match &bytes[end..end + 2] {
                    b"{{" => {
                        depth += 1;
                        nested = true;
                        end += 2;
                    }
                    b"}}" => {
                        depth -= 1;
                        end += 2;
                    }
                    _ => end += 1,
                }
            }
            if depth != 0 {
                break;
            }
            let slashes = bytes[..open]
                .iter()
                .rev()
                .take_while(|&&byte| byte == b'\\')
                .count();
            let value = if !nested && slashes % 2 == 0 {
                self.lookup(&text[open + 2..end - 2])
            } else {
                None
            };
            if slashes > 0 || value.is_some() {
                let output = output.get_or_insert_with(String::new);
                output.push_str(&text[copied..open - slashes]);
                output.push_str(&text[open - slashes..open - slashes + slashes / 2]);
                output.push_str(value.unwrap_or(&text[open..end]));
                copied = end;
            }
            cursor = end;
        }
        match output {
            Some(mut output) => {
                output.push_str(&text[copied..]);
                output
            }
            None => text.to_string(),
        }
    }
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
}
