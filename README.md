# Tavern NSH

使用 NSH（TSX + Rust 原生模块）重写的 SillyTavern 风格本地角色扮演客户端。Rust 原生层按纯函数核心 + 文件/网络外壳自行实现，不依赖 WebView，也不携带第三方源码。

本项目在交互方式、兼容格式和领域模型上参考了以下开源项目：

- [SillyTavern](https://github.com/SillyTavern/SillyTavern)：产品形态、角色扮演交互与兼容格式（角色卡 V2/V3、世界书 World Info、提示词预设与 Prompt Manager、快捷回复、正则脚本等）。其文档见 [docs.sillytavern.app](https://docs.sillytavern.app/)。
- [TauriTavern](https://github.com/Darkatse/TauriTavern)：早期 Rust 内核集成阶段的设计参考；当前版本已重写为自有实现，不再包含其源码或依赖。
- 默认角色内容（如 Seraphina）参考 SillyTavern 的默认内容，当前仓库仅在 `demo-data/` 中保留演示角色与测试数据。

## 功能

- **聊天**：导入角色卡、切换角色、聊天搜索（文件名/内容/树路径）、流式生成、停止生成保留部分回复、swipe 多候选、分支聊天树（稳定元数据、折叠展开、面包屑、子上移/整树删除）、消息编辑/删除/复制/撤销删除、消息可见性（显示/隐藏/仅提示词）、续写/代写/旁白推进、聊天导入导出/复制（含 TXT 导出、从网络链接导入）、上下文 token 预算与自动截断、提示词预览
- **角色**：导入 PNG/JSON 角色卡（本地文件或网络链接）、新建/编辑/复制/删除角色、搜索筛选、复制角色 JSON、导出 PNG 角色卡、编辑内嵌 Character Book 并同步关联世界书、用备选开场白新建聊天
- **世界书**：导入 JSON 世界书（本地文件或网络链接）、查看/搜索条目、高级字段编辑（次关键词/selectiveLogic/大小写/整词/正则/递归/分组/概率/scanDepth/role 等）、static/keyword 激活模式、扫描测试、预算与溢出提示、启停注入
- **用户人设**：独立的用户名称与用户人设页（会替换 `{{user}}` 并进入固定前缀）
- **提示词预设**：多套提示词预设库（新建、导入 SillyTavern 预设 JSON（本地文件或网络链接）、启用切换、编辑、复制、重命名、删除）、PromptPreset 分层管理（自定义固定前缀/尾部层、顺序、停用、角色、模板、历史后指令覆盖、内置破限预设）、稳定前缀/尾部标记与 prefix hash 预览
- **正则脚本**：新建/编辑/删除/启停，按用户输入 / AI 回复 / 双向在消息发送与接收写入前生效，支持测试预览
- **快捷回复**：创建、编辑、启用/停用快捷回复集，复制内容或一键填入聊天输入框
- **全局搜索**：跨角色、聊天记录、世界书条目与快捷回复检索，并跳转到对应内容
- **数据备份**：导出完整用户数据 JSON 备份到剪贴板，或从备份文件/网络链接恢复并自动重新载入
- **统一框架原生交互**：全应用统一使用 NSH 框架组件与行为——手机端原生 TabBar 与导航栈（NavStack/NavPage，系统返回/侧滑）、桌面/iPad 主从工作区（聊天、角色、世界书、正则、快捷回复）使用 SplitView + 双 NavStack 可调分栏（iOS/Mac Catalyst 为原生 UISplitViewController）、Tab/Tabs 分类导航、列出条目的 List、RadioGroup/Radio 选项组、Switch 开关、Collapsible 折叠、Command 命令面板、ContextMenu 系统菜单、原生 Dialog/pageSheet 与 InputAccessoryView；各页面只保留布局与业务状态，不再维护自绘导航/选择/开关/列表状态机
- **移动端 / iOS 基础适配**：安全区留白、软键盘避让与收起、系统导航头/返回/侧滑、原生 TabBar（iOS/Android）、紧凑弹窗原生 pageSheet/安全区、聊天输入回车换行与原生键盘 accessory 工具栏、横向可滚动分类标签、小控件扩大点击热区
- **设置**：模型服务与生成参数分区——Provider 模板（自定义 / OpenAI / Claude / Gemini / DeepSeek / OpenRouter）、自定义 API 格式（OpenAI Chat / Responses、Claude Messages、Gemini generateContent / Interactions）、连接测试与模型列表拉取、Provider 参数（top_k / reasoning_effort / include_reasoning）、Claude cache_control 断点、API Key、上下文窗口与采样参数；另有数据与备份

## 前缀缓存策略

提示词装配在 Rust 内完成，采用固定三段结构：稳定前缀（系统提示词/角色设定/用户人设/启用的世界书）→ 只追加的聊天历史 → 历史后指令。动态内容只放尾部，不在前缀中放运行时变量，世界书静态注入稳定前缀。Claude 与自定义 Claude Messages 格式由原生 Provider 层生成显式 `cache_control` 断点，断点只跟随稳定前缀与历史长度变化，不改写历史消息。

## 前后端边界与 Rust 结构

Rust 原生层负责数据格式、持久化、提示词装配、Provider 请求与兼容格式解析；TSX 只负责界面状态、交互反馈和轻量展示逻辑。角色卡、角色书、世界书条目、提示词预设导入、快捷回复、正则脚本、备份格式和 ID 生成都在 Rust 中完成，前端不再解析或拼装 SillyTavern 文件结构。

```text
ext/tavern-nsh-native/src/
  lib.rs            命令门面、生成状态与编排
  storage.rs        配置/密钥/角色与世界书存储
  chat_ops.rs       聊天路径、消息编辑/swipe、导入/分支纯函数
  chat_store.rs     聊天 JSONL 持久化、列表与搜索外壳
  search.rs         全局搜索与片段匹配
  provider.rs       OpenAI/Responses/Claude/Gemini 请求、流式解析与端点校验
  config.rs         LLM 配置、提示词预设库与生成参数
  model.rs          角色与消息 DTO
  png_card.rs       PNG 角色卡元数据编解码
  character_book.rs 角色书解析、序列化与世界书同步
  world_info.rs     世界书解析、激活与匹配纯逻辑
  prompt.rs         提示词装配、宏与内置预设
  prompt_import.rs  SillyTavern 预设导入纯函数
  quick_replies.rs  快捷回复规范化与存储
  regex_scripts.rs  正则校验、应用与存储
  macros.rs         宏展开纯函数
  backup.rs         备份编解码、校验与摘要
```

纯函数核心不读文件、不访问网络、不生成随机 ID 或时间；这些副作用由命令外壳传入或处理。

## 开发

```sh
nsh check
nsh test
nsh run
```

## iOS 安装包

- **CircleCI**：`.circleci/config.yml` 使用 `xcode: 26.6` + `m4pro.medium` 构建，推送 `v*` 标签会自动运行，也可以在 CircleCI 手动 Trigger Pipeline 并传入参数 `build_ios=true`。产物 `tavern-nsh.ipa` 可在 job 的 Artifacts 下载。
- **GitHub Actions**：推送 `v*` 标签或手动运行 `Tavern NSH iOS` workflow，会产出 `tavern-nsh` artifact（`tavern-nsh.ipa`）。

两个 CI 都用固定版本 NSH 构建。该包未签名，需要使用 AltStore、Sideloadly、TrollStore 或自己的证书重签后安装。

数据目录默认为 `~/.local/share/tavern-nsh`（可用 `TAVERN_NSH_DATA` 覆盖）。

## 目录

```text
App.tsx                 应用入口与导航
src/                    页面与状态（pages/, store.ts, types.ts）
ext/tavern-nsh-native/  Rust 原生模块：纯核心、文件存储、Provider 与命令导出
demo-data/              测试与本地演示数据
```

构建产物目录 `.nsh/`、`target`（包含 `ext/tavern-nsh-native/target` 缓存链接）已在 `.gitignore` 中忽略。
