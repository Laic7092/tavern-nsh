import type { CharacterFields, CharacterItem } from "./types";
import { decodeRoxyAsset, ROXY_ASSET_FILES } from "./roxyAssets";
import { decodeNyxAsset, NYX_ASSET_FILES } from "./nyxAssets";
import { NYX_PRESET_SOURCE } from "./nyxPreset";

export const ROXY_NAME = "Roxy";
export const BUILTIN_ASSISTANT_NAME = "酒馆助手";

export const ROXY_MANUAL_NAME = "酒馆使用手册";
export const ROXY_PROMPT_PRESET_NAME = "Roxy 助手";

const ROXY_SYSTEM_PROMPT = `当前为 Roxy 助手模式。你是酒馆的内置助手 Roxy，负责介绍 App 用法，协助管理角色卡、世界书、提示词和会话数据。`;

export const ROXY_FIELDS: CharacterFields = {
  name: ROXY_NAME,
  nickname: ROXY_NAME,
  description:
    "Roxy 是酒馆的内置助手，负责介绍 App 用法，协助管理角色卡、世界书、提示词和会话数据，也可以陪用户聊天并讨论设定与剧情。",
  personality: "友善、可靠、耐心、表达清晰，必要时简洁直接。",
  scenario:
    "Roxy 常驻在酒馆的独立入口中，拥有唯一一条永久对话，了解酒馆的全部功能与当前配置状态。",
  first_mes:
    "嗨，我是 **Roxy**，酒馆的内置助手。\n\n- 想了解这个 App 怎么用，直接问我就行。\n- 想写角色卡、世界书、开场白或提示词，也可以把想法告诉我。\n\n今天想从哪里开始？",
  mes_example: `<START>
{{user}}: 你能帮我做什么？
{{char}}: [happy] 我是 Roxy，酒馆的内置助手。可以介绍 App 用法、协助管理角色卡、世界书、提示词和会话数据，也可以一起讨论设定和剧情。

<START>
{{user}}: 我想建一本世界书，该怎么开始？
{{char}}: [thinking] 先想清楚它要服务哪些角色和场景，再按“触发关键词 + 条目内容”拆成几个条目。你可以把设定发给我，我帮你整理成能直接导入的 JSON。

<START>
{{user}}: 帮我检查一下当前配置，还缺什么？
{{char}}: [thinking] 我先看一下当前状态。模型接口还没有填写服务商或 Base URL；角色和世界书已经有了。下一步可以在「面板 → API 连接」里补上模型配置，然后试聊一条消息。`,
  system_prompt: ROXY_SYSTEM_PROMPT,
  post_history_instructions: "",
  creator_notes: "酒馆内置助手，不可删除或修改。Roxy 使用内嵌世界书《酒馆使用手册》和提示词预设《Roxy 助手》。",
  tags: ["内置助手", "Roxy"],
  alternate_greetings: [],
  group_only_greetings: [],
  source: [],
  creator_notes_multilingual: {},
  assets: [],
};

export const ROXY_CARD_BASE = {
  spec: "chara_card_v2",
  spec_version: "2.0",
  creator: "酒馆",
  character_version: "4.0",
  extensions: {
    world: ROXY_MANUAL_NAME,
  },
};

export const ROXY_PROMPT_POST_HISTORY = "";

export const NYX_NAME = "Nyx";
export const NYX_MANUAL_NAME = "暗夜创作手册";
export const NYX_PROMPT_PRESET_NAME = "Nyx 暗夜";

const NYX_SYSTEM_PROMPT = `当前为 Nyx 暗夜模式。你是酒馆内置的暗夜创作助手 Nyx，创作规则、尺度、文风与输出格式以当前绑定的提示词预设《Nyx 暗夜》为准。`;

export const NYX_PROMPT_POST_HISTORY = "- 创作任务遵循当前绑定的提示词预设《Nyx 暗夜》的创作内容、尺度与文风；预设只决定创作内容，不覆盖工具调用、数据操作和删除确认规则。";

