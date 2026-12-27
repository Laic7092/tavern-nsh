# 架构分层规则（TS / Rust）

本文件规定 Tavern NSH 中 TypeScript 界面层与 Rust 原生层的职责边界，避免同一条业务规则在两层各写一份。

界面适配规则见 [`ADAPTATION_RULES.md`](ADAPTATION_RULES.md)：宽度、平台、弹窗尺寸、安全区、列表详情布局等 UI 规则属于 TS 展示层，不进入 Rust。

## 核心定位

> **Rust 是领域规则与事实的唯一权威；TS 是交互外壳与展示投影。**

### Rust 负责（领域层）

只要一条规则会影响数据结果、持久化内容、生成结果或跨入口一致性，就必须放在 Rust：

- 数据模型、持久化、文件与格式兼容（PNG / JSON / JSONL / TXT、导入导出、备份）
- 校验、默认值、规范化（偏好设置、世界书字段别名、群聊发言模式、Provider 配置）
- 业务状态转换与前置条件（发送、续写、重生成、分支、检查点、swipe、删除恢复、群聊发言推进）
- 领域计算：提示词装配、上下文预算、宏展开、世界书激活、正则执行、消息可见性过滤
- 外部副作用：Provider 请求、模型探测、TTS / STT / 生图、文件系统、路径安全
- 向 TS 提供语义结果：规范化枚举、当前有效配置/绑定、消息可见性、可执行动作或能力标记

Rust 返回业务事实与语义结果，不感知页面、导航、宽度、平台或展示文案。

### TS 负责（展示层）

只影响显示、交互或临时状态的规则放在 TS：

- 导航栈、页面状态、选中项、草稿、弹窗开关、toast / notice
- 框架适配：布局、平台语义封装、安全区、弹窗尺寸、键盘行为（`src/adaptation.ts`）
- 将 Rust 返回的语义结果映射为文案、图标、禁用态、样式与组件
- 收集输入并调用 Rust 命令，不重新计算领域结果
- 界面国际化文案与纯展示格式化

## 边界约束

1. **每条规则只有一个 owner**：领域规则只在 Rust 实现；TS 不得重写同一规则（例如消息可见性过滤、续写目标选择、fallback 优先级、默认值、placement/depth 计算）。
2. **TS 不解析原始领域字段做业务判断**：TS 消费 Rust 返回的语义字段（如 `visibility`、`prompt_visible`、`effective_*`、`continuation_target_index`），而不是在页面里再解释 `extra.visibility`、`speaker_mode` 等原始字符串。
3. **Rust 给事实与能力，TS 给表现与选择**：Rust 返回“当前有效值 / 是否允许 / 目标索引”，TS 决定如何展示、点击后调用哪个命令。
4. **跨层契约类型化**：`src/types.ts` 与 Rust 的 DTO 字段保持一致；新增语义字段时同步 Rust 投影与 TS 类型，不在 TS 维护第二套默认值或枚举归一化。
5. **多步业务转换下沉为用例命令**：涉及多个数据一致性的流程由 Rust 一次完成并返回新的规范化投影，TS 只发命令和刷新状态。
6. **TS 不直接读写持久层和网络**：文件、路径、网络、导入导出解析都在 Rust；TS 只传字节或结果。
7. **Rust 不感知 UI**：不引入页面、弹窗、宽度、平台、布局等概念。

## 当前落点示例

