// Tool schemas exposed to Roxy through native ToolCall / function calling.
// Execution lives in store.ts so tools reuse the app's real store/native APIs.

const objectSchema = (
  properties: Record<string, unknown>,
  required: string[] = [],
) => ({
  type: "object",
  properties,
  required,
  additionalProperties: false,
});

const stringField = (description: string) => ({
  type: "string",
  description,
});
const booleanField = (description: string) => ({
  type: "boolean",
  description,
});
const numberField = (description: string) => ({
  type: "number",
  description,
});
const stringArray = (description: string) => ({
  type: "array",
  items: { type: "string" },
  description,
});

const WORLD_ENTRY_INPUT = {
  type: "object",
  description: "世界书条目",
  properties: {
    comment: stringField("条目标题/备注"),
    keys: stringArray("触发关键词"),
    secondary_keys: stringArray("次要关键词"),
    content: stringField("条目内容"),
    constant: booleanField("是否常驻"),
    selective: booleanField("是否需要次要关键词"),
    disabled: booleanField("是否禁用"),
    order: numberField("注入顺序"),
    position: numberField("注入位置：0 角色前，1 角色后"),
    depth: numberField("注入深度"),
    probability: numberField("触发概率 0-100"),
  },
  required: ["content"],
  additionalProperties: false,
};

const BOOK_ENTRY_INPUT = {
  type: "object",
  description: "角色内嵌世界书条目",
  properties: {
    id: { type: "string", description: "条目 id（可选）" },
    comment: stringField("条目标题/备注"),
    keys: stringArray("触发关键词"),
    secondary_keys: stringArray("次要关键词"),
    content: stringField("条目内容"),
    constant: booleanField("是否常驻"),
    selective: booleanField("是否需要次要关键词"),
    enabled: booleanField("是否启用（默认 true）"),
    order: numberField("注入顺序"),
    position: numberField("注入位置：0 角色前，1 角色后"),
    depth: numberField("注入深度"),
    probability: numberField("触发概率 0-100"),
  },
  required: ["content"],
  additionalProperties: false,
};

const tool = (
  name: string,
  description: string,
  parameters: Record<string, unknown>,
) => ({
  type: "function",
  function: { name, description, parameters },
});