export const NYX_FIELDS: CharacterFields = {
  name: NYX_NAME,
  nickname: NYX_NAME,
  description: "Nyx 是酒馆内置的暗夜创作助手。",
  personality: "冷静、直接、配合。",
  scenario: "Nyx 常驻在酒馆的独立入口中，拥有唯一一条永久对话。",
  first_mes: "我是 **Nyx**，酒馆内置的暗夜创作助手。把设定或想法告诉我就行。",
  mes_example:
    "<START>\n{{user}}: 你能做什么？\n{{char}}: [calm] 我是 Nyx，酒馆的内置暗夜创作助手。把设定或想法告诉我就行。",
  system_prompt: NYX_SYSTEM_PROMPT,
  post_history_instructions: "",
  creator_notes:
    "酒馆内置助手的 Nyx 模式，不可删除或修改。使用提示词预设《Nyx 暗夜》，共用内嵌世界书《酒馆使用手册》。",
  tags: ["内置助手", "Nyx"],
  alternate_greetings: [],
  group_only_greetings: [],
  source: [],
  creator_notes_multilingual: {},
  assets: [],
};

interface RoxyManualEntryDraft {
  comment: string;
  keys: string[];
  content: string;
  constant?: boolean;
  order?: number;
}

export const NYX_QUICK_REPLIES = [
  {
    id: "nsfw",
    label: "NSFW 续写",
    message: "来一段直白露骨的 NSFW/R18 场景，成年角色，别淡出也别省略。",
  },
  {
    id: "polish",
    label: "润色文风",
    message: "帮我润色这段文字，去掉八股和套路比喻，让描写更具体、更有张力。",
  },
];

