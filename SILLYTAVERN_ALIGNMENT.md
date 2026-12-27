# SillyTavern 功能对齐基线

用途：对照 SillyTavern 原始能力，判断 Tavern NSH 当前覆盖范围与缺口。  
参考来源：[SillyTavern Docs](https://docs.sillytavern.app/)；具体文档路径见各部分。

维护规则：
- 只记录能力范围与状态，不记录实现细节、页面布局、测试数量或临时分支进度。
- 功能状态发生变化时更新对应行；同一能力不要在多处重复登记。
- 状态：`支持` / `部分` / `未做` / `暂不做`。

## 聊天与消息

参考：[Chatting](https://docs.sillytavern.app/usage/chatting/)、[Chat File Management](https://docs.sillytavern.app/usage/core-concepts/chatfilemanagement/)

| 能力 | 状态 | 缺口 / 说明 |
| --- | --- | --- |
| 聊天、消息编辑/删除/复制、swipe 候选 | 支持 | 消息删除支持单步撤销 |
| 流式生成、停止并保留部分回复、重新生成 | 支持 | 无自动重试/断点续传 |
| 续写 / 代写 / 旁白推进 | 支持 | 复用通用生成链路 |
| 聊天分支树、删除分支上移或整树删除 | 支持 | 无分支合并 |
| 聊天导入导出（JSONL/JSON/TXT/链接） | 支持 | 无另存为文件对话框 |
| 聊天级绑定（世界书/聊天世界书、提示词预设、人设、附加提示词） | 支持 | 绑定存于聊天 `chat_metadata`，默认回退全局；可按聊天导入导出聊天世界书 |
| 消息可见性（隐藏 / 仅提示词） | 支持 | 无批量操作 |
| 上下文预算、截断与提示词预览 | 支持 | token 为估算，非精确 tokenizer；预算/预览与摘要、Author's Note 注入保持一致 |
| 消息翻译与译文留存 | 部分 | 支持配置目标语言、对单条消息调用当前模型翻译并保留原文/移除译文；无多翻译提供商、自动/批量翻译与译文编辑 |
| 检查点 / 快照回滚 | 支持 | 命名保存、恢复、删除；恢复前自动备份；快照存于聊天元数据，不改变正常聊天导入导出 |
| 群聊、多角色对话 | 支持 | 群定义保存于 `default-user/groups`，采用 SillyTavern 兼容群组字段（自然/列表/手动/池化发言策略、SWAP/APPEND/APPEND_DISABLED 拼接模式、disabled_members、chat_id/chats、allow_self_responses、自动模式与间隔、拼接前后缀、fav/avatar_url），成员头像消息附 `original_avatar`；支持消息编辑删除/分支/续写与重新生成；支持群组 JSON 导出到剪贴板与文件导入；自动模式在当前聊天页按间隔继续触发（应用关闭后不后台运行） |
| 消息附件、图片、语音、多模态输入 | 部分 | 支持从输入框附加本地图片/文件、消息内附件预览/移除与持久化；OpenAI Chat Completions / Claude Messages 请求会携带图片 content parts。无拖拽、语音消息、远程 URL 附件与附件编辑中的路径选择器 |
| Token 概率与局部重采样 | 部分 | 支持 OpenAI 兼容 logprobs 捕获、消息 Token 概率/候选展示与候选 Token 替换编辑；无采样器级局部重采样与非 OpenAI logprobs |

## 角色

参考：[Characters](https://docs.sillytavern.app/usage/characters/)、[Character Design](https://docs.sillytavern.app/usage/core-concepts/characterdesign/)、[Tags](https://docs.sillytavern.app/usage/core-concepts/tags/)

| 能力 | 状态 | 缺口 / 说明 |
| --- | --- | --- |
| JSON / PNG 角色卡导入、复制、导出 PNG/JSON | 支持 | PNG 导入边界与损坏卡恢复未覆盖 |
| 角色新建、编辑、复制、删除、搜索 | 支持 | 核心字段可编辑 |
| 备选开场白查看、使用与编辑 | 支持 | 编辑角色时可增删改备选开场白 |
| Character Book 编辑并同步世界书 | 支持 | |
| 角色卡 V2/V3 完整字段与扩展透传编辑 | 支持 | 支持 V3 字段与 assets 解析/透传/导出（PNG 写入 ccv3 并回填 V2 chara）；UI 可编辑昵称、群聊专用开场白、creator_notes_multilingual、source 与 assets；扩展字段透传覆盖有限 |
| 标签筛选、收藏、排序、标签文件夹 | 支持 | 支持标签筛选、收藏切换、排序与标签文件夹管理/按文件夹筛选 |
| 角色 Token 统计与预算提示 | 支持 | 角色详情展示按字段 Token 估算与上下文占比 |
| 角色表情 / 立绘映射 | 部分 | 支持在角色详情管理情绪标签到本地图片的映射，聊天按 `[标签]` / `{{emotion:标签}}` / `extra.emotion` 显示并回退普通头像；支持基于文本关键词的自动情绪回退，无模型级情绪识别 |

## 世界书与内容资产

参考：[World Info](https://docs.sillytavern.app/usage/core-concepts/worldinfo/)、[Personas](https://docs.sillytavern.app/usage/core-concepts/personas/)、[Quick Replies](https://docs.sillytavern.app/usage/core-concepts/quick-replies/)

| 能力 | 状态 | 缺口 / 说明 |
| --- | --- | --- |
| 世界书导入、导出、条目增删改、搜索、高级匹配字段 | 支持 | 导出 JSON 到剪贴板；无按聊天独立启用世界书之外的导出限制 |
| static / keyword 激活、递归扫描、概率触发、分组、扫描预览、预算与溢出提示 | 支持 | 支持按聊天覆盖启用世界书与聊天世界书 |
| sticky / cooldown / 定时效果 | 支持 | 按聊天消息轮次推导 sticky / cooldown / delay，消息编辑或回退后随之重算 |
| 世界书按 depth / position 注入到历史指定位置 | 支持 | 支持角色前/后、Author's Note 前/后、示例前/后及指定深度与 role 注入；未显式配置 position 的旧动态条目按尾部兼容；Outlet 条目由提示词层 outlet_name 或层 id 消费，未消费时回落尾部 |
| Persona 世界书 | 支持 | 每个 Persona 可绑定一个世界书，生成时与全局/聊天绑定世界书合并 |
| 用户名称与单文本人设 | 支持 | 已升级为多 Persona 库：新建/编辑/复制/删除、默认人设与按聊天绑定；头像/颜色仅保留字段 |
| 快捷回复集管理、填入与命令脚本执行 | 支持 | 支持斜杠命令脚本，普通文本仍填入输入框；无自动触发、排序/分组 |

## 提示词、宏与预设

参考：[Prompt Manager](https://docs.sillytavern.app/usage/prompts/prompt-manager/)、[Context Template](https://docs.sillytavern.app/usage/prompts/context-template/)、[Macros](https://docs.sillytavern.app/usage/core-concepts/macros/)、[Reasoning](https://docs.sillytavern.app/usage/prompts/reasoning/)

| 能力 | 状态 | 缺口 / 说明 |
| --- | --- | --- |
| 多套提示词预设库：导入、编辑、复制、启停、删除 | 支持 | 兼容 ST 预设 JSON |
| 稳定前缀 → 历史 → 尾部指令装配与缓存断点 | 支持 | Claude cache_control 支持 |
| 自定义固定前缀层 / 尾部层、顺序、角色、启停、覆盖 | 支持 | |
| 提示词预览、稳定前缀/尾部标记与上下文统计 | 支持 | |
| ST 的 depth / order 消息插入语义 | 支持 | 支持层顺序、角色、绝对深度注入（injection_position / injection_depth）、同深度 injection_order 排序与 outlet_name 消费，导入导出保留对应字段 |
| Utility Prompts、Author's Note、Instruct Mode | 支持 | 全部可配置并接入预览与生成；Instruct 为通用消息包装，非各模型专属模板 |
| Context Template 与自定义停止词 | 支持 | 最大历史消息数/上下文窗口覆盖；停止词在流式生成中截断并移除 |
| 聊天摘要 / 轻量记忆注入 | 支持 | 每聊天保存摘要，可手动编辑、模型生成或清除，按可配置深度注入提示词 |
| Tokenizer、CFG 与高级采样参数 | 部分 | 支持 temperature / max_tokens / top_p / top_k / frequency_penalty / presence_penalty / min_p / top_a / typical_p / repetition_penalty / seed / cfg_scale；token 为本地估算，非模型精确 tokenizer |
| 完整 SillyTavern 宏语言 | 部分 | 支持核心/环境/时间/变量/条件/随机选择/骰子/裁剪/注释宏（含 `{{random}}`、`{{pick}}`、`{{roll}}`、`{{time}}`、`{{date}}`、`{{datetimeformat}}`、`{{if}}...{{else}}...{{/if}}`、`{{trim}}`、变量键操作等）；部分聊天上下文宏与扩展状态宏仍简化，宏内变量写入不持久化 |
| Reasoning 内容展示与续写 | 部分 | 支持 `<think>` / `<thinking>` / `<reasoning>` / `<thought>` 解析、消息内折叠展示与续写；不单独整合 provider 结构化 reasoning 流与自动检测续接 |

## 模型与连接

参考：[API Connections](https://docs.sillytavern.app/usage/api-connections/)、[Connection Profiles](https://docs.sillytavern.app/usage/core-concepts/connection-profiles/)

| 能力 | 状态 | 缺口 / 说明 |
| --- | --- | --- |
| 多 Provider 模板、自定义 Provider 与 API 格式 | 支持 | OpenAI Chat/Responses、Claude Messages、Gemini 等 |
| Base URL / Key / 模型 / 生成参数 / Provider 高级参数 | 支持 | |
| 连接测试、模型列表拉取 | 支持 | |
| 自定义请求头、额外请求体、Claude 缓存参数 | 支持 | |
| Connection Profiles 多套连接保存切换 | 支持 | 连接配置持久化，支持新建/选择/重命名/删除；API Key 存于 secrets.json 并按配置引用，旧单配置自动迁移为默认配置 |
| 本地 / 文本补全 API、代理 / OAuth | 部分 | 支持 Ollama / LM Studio / llama.cpp / vLLM 的 OpenAI 兼容预设（无需 Key，可拉取模型）及 OpenAI `/completions` 文本补全格式；无原生 Ollama `/api/chat`、KoboldAI、NovelAI 等协议，无代理与 OAuth，文本补全以消息转写提示词实现 |
| 其他专属 Provider 参数差异 | 部分 | 非通用参数未逐一覆盖 |

## 扩展与工具

参考：[Extensions](https://docs.sillytavern.app/extensions/)、[Slash Commands](https://docs.sillytavern.app/usage/core-concepts/slashcommands/)、[STscript](https://docs.sillytavern.app/usage/st-script/)

| 能力 | 状态 | 缺口 / 说明 |
| --- | --- | --- |
| 全局正则脚本：新建/编辑/启停/测试预览 | 支持 | 支持 ST 正则 placement、深度、markdownOnly/promptOnly 等语义 |
| 预设内嵌正则随预设导入、保存、激活与回写 | 支持 | |
| 全局搜索、数据备份与恢复 | 支持 | 无历史用量统计与索引 |
| 本地扩展 / 主题包导入 MVP | 支持 | JSON 清单可携带快捷回复、正则、提示词预设、世界书与主题强调色，支持启停、移除及写入现有内容库；不执行 JS，不解析任意 CSS |
| 斜杠命令、STscript 脚本语言 | 部分 | 支持常用聊天/资产/变量/掷骰/随机/选择命令、多行脚本、`/if`...`/else`...`/endif` 条件块、`\|` 管道与 `{{pipe}}`、`{: ... :}` 嵌套片段、生成参数与模型/预设/连接配置切换命令、快捷回复脚本；无完整 STscript 命令集与全部高级语义 |
| 扩展运行时（第三方扩展生态） | 暂不做 | 仅清单式数据/主题包，不支持第三方 JS 扩展 API、UI 注入、扩展命令与运行时 |
| Data Bank、向量检索与向量记忆 | 暂不做 | 无文档导入、分块、embedding、检索注入与向量世界书；当前仅支持聊天摘要 |
| 图像生成 | 部分 | OpenAI 兼容 `/images/generations` 设置与生图并附加到消息；无 A1111 / ComfyUI / NovelAI 等其他生图协议及图库、图生图能力 |
| TTS / STT | 部分 | TTS 保存音频并通过框架 `AudioPlayer` 播放；STT 通过选择音频文件调用 `/audio/transcriptions`；仅覆盖 OpenAI 兼容接口，无麦克风录音、自动朗读、流式语音与本地语音引擎 |
| 图像描述、动态音频等扩展 | 暂不做 | 非当前核心范围 |
| 主题 / CSS 自定义生态 | 部分 | 支持基础主题强调色预设与扩展包下发的强调色 token；无完整 CSS 主题生态、壁纸与字体自定义，任意 CSS 注入暂不做 |
| 多用户账号与数据隔离 | 暂不做 | 无登录、用户管理、管理员/普通用户角色与每用户独立角色卡、聊天、配置和密钥 |
| 后台服务与远程访问 | 暂不做 | 无面向多客户端的常驻后台服务、Web 客户端、远程访问、鉴权与反向代理支持 |
| 云同步 | 暂不做 | 无跨设备同步 |

## 平台与体验

参考：[Common Settings](https://docs.sillytavern.app/usage/common-settings/)、[User Settings](https://docs.sillytavern.app/usage/user-settings/)、[HotKeys](https://docs.sillytavern.app/usage/hotkeys/)

| 能力 | 状态 | 缺口 / 说明 |
| --- | --- | --- |
| 三 Tab 导航、移动端导航栈与桌面分栏 | 支持 | 仍需真机与桌面人工走查 |
| 深浅色跟随系统、安全区与键盘避让 | 支持 | |
| 全局搜索、命令面板、基础快捷键 | 支持 | 无完整快捷键自定义 |
| 国际化 | 部分 | 中文默认、可切换英文；覆盖主导航、设置、个性化、媒体、扩展、聊天主要 chrome 与主要设置字段；角色/世界书/群聊/人设等编辑页长文案仍以中文为主 |
| 界面显示偏好与主题强调色 | 支持 | 聊天宽度/密度、消息时间戳、头像形状/大小、强调色预设与本地持久化；不改变系统深浅色跟随 |
| 快捷键自定义、音效 | 支持 | 可绑定搜索/管理/设置/关闭覆盖层快捷键（偏好与设置页），支持提示与生成完成合成音效开关 |
| 桌面安装包、签名、更新器 | 暂不做 | 当前重点为 iOS 安装包 |
