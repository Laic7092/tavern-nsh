import {
  addChatSystemMessage,
  cancelGeneration,
  characters,
  chatError,
  clearChatVariables,
  clearGlobalVariable,
  config,
  continueReply,
  currentChat,
  draft,
  impersonateReply,
  messageOf,
  notice,
  regenerateReply,
  saveOptions,
  selectCharacter,
  selected,
  sendMessage,
  setChatVariable,
  setGlobalVariable,
} from "./store";

export const SLASH_HELP_TEXT =
  "可用命令：/help、/send <文本>、/sys <文本>、/comment <文本>、/pass <文本>、/continue、/regenerate、/impersonate、/stop、/persona [name <名称>|人设]、/char <角色名>、/reset、/setvar <名> <值>、/getvar <名>、/setglobalvar <名> <值>、/getglobalvar <名>、/roll [NdM 或面数]。支持 {{getvar::名}}、{{getglobalvar::名}}、{{user}}、{{char}}。";

export function isSlashCommand(input: string): boolean {
  return input.trimStart().startsWith("/");
}

function slashValues(): {
  chatVars: Record<string, string>;
  globalVars: Record<string, string>;
  userName: string;
  charName: string;
} {
  const chat = currentChat();
  const cfg = config();
  return {
    chatVars: { ...(chat?.variables ?? {}) },
    globalVars: { ...(cfg.global_variables ?? {}) },
    userName: cfg.user_name || "User",
    charName: selected()?.name ?? chat?.character_name ?? "角色",
  };
}

/** Expands lightweight `{{getvar::x}}` / `{{getglobalvar::x}}` / identity macros. */
export function interpolateSlashText(text: string): string {
  const values = slashValues();
  return text.replace(/\{\{\s*([^{}]+?)\s*\}\}/g, (match, raw: string) => {
    const expression = raw.trim();
    const lower = expression.toLowerCase();
    if (lower === "user") return values.userName;
    if (lower === "char") return values.charName;
    if (lower.startsWith("getvar::")) {
      return values.chatVars[expression.slice("getvar::".length)] ?? "";
    }
    if (lower.startsWith("getglobalvar::")) {
      return values.globalVars[expression.slice("getglobalvar::".length)] ?? "";
    }
    return match;
  });
}

export function parseSlashArgs(raw: string): string[] {
  const args: string[] = [];
  let current = "";
  let quote: string | null = null;
  let escaped = false;
  for (const character of raw) {
    if (escaped) {
      current += character;
      escaped = false;
      continue;
    }
    if (character === "\\" && quote !== null) {
      escaped = true;
      continue;
    }
    if (quote !== null) {
      if (character === quote) {
        quote = null;
      } else {
        current += character;
      }
      continue;
    }
    if (character === '"' || character === "'") {
      quote = character;
      continue;
    }
    if (/\s/.test(character)) {
      if (current.length > 0) {
        args.push(current);
        current = "";
      }
      continue;
    }
    current += character;
  }
  if (current.length > 0 || quote !== null) args.push(current);
  return args;
}

function parseDice(expression: string): { total: number; detail: string } {
  const trimmed = expression.trim().toLowerCase();
  if (!trimmed) {
    const value = Math.floor(Math.random() * 100) + 1;
    return { total: value, detail: `1d100=${value}` };
  }
  const match = /^(\d*)d(\d+)([+-]\d+)?$/.exec(trimmed);
  if (match) {
    const count = match[1] ? Number(match[1]) : 1;
    const sides = Number(match[2]);
    const modifier = match[3] ? Number(match[3]) : 0;
    if (count < 1 || count > 100) throw new Error("骰子数量需在 1 到 100 之间");
    if (sides < 1 || sides > 100000) throw new Error("骰子面数无效");
    const rolls: number[] = [];
    for (let index = 0; index < count; index += 1) {
      rolls.push(Math.floor(Math.random() * sides) + 1);
    }
    const total = rolls.reduce((sum, value) => sum + value, 0) + modifier;
    const suffix = modifier === 0 ? "" : modifier > 0 ? `+${modifier}` : `${modifier}`;
    return { total, detail: `${count}d${sides}${suffix}=${rolls.join("+")}${suffix}` };
  }
  const sides = Number(trimmed);
  if (!Number.isFinite(sides) || sides < 1) {
    throw new Error("掷骰表达式无效，例如 /roll 1d20 或 /roll 6");
  }
  const value = Math.floor(Math.random() * Math.floor(sides)) + 1;
  return { total: value, detail: `1d${Math.floor(sides)}=${value}` };
}

