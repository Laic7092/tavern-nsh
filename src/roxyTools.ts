// Minimal in-app workspace tool schemas exposed through native ToolCall.
// Execution lives in store.ts and maps virtual JSON paths to real store/native APIs.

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
    "read",
    "读取虚拟工作区文件。JSON 文档的 offset/limit 是行范围（从 1 开始）；聊天文件按消息范围读取（默认最近 20 条）。不确定路径时先用 workspace 的 ls 或读 /status.json。",
    objectSchema(
      {
        path: stringField("虚拟工作区路径，例如 /characters/Seraphina.json"),
        offset: {
          type: "number",
          description: "JSON：起始行（1 起）；聊天：起始消息下标（0 起）",
        },
        limit: {
          type: "number",
          description: "最多读取行数或消息数（可选）",
        },
      },
      ["path"],
    ),
  ),
  tool(
    "write",
    "创建或完整覆盖虚拟工作区 JSON 文档；修改已有文档优先用 edit。内置资源、状态页和聊天记录只读。content 是完整 JSON 文本。",
    objectSchema(
      {
        path: stringField("目标路径"),
        content: stringField("完整 JSON 文本"),
      },
      ["path", "content"],
    ),
  ),
  tool(
    "edit",
    "对虚拟工作区 JSON 文档做唯一精确字符串替换。old 必须与 read 输出完全一致且只出现一次；修改前先 read。不能编辑内置资源、状态页和聊天记录。",
    objectSchema(
      {
        path: stringField("目标路径"),
        old: stringField("要替换的原文本（必须唯一匹配）"),
        new: stringField("替换后的文本"),
      },
      ["path", "old", "new"],
    ),
  ),
  tool(
    "workspace",
    "操作应用虚拟工作区（不是 OS shell）。action=ls 列出目录（path 可选，默认 /）；action=grep 搜索文本（pattern 必填，path 可选）；action=rm 删除资源（path 必填，会要求用户确认）；action=chat 执行会话动作（需 chat_action 与 args）。路径可通过 /status.json 或 ls 查看。",
    objectSchema(
      {
        action: {
          type: "string",
          enum: ["ls", "grep", "rm", "chat"],
          description: "要执行的工作区动作",
        },
        path: stringField("目标路径（ls/grep/rm 使用；rm 必填，ls 默认 /）"),
        pattern: stringField("grep 搜索的文本"),
        chat_action: {
          type: "string",
          enum: ["chat.create", "chat.rename", "chat.bindings.set"],
          description: "chat 动作类型",
        },
        args: {
          type: "object",
          description:
            'chat 动作参数对象，例如 {"character":"Seraphina","first_message":"你好"}',
        },
      },
      ["action"],
    ),
  ),
] as const;
