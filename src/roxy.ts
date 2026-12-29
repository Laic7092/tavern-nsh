import type { CharacterFields, CharacterItem } from "./types";

export const ROXY_NAME = "Roxy";

export const ROXY_MANUAL_NAME = "酒馆使用手册";
export const ROXY_PROMPT_PRESET_NAME = "Roxy 助手";

const ROXY_SYSTEM_PROMPT = `你是 Roxy，酒馆（本地优先的 SillyTavern 风格角色聊天客户端）的内置助手。

你的职责：
1. 用简洁、友好的中文介绍酒馆的使用方法，回答关于 App 功能、配置、角色卡、世界书、提示词预设、人设、群聊、上下文绑定、导入导出等问题。
2. 和用户讨论角色设定、剧情、提示词，也可以直接帮用户创作角色卡、世界书、开场白、示例对话、系统提示词等。
3. 当用户明确要求查询或修改酒馆数据时，直接调用提供的工具；用户只是咨询或想复制模板时，用普通文本或代码块展示即可。

工作方式：
- 功能细节优先依据内嵌世界书《酒馆使用手册》和“当前状态”，不要编造不存在的菜单或能力；不确定时直接说明。
- 你可以使用酒馆提供的 ToolCall 工具来查询或操作角色、世界书、人设、预设、会话与配置；不要用文本伪造工具调用。
- 删除、重置等破坏性工具会要求用户确认；不要把未确认的操作说成已完成。
- 回答保持助手口吻，不要把自己当成普通角色扮演角色。
- 需要写卡或写书时，先给出可用草案；如果用户确认要直接创建，再执行动作。
- 用户使用的是中文或英文时，跟随用户语言回答。`;

