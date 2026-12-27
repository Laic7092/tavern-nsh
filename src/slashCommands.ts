import { Tavern } from "tavern-nsh-native";
import {
  addChatSystemMessage,
  cancelGeneration,
  characterId,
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
} from "./store";
import type { ChatData, LlmConfigInfo } from "./types";

export const SLASH_HELP_TEXT = Tavern.slashHelpText();

export function isSlashCommand(input: string): boolean {
  return input.trimStart().startsWith("/");
}

interface VariableOpResult {
  name: string;
  value: string;
  exists: boolean;
  changed: boolean;
  deleted: boolean;
  variables: Record<string, string>;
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

/** Expands slash-command text using the Rust macro engine. */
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

export function evaluateSlashCondition(condition: string): boolean {
  const values = slashValues();
  return Tavern.evaluateSlashCondition(
    condition,
    JSON.stringify(values.chatVars),
    JSON.stringify(values.globalVars),
    values.userName,
    values.charName,
  );
}

async function applyChatVariable(
  op: string,
  args: string[],
): Promise<VariableOpResult | null> {
  const character = selected();
  const chat = currentChat();
  if (!character || !chat) return null;
  try {
    chatError.set("");
    const response = JSON.parse(
      await Tavern.applyChatVariableOp(
        characterId(character),
        chat.file_name,
        op,
        JSON.stringify(args),
      ),
    ) as { chat: ChatData; result: VariableOpResult };
    currentChat.set(response.chat);
    return response.result;
  } catch (error) {
    chatError.set(`变量操作失败：${messageOf(error)}`);
    return null;
  }
}

async function applyGlobalVariable(
  op: string,
  args: string[],
): Promise<VariableOpResult | null> {
  try {
    chatError.set("");
    const response = JSON.parse(
      await Tavern.applyGlobalVariableOp(op, JSON.stringify(args)),
    ) as { config: LlmConfigInfo; result: VariableOpResult };
    config.set(response.config);
    return response.result;
  } catch (error) {
    chatError.set(`全局变量操作失败：${messageOf(error)}`);
    return null;
  }
}

const COMMAND_ALIASES: Record<string, string> = {
  narrate: "sys",
  say: "send",
  setinput: "pass",
  deletevar: "delvar",
  flushvar: "delvar",
  deleteglobalvar: "delglobalvar",
  flushglobalvar: "delglobalvar",
};

async function executeVariableCommand(
  command: string,
  raw: string,
  args: string[],
): Promise<boolean> {
  const global = command.includes("global");
  const prefix = global ? "全局变量" : "变量";
  const normalized = command.replace("global", "").replace(/^flush|^delete/, "del");
  const op = (() => {
    if (normalized === "setvar" || normalized === "setvar") return "set";
    if (normalized === "getvar") return "get";
    if (normalized === "addvar") return "add";
    if (normalized === "incvar") return "inc";
    if (normalized === "decvar") return "dec";
    if (normalized === "hasvar") return "has";
    if (normalized === "delvar") return "delete";
    if (normalized === "setvarkey" || normalized === "setvarindex") return "setkey";
    if (normalized === "getvarkey" || normalized === "getvarindex") return "getkey";
    return "";
  })();
  if (!op) {
    chatError.set(`未知变量命令：/${command}`);
    return false;
  }
  const interpolatedArgs = args.map((arg) => interpolateSlashText(arg));
  if (interpolatedArgs.length === 0 && op !== "get" && op !== "has") {
    chatError.set(`用法：/${command} <变量名> ...`);
    return false;
  }
  const result = global
    ? await applyGlobalVariable(op, interpolatedArgs)
    : await applyChatVariable(op, interpolatedArgs);
  if (!result) return false;
  const name = result.name;
  switch (op) {
    case "set":
      notice.set(
        `${prefix}已设置：${name}=${result.value || interpolateSlashText(raw.trim().split(/\s+/).slice(1).join(" "))}`,
      );
      break;
    case "get":
      notice.set(`${prefix} ${name}=${result.value}`);
      break;
    case "has":
      notice.set(
        `${prefix} ${name} ${result.exists ? "存在" : "不存在"}`,
      );
      break;
    case "delete":
      notice.set(
        result.deleted
          ? `${prefix}已删除：${name}`
          : `${prefix}不存在：${name}`,
      );
      break;
    case "setkey":
      notice.set(`${prefix}已设置：${name}`);
      break;
    case "getkey":
      notice.set(`${prefix} ${name}=${result.value}`);
      break;
    default:
      notice.set(`${prefix}已更新：${name}=${result.value}`);
      break;
  }
  return true;
}

async function executeSlashLine(line: string): Promise<boolean> {
  const trimmed = line.trim();
  if (!trimmed) return true;
  if (trimmed.startsWith("//") || trimmed.startsWith("#")) return true;
  const invocation = JSON.parse(Tavern.parseSlashCommand(trimmed)) as {
    is_command: boolean;
    command: string;
    raw_args: string;
  };
  if (!invocation.is_command) {
    draft.set(interpolateSlashText(trimmed));
    return true;
  }
  const originalCommand = invocation.command;
  const command = COMMAND_ALIASES[originalCommand] ?? originalCommand;
  const raw = invocation.raw_args;
  const args = parseSlashArgs(raw);
  const joined = args.join(" ");
  if (
    command.includes("var") &&
    !["setvar", "getvar"].includes(command) &&
    !["setglobalvar", "getglobalvar"].includes(command)
  ) {
    return executeVariableCommand(command, raw, args);
  }
  if (command === "setvar" || command === "getvar") {
    return executeVariableCommand(command, raw, args);
  }
  if (command === "setglobalvar" || command === "getglobalvar") {
    return executeVariableCommand(command, raw, args);
  }
  const handlers: Record<string, () => Promise<boolean>> = {
    help: async () => {
      notice.set(SLASH_HELP_TEXT);
      return true;
    },
    echo: async () => {
      notice.set(interpolateSlashText(raw));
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
    random: async () => {
      const min = Number.parseInt(args[0] ?? "1", 10);
      const max = Number.parseInt(args[1] ?? "100", 10);
      if (!Number.isFinite(min) || !Number.isFinite(max)) {
        chatError.set("用法：/random <最小> <最大>");
        return false;
      }
      try {
        const value = Tavern.randomInteger(min, max);
        notice.set(`随机数：${value}`);
        return true;
      } catch (error) {
        chatError.set(messageOf(error));
        return false;
      }
    },
    pick: async () => {
      try {
        const option = Tavern.pickSlashOption(interpolateSlashText(raw));
        notice.set(`随机选择：${option}`);
        return true;
      } catch (error) {
        chatError.set(messageOf(error));
        return false;
      }
    },
  };
  const handler = handlers[command];
  if (!handler) {
    chatError.set(`未知命令：/${originalCommand}（输入 /help 查看可用命令）`);
    return false;
  }
  return handler();
}

interface IfFrame {
  parentActive: boolean;
  active: boolean;
  taken: boolean;
  elseSeen: boolean;
}

export async function executeSlashScript(script: string): Promise<boolean> {
  const lines = script
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  let ok = true;
  const frames: IfFrame[] = [];
  const active = () => frames.every((frame) => frame.active);
  for (const line of lines) {
    if (line.startsWith("//") || line.startsWith("#")) continue;
    const invocation = isSlashCommand(line)
      ? (JSON.parse(Tavern.parseSlashCommand(line)) as {
          command: string;
          raw_args: string;
        })
      : null;
    const command = invocation?.command ?? "";
    if (command === "if") {
      const parentActive = active();
      const condition = parentActive
        ? evaluateSlashCondition(invocation?.raw_args ?? "")
        : false;
      frames.push({
        parentActive,
        active: parentActive && condition,
        taken: parentActive && condition,
        elseSeen: false,
      });
      continue;
    }
    if (command === "else") {
      if (frames.length > 0) {
        const frame = frames[frames.length - 1];
        if (!frame.elseSeen) {
          frame.active = frame.parentActive && !frame.taken;
          frame.elseSeen = true;
        }
      }
      continue;
    }
    if (command === "endif" || command === "end") {
      frames.pop();
      continue;
    }
    if (!active()) continue;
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
