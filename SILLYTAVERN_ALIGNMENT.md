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
| 消息可见性（隐藏 / 仅提示词） | 支持 | 无批量操作 |
| 上下文预算、截断与提示词预览 | 支持 | token 为估算，非精确 tokenizer |
| 消息翻译与译文留存 | 部分 | 支持配置目标语言、对单条消息调用当前模型翻译并保留原文/移除译文；无批量翻译与译文编辑 |
| 检查点 / 快照回滚 | 未做 | |
| 群聊、多角色对话 | 未做 | |
| 消息附件、图片、语音、多模态输入 | 部分 | 支持从输入框附加本地图片/文件、消息内附件预览/移除与持久化；OpenAI Chat Completions / Claude Messages 请求会携带图片 content parts。无拖拽、语音消息、远程 URL 附件与附件编辑中的路径选择器 |
| Token 概率与局部重采样 | 未做 | |

## 角色

参考：[Characters](https://docs.sillytavern.app/usage/characters/)、[Character Design](https://docs.sillytavern.app/usage/core-concepts/characterdesign/)、[Tags](https://docs.sillytavern.app/usage/core-concepts/tags/)

| 能力 | 状态 | 缺口 / 说明 |
| --- | --- | --- |
| JSON / PNG 角色卡导入、复制、导出 PNG/JSON | 支持 | PNG 导入边界与损坏卡恢复未覆盖 |
| 角色新建、编辑、复制、删除、搜索 | 支持 | 核心字段可编辑 |
| 备选开场白查看与使用 | 支持 | 前端不能增删改备选开场白 |
| Character Book 编辑并同步世界书 | 支持 | |
| 角色卡 V2/V3 完整字段与扩展透传编辑 | 部分 | 部分扩展字段未暴露到 UI |
| 标签筛选、收藏、排序、标签文件夹 | 部分 | 有字段基础，无完整交互 |
| 角色 Token 统计与预算提示 | 未做 | |
| 角色表情 / 立绘映射 | 部分 | 支持在角色详情管理情绪标签到本地图片的映射，聊天按 `[标签]` / `{{emotion:标签}}` / `extra.emotion` 显示并回退普通头像；仅手动映射，无自动情绪识别 |

## 世界书与内容资产

参考：[World Info](https://docs.sillytavern.app/usage/core-concepts/worldinfo/)、[Personas](https://docs.sillytavern.app/usage/core-concepts/personas/)、[Quick Replies](https://docs.sillytavern.app/usage/core-concepts/quick-replies/)

| 能力 | 状态 | 缺口 / 说明 |
| --- | --- | --- |
| 世界书导入、条目增删改、搜索、高级匹配字段 | 支持 | 无世界书导出 |
| static / keyword 激活、扫描预览、预算与溢出提示 | 支持 | 无按聊天独立启用世界书 |
| sticky / cooldown / 定时效果 | 未做 | |
| 世界书按 depth / position 注入到历史指定位置 | 部分 | 动态条目以尾部注入为主 |
| Persona 世界书、向量检索 / RAG | 未做 | 向量能力暂不做 |
| 用户名称与单文本人设 | 支持 | 无多 Persona 保存、切换与绑定 |
| 快捷回复集管理与填入输入框 | 支持 | 无排序/分组 |

## 提示词、宏与预设

参考：[Prompt Manager](https://docs.sillytavern.app/usage/prompts/prompt-manager/)、[Context Template](https://docs.sillytavern.app/usage/prompts/context-template/)、[Macros](https://docs.sillytavern.app/usage/core-concepts/macros/)、[Reasoning](https://docs.sillytavern.app/usage/prompts/reasoning/)

| 能力 | 状态 | 缺口 / 说明 |
| --- | --- | --- |
| 多套提示词预设库：导入、编辑、复制、启停、删除 | 支持 | 兼容 ST 预设 JSON |
| 稳定前缀 → 历史 → 尾部指令装配与缓存断点 | 支持 | Claude cache_control 支持 |
| 自定义固定前缀层 / 尾部层、顺序、角色、启停、覆盖 | 支持 | |
| 提示词预览、稳定前缀/尾部标记与上下文统计 | 支持 | |
| ST 的 depth / order 消息插入语义 | 部分 | 未完全覆盖 ST Prompt Manager 语义 |
| Utility Prompts、Author's Note、Instruct Mode | 未做 | |
| Context Template、Tokenizer、CFG、自定义停止词 | 未做 | |
| 完整 SillyTavern 宏语言 | 部分 | `{{user}}` / `{{char}}` 等核心宏支持，扩展宏与脚本未全做 |
| Reasoning 内容展示与续写 | 部分 | 采样参数与解析基础可用，展示链路未完整 |

## 模型与连接

参考：[API Connections](https://docs.sillytavern.app/usage/api-connections/)、[Connection Profiles](https://docs.sillytavern.app/usage/core-concepts/connection-profiles/)

| 能力 | 状态 | 缺口 / 说明 |
| --- | --- | --- |
| 多 Provider 模板、自定义 Provider 与 API 格式 | 支持 | OpenAI Chat/Responses、Claude Messages、Gemini 等 |
| Base URL / Key / 模型 / 生成参数 / Provider 高级参数 | 支持 | |
| 连接测试、模型列表拉取 | 支持 | |
| 自定义请求头、额外请求体、Claude 缓存参数 | 支持 | |
| Connection Profiles 多套连接保存切换 | 未做 | |
| 本地 / 文本补全 API、代理 / OAuth | 未做 | |
| 其他专属 Provider 参数差异 | 部分 | 非通用参数未逐一覆盖 |

## 扩展与工具

参考：[Extensions](https://docs.sillytavern.app/extensions/)、[Slash Commands](https://docs.sillytavern.app/usage/core-concepts/slashcommands/)、[STscript](https://docs.sillytavern.app/usage/st-script/)

| 能力 | 状态 | 缺口 / 说明 |
| --- | --- | --- |
| 全局正则脚本：新建/编辑/启停/测试预览 | 支持 | 支持 ST 正则 placement、深度、markdownOnly/promptOnly 等语义 |
| 预设内嵌正则随预设导入、保存、激活与回写 | 支持 | |
| 全局搜索、数据备份与恢复 | 支持 | 无历史用量统计与索引 |
| 本地扩展 / 主题包导入 MVP | 支持 | JSON 清单可携带快捷回复、正则、提示词预设、世界书与主题强调色，支持启停、移除及写入现有内容库；不执行 JS，不解析任意 CSS |
| 斜杠命令、STscript 脚本语言 | 未做 | |
| 扩展运行时（第三方扩展生态） | 暂不做 | 仅清单式数据/主题包，不支持第三方 JS 扩展 API 与运行时 |
| 图像生成 | 部分 | OpenAI 兼容 `/images/generations` 设置与生图并附加到消息；其他生图协议未覆盖 |
| TTS / STT | 部分 | TTS 保存音频并通过框架 `AudioPlayer` 播放；STT 通过选择音频文件调用 `/audio/transcriptions`；无麦克风录音、流式语音与本地语音引擎 |
| 图像描述、动态音频、向量记忆等扩展 | 暂不做 | 非当前核心范围 |
| 主题 / CSS 自定义生态 | 部分 | 支持基础主题强调色预设与扩展包下发的强调色 token；任意 CSS 注入与完整 CSS 主题生态暂不做 |
| 多用户、云同步、远程访问 | 暂不做 | 当前面向本机单用户 |

## 平台与体验

参考：[Common Settings](https://docs.sillytavern.app/usage/common-settings/)、[User Settings](https://docs.sillytavern.app/usage/user-settings/)、[HotKeys](https://docs.sillytavern.app/usage/hotkeys/)

| 能力 | 状态 | 缺口 / 说明 |
| --- | --- | --- |
| 三 Tab 导航、移动端导航栈与桌面分栏 | 支持 | 仍需真机与桌面人工走查 |
| 深浅色跟随系统、安全区与键盘避让 | 支持 | |
| 全局搜索、命令面板、基础快捷键 | 支持 | 无完整快捷键自定义 |
| 国际化 | 部分 | 中文默认、可切换英文；覆盖主导航、我的、聊天主要 chrome 与设置标题，非全量文案 |
| 界面显示偏好与主题强调色 | 支持 | 聊天宽度/密度、消息时间戳、头像形状/大小、强调色预设与本地持久化；不改变系统深浅色跟随 |
| 快捷键自定义、音效 | 未做 | |
| 桌面安装包、签名、更新器 | 暂不做 | 当前重点为 iOS 安装包 |
