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
    "读取应用虚拟工作区里的 JSON 文件。先用 bash 的 ls 查看路径；常用路径：/status.json（状态与工作区说明）、/characters/<id>.json、/worldbooks/<file_id>.json、/presets/<id>.json、/personas/<id>.json、/chats/<角色id>/<会话>.jsonl、/config/app.json。offset/limit 为可选行范围（从 1 开始）。",
    objectSchema(
      {
        path: stringField("虚拟工作区路径，例如 /characters/Seraphina.json"),
        offset: { type: "number", description: "起始行（可选，从 1 开始）" },
        limit: { type: "number", description: "最多读取行数（可选）" },
      },
      ["path"],
    ),
  ),
  tool(
    "write",
    "创建或完整覆盖虚拟工作区里的 JSON 文档。改已有文档优先用 edit；content 是完整 JSON 文本。内置助手、内置手册、内置预设和聊天记录只读；聊天创建/重命名/绑定用 bash 的 call。",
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
    "对虚拟工作区里的 JSON 文档做精确字符串替换。old 必须与 read 得到的文本完全一致且只出现一次；修改前先 read。不能编辑聊天记录、状态页和内置只读资源。",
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
    "bash",
    "在应用内虚拟工作区执行命令（不是真实 OS shell）。支持多行；命令：help、ls [路径]、cat <路径>、grep <文本> [路径]、rm <路径>（删除会要求用户确认）、call <动作> <JSON>。call 动作：chat.create、chat.rename、chat.bindings.set。可用 bash help 查看完整说明。",
    objectSchema(
      {
        command: stringField("要执行的命令，例如 ls /characters"),
      },
      ["command"],
    ),
  ),
] as const;