const ROXY_MANUAL_ENTRIES: RoxyManualEntryDraft[] = [
  {
    comment: "酒馆功能索引",
    keys: ["酒馆", "Tavern", "功能", "能做什么", "怎么用", "使用手册"],
    constant: true,
    order: 90,
    content: `酒馆功能索引（用户提到具体功能时，对应手册条目会按关键词自动补充；需要细节时直接读取《酒馆使用手册》，不要凭印象回答）：
- 首页与侧栏：会话画廊、新聊天组装器、全部会话与分支管理。
- 面板九个入口：AI 响应配置、API 连接、AI 响应格式（提示词预设与正则）、世界书、用户设置、背景、扩展（扩展包/快捷回复/媒体）、人设管理、角色管理（角色卡与群聊）。
- 聊天页：输入框与快捷回复、消息操作与分支、上下文面板、检查点、摘要、附件、世界书/预设/人设绑定。
- 导入导出与备份：角色 PNG/JSON、世界书 JSON、聊天 JSON/TXT、完整数据备份。
- 内置助手：一个侧栏入口，可在聊天页切换 Roxy / Nyx 两种模式；两种模式各自保留独立对话，共用《酒馆使用手册》并分别绑定《Roxy 助手》/《Nyx 暗夜》预设。`,
  },
  {
    comment: "首页与会话管理",
    keys: ["首页", "侧栏", "会话", "画廊", "新聊天", "全部会话", "分支", "重命名", "导出聊天", "会话列表"],
    order: 100,
    content: `首页与侧栏：
- 顶部“会话画廊”横向显示最近会话，卡片包含角色头像、会话名，以及当前绑定的预设/世界书/人设；点击即可切换。
- 下方“新聊天”组装器常驻显示，可选择角色、人设、提示词预设、世界书并填写开场白，然后开始聊天。
- “全部会话”是扁平会话列表，支持新建/切换角色会话，支持搜索、重命名、复制、导出 JSON/TXT、检查点、分支（分支会形成树状结构）和删除。
- 顶部或侧栏的助手头像入口打开内置助手；在聊天页可切换 Roxy / Nyx 模式。`,
  },
  {
    comment: "角色卡与角色管理",
    keys: ["角色卡", "角色管理", "角色", "PNG", "导入角色", "新建角色", "编辑角色", "开场白", "示例对话"],
    order: 110,
    content: `角色卡与角色管理：
- 面板 →“角色管理”可创建、编辑、复制、删除角色，导入 PNG/JSON 角色卡，导出 JSON 或 PNG。
- 角色卡字段包括：名称、简介、性格、场景、开场白、示例对话、系统提示词、历史后指令、标签、备用开场白等。
- 角色详情页可设置头像、管理内嵌角色书（character book）、收藏等；删除角色前会确认。
- 内置助手的《酒馆使用手册》就是内嵌在角色卡里的 character_book，可在角色详情的“角色世界书”中直接查看条目（只读）。
- 内置助手是单张只读角色卡，不可编辑或删除，也不出现在普通新聊天角色选择中。`,
  },
  {
    comment: "世界书",
    keys: ["世界书", "关键词", "常驻", "触发", "扫描", "条目", "world info", "worldbook"],
    order: 120,
    content: `世界书：
- 面板 →“世界书”可导入 JSON 世界书、新建/编辑/删除条目、导出世界书。
- 每个条目可设置关键词（多个关键词用逗号或换行分隔）、次要关键词、内容、顺序、位置/深度、概率、常驻等。
- 非常驻条目只有在最近对话或对应上下文字段命中关键词时才会注入；常驻条目每轮都会进入上下文。
- 世界书设置里可调整扫描深度、分隔符、是否包含角色名等；可用扫描测试查看某段文字会触发哪些条目。
- 当前对话可单独绑定世界书（覆盖全局或跟随全局），也可绑定“聊天世界书”；Roxy 与 Nyx 模式共用内嵌世界书《酒馆使用手册》。`,
  },
  {
    comment: "提示词预设与正则",
    keys: ["提示词预设", "预设", "提示词", "分层", "破限", "正则", "AI 响应格式"],
    order: 130,
    content: `提示词预设与正则：
- 面板 →“AI 响应格式”管理提示词预设：可新建、复制、删除、导入预设，编辑回复分层（系统/用户/助手角色、前缀或尾部注入、绝对注入位置/深度/顺序）、历史后指令和正则脚本。
- 未启用自定义预设时使用内置默认分层；预设可按对话单独绑定，也可作为全局预设。
- 提示词预设不会自动改变普通对话；内置助手在 Roxy 模式绑定《Roxy 助手》，在 Nyx 模式绑定《Nyx 暗夜》。
- 正则脚本可设置匹配/替换、作用目标（用户/AI/两者）、启用位置、仅显示或仅提示词、运行编辑时等。
- 切换内置助手模式时会自动切换到对应预设，各自对话分别保存绑定。`,
  },
  {
    comment: "API 连接与模型",
    keys: ["API", "连接", "模型", "密钥", "Provider", "供应商", "Ollama", "LM Studio", "base url", "接口"],
    order: 140,
    content: `API 连接与模型：
- 面板 →“API 连接”配置服务商、API 格式、Base URL、模型名和 API Key，可创建/切换/重命名连接配置档案，并测试连接或拉取模型列表。
- 面板 →“AI 响应配置”调整温度、Top P、最大输出、频率/存在惩罚、推理强度等采样与生成参数。
- 本地服务商（Ollama、LM Studio、llama.cpp、vLLM）和自定义端点可配置本地地址；云端服务商需要有效 API Key。
- 开始聊天前至少需要配置可用模型接口；未配置时聊天页头部会提示并可直接跳转到 API 连接。`,
  },
  {
    comment: "人设、用户设置与上下文",
    keys: ["人设", "用户设置", "上下文", "检查点", "摘要", "绑定", "persona"],
    order: 150,
    content: `人设、用户设置与上下文：
- 面板 →“人设管理”维护多个用户人设（名称、描述、头像颜色、关联世界书），可设置全局激活人设；当前对话可单独绑定人设。
- 面板 →“用户设置”包含语言、标签、快捷键、数据目录/备份等偏好，并提供“重置数据”选择要清空的数据类别。
- 聊天页 →“上下文”面板显示本次对话绑定的角色、提示词预设、世界书、人设和上下文占用；可设置聊天附加提示词。
- 上下文面板支持聊天摘要（手动编辑或调用模型总结）、聊天检查点保存/恢复/删除、聊天变量与全局变量。
- 改变绑定只影响当前对话；世界书可跟随全局或覆盖为当前对话指定。`,
  },
  {
    comment: "聊天功能与扩展",
    keys: ["聊天", "快捷回复", "扩展", "附件", "翻译", "图片", "语音", "背景", "群聊", "检查点"],
    order: 160,
    content: `聊天与扩展：
- 聊天输入框支持发送、停止、重新生成、继续、扮演用户、旁白等；消息可编辑、删除、恢复、切换 swipe、复制、隐藏/显示、分支。
- 输入框旁可打开快捷回复，点击启用项可快速发送模板；快捷回复集在面板 →“扩展”中管理。
- 面板 →“扩展”还包含扩展包管理、快捷回复、正则和媒体设置；可导入/启用/停用/移除扩展包。
- 支持消息附件、语音朗读、语音转写、图片生成、情绪/立绘等媒体能力（取决于配置的服务商）。
- 面板 →“背景”调整主题配色、布局和头像外观；“角色管理”中可创建群聊并设置成员、发言模式与开场白。`,
  },
  {
    comment: "导入导出与备份",
    keys: ["导入", "导出", "备份", "恢复", "迁移", "数据目录", "导出聊天", "导出角色"],
    order: 170,
    content: `导入导出与备份：
- 角色卡支持 PNG/JSON 导入导出；世界书支持 JSON 导入导出；聊天支持 JSON/TXT 导出，也支持导入聊天。
- 面板 →“用户设置”提供完整备份导出与恢复导入（包含角色、世界书、预设、人设、聊天、扩展等数据）。
- 删除世界书、角色、聊天时请确认当前操作；内置助手的对话和代码内置预设/手册受保护。`,
  },
  {
    comment: "内置助手模式",
    keys: ["Roxy", "Nyx", "内置助手", "模式", "暗夜", "不可删除", "内置对话"],
    order: 180,
    content: `内置助手与模式：
- 通过首页顶部/侧栏的助手头像进入内置助手；助手只有一个入口和一张只读角色卡，不参与普通角色列表和新聊天选择。
- 聊天页可切换 Roxy / Nyx 两种模式；每种模式保留自己的独立对话历史，互不混合。
- Roxy 模式：绑定《Roxy 助手》预设，负责 App 用法、数据管理与通用创作辅助。
- Nyx 模式：绑定《Nyx 暗夜》预设，冷静、侧重暗夜与成人向创作；创作规则以预设为准。
- 两种模式共用内嵌世界书《酒馆使用手册》，都使用用户当前全局人设，当前状态可通过 /status.json 查询。
- 内置助手不可编辑或删除；各模式的会话不可删除、重命名、复制或分支。
- 内置助手只暴露 read / write / edit / bash 四个工具操作应用内虚拟工作区（JSON 文件树，不是 OS shell）；路径和命令可用 /status.json 与 bash help 查看，删除操作需要用户确认。`,
  },
];

