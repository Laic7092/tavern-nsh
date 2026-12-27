import { Tavern } from "tavern-nsh-native";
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

export const SLASH_HELP_TEXT = Tavern.slashHelpText();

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
    userName: cfg.user_name,
    charName: selected()?.name ?? chat?.character_name ?? "角色",
  };
}

/** Expands lightweight `{{getvar::x}}` / `{{getglobalvar::x}}` / identity macros. */
export function interpolateSlashText(text: string): string {
  const values = slashValues();
  return Tavern.interpolateSlashText(
    text,
    JSON.stringify(values.chatVars),
    JSON.stringify(values.globalVars),
    values.userName,
    values.charName,
  );
}

export function parseSlashArgs(raw: string): string[] {
  return JSON.parse(Tavern.parseSlashArgs(raw)) as string[];
}

async function executeSlashLine(line: string): Promise<boolean> {
  const trimmed = line.trim();
  if (!trimmed) return true;
  const invocation = JSON.parse(Tavern.parseSlashCommand(trimmed)) as {
    is_command: boolean;
    command: string;
    raw_args: string;
  };
  if (!invocation.is_command) {
    draft.set(interpolateSlashText(trimmed));
    return true;
  }
  const command = invocation.command;
  const raw = invocation.raw_args;
  const args = parseSlashArgs(raw);
  const joined = args.join(" ");
  const handlers: Record<string, () => Promise<boolean>> = {
    help: async () => {
      notice.set(SLASH_HELP_TEXT);
      return true;
    },
    send: async () => {
      const text = interpolateSlashText(raw).trim();
      if (!text) {
        chatError.set("用法：/send <消息内容>");
        return false;
      }
      draft.set(text);
      await sendMessage();
      return true;
    },
    sys: async () => {
      const text = interpolateSlashText(raw).trim();
      if (!text) {
        chatError.set("用法：/sys <系统消息>");
        return false;
      }
      if (await addChatSystemMessage("System", text)) {
        notice.set("已添加系统消息");
      }
      return true;
    },
    comment: async () => {
      const text = interpolateSlashText(raw).trim();
      if (!text) {
        chatError.set("用法：/comment <注释内容>");
        return false;
      }
      if (await addChatSystemMessage("Comment", text)) {
        notice.set("已添加注释消息");
      }
      return true;
    },
    pass: async () => {
      draft.set(interpolateSlashText(raw));
      notice.set("已填入输入框");
      return true;
    },
    continue: async () => {
      await continueReply();
      return true;
    },
    regenerate: async () => {
      await regenerateReply();
      return true;
    },
    impersonate: async () => {
      await impersonateReply();
      return true;
    },
    stop: async () => {
      await cancelGeneration();
      return true;
    },
    persona: async () => {
      if (!joined) {
        const cfg = config();
        notice.set(
          `当前用户：${cfg.user_name}\n人设：${cfg.persona || "未设置"}`,
        );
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
    },
    char: async () => {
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
    },
    reset: async () => {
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
    },
    setvar: async () => {
      if (args.length < 2) {
        chatError.set("用法：/setvar <变量名> <值>");
        return false;
      }
      const name = args[0];
      const value = interpolateSlashText(args.slice(1).join(" "));
      if (!(await setChatVariable(name, value))) return false;
      notice.set(`变量已设置：${name}=${value}`);
      return true;
    },
    getvar: async () => {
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
    },
    setglobalvar: async () => {
      if (args.length < 2) {
        chatError.set("用法：/setglobalvar <变量名> <值>");
        return false;
      }
      const name = args[0];
      const value = interpolateSlashText(args.slice(1).join(" "));
      if (!(await setGlobalVariable(name, value))) return false;
      notice.set(`全局变量已设置：${name}=${value}`);
      return true;
    },
    getglobalvar: async () => {
      const name = args[0];
      if (!name) {
        chatError.set("用法：/getglobalvar <变量名>");
        return false;
      }
      const value = config().global_variables?.[name] ?? "";
      notice.set(`全局变量 ${name}=${value}`);
      return true;
    },
    roll: async () => {
      try {
        const result = JSON.parse(Tavern.rollDice(joined)) as {
          total: number;
          detail: string;
        };
        notice.set(`掷骰结果：${result.total}（${result.detail}）`);
        return true;
      } catch (error) {
        chatError.set(messageOf(error));
        return false;
      }
    },
  };
  const handler = handlers[command];
  if (!handler) {
    chatError.set(`未知命令：/${command}（输入 /help 查看可用命令）`);
    return false;
  }
  return handler();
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
