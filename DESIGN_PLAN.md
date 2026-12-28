# 界面结构重做记录（已收敛）

> 设计决策记录，当前阶段已收敛；与 `README.md` / `ADAPTATION_RULES.md` 的实现描述保持一致。

## 当前进展

- 已完成（对齐 ST 九 TAB）：统一面板顶层严格改为原版 SillyTavern 的 9 个 TAB（AI 响应配置、API 连接、AI 响应格式、世界书、用户设置、背景、扩展、人设管理、角色管理）；模型页拆成 AI 响应配置（采样 / 生成默认 / 推理参数）与 API 连接（服务商 / Profile / Base URL / 模型 / Key / 请求头与请求体）；角色管理内切角色 / 群聊，用户设置内切偏好设置 / 数据与备份，扩展内切扩展包 / 快捷回复 / 正则 / 翻译与媒体，AI 响应格式承载提示词预设。
- 已完成（输入框收敛）：可见控件从「更多菜单 + 附件 + 快捷回复 + 输入框 + 发送」收敛为「快捷动作菜单 + 输入框 + 发送 / 停止」三个；附件与快捷回复托盘入口进入动作菜单，输入 `/` 可唤出快捷回复托盘，快捷回复空态不再重复管理入口。
- 已完成（紧凑端导航收平）：移动端根列表保留继续上次 + 按角色分组平铺的全部会话（含分支缩进），直接点任意会话进入；角色行可切换当前角色并提供新建 / 导入按钮。桌面端侧栏会话树不变。
- 已完成（统一面板收敛）：`library` / `settings` 合并为单一 `panel` 表面与单一 `PanelPage`；移除 `contextAsset` / `contextualSettings` / `settingsStack` / `libraryStack` 等局部与双栈状态；`PanelPage` 用 `PANEL_ENTRIES` 声明 9 个 ST 分类，桌面分类侧栏 / 移动端分类首页 + section，访问过的分类保活；导航状态只有 `page(chat|panel|search)` + `panelStack(home|section)`，不再按宽度改写路由。
- 已完成（入口与上下文收敛）：全局入口只剩搜索 + 「管理与设置」（侧栏收起后只保留展开按钮）；上下文检查器只保留本次对话绑定 / 摘要 / 提示词预览 / 群发言者 / 上下文用量与一个角色详情入口，不再提供资产或模型设置快捷按钮；从聊天进入模型设置与其它入口行为一致。
- 已完成（原生导航保留）：`PageFrame` / `NavPage` / `NavStack` 与原生 iOS 头部、侧滑返回保持不变；设置子页通过 `SettingsFrame` 内置栈与 `onBackPress` 返回面板首页。验证：`nsh check` 通过；`nsh test` 通过数不低于重构前基线（202 项中 196 通过，剩余 6 项均为重构前已存在的失败/环境抖动）。
- 已完成：去掉顶层 `聊天 / 库 / 我的 / 搜索` Tab、App 侧栏与底部 TabBar；聊天成为唯一根界面。
- 已完成：管理（原库）、设置、搜索改为覆盖层宿主；桌面端为聊天之上的面板，顶部只保留标题与关闭/返回动作；紧凑端铺满。
- 已完成：`LibraryTabs` 横向条删除；桌面管理面板改为内部侧栏分类，移动端管理目录逐级进入；访问过的分类保持保活。
- 已完成：移除“同步·即将推出”占位，移除旧 `usesNativeTabBar` / `appSidebar` / `sidebarCollapsed` 适配语义。
- 已完成：聊天侧栏合并为“继续上次 + 角色 → 该角色会话”两级导航；点击角色展开其会话（含分支树），会话区直接提供导入 / 新聊天；搜索跨全部角色。
- 已被统一面板取代：上下文检查器不再聚合全局资产 / 模型设置入口，只保留角色详情入口。
- 已被统一面板取代：紧凑端面板首页统一为资产 / 设置分类列表，不再有当前角色卡片网格。
- 已被统一面板取代：移除设置首页与用户卡，设置分类直接并入面板。
- 已完成：移动端根列表头部只保留搜索 / 管理与设置两个入口；聊天头部只保留本次对话与模型缺失提示。
- 已完成：桌面聊天侧栏支持收起/展开（`ListDetailLayout.sidebarHidden`），收起后聊天主区占满宽度，标题栏保留恢复按钮。
- 已完成：桌面上下文检查器切换聊天、新聊天、导入聊天与切换角色时保持打开并跟随当前对话；导入聊天不再强制关闭检查器。
- 已完成：`⌘K` 与 `⌘F` 合并为同一个「搜索与跳转」浮层（删除旧 `CommandPalette` 与 `uiState` 信号）；空查询展示常用快速跳转，输入时同时匹配内容搜索与跳转目标。
- 已完成：聊天桌面标题栏去掉重复的上下文按钮，上下文条（摘要 + “上下文 ›”）成为唯一开关；增加各主要界面的用途说明（对话侧栏、管理与资产首页、设置首页、检查器头部、搜索浮层）。
- 已完成：修复桌面侧栏收起后无法恢复；split 布局改由 `SplitView` 的受控 `columnVisibility` 控制，收起按钮放在侧栏标题右端，收起后在聊天内容左缘显示窄竖条按钮展开，不再把开关放在远处标题栏。
- 已完成：桌面全局入口只有搜索 / 管理与设置，位于聊天侧栏底部；侧栏收起后只保留展开按钮。
- 已被统一面板取代：不再有“本次对话”局部编辑模式；资产与设置统一走 `panel` 表面。
- 已被统一面板取代：移除 `contextAsset` / `contextualSettings` 与 980 宽度局部模式；面板统一宽度上限 1180，始终显示分类目录。
- 已完成：外壳状态收敛为 `page(chat|panel|search)` + `panelStack(home|section)` + `panelVisited/searchVisited` 保活。
- 已完成（头部收敛）：对话头部去掉全局搜索 / 设置、重复的上下文入口与「聊天管理」菜单，只保留返回 / 角色与会话身份 / 右上角「本次对话」入口 / 模型缺失提示；删除人设·预设·世界书摘要条，上下文统一由右上角入口进入（移动端进入同名页面，桌面切换检查器），输入框快捷菜单里的重复上下文入口也删除；聊天管理（含检查点）移到侧栏当前会话行的更多菜单，其他行仍用右键 / 长按菜单。
- 验证：`nsh check` 通过；测试随统一面板更新，通过数与重构前基线一致。