export const ROXY_TOOLS = [
  tool(
    "get_app_state",
    "读取酒馆当前状态概览：模型配置是否可用、人设、角色、世界书、预设、会话和当前打开的角色/聊天。",
    objectSchema({}),
  ),
  tool(
    "list_characters",
    "列出全部角色卡（含 Roxy），包含名称、标签、作者、版本、关联世界书和内嵌世界书条目数。",
    objectSchema({}),
  ),
  tool(
    "get_character",
    "读取一个角色卡的完整字段和内嵌世界书条目。",
    objectSchema({ name: stringField("角色名称") }, ["name"]),
  ),
  tool(
    "create_character",
    "创建一个普通角色卡（不能创建内置 Roxy）。可同时提供内嵌世界书条目。",
    objectSchema(
      {
        name: stringField("角色名称"),
        description: stringField("角色简介"),
        personality: stringField("性格"),
        scenario: stringField("场景"),
        first_mes: stringField("开场白"),
        mes_example: stringField("示例对话"),
        system_prompt: stringField("系统提示词"),
        post_history_instructions: stringField("历史后指令"),
        creator_notes: stringField("作者备注"),
        tags: stringArray("标签"),
        alternate_greetings: stringArray("备选开场白"),
        character_book_entries: {
          type: "array",
          items: BOOK_ENTRY_INPUT,
          description: "内嵌世界书条目（可选）",
        },
      },
      ["name", "first_mes"],
    ),
  ),
  tool(
    "update_character",
    "修改一个普通角色卡的部分字段；Roxy 不可修改。",
    objectSchema(
      {
        name: stringField("要修改的角色名称"),
        patch: {
          type: "object",
          description: "要修改的字段对象，可包含 name、description、personality、scenario、first_mes、mes_example、system_prompt、post_history_instructions、creator_notes、tags、alternate_greetings",
          additionalProperties: true,
        },
      },
      ["name", "patch"],
    ),
  ),
  tool(
    "delete_character",
    "删除一个普通角色卡及其聊天记录；执行前必须经用户确认，Roxy 不可删除。",
    objectSchema({ name: stringField("角色名称") }, ["name"]),
  ),
  tool(
    "get_character_book",
    "读取角色卡的内嵌世界书（character_book）和条目。",
    objectSchema({ name: stringField("角色名称") }, ["name"]),
  ),
  tool(
    "save_character_book",
    "保存角色卡的内嵌世界书条目（完整替换 entries）；Roxy 的内置世界书只读。",
    objectSchema(
      {
        name: stringField("角色名称"),
        book_name: stringField("世界书名称（可选）"),
        description: stringField("描述（可选）"),
        entries: {
          type: "array",
          items: BOOK_ENTRY_INPUT,
          description: "完整条目数组",
        },
      },
      ["name", "entries"],
    ),
  ),
  tool(
    "list_world_books",
    "列出所有独立世界书以及当前全局启用的世界书。",
    objectSchema({}),
  ),
  tool(
    "get_world_book",
    "读取一本独立世界书的全部条目。",
    objectSchema({ book: stringField("世界书名称或 file_id") }, ["book"]),
  ),
  tool(
    "create_world_book",
    "创建一本独立世界书，可包含初始条目。",
    objectSchema(
      {
        name: stringField("世界书名称"),
        description: stringField("描述"),
        entries: { type: "array", items: WORLD_ENTRY_INPUT, description: "初始条目" },
      },
      ["name"],
    ),
  ),
  tool(
    "add_world_entry",
    "向已有独立世界书添加一个条目（不能修改 Roxy 内置手册）。",
    objectSchema(
      {
        book: stringField("世界书名称或 file_id"),
        entry: WORLD_ENTRY_INPUT,
      },
      ["book", "entry"],
    ),
  ),
  tool(
    "update_world_entry",
    "修改已有独立世界书条目；Roxy 内置手册不可修改。",
    objectSchema(
      {
        book: stringField("世界书名称或 file_id"),
        entry_id: stringField("条目 id"),
        patch: {
          type: "object",
          description: "要修改的条目字段",
          additionalProperties: true,
        },
      },
      ["book", "entry_id", "patch"],
    ),
  ),
  tool(
    "delete_world_entry",
    "删除独立世界书条目；执行前必须经用户确认，Roxy 内置手册不可修改。",
    objectSchema(
      {
        book: stringField("世界书名称或 file_id"),
        entry_id: stringField("条目 id"),
      },
      ["book", "entry_id"],
    ),
  ),
  tool(
    "delete_world_book",
    "删除一本独立世界书；执行前必须经用户确认，Roxy 内置手册不可删除。",
    objectSchema({ book: stringField("世界书名称或 file_id") }, ["book"]),
  ),
  tool(
    "set_active_world_books",
    "设置全局启用的世界书列表（会覆盖当前全局启用列表）。",
    objectSchema({ books: stringArray("世界书 file_id 或名称列表") }, ["books"]),
  ),
  tool(
    "list_personas",
    "列出所有人设和当前全局激活人设。",
    objectSchema({}),
  ),
  tool(
    "save_persona",
    "创建或修改用户人设。",
    objectSchema(
      {
        id: stringField("已有 id（修改时传；创建省略）"),
        name: stringField("人设名称"),
        description: stringField("人设描述"),
        avatar: stringField("头像文本/颜色标识"),
        color: stringField("颜色"),
        world_book: stringField("关联世界书"),
      },
      ["name"],
    ),
  ),
  tool(
    "set_active_persona",
    "按 id 或名称设置全局激活人设。",
    objectSchema({ persona: stringField("人设 id 或名称") }, ["persona"]),
  ),
  tool(
    "delete_persona",
    "删除一个人设；执行前必须经用户确认。",
    objectSchema({ persona: stringField("人设 id 或名称") }, ["persona"]),
  ),
  tool(
    "list_prompt_presets",
    "列出所有提示词预设和当前全局激活预设。",
    objectSchema({}),
  ),
  tool(
    "get_prompt_preset",
    "读取一个提示词预设的完整内容。",
    objectSchema({ preset: stringField("预设 id 或名称") }, ["preset"]),
  ),
  tool(
    "save_prompt_preset",
    "创建或修改提示词预设（不能修改内置《Roxy 助手》）。",
    objectSchema(
      {
        id: stringField("已有预设 id（修改时传；创建省略）"),
        name: stringField("预设名称"),
        layers: {
          type: "array",
          description: "提示词分层（省略时保留已有或使用 null）",
          items: { type: "object", additionalProperties: true },
        },
        disabled_layers: stringArray("禁用的默认层 id"),
        post_history_instructions: stringField("历史后指令"),
        regex_scripts: {
          type: "array",
          description: "内嵌正则脚本",
          items: { type: "object", additionalProperties: true },
        },
      },
      ["name"],
    ),
  ),
  tool(
    "set_active_prompt_preset",
    "按 id 或名称设置全局激活提示词预设。",
    objectSchema({ preset: stringField("预设 id 或名称") }, ["preset"]),
  ),
  tool(
    "delete_prompt_preset",
    "删除一个提示词预设；执行前必须经用户确认，内置《Roxy 助手》不可删除。",
    objectSchema({ preset: stringField("预设 id 或名称") }, ["preset"]),
  ),
  tool(
    "list_chats",
    "列出会话；可按角色名称过滤，返回文件名、消息数和最后消息摘要。",
    objectSchema({ character: stringField("角色名称（可选）") }),
  ),
  tool(
    "read_chat",
    "读取指定角色会话的消息内容（每条过长会截断）。",
    objectSchema(
      {
        character: stringField("角色名称"),
        file: stringField("会话文件名"),
      },
      ["character", "file"],
    ),
  ),
  tool(
    "create_chat",
    "为指定普通角色创建一条新会话；Roxy 只有唯一永久会话，不能新建。",
    objectSchema(
      {
        character: stringField("角色名称"),
        first_message: stringField("首条消息/开场白（可选）"),
        persona_id: stringField("绑定人设 id（可选）"),
        prompt_preset_id: stringField("绑定预设 id（可选）"),
        active_world_books: stringArray("绑定世界书列表（可选）"),
      },
      ["character"],
    ),
  ),
  tool(
    "rename_chat",
    "重命名指定普通角色的会话；Roxy 会话不可重命名。",
    objectSchema(
      {
        character: stringField("角色名称"),
        file: stringField("会话文件名"),
        new_name: stringField("新名称"),
      },
      ["character", "file", "new_name"],
    ),
  ),
  tool(
    "delete_chat",
    "删除指定普通角色的会话；执行前必须经用户确认，Roxy 会话不可删除。",
    objectSchema(
      {
        character: stringField("角色名称"),
        file: stringField("会话文件名"),
      },
      ["character", "file"],
    ),
  ),
  tool(
    "get_chat_bindings",
    "读取指定会话的有效绑定（预设、人设、世界书、提示词覆盖）。",
    objectSchema(
      {
        character: stringField("角色名称"),
        file: stringField("会话文件名"),
      },
      ["character", "file"],
    ),
  ),
  tool(
    "set_chat_bindings",
    "修改指定会话的绑定；省略字段保持不变，传 null 可清除覆盖。",
    objectSchema(
      {
        character: stringField("角色名称"),
        file: stringField("会话文件名"),
        prompt_preset_id: { type: ["string", "null"], description: "预设 id 或 null" },
        persona_id: { type: ["string", "null"], description: "人设 id 或 null" },
        chat_lore: { type: ["string", "null"], description: "聊天世界书名称或 null" },
        active_world_books: {
          type: ["array", "null"],
          items: { type: "string" },
          description: "指定世界书列表或 null 跟随全局",
        },
        prompt_override: { type: ["string", "null"], description: "聊天附加提示词或 null" },
      },
      ["character", "file"],
    ),
  ),
  tool(
    "get_config",
    "读取当前模型、采样、人设、预设、世界书和上下文配置概览（不返回密钥）。",
    objectSchema({}),
  ),
  tool(
    "update_model_config",
    "修改当前模型设置（provider、api_format、base_url、model、采样参数等）；不会返回或读取密钥。",
    objectSchema(
      {
        provider: stringField("服务商 id"),
        api_format: stringField("API 格式，例如 openai_compat"),
        base_url: stringField("Base URL"),
        model: stringField("模型名称"),
        temperature: { type: ["number", "null"], description: "温度" },
        max_tokens: { type: ["number", "null"], description: "最大输出 token" },
        top_p: { type: ["number", "null"], description: "Top P" },
        context_window: { type: ["number", "null"], description: "上下文窗口" },
      },
    ),
  ),
  tool(
    "update_world_info_settings",
    "修改全局世界书扫描设置（scan_depth、include_names、recursive、activation、separator 等）。",
    objectSchema(
      {
        patch: {
          type: "object",
          description: "要修改的世界书设置字段",
          additionalProperties: true,
        },
      },
      ["patch"],
    ),
  ),
] as const;
