import { Tavern } from "tavern-nsh-native";
import {
  activateConnectionProfile,
  addChatSystemMessage,
  cancelGeneration,
  characterId,
  characters,
  chatError,
  clearChatVariables,
  clearGlobalVariable,
  config,
  continueReply,
  createNewChat,
  currentChat,
  deleteChat,
  draft,
  impersonateReply,
  loadPromptPresets,
  messageOf,
  nudgeReply,
  notice,
  promptPresets,
  regenerateReply,
  renameChat,
  saveChatCheckpoint,
  saveModelSettings,
  saveOptions,
  selectCharacter,
  selected,
  sendMessage,
  setActivePromptPreset,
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

interface SlashOutcome {
  ok: boolean;
  pipe?: string;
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
export function interpolateSlashText(text: string, pipe = ""): string {
  const values = slashValues();
  return Tavern.interpolateSlashTextWithPipe(
    text,
    JSON.stringify(values.chatVars),
    JSON.stringify(values.globalVars),
    values.userName,
    values.charName,
    pipe,
  );
}

export function parseSlashArgs(raw: string): string[] {
  return JSON.parse(Tavern.parseSlashArgs(raw)) as string[];
}

export function evaluateSlashCondition(condition: string, pipe = ""): boolean {
  const values = slashValues();
  const expanded = interpolateSlashText(condition, pipe);
  return Tavern.evaluateSlashCondition(
    expanded,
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
  gen: "send",
  setinput: "pass",
  deletevar: "delvar",
  flushvar: "delvar",
  deleteglobalvar: "delglobalvar",
  flushglobalvar: "delglobalvar",
  temperature: "settemp",
  top_p: "settop_p",
  top_k: "settop_k",
  max_tokens: "setmax",
  model: "setmodel",
  preset: "preset",
  profile: "profile",
};

async function executeVariableCommand(
  command: string,
  raw: string,
  args: string[],
  pipe: string,
): Promise<SlashOutcome> {
  const global = command.includes("global");
  const prefix = global ? "全局变量" : "变量";
  const normalized = command.replace("global", "").replace(/^flush|^delete/, "del");
  const op = (() => {
    if (normalized === "setvar") return "set";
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
    return { ok: false };
  }
  const interpolatedArgs = args.map((arg) => interpolateSlashText(arg, pipe));
  if (interpolatedArgs.length === 0 && op !== "get" && op !== "has") {
    chatError.set(`用法：/${command} <变量名> ...`);
    return { ok: false };
  }
  const result = global
    ? await applyGlobalVariable(op, interpolatedArgs)
    : await applyChatVariable(op, interpolatedArgs);
  if (!result) return { ok: false };
  const name = result.name;
  let output = result.value;
  switch (op) {
    case "set":
      notice.set(
        `${prefix}已设置：${name}=${result.value || interpolateSlashText(raw.trim().split(/\s+/).slice(1).join(" "), pipe)}`,
      );
      break;
    case "get":
      notice.set(`${prefix} ${name}=${result.value}`);
      break;
    case "has":
      output = result.exists ? "true" : "false";
      notice.set(`${prefix} ${name} ${result.exists ? "存在" : "不存在"}`);
      break;
    case "delete":
      output = result.deleted ? "true" : "false";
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
  return { ok: true, pipe: output };
}

async function numericModelSetting(
  key: "temperature" | "top_p" | "top_k" | "max_tokens" | "min_p" | "typical_p" | "repetition_penalty" | "seed" | "cfg_scale",
  raw: string,
  pipe: string,
): Promise<SlashOutcome> {
  const value = interpolateSlashText(raw, pipe).trim();
  if (!value) {
    chatError.set(`用法：/${key} <数值>`);
    return { ok: false };
  }
  try {
    await saveModelSettings({ [key]: value });
    notice.set(`已更新 ${key}=${value}`);
    return { ok: true, pipe: value };
  } catch (error) {
    chatError.set(`更新 ${key} 失败：${messageOf(error)}`);
    return { ok: false };
  }
}

async function executeSlashLine(line: string, pipe: string): Promise<SlashOutcome> {
  const trimmed = line.trim();
  if (!trimmed) return { ok: true, pipe };
  if (trimmed.startsWith("//") || trimmed.startsWith("#")) return { ok: true, pipe };
  const invocation = JSON.parse(Tavern.parseSlashCommand(trimmed)) as {
    is_command: boolean;
    command: string;
    raw_args: string;
  };
  if (!invocation.is_command) {
    const text = interpolateSlashText(trimmed, pipe);
    if (text.trim()) draft.set(text);
    return { ok: true, pipe: text };
  }
  const originalCommand = invocation.command;
  const command = COMMAND_ALIASES[originalCommand] ?? originalCommand;
  const raw = invocation.raw_args;
  const expandedRaw = interpolateSlashText(raw, pipe);
  const args = parseSlashArgs(expandedRaw);
  const joined = args.join(" ");
  if (
    command.includes("var") &&
    !["setvar", "getvar"].includes(command) &&
    !["setglobalvar", "getglobalvar"].includes(command)
  ) {
    return executeVariableCommand(command, raw, args, pipe);
  }
  if (
    command === "setvar" ||
    command === "getvar" ||
    command === "setglobalvar" ||
    command === "getglobalvar"
  ) {
    return executeVariableCommand(command, raw, args, pipe);
  }
  const text = expandedRaw.trim();
  const handlers: Record<string, () => Promise<SlashOutcome> | SlashOutcome> = {
    help: () => {
      notice.set(SLASH_HELP_TEXT);
      return { ok: true };
    },
    echo: () => {
      notice.set(expandedRaw);
      return { ok: true, pipe: expandedRaw };
    },
    send: async () => {
      if (!text) {
        chatError.set("用法：/send <消息内容>");
        return { ok: false };
      }
      draft.set(text);
      await sendMessage();
      return { ok: true, pipe: text };
    },
    sys: async () => {
      if (!text) {
        chatError.set("用法：/sys <系统消息>");
        return { ok: false };
      }
      if (await addChatSystemMessage("System", text)) {
        notice.set("已添加系统消息");
      }
      return { ok: true, pipe: text };
    },
    comment: async () => {
      if (!text) {
        chatError.set("用法：/comment <注释内容>");
        return { ok: false };
      }
      if (await addChatSystemMessage("Comment", text)) {
        notice.set("已添加注释消息");
      }
      return { ok: true, pipe: text };
    },
    pass: () => {
      draft.set(expandedRaw);
      notice.set("已填入输入框");
      return { ok: true, pipe: expandedRaw };
    },
    continue: async () => {
      await continueReply();
      return { ok: true };
    },
    regenerate: async () => {
      await regenerateReply();
      return { ok: true };
    },
    impersonate: async () => {
      await impersonateReply();
      return { ok: true };
    },
    nudge: async () => {
      await nudgeReply();
      return { ok: true };
    },
    stop: async () => {
      await cancelGeneration();
      return { ok: true };
    },
    newchat: async () => {
      await createNewChat();
      notice.set("已新建聊天");
      return { ok: true };
    },
    rename: async () => {
      const character = selected();
      const chat = currentChat();
      const next = text;
      if (!character || !chat || !next) {
        chatError.set("用法：/rename <新聊天名称>");
        return { ok: false };
      }
      const ok = await renameChat(character, chat.file_name, next);
      return { ok, pipe: ok ? next : undefined };
    },
    delchat: async () => {
      const character = selected();
      const chat = currentChat();
      if (!character || !chat) {
        chatError.set("当前没有聊天");
        return { ok: false };
      }
      await deleteChat(character, chat.file_name);
      return { ok: true };
    },
    checkpoint: async () => {
      const saved = await saveChatCheckpoint(text, -1);
      if (!saved) return { ok: false };
      notice.set("已保存检查点");
      return { ok: true, pipe: text };
    },
    preset: async () => {
      const query = text.toLowerCase();
      if (!query) {
        chatError.set("用法：/preset <预设名称或 ID>");
        return { ok: false };
      }
      if (promptPresets().length === 0) await loadPromptPresets();
      const match = promptPresets().find(
        (preset) =>
          preset.id.toLowerCase() === query ||
          (preset.name ?? "").trim().toLowerCase() === query,
      );
      if (!match) {
        chatError.set(`找不到提示词预设：${text}`);
        return { ok: false };
      }
      await setActivePromptPreset(match.id);
      notice.set(`已切换提示词预设：${match.name || match.id}`);
      return { ok: true, pipe: match.id };
    },
    profile: async () => {
      const query = text.toLowerCase();
      if (!query) {
        chatError.set("用法：/profile <连接配置名称或 ID>");
        return { ok: false };
      }
      const match = (config().connection_profiles ?? []).find(
        (profile) =>
          profile.id.toLowerCase() === query ||
          profile.name.trim().toLowerCase() === query,
      );
      if (!match) {
        chatError.set(`找不到连接配置：${text}`);
        return { ok: false };
      }
      await activateConnectionProfile(match.id);
      notice.set(`已切换连接配置：${match.name}`);
      return { ok: true, pipe: match.id };
    },
    persona: async () => {
      if (!joined) {
        const cfg = config();
        notice.set(`当前用户：${cfg.user_name}\n人设：${cfg.persona || "未设置"}`);
        return { ok: true, pipe: cfg.user_name };
      }
      if (args[0]?.toLowerCase() === "name") {
        const next = args.slice(1).join(" ").trim();
        if (!next) {
          chatError.set("用法：/persona name <用户名称>");
          return { ok: false };
        }
        await saveOptions({ user_name: next });
        notice.set(`用户名称已更新：${next}`);
        return { ok: true, pipe: next };
      }
      const persona = text;
      await saveOptions({ persona });
      notice.set("用户人设已更新");
      return { ok: true, pipe: persona };
    },
    char: async () => {
      const query = joined.trim().toLowerCase();
      if (!query) {
        chatError.set("用法：/char <角色名>");
        return { ok: false };
      }
      const target = characters().find(
        (character) =>
          character.name.toLowerCase() === query ||
          character.avatar.toLowerCase().includes(query),
      );
      if (!target) {
        chatError.set(`找不到角色：${joined.trim()}`);
        return { ok: false };
      }
      await selectCharacter(target);
      notice.set(`已切换到角色：${target.name}`);
      return { ok: true, pipe: target.name };
    },
    reset: async () => {
      if (args[0]?.toLowerCase() === "global") {
        const keys = Object.keys(config().global_variables ?? {});
        for (const key of keys) {
          await clearGlobalVariable(key);
        }
        notice.set("已清空全局变量");
        return { ok: true };
      }
      await clearChatVariables();
      notice.set("已重置聊天变量");
      return { ok: true };
    },
    roll: async () => {
      try {
        const result = JSON.parse(Tavern.rollDice(joined)) as {
          total: number;
          detail: string;
        };
        notice.set(`掷骰结果：${result.total}（${result.detail}）`);
        return { ok: true, pipe: String(result.total) };
      } catch (error) {
        chatError.set(messageOf(error));
        return { ok: false };
      }
    },
    random: async () => {
      const min = Number.parseInt(args[0] ?? "1", 10);
      const max = Number.parseInt(args[1] ?? "100", 10);
      if (!Number.isFinite(min) || !Number.isFinite(max)) {
        chatError.set("用法：/random <最小> <最大>");
        return { ok: false };
      }
      try {
        const value = Tavern.randomInteger(min, max);
        notice.set(`随机数：${value}`);
        return { ok: true, pipe: String(value) };
      } catch (error) {
        chatError.set(messageOf(error));
        return { ok: false };
      }
    },
    pick: async () => {
      try {
        const option = Tavern.pickSlashOption(expandedRaw);
        notice.set(`随机选择：${option}`);
        return { ok: true, pipe: option };
      } catch (error) {
        chatError.set(messageOf(error));
        return { ok: false };
      }
    },
    settemp: () => numericModelSetting("temperature", raw, pipe),
    settop_p: () => numericModelSetting("top_p", raw, pipe),
    settop_k: () => numericModelSetting("top_k", raw, pipe),
    setmax: () => numericModelSetting("max_tokens", raw, pipe),
    setmin_p: () => numericModelSetting("min_p", raw, pipe),
    settypical_p: () => numericModelSetting("typical_p", raw, pipe),
    setrepetition_penalty: () =>
      numericModelSetting("repetition_penalty", raw, pipe),
    setseed: () => numericModelSetting("seed", raw, pipe),
    setcfg: () => numericModelSetting("cfg_scale", raw, pipe),
    setmodel: async () => {
      const model = text.trim();
      if (!model) {
        chatError.set("用法：/setmodel <模型名称>");
        return { ok: false };
      }
      await saveModelSettings({ model });
      notice.set(`已切换模型：${model}`);
      return { ok: true, pipe: model };
    },
    run: async () => {
      if (!expandedRaw.trim()) return { ok: false };
      const nested = await executeSlashScriptWithPipe(expandedRaw, pipe);
      return { ok: nested.ok, pipe: nested.pipe };
    },
  };
  const handler = handlers[command];
  if (!handler) {
    chatError.set(`未知命令：/${originalCommand}（输入 /help 查看可用命令）`);
    return { ok: false };
  }
  return handler();
}

async function resolveClosures(line: string, pipe: string): Promise<string> {
  let output = line;
  for (let guard = 0; guard < 32; guard += 1) {
    const start = output.lastIndexOf("{:");
    if (start < 0) break;
    const end = output.indexOf(":}", start + 2);
    if (end < 0) break;
    const inner = output.slice(start + 2, end);
    const result = await executeSlashScriptWithPipe(inner, pipe);
    output =
      output.slice(0, start) +
      (result.ok ? result.pipe : "") +
      output.slice(end + 2);
  }
  return output;
}

interface IfFrame {
  parentActive: boolean;
  active: boolean;
  taken: boolean;
  elseSeen: boolean;
}

export async function executeSlashScriptWithPipe(
  script: string,
  initialPipe = "",
): Promise<{ ok: boolean; pipe: string }> {
  const lines = script.split(/\r?\n/);
  let ok = true;
  let pipe = initialPipe;
  const frames: IfFrame[] = [];
  const active = () => frames.every((frame) => frame.active);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith("//") || line.startsWith("#")) continue;
    const invocation = isSlashCommand(line)
      ? (JSON.parse(Tavern.parseSlashCommand(line)) as {
          command: string;
          raw_args: string;
        })
      : null;
    const command = invocation?.command ?? "";
    if (command === "if") {
      const parentActive = active();
      const resolved = parentActive
        ? await resolveClosures(invocation?.raw_args ?? "", pipe)
        : "";
      const condition = parentActive ? evaluateSlashCondition(resolved, pipe) : false;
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
    const segments = JSON.parse(Tavern.splitSlashPipes(line)) as string[];
    if (segments.length === 0) continue;
    for (const segment of segments) {
      const resolved = await resolveClosures(segment, pipe);
      const outcome = await executeSlashLine(resolved, pipe);
      if (!outcome.ok) ok = false;
      pipe = outcome.pipe ?? "";
    }
  }
  return { ok, pipe };
}

export async function executeSlashScript(script: string): Promise<boolean> {
  const result = await executeSlashScriptWithPipe(script);
  return result.ok;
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