async function executeSlashLine(line: string): Promise<boolean> {
  const trimmed = line.trim();
  if (!trimmed) return true;
  if (!trimmed.startsWith("/")) {
    draft.set(interpolateSlashText(trimmed));
    return true;
  }
  const withoutSlash = trimmed.slice(1);
  const firstSpace = withoutSlash.search(/\s/);
  const command =
    (firstSpace < 0 ? withoutSlash : withoutSlash.slice(0, firstSpace)).toLowerCase();
  const rawArgs = firstSpace < 0 ? "" : withoutSlash.slice(firstSpace).trim();
  const args = parseSlashArgs(rawArgs);
  const raw = rawArgs;
  const joined = args.join(" ");

  switch (command) {
    case "help":
      notice.set(SLASH_HELP_TEXT);
      return true;
    case "send": {
      const text = interpolateSlashText(raw).trim();
      if (!text) {
        chatError.set("用法：/send <消息内容>");
        return false;
      }
      draft.set(text);
      await sendMessage();
      return true;
    }
    case "sys": {
      const text = interpolateSlashText(raw).trim();
      if (!text) {
        chatError.set("用法：/sys <系统消息>");
        return false;
      }
      if (await addChatSystemMessage("System", text)) {
        notice.set("已添加系统消息");
      }
      return true;
    }
    case "comment": {
      const text = interpolateSlashText(raw).trim();
      if (!text) {
        chatError.set("用法：/comment <注释内容>");
        return false;
      }
      if (await addChatSystemMessage("Comment", text)) {
        notice.set("已添加注释消息");
      }
      return true;
    }
    case "pass": {
      draft.set(interpolateSlashText(raw));
      notice.set("已填入输入框");
      return true;
    }
    case "continue":
      await continueReply();
      return true;
    case "regenerate":
      await regenerateReply();
      return true;
    case "impersonate":
      await impersonateReply();
      return true;
    case "stop":
      await cancelGeneration();
      return true;
    case "persona": {
      if (!joined) {
        const cfg = config();
        notice.set(`当前用户：${cfg.user_name || "User"}\n人设：${cfg.persona || "未设置"}`);
        return true;
      }
      if (args[0]?.toLowerCase() === "name") {
        const next = args.slice(1).join(" ").trim();
        if (!next) {
          chatError.set("用法：/persona name <用户名称>");
          return false;
        }
        await saveOptions({ user_name: next });
        notice.set(`用户名称已更新：${next}`);
        return true;
      }
      const persona = interpolateSlashText(raw).trim();
      await saveOptions({ persona });
      notice.set("用户人设已更新");
      return true;
    }
    case "char": {
      const query = joined.trim().toLowerCase();
      if (!query) {
        chatError.set("用法：/char <角色名>");
        return false;
      }
      const target = characters().find(
        (character) =>
          character.name.toLowerCase() === query ||
          character.avatar.toLowerCase().includes(query),
      );
      if (!target) {
        chatError.set(`找不到角色：${joined.trim()}`);
        return false;
      }
      await selectCharacter(target);
      notice.set(`已切换到角色：${target.name}`);
      return true;
    }
    case "reset": {
      if (args[0]?.toLowerCase() === "global") {
        const keys = Object.keys(config().global_variables ?? {});
        for (const key of keys) {
          await clearGlobalVariable(key);
        }
        notice.set("已清空全局变量");
        return true;
      }
      await clearChatVariables();
      notice.set("已重置聊天变量");
      return true;
    }
    case "setvar": {
      if (args.length < 2) {
        chatError.set("用法：/setvar <变量名> <值>");
        return false;
      }
      const name = args[0];
      const value = interpolateSlashText(args.slice(1).join(" "));
      if (!(await setChatVariable(name, value))) return false;
      notice.set(`变量已设置：${name}=${value}`);
      return true;
    }
    case "getvar": {
      const name = args[0];
      if (!name) {
        chatError.set("用法：/getvar <变量名>");
        return false;
      }
      const chatVars = currentChat()?.variables ?? {};
      const globalVars = config().global_variables ?? {};
      const value = Object.prototype.hasOwnProperty.call(chatVars, name)
        ? chatVars[name]
        : (globalVars[name] ?? "");
      notice.set(`变量 ${name}=${value}`);
      return true;
    }
    case "setglobalvar": {
      if (args.length < 2) {
        chatError.set("用法：/setglobalvar <变量名> <值>");
        return false;
      }
      const name = args[0];
      const value = interpolateSlashText(args.slice(1).join(" "));
      if (!(await setGlobalVariable(name, value))) return false;
      notice.set(`全局变量已设置：${name}=${value}`);
      return true;
    }
    case "getglobalvar": {
      const name = args[0];
      if (!name) {
        chatError.set("用法：/getglobalvar <变量名>");
        return false;
      }
      const value = config().global_variables?.[name] ?? "";
      notice.set(`全局变量 ${name}=${value}`);
      return true;
    }
    case "roll": {
      try {
        const result = parseDice(joined);
        notice.set(`掷骰结果：${result.total}（${result.detail}）`);
        return true;
      } catch (error) {
        chatError.set(messageOf(error));
        return false;
      }
    }
    default:
      chatError.set(`未知命令：/${command}（输入 /help 查看可用命令）`);
      return false;
  }
}

export async function executeSlashScript(script: string): Promise<boolean> {
  const lines = script
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  let ok = true;
  for (const line of lines) {
    const result = await executeSlashLine(line);
    if (!result) ok = false;
  }
  return ok;
}

/** Quick-reply execution: scripts run as commands, plain text still fills the input. */
export async function executeQuickReply(message: string): Promise<boolean> {
  if (isSlashCommand(message)) {
    return executeSlashScript(message);
  }
  draft.set(interpolateSlashText(message));
  notice.set("已填入快捷回复");
  return true;
}