- 消息可见性：常量、规范化、提示词可见/展示可见判断、续写目标索引都在 Rust `model.rs`；`readChat` 投影会为每条消息附带 `visibility` / `prompt_visible` / `display_visible` / `display_placement` / `display_depth`，聊天投影附带 `continuation_target_index`。TS 直接消费这些字段，不再自行判断 `extra.visibility` 或计算展示正则 placement/depth。
- 框架适配：只在 TS `src/adaptation.ts`、`src/components/ui.tsx`、`src/components/ListDetail.tsx`。
- 聊天绑定：Rust `bindings.rs` 计算 `effective_*` 与有效世界书列表，并在保存时校验 preset/persona 引用；TS 展示结果并调用保存命令。
- 群聊发言模式：Rust `groups.rs` 归一化、校验并清理失效的 `active_speaker`；TS 只按规范化模式展示与提交。
- 宏与正则展示：`macros.rs` 是宏展开唯一实现；`regex_scripts.rs` 定义 placement/depth 规则；TS 展示文本通过 Rust 命令展开并应用展示正则。
- 偏好与初始配置：默认值只在 Rust（`preferences.rs`、`LlmConfig::default()` + `storage::default_config_view`）；TS 启动时向 Rust 读取 `preferencesDefaults` / `configDefaults`，不维护第二套默认值。
- 附件：MIME 推断、大小限制、创建与图片判定在 Rust `attachments.rs`；TS 只渲染和传递字节。
- 世界书 / 角色书草稿：条目与设置草稿的文本输入解析、空值语义、整数/概率/顺序/深度默认值由 Rust `world_info.rs`、`character_book.rs` 的 `normalize*Draft` 命令提供；TS 编辑器只保存表单字符串并在保存/预算展示时读取 Rust 规范化结果。
- 提示词模块与预设层：模块草稿（depth、可选整数、stop strings 文本行、instruct/utility 默认字段）由 Rust `config::normalize_prompt_modules_draft` 规范化；预设的启用层、`disabled_layers`、角色与 section 归一并由 `prompt::effective_layers_for_preset` / `promptLayersFromPreset` 提供，TS 不再自行计算。
- 媒体与默认配置：媒体默认值（图片尺寸、TTS 音色/格式、STT 语言）由 Rust `media::defaults_view` / `mediaDefaults` 提供；保存时 Rust 负责空值回退与 URL 校验。
- 文件格式与过滤：文件类型过滤表、扩展名匹配/归一化、文件名 stem、PNG 字节判定集中在 Rust `formats.rs`，通过 `fileFilter` / `fileStem` / `fileMatchesExtensions` / `isPngBytes` 提供给 TS；导入校验与展示共用同一份领域规则。
- 斜杠命令语法：命令名/参数切分、参数解析、`|` 管道拆分（尊重引号/转义/闭包）、`{{pipe}}` 插值、变量/身份宏插值、骰子规则、帮助文案都在 Rust `slash.rs`；TS 使用表驱动的命令 handler 注册表执行动作编排与界面反馈。
- Provider/API 能力目录：支持的 API 格式、缓存 TTL、推理强度选项、默认可编辑端点 provider 集合由 Rust `config.rs` 与 `providerSettingsCatalog` 提供；TS 只做选项文案映射。
- 页面动作分派：ChatPage 的消息/聊天/输入动作与斜杠命令 handler 使用表驱动注册表，不再用长串 `if / else if` / 大 `switch` 按字符串分发。
- 用户默认身份：`user_name` 空值默认 `User` 由 Rust 配置与 `savePersona` 统一处理；TS 展示层直接消费 Rust 返回的规范化名称。
- 推理块拆分：`model.rs::split_reasoning` 识别 `<think>` / `<thinking>` / `<reasoning>` / `<thought>` 并在聊天投影中写入 `extra.reasoning`；TS 只做折叠展示与续写入口。
- 令牌概率与候选：`provider.rs` 解析流式 logprobs 与候选 token，`lib.rs` 将结果写入消息 `extra.token_probabilities`；TS 只展示并提交候选替换编辑。
- 世界书定时与 Outlet：`world_info.rs` 按聊天历史推导 sticky / cooldown / delay 并投影 outlet，`prompt.rs` 按 `injection_order` 与 `outlet_name` 消费条目；TS 只编辑字段与展示激活结果。
- 群聊导入导出：`groups.rs` 负责群组 JSON 序列化、导入校验与字段归一；TS 只传递 JSON 文本或文件字节并刷新投影。
- 偏好扩展：`preferences.rs` 维护快捷键、标签文件夹与音效偏好默认值、校验与持久化；`src/hotkeys.ts`、`src/sound.ts` 只负责绑定与播放反馈。
- Persona 世界书：`persona` 的世界书绑定由 Rust 保存校验并在生成目标解析时与全局/聊天世界书合并；TS 只提交选择并展示结果。

## 新功能检查表

- 这条规则是否影响数据结果、持久化、生成结果或跨入口一致性？是 → 放 Rust。
- TS 是否在解析原始领域字符串（`extra.*`、未归一化的模式/状态）做业务判断？是 → 改为消费 Rust 语义字段。
- TS 是否重新实现了 Rust 已有的默认值、fallback、过滤、计数或目标选择？是 → 删除 TS 实现。
- 新语义字段是否同时更新了 Rust 投影与 `src/types.ts`？
- 是否把纯展示/适配规则误放进 Rust？是 → 移回 TS（框架适配放 `adaptation.ts`）。
- 多步状态转换是否由 Rust 一次完成并返回新投影，而不是由 TS 串联多个 CRUD 命令？