## 出发点

参考 Apple Human Interface Guidelines：

- 设计原则：Purpose / Agency / Familiarity / Flexibility / Simplicity / Craft / Delight。
  - “Include just what’s necessary… keeps the important things close by and lets the others fall away.”
  - “Establish hierarchy… helps people understand where they are and what comes next.”
- macOS：“Leverage large displays to present more content in fewer nested levels and with less need for modality.”
- Sidebars：“In general, show no more than two levels of hierarchy in a sidebar.”；允许用户收起侧栏。
- Tab bars：用于顶层区域导航，数量尽量少；复杂信息结构应改用可自适应的侧栏 / 分栏。
- iPadOS：“Take advantage of the large display to elevate the content people care about, minimizing modal interfaces and full-screen transitions.”
- iOS：“Help people concentrate on primary tasks and content by limiting the number of onscreen controls while making secondary details and actions discoverable with minimal interaction.”

## 当前问题

1. 顶层 `聊天 / 库 / 我的 / 搜索` 被做成四个并列 tab，但用户的主线只有“聊天”。
2. PC 端大屏没有被用来放大主内容，反而出现了更多并列导航：
   - App 侧栏
   - 库：`LibraryTabs`（7 个分类）+ `ListDetailLayout` 自己的列表侧栏
   - 我的：App 侧栏 + 设置页自己的 264px 分类侧栏
3. 手机端库首页是 7 行资产目录，没有围绕当前角色/当前对话组织。
4. 资产（世界书 / 预设 / 正则 / 人设 / 快捷回复）与聊天主线同级，主次不清。
5. 之前的“PC 继续对话卡片”只是把移动端控件压缩后塞进侧栏，没有真正解决信息架构问题。

## 目标结构

全 App 只有一条主线：**和角色聊天**。其他内容不是顶层目的地。

| 角色 | 内容 | 两端呈现 |
| --- | --- | --- |
| 主内容 | 当前聊天 | 内容区 / 手机聊天页 |
| 导航 | 继续上次、角色 → 该角色的会话（最多两级） | PC 左侧栏 / 手机根列表 |
| 当前上下文 | 人设、预设、世界书、摘要、群发言者、提示词预览 | PC 右侧可收起检查器 / 手机 push 页或 sheet |
| 资产与全局设置 | 角色编辑、世界书/预设/正则/人设/快捷回复编辑、模型/外观/媒体/扩展/备份 | 从上下文或设置入口打开的 sheet / 二级页 |
| 搜索 | 全局搜索、命令面板 | 浮层，不占顶层页面 |