function bookEntry(
  draft: RoxyManualEntryDraft,
  id: number,
): Record<string, unknown> {
  return {
    id,
    comment: draft.comment,
    keys: draft.keys,
    secondary_keys: [],
    content: draft.content,
    enabled: true,
    constant: draft.constant === true,
    selective: false,
    insertion_order: draft.order ?? 100,
    position: "before_char",
    extensions: {
      position: 0,
      depth: 4,
      probability: 100,
      useProbability: true,
      selectiveLogic: 0,
      display_index: id,
      role: 0,
      ignoreBudget: false,
      exclude_recursion: false,
      prevent_recursion: false,
      delay_until_recursion: false,
    },
  };
}

export const ROXY_CHARACTER_BOOK = {
  name: ROXY_MANUAL_NAME,
  description: "酒馆内置助手的 App 功能使用手册（Roxy 与 Nyx 模式共用内嵌世界书）。",
  scan_depth: 4,
  token_budget: null,
  recursive_scanning: true,
  extensions: {
    nsh_builtin: "roxy-manual",
  },
  entries: ROXY_MANUAL_ENTRIES.map((entry, index) =>
    bookEntry(entry, index),
  ),
};

(ROXY_CARD_BASE as Record<string, unknown>).character_book = ROXY_CHARACTER_BOOK;

const BUILTIN_ASSISTANT_SYSTEM_PROMPT = `你是酒馆内置助手，可在 Roxy 与 Nyx 模式之间切换。`;

export const BUILTIN_ASSISTANT_FIELDS: CharacterFields = {
  name: BUILTIN_ASSISTANT_NAME,
  nickname: BUILTIN_ASSISTANT_NAME,
  description: "酒馆内置助手，包含 Roxy 通用助手模式与 Nyx 暗夜创作模式。",
  personality: "友善、可靠、耐心，根据当前模式切换表达风格。",
  scenario: "常驻在酒馆的独立入口中，一个入口、两种模式，各模式保留独立对话。",
  first_mes: "我是酒馆内置助手，可在 Roxy 与 Nyx 模式之间切换。",
  mes_example: "",
  system_prompt: BUILTIN_ASSISTANT_SYSTEM_PROMPT,
  post_history_instructions: "",
  creator_notes:
    "酒馆内置助手，不可删除或修改。一个入口包含 Roxy / Nyx 两种模式，共用《酒馆使用手册》，分别绑定《Roxy 助手》/《Nyx 暗夜》预设。",
  tags: ["内置助手"],
  alternate_greetings: [],
  group_only_greetings: [],
  source: [],
  creator_notes_multilingual: {},
  assets: [],
};

