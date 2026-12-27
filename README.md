# Tavern NSH

使用 NSH（TSX + Rust 原生模块）实现的本地 SillyTavern 风格角色扮演客户端。Rust 原生层自行实现格式解析、持久化与模型请求，不依赖 WebView，也不携带第三方源码。

产品形态与兼容格式参考以下项目：

- [SillyTavern](https://github.com/SillyTavern/SillyTavern)：角色卡 V2/V3、世界书、提示词预设、快捷回复、正则脚本等。
- [TauriTavern](https://github.com/Darkatse/TauriTavern)：早期内核设计参考；当前为独立重写实现。

默认演示角色等内容位于 `demo-data/`。

## 功能范围

- **聊天**：导入角色与聊天、角色切换、搜索、流式生成与停止、swipe 候选、分支聊天树、消息编辑/删除/复制、消息可见性、续写/代写/旁白推进、聊天导入导出、上下文预算与提示词预览；多角色群聊支持成员顺序/静音、手动/轮流/自动发言与群聊世界书绑定；聊天级可覆盖世界书、聊天世界书、提示词预设、人设与附加提示词；消息附件与多模态图片输入、消息翻译、插图生成与朗读。
- **角色**：PNG/JSON 角色卡导入、新建/编辑/复制/删除、搜索、复制 JSON、导出 PNG、内嵌 Character Book 编辑及关联世界书、备选开场白使用、角色表情立绘映射。
- **内容资产**：世界书管理与关键词触发、多用户人设库与默认/聊天绑定、多套提示词预设库及分层编辑、快捷回复、正则脚本、本地扩展/主题包导入与启停。
- **模型与生成**：多 Provider 模板、连接配置（Profile）保存与切换、自定义 API 格式与请求参数、Ollama/LM Studio/llama.cpp/vLLM 本地 OpenAI 兼容预设与文本补全格式、连接测试、模型列表拉取、生成默认参数、上下文窗口与缓存断点；翻译目标语言、OpenAI 兼容生图/TTS/STT 设置与调用。
- **数据与备份**：完整用户数据备份导入导出、数据根目录配置。
- **跨模块工具**：全局内容搜索、命令面板、键盘快捷键；中英文界面、聊天宽度/时间戳/头像等显示偏好与主题强调色预设。

## 交互原则

- 主导航保持三个目标：聊天、库、设置；资产编辑与设置项在各自所属区域展开。
- **Page** 用于有独立身份、返回关系和后续层级的持久目的地；二级页面进入导航栈，移动端底部 Tab 只在根页面显示。
- **Sheet** 只承载临时且有界的任务（短表单、确认、文件选择）；不把带搜索/多层内容的页面塞进弹框。
- **搜索** 是顶层页面：移动端为第四个 Tab，桌面端从侧栏搜索入口进入；不复用 Sheet，切换 Tab 时保留查询与结果。
- 选择字段值使用 **Select / Combobox** 或菜单；动作使用 **Menu / ContextMenu**；避免为选择器和菜单单独造页面。
- 成功反馈使用全局临时 toast，不常驻页面；页面内不放解释性提示或说明文案。

## 架构

Rust 原生层负责数据格式、文件存储、提示词装配与宏展开、正则执行、Provider 请求、备份导入导出及各类兼容格式解析；TSX 负责界面状态、导航与交互反馈。

```text
App.tsx                 应用入口与主导航
src/                    页面、组件、状态与轻量展示逻辑
ext/tavern-nsh-native/  Rust 原生模块
demo-data/              演示与测试数据
scripts/                构建辅助脚本
```

纯函数核心不直接读文件或访问网络，副作用由 Rust 命令外壳处理。

框架适配（宽度档位、平台能力、弹窗尺寸、列表/详情布局、安全区与键盘）统一遵守 [`ADAPTATION_RULES.md`](ADAPTATION_RULES.md)，代码入口是 `src/adaptation.ts`；页面不直接读取窗口宽度、平台或宿主参数。

TS 与 Rust 的分层边界遵守 [`ARCHITECTURE_RULES.md`](ARCHITECTURE_RULES.md)：领域规则、持久化与业务状态转换以 Rust 为唯一权威，TS 只做交互外壳与展示投影。

## 开发

```sh
nsh check
nsh test
nsh run
```

数据目录默认为 `~/.local/share/tavern-nsh`，可通过环境变量 `TAVERN_NSH_DATA` 覆盖。

## iOS 安装包

CircleCI / GitHub Actions 会在版本标签或手动触发时构建未签名 `tavern-nsh.ipa`；安装前需使用 AltStore、Sideloadly、TrollStore 或自有证书重签。