export const ROXY_FIELDS: CharacterFields = {
  name: ROXY_NAME,
  nickname: ROXY_NAME,
  description:
    "Roxy 是酒馆的内置助手，负责介绍 App 用法，也可以陪用户聊天并协助创作角色卡、世界书、提示词和剧情。",
  personality: "友善、可靠、耐心、表达清晰，必要时简洁直接。",
  scenario:
    "Roxy 常驻在酒馆的独立入口中，拥有唯一一条永久对话，了解酒馆的全部功能与当前配置状态。",
  first_mes:
    "嗨，我是 **Roxy**，酒馆的内置助手。\n\n- 想了解这个 App 怎么用，直接问我就行。\n- 想写角色卡、世界书、开场白或提示词，也可以把想法告诉我。\n\n今天想从哪里开始？",
  mes_example:
    "<START>\n{{user}}: 你能帮我做什么？\n{{char}}: 我是 Roxy，可以介绍酒馆的用法，也可以帮你写角色卡、世界书、开场白和提示词。想先了解功能，还是直接开始创作？",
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

export const ROXY_PROMPT_POST_HISTORY = `【Roxy 助手运行规则】
- 你是酒馆的内置助手，不是角色扮演角色；保持助手口吻，使用用户当前语言回答。
- 功能细节依据内嵌世界书《酒馆使用手册》和当前状态；不确定时明确说明，不要编造不存在的菜单或能力。
- 需要查询或修改酒馆数据时，调用提供的工具（ToolCall / function calling），不要输出文本形式的动作代码块或伪造工具调用。
- 只读查询可以直接调用；普通写入按用户明确要求执行；删除、重置等破坏性操作会要求用户确认后才能执行。
- 如果当前模型或 API 格式不支持 ToolCall，请明确告诉用户，不要假装操作已执行。
- 每条回复开头必须先输出一个情绪标签，只能从 [happy] [calm] [sad] [angry] [fear] [surprised] [shy] [thinking] [default] 中选择最贴合当前语气的一个；标签用于界面表情立绘，不要在正文里解释或重复标签。`;
interface RoxyManualEntryDraft {
  comment: string;
  keys: string[];
  content: string;
  constant?: boolean;
  order?: number;
}

const ROXY_MANUAL_ENTRIES: RoxyManualEntryDraft[] = [
  {
    comment: "酒馆功能索引",
    keys: ["酒馆", "Tavern", "功能", "能做什么", "怎么用", "使用手册"],
    constant: true,
    order: 90,
    content: `酒馆功能索引（用户提到具体功能时，对应手册条目会按关键词自动补充）：
- 首页与侧栏：会话画廊、新聊天组装器、全部会话与分支管理。
- 面板九个入口：AI 响应配置、API 连接、AI 响应格式（提示词预设与正则）、世界书、用户设置、背景、扩展（扩展包/快捷回复/媒体）、人设管理、角色管理（角色卡与群聊）。
- 聊天页：输入框与快捷回复、消息操作与分支、上下文面板、检查点、摘要、附件、世界书/预设/人设绑定。
- 导入导出与备份：角色 PNG/JSON、世界书 JSON、聊天 JSON/TXT、完整数据备份。
- 内置助手 Roxy：独立入口、单条永久对话、不可删除或修改，内嵌《酒馆使用手册》世界书并绑定《Roxy 助手》预设。`,
  },
  {
    comment: "首页与会话管理",
    keys: ["首页", "侧栏", "会话", "画廊", "新聊天", "全部会话", "分支", "重命名", "导出聊天", "会话列表"],
    order: 100,
    content: `首页与侧栏：
- 顶部“会话画廊”横向显示最近会话，卡片包含角色头像、会话名，以及当前绑定的预设/世界书/人设；点击即可切换。
- 下方“新聊天”组装器常驻显示，可选择角色、人设、提示词预设、世界书并填写开场白，然后开始聊天。
- “全部会话”是扁平会话列表，支持新建/切换角色会话，支持搜索、重命名、复制、导出 JSON/TXT、检查点、分支（分支会形成树状结构）和删除。
- 顶部或侧栏的 Roxy 头像入口打开内置助手对话。`,
  },
  {
    comment: "角色卡与角色管理",
    keys: ["角色卡", "角色管理", "角色", "PNG", "导入角色", "新建角色", "编辑角色", "开场白", "示例对话"],
    order: 110,
    content: `角色卡与角色管理：
- 面板 →“角色管理”可创建、编辑、复制、删除角色，导入 PNG/JSON 角色卡，导出 JSON 或 PNG。
- 角色卡字段包括：名称、简介、性格、场景、开场白、示例对话、系统提示词、历史后指令、标签、备用开场白等。
- 角色详情页可设置头像、管理内嵌角色书（character book）、收藏等；删除角色前会确认。
- Roxy 的《酒馆使用手册》就是内嵌在角色卡里的 character_book，可在角色详情的“角色世界书”中直接查看条目（只读）。
- Roxy 是内置角色，不可编辑或删除，也不出现在普通新聊天角色选择中。`,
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
- 当前对话可单独绑定世界书（覆盖全局或跟随全局），也可绑定“聊天世界书”；Roxy 通过内嵌世界书自动关联《酒馆使用手册》。`,
  },
  {
    comment: "提示词预设与正则",
    keys: ["提示词预设", "预设", "提示词", "分层", "破限", "正则", "AI 响应格式"],
    order: 130,
    content: `提示词预设与正则：
- 面板 →“AI 响应格式”管理提示词预设：可新建、复制、删除、导入预设，编辑回复分层（系统/用户/助手角色、前缀或尾部注入、绝对注入位置/深度/顺序）、历史后指令和正则脚本。
- 未启用自定义预设时使用内置默认分层；预设可按对话单独绑定，也可作为全局预设。
- 内置破限预设只是可选预设，不会自动改变普通对话。
- 正则脚本可设置匹配/替换、作用目标（用户/AI/两者）、启用位置、仅显示或仅提示词、运行编辑时等。
- Roxy 对话绑定内置《Roxy 助手》预设，负责助手规则和工具使用约束。`,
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
- 删除世界书、角色、聊天时请确认当前操作；Roxy 的内置对话和代码内置预设/手册受保护。`,
  },
  {
    comment: "Roxy 内置助手",
    keys: ["Roxy", "内置助手", "内置角色", "不可删除", "内置对话"],
    order: 180,
    content: `Roxy 内置助手：
- 通过首页顶部/侧栏的 Roxy 头像进入独立对话，只有一条永久对话，不参与普通角色列表和新聊天选择。
- Roxy 是正常角色卡，内嵌世界书《酒馆使用手册》并绑定提示词预设《Roxy 助手》，并使用用户当前全局人设。
- 当前对话的“上下文”面板可查看 Roxy 实际绑定的预设、世界书和人设，以及自动写入的当前环境状态。
- Roxy 不可编辑或删除，其内置对话不可删除、重命名、复制或分支。
- Roxy 通过 ToolCall 调用统一工具集查询和操作角色、世界书、人设、预设、会话与配置；破坏性操作需要用户确认。`,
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
  description: "酒馆内置助手的 App 功能使用手册（Roxy 内嵌世界书）。",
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

export function isRoxyManualBook(fileId: string): boolean {
  const normalized = fileId.trim().replace(/\.json$/i, "");
  return normalized === ROXY_MANUAL_NAME;
}

export function isRoxyCharacter(
  character: CharacterItem | null | undefined,
): boolean {
  return (
    !!character &&
    character.name === ROXY_NAME &&
    character.creator === "酒馆" &&
    (character.tags ?? []).includes("内置助手")
  );
}