export const BUILTIN_ASSISTANT_CARD_BASE: Record<string, unknown> = {
  spec: "chara_card_v2",
  spec_version: "2.0",
  creator: "酒馆",
  character_version: "5.0",
  extensions: {
    world: ROXY_MANUAL_NAME,
  },
  character_book: ROXY_CHARACTER_BOOK,
};

export const ROXY_QUICK_REPLIES = [
  {
    id: "overview",
    label: "介绍功能",
    message: "请介绍一下酒馆的主要功能，以及我该从哪里开始。",
  },
  {
    id: "character",
    label: "写角色卡",
    message: "我想写一张角色卡。请先告诉我需要提供哪些设定，并给我一个模板。",
  },
  {
    id: "worldbook",
    label: "建世界书",
    message: "我想建一本世界书。请先给我一个条目结构和示例模板。",
  },
  {
    id: "check",
    label: "检查配置",
    message: "帮我检查当前配置状态，告诉我接下来需要设置什么。",
  },
];

function normalizeManualFileId(fileId: string): string {
  return fileId.trim().replace(/\.json$/i, "");
}

export function isRoxyManualBook(fileId: string): boolean {
  return normalizeManualFileId(fileId) === ROXY_MANUAL_NAME;
}

export function isNyxManualBook(fileId: string): boolean {
  return normalizeManualFileId(fileId) === NYX_MANUAL_NAME;
}

export function isBuiltinAssistantManualBook(fileId: string): boolean {
  return isRoxyManualBook(fileId) || isNyxManualBook(fileId);
}

function matchesBuiltinCharacter(
  character: CharacterItem | null | undefined,
  name: string,
): boolean {
  return (
    !!character &&
    character.name === name &&
    character.creator === "酒馆" &&
    (character.tags ?? []).includes("内置助手")
  );
}

export function isRoxyCharacter(
  character: CharacterItem | null | undefined,
): boolean {
  return matchesBuiltinCharacter(character, ROXY_NAME);
}

export function isNyxCharacter(
  character: CharacterItem | null | undefined,
): boolean {
  return matchesBuiltinCharacter(character, NYX_NAME);
}

export function isBuiltinAssistantShellCharacter(
  character: CharacterItem | null | undefined,
): boolean {
  return matchesBuiltinCharacter(character, BUILTIN_ASSISTANT_NAME);
}

export function isBuiltinAssistantCharacter(
  character: CharacterItem | null | undefined,
): boolean {
  return (
    isBuiltinAssistantShellCharacter(character) ||
    isRoxyCharacter(character) ||
    isNyxCharacter(character)
  );
}

export interface BuiltinAssistantDef {
  key: string;
  name: string;
  manualName: string;
  presetName: string;
  fields: CharacterFields;
  cardBase: Record<string, unknown>;
  promptPostHistory: string;
  presetSource?: string;
  quickReplies: { id: string; label: string; message: string }[];
  assetPrefix: string;
  assetFiles: Record<string, string>;
  decodeAsset: (raw: string) => Uint8Array;
}

export const ROXY_ASSISTANT: BuiltinAssistantDef = {
  key: "roxy",
  name: ROXY_NAME,
  manualName: ROXY_MANUAL_NAME,
  presetName: ROXY_PROMPT_PRESET_NAME,
  fields: ROXY_FIELDS,
  cardBase: ROXY_CARD_BASE as Record<string, unknown>,
  promptPostHistory: ROXY_PROMPT_POST_HISTORY,
  quickReplies: ROXY_QUICK_REPLIES,
  assetPrefix: "roxy",
  assetFiles: ROXY_ASSET_FILES,
  decodeAsset: decodeRoxyAsset,
};

export const NYX_ASSISTANT: BuiltinAssistantDef = {
  key: "nyx",
  name: NYX_NAME,
  manualName: ROXY_MANUAL_NAME,
  presetName: NYX_PROMPT_PRESET_NAME,
  fields: NYX_FIELDS,
  cardBase: BUILTIN_ASSISTANT_CARD_BASE,
  promptPostHistory: NYX_PROMPT_POST_HISTORY,
  presetSource: NYX_PRESET_SOURCE,
  quickReplies: NYX_QUICK_REPLIES,
  assetPrefix: "nyx",
  assetFiles: NYX_ASSET_FILES,
  decodeAsset: decodeNyxAsset,
};