### PC（macOS 式）

```text
┌ 侧栏(可收起) ┬──── 聊天主区 ────────────────┬ 上下文检查器(可收起) ┐
│ 继续上次     │ 标题栏：角色 / 更多      │ 人设·预设·世界书    │
│ 角色         │ 上下文条                      │ 摘要 / 提示词预览    │
│  └ 会话      │ 消息列表                      │ 群发言者            │
│ 搜索/管理/设置│ 输入框 + ⚡                   │                    │
└──────────────┴───────────────────────────────┴────────────────────┘
```

- App 侧栏与聊天侧栏合并为一个侧栏，消除重复导航列。
- 上下文检查器复用 `ConversationContext`。
- 设置、资产编辑、搜索以一次一个任务的 overlay 打开在聊天之上，不形成第二个永久侧栏；浮层内不放全局切换条。

### 手机（iOS 式）

- 去掉底部四 Tab。
- 根页面：角色 / 会话列表（顶部保留「继续上次对话」卡片）。
- 聊天页标题栏：上下文、搜索、设置入口。
- 上下文：push 页或 sheet。
- 角色编辑、资产编辑、设置：从上下文 / 头像进入，push 或 sheet。
- 不出现 Tab 嵌套与 7 行资产目录首页。

### 平板 / iPad

- 不新增第三套模式，沿用非 compact 的「侧栏 + 内容 + 可选检查器」。
- 窄分屏时收起侧栏，保持同一层级。

## 现有代码迁移

- `App.tsx`：移除顶层 `TABS`、App 侧栏导航、常驻 TabBar；聊天成为根；设置和搜索改为 overlay / 进入栈。
- `ChatPage`：`ListDetailLayout` 作为全 App 唯一导航；侧栏合并角色与会话；右侧使用 `ConversationContext`。
- `LibraryPage` / `LibraryTabs` / `LibraryHome`：收进管理覆盖层（`LibraryTabs` 已删除；`LibraryHome` 保留为紧凑端管理首页，主入口已由上下文资产面板承担）。
  - 角色 / 群聊并入主导航。
  - 世界书 / 预设 / 正则 / 人设 / 快捷回复改为上下文内编辑或“管理/资产”sheet 入口。
- `SettingsPage`：保留内部页面，但不再作为顶层 tab；从设置入口以覆盖层 / 整页打开，桌面内部使用分类侧栏；从聊天局部进入时隐藏分类侧栏。
- `SearchPage`：改为搜索浮层 / 命令面板。
- `src/adaptation.ts` 与 `ADAPTATION_RULES.md`：保留现有宽度与平台语义，不新增第三套断点；主要调整页面挂载位置与导航层级。

## 实施顺序

1. 换外壳：去掉顶层 Tab，让聊天成为唯一根，搜索先挂成浮层。
2. 合并侧栏：角色与会话合并，角色 → 会话两级。
3. `ConversationContext` 变成 PC 右侧检查器 / 手机 push 页，补角色与资产编辑入口。
4. 拆 `LibraryPage`，资产编辑挂到上下文与“管理”sheet。
5. 设置改为 sheet / 整页入口，移除“我的”tab 和“同步·即将推出”占位。

## 已确定 / 收敛结论

- **聊天是唯一主线**：`:chat` 始终挂载；管理、设置、搜索是聊天之上的覆盖层，不占主导航。
- **覆盖层一次一个任务**：顶部只剩标题 + 关闭 / 返回；不保留浮层内全局切换条。想换任务先关闭回到聊天，从侧栏底部进入。
- **局部编辑已移除**：资产与设置统一从面板进入，面板始终显示分类侧栏 / 分类首页；桌面覆盖层统一宽度上限 1180，标题固定为“管理与设置”。
- **快捷回复 ⚡**：保留输入框旁的独立托盘与上下文里的快捷回复入口，不合并（本轮明确不动）。
- **对话头部与入口**：头部只说明“正在和谁聊”，不放全局入口或聊天管理；全局入口在桌面侧栏底部 / 移动端根列表头部；上下文只有头部右上角「本次对话」一个入口；聊天管理在侧栏会话行菜单。
- **外壳状态**：`page` 只有 `chat | panel | search`，`panelVisited` / `searchVisited` 只负责访问过的覆盖层保活；`panelStack` 只有 `home | section` 一份导航状态。
- **断点与平台语义**：仍只在 `src/adaptation.ts` 处理，`README.md` / `ADAPTATION_RULES.md` 与本记录同步。