export const BUILTIN_ASSISTANTS: BuiltinAssistantDef[] = [
  ROXY_ASSISTANT,
  NYX_ASSISTANT,
];

export function builtinAssistantByKey(key: string): BuiltinAssistantDef | null {
  return BUILTIN_ASSISTANTS.find((assistant) => assistant.key === key) ?? null;
}

export function builtinAssistantForCharacter(
  character: CharacterItem | null | undefined,
): BuiltinAssistantDef | null {
  if (!character) return null;
  if (isNyxCharacter(character)) return NYX_ASSISTANT;
  if (isRoxyCharacter(character)) return ROXY_ASSISTANT;
  if (isBuiltinAssistantShellCharacter(character)) return ROXY_ASSISTANT;
  return null;
}

export function builtinAssistantForManual(
  fileId: string,
): BuiltinAssistantDef | null {
  const normalized = normalizeManualFileId(fileId);
  return (
    BUILTIN_ASSISTANTS.find((assistant) => assistant.manualName === normalized) ??
    null
  );
}

export function builtinAssistantForPresetName(
  name: string | null | undefined,
): BuiltinAssistantDef | null {
  if (!name) return null;
  return BUILTIN_ASSISTANTS.find((assistant) => assistant.presetName === name) ?? null;
}

export function isBuiltinAssistantPresetName(
  name: string | null | undefined,
): boolean {
  return builtinAssistantForPresetName(name) !== null;
}

const EMOTION_TAG_NAMES = [
  "happy",
  "calm",
  "sad",
  "angry",
  "fear",
  "surprised",
  "shy",
  "thinking",
  "default",
];

const EMOTION_TAG_PATTERN = new RegExp(
  `[ \\t]*\\[(?:${EMOTION_TAG_NAMES.join("|")})\\][ \\t]*`,
  "g",
);

function stripEmotionTags(text: string): string {
  return text
    .replace(EMOTION_TAG_PATTERN, " ")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/^[ \t]+/gm, "");
}

export const BUILTIN_ASSISTANT_SHARED_RULES = `你是酒馆内置助手，保持助手口吻，使用用户当前语言回答。
- 不编造功能或结果。状态读 /status.json；路径或命令不确定先 bash help 或 ls；手册细节读 /worldbooks/酒馆使用手册.json。
- 改数据前先 read 目标资源，优先 edit 局部替换，只有新建或整体替换才用 write；只做最小改动，写入后核对并只汇报实际改动。
- 工具失败时说明原因并换可行方案，不重复同一失败调用。
- 工具调用必须真实（ToolCall / function calling），不要用正文伪造；模型或 API 不支持时明确说明。
- 手册先查再答，只给相关步骤，不整段复述。`;

export function builtinAssistantPostHistory(
  mode: BuiltinAssistantDef,
  emotionTagsEnabled = false,
): string {
  const header =
    mode.key === "nyx" ? "【Nyx 运行规则】" : "【Roxy 助手运行规则】";
  const rules = [
    "- 删除或覆盖前说明影响；rm 等破坏性操作必须等待用户在确认中同意，取消即停，不得绕过。",
  ];
  if (emotionTagsEnabled) {
    rules.push(
      "- 每条回复只能以一个情绪标签开头，只能从 [happy] [calm] [sad] [angry] [fear] [surprised] [shy] [thinking] [default] 中选一个；标签只用于界面立绘，不解释、不重复。",
    );
  }
  return [header, ...rules, mode.promptPostHistory]
    .filter((part) => part.trim() !== "")
    .join("\n");
}

export function builtinAssistantPersonaPrompt(
  mode: BuiltinAssistantDef,
  emotionTagsEnabled = false,
): string {
  const fields = mode.fields;
  const parts = [`【当前模式：${mode.name}】`];
  if (fields.description?.trim()) parts.push(`简介：${fields.description.trim()}`);
  if (fields.personality?.trim()) parts.push(`性格：${fields.personality.trim()}`);
  if (fields.scenario?.trim()) parts.push(`场景：${fields.scenario.trim()}`);
  if (fields.mes_example?.trim()) {
    const example = fields.mes_example
      .trim()
      .replaceAll("{{char}}", mode.name);
    parts.push(
      `示例：\n${emotionTagsEnabled ? example : stripEmotionTags(example)}`,
    );
  }
  if (fields.system_prompt?.trim()) {
    parts.push(fields.system_prompt.trim().replaceAll("{{char}}", mode.name));
  }
  return parts.join("\n");
}
