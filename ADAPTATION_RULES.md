# 框架适配规范

本文件是 Tavern NSH 的**框架适配规则说明**。代码里的唯一事实源是 `src/adaptation.ts`；`src/components/ui.tsx` 和 `src/components/ListDetail.tsx` 是这些规则的默认载体。

目标：页面只描述业务内容，不再自行判断窗口宽度、平台、idiom、测试宿主、安全区或弹窗尺寸。

## 基本约束

1. **界面形态相关环境信号只能在 `src/adaptation.ts` 读取**：`windowSize()`、`platform.os`、`platform.idiom`、`platform.desktop`、`keyboardFrame()`、`host.params` 中的 `testHost` / `pathPicker`、`safeArea`（仅根壳与 ui 组件）。数据层的 `host.params.dataRoot` / `isolatedTestData` 由 `store.ts` 直接读取。
2. 页面和普通组件只能消费语义结果：`isCompact()`、`usesSplitView()`、`usesNativeSheet()`、`usesNativeMenu()`、`usesNativeIOSHeader()`、`usesSystemHeader()`、`pageSpacing()`、`chatInputKeyProps` 等。
3. 禁止恢复旧的 `compact()` / `medium()` / `wide()` / `iosMobile` / `nativeSplit` / `nativeIOSHeader` / `nativeIOSDialog` / `nativeMobileMenu` / `nativeSystemHeader` 命名。
4. 新的布局或平台规则先加到 `src/adaptation.ts`，再由组件或页面消费；不要直接写 `width < ...`、`platform.os === ...`、`host.params...` 或 `!isTestHost()`。
5. 业务数据规则（例如世界书激活条件、消息可见性）不属于框架适配，不要放进 `src/adaptation.ts`。

## 宽度规则

只保留两个内部断点，不对外暴露三档 `layoutMode`：

| 断点 | 阈值 | 作用 |
| --- | --- | --- |
| `isCompact()` | `< 760` | 唯一布局分界：单栏/双栏、弹窗全宽、覆盖层全屏/内嵌面板、管理移动端目录 |
| 列表侧栏宽度（内部） | `>= 1040` | 只决定列表/详情页侧栏用 medium 284 还是 expanded 304 |

- `760 ~ 1039` 与 `>= 1040` 共用同一套双栏布局，只有列表侧栏宽度不同；不再有旧的 `wide >= 1180` 概念。
- 全 App 没有 App 级顶部 Tab、底部 Tab 或第二个永久 App 侧栏；聊天页自身的侧栏就是唯一主导航。
- 只有宽度决定形态；不读取窗口高度、方向或容器宽度。

## 平台能力

平台信号只在 `src/adaptation.ts` 内组合；对外只暴露真正被页面/组件消费的语义：

| 语义结果 | 规则 |
| --- | --- |
| `isIOS` | `platform.os === "ios"`（仅少数壳层图标选择使用） |
| `isTerminalIdiom` | `platform.idiom === "terminal"`（聊天气泡布局使用） |
| `usesNativeSheet` | 真实 iOS（非测试宿主）使用 `pageSheet` |
| `usesNativeMenu` | 真实 iOS/Android 使用原生菜单 |
| `usesNativeIOSHeader` | `compact` 且真实 iOS 用系统导航栏按钮承载主操作 |
| `usesSplitView` | 非 `compact` 且非测试宿主使用双栏 |
| `usesSystemHeader` | `usesSplitView` 且为 iOS/Android：列表详情侧栏和聊天导航使用系统头部 |
| `usesPathFilePicker` | `terminal` idiom 或宿主 `params.pathPicker === true` |
| `keyboardHeight` / `keyboardOpen` | 统一键盘高度和是否打开 |
| `chatInputKeyProps` | `platform.desktop` 为提交/发送；其他为换行/默认 |

其余平台布尔值（`isAndroid`、`isNativeMobile`、`isTestHost`、侧栏展开判断）保持模块内部，不导出给页面。

### 测试宿主

测试宿主与测试数据隔离是两个独立开关：

- `host.params.testHost === true`：让界面走框架回退（居中弹窗、普通菜单、普通 Select、内联双栏、不启用原生头部），用于断言。内部对应 `isTestHost`。
- `host.params.isolatedTestData === true`：只控制数据目录隔离，由 `store.ts` 读取。
- `testUtils.ts` 的 `openTestApp` 同时打开两者；`FilePicker.test.tsx` 也显式打开两者。

## 默认载体与预设

## 页面外框归属

App 只负责聊天根界面、管理与设置覆盖层宿主和全局 Dialog；**每个页面自己拥有页面外框**：

- 页面组件创建自己的 `NavStack` / `PageFrame` / `NavPage`，标题、返回、工具栏动作和主操作都由页面直接声明。
- 不允许再往 App 或某个祖先页面“冒泡”页面头部动作（不再有全局 header action signal）。
- 设置子页通过 `SettingsFrame` 拥有自己的 page frame 与原生栈；统一面板由 `PanelPage` 管理分类与保活。
- 列表详情页通过 `ListDetailLayout` 拥有 compact/split/inline 三种外框；资产普通页面通过 `LibrarySectionFrame` 拥有 compact page frame。
- `PageFrame` 的 `rootBack`：用于“从上一级根页面 push 进来、但不在同一个 NavStack 里”的分区根页，让紧凑原生头部也有可点的返回按钮（例如移动端管理分区返回管理目录）。
- 页面主操作只声明一次，返回 `HeaderAction`（`label` / `disabled` / `onPress` / `testID`）：
  - `PageFrame` 的 `primaryAction`：在真实 iOS 紧凑模式放进系统导航栏 `headerRightItems`；
  - 本地按钮通过 `PageActionButton`（或页面自己的 `SaveBar`）渲染同一份 action，并可在原生 iOS header 生效时自动隐藏。
- 顶部工具栏动作通过 `PageFrame` 的 `actions` 声明；`searchAction()` 是所有紧凑页头共用的搜索动作。

### App 外壳

- 聊天是唯一根界面：`ChatPage` 常驻挂载，不随覆盖层打开而卸载；覆盖层关闭时只隐藏，保留聊天侧栏、搜索与滚动状态。
- 桌面端聊天侧栏通过 `ListDetailLayout` 的 `sidebarHidden` 收起 / 恢复；split 布局使用受控 `SplitView.columnVisibility`（`all` / `detailOnly`），内联回退使用 `sidebarVisible` 响应式条件。收起按钮位于侧栏标题右端，收起后由聊天内容左缘竖条按钮恢复；仅宽度变化，不改变功能暴露。桌面端上下文检查器在切换聊天时保持打开并跟随当前对话。
- 全局只有两个表面：聊天与统一面板（资产 + 设置），它们是 App 级 `NavStack` 上的结构化 route（`chat | panel`）。聊天位于栈底；面板通过 `push` 进入、`pop` 返回，页面在栈内自然保活，不再维护 `page` 替换路由或页面隐藏缓存。
- 统一面板由 `PanelPage` 承载，分类注册表 `PANEL_ENTRIES` 与原版 SillyTavern 的 9 个顶层 TAB 一一对应：AI 响应配置（`ai-config`）、API 连接（`api-connections`）、AI 响应格式（`ai-format`）、世界书（`worldinfo`）、用户设置（`user-settings`）、背景（`backgrounds`）、扩展（`extensions`）、人设管理（`persona`）、角色管理（`characters`）。桌面端左侧分类栏 + 当前 section，紧凑端直接显示所选 section 页面。访问过的 section 用 `visitedSection` 保活；需要二级分组时用 `TabbedSection`（用户设置：偏好设置 / 数据与备份；扩展：扩展包 / 快捷回复 / 正则 / 翻译与媒体）。角色与群聊共用 `characters` 分类下的统一列表，不再单列二级 TAB。
- 面板分区选择由 `panelSection` 这一份状态承载：桌面端侧栏与紧凑端页面共享当前分区；紧凑端返回回到打开面板的来源页面，不再维护分类首页或额外导航栈。
- 全局入口只有一个：聊天侧栏底部 / 紧凑端根列表头部提供「管理与设置」。不再有独立的设置覆盖层、管理/设置双入口或局部编辑模式。
- 非 compact 的覆盖层（统一面板）共用 App 根级 `NavStack` 上的路由页面并套居中面板外观，顶部只保留标题与关闭；compact 下同一路由直接以独立页面呈现，进入管理走原生 push，关闭或返回走 pop。聊天页始终作为栈底页面保留状态，`closeOverlay` 在桌面端 `popToRoot()` 回到聊天。
- 对话头部只保留返回、角色 / 会话身份、右上角「本次对话」入口和模型缺失提示。
- 上下文检查器只聚合本次对话的绑定、摘要、提示词预览、群发言者与上下文用量，并提供「角色详情」入口；不再放置全局资产 / 模型设置快捷按钮。从上下文进入角色详情、从聊天进入模型设置，都走统一面板的正常 section，返回语义与其它入口一致。
- 聊天管理属于侧栏会话行：当前会话行提供可见的更多菜单（`chat-more`），其他会话行通过右键 / 长按菜单管理（重命名、复制、导出、删除）；`chat-more` 不再是头部动作。
- 聊天侧栏是唯一主导航：桌面端为「继续上次 + 角色列表 + 当前角色展开的会话树」；紧凑端根列表为「继续上次 + 角色分组 + 每个角色下直接平铺的会话（含分支缩进）」，不需展开即可点选任意会话，角色行可切换当前角色并用其新建 / 导入按钮。

### 列表 / 详情页

- 统一使用 `ListDetailLayout`（`src/components/ListDetail.tsx`），由它负责：
  - split view（真实桌面/平板）
  - compact 单栈
  - 测试宿主/桌面的内联双栏回退
  - 列表外框、边框、背景和侧栏宽度
- 页面只提供列表内容、详情内容以及各页的 NavPage 配置，不再自己写 `usesSplitView / isCompact / inline` 三分支；split 侧栏的 `NavStack` 由 `ListDetailLayout` 内部持有，不再要求每个页面创建 `sidebarStack`。
- 所有列表页共用一套侧栏宽度：min 240 / medium 284 / expanded 304 / max 420。
- 跨断点时由 `ListDetailLayout` 的 `compactRoot` / `desktopRoot` 归一化同一份栈：桌面栈转紧凑时补列表根路由，紧凑栈转桌面时去掉列表根路由并回落到主详情；不维护第二套导航状态。
- `initialListDetailRoutes(listRoute, detailRoute)`：compact 从列表开始，非 compact 从详情开始。
- `showListDetailRoute(stack, route, { primaryKind })`：非 compact 的 primary 详情页替换详情栈，深一层页面（如角色 edit/book）保持压栈/返回关系；compact 按 kind 压栈或替换。
- 桌面端（含内联回退）统一面板由内部侧栏切换分类；`PanelPage` 对访问过的分类保活（只隐藏旧页面，不卸载其栈与滚动/筛选状态）。移动端直接进入所选 section，使用 `LibrarySectionFrame` / `SettingsFrame` / 各 section 的 `ListDetailLayout`；返回时回到打开面板的表面。

### 页面内容

- `PageScaffold`：统一 `pageSpacing()` 的间距、左右 16/28、上 12/20、下 80（有 footer 时 24）、footer 左右 16/32。页面不再自己复制 padding。
- `FormRow`：`compact` 纵向堆叠，非 compact 横向排列；`gap` 取 `sm`(2) / `md`(3) / `lg`(4)。两列/多列表单字段使用它。
- 页面级横向滚动/紧凑布局仍可直接消费 `isCompact()`，但不得读取底层环境信号。

### 弹窗

- 不再提供自定义弹窗外壳（`AppDialog` / `SheetPanel` / `DialogScroll` 已删除）。
- 需要临时任务的，优先改成页面（`PageFrame` / `NavPage`）或页面内联区域；只有短小的破坏性确认使用 `AlertDialog` / `confirmDelete`。
- 弹窗里不要再嵌套长表单、列表高度、滚动区或依赖 `usesNativeIOSHeader` 的按钮。
- 主操作统一由 `PageFrame.primaryAction` 声明，页面内不再重复放置保存按钮。

### 选择器 / 菜单 / Toast

- `AppSelect`：`usesNativeSheet()` 为真时用原生 `PickerSheet`，否则用框架 `Select`。
- `MoreMenu`：`usesNativeMenu()` 为真时用原生菜单，否则用框架 `Menu`。
- `ToastHost`：`compact` 时贴安全区顶部，非 compact 时距顶 24；宽度 `90% / 360`。

## 安全区与键盘

- 根壳统一为顶部状态栏留出 `safeArea.top`，并在非原生移动端（桌面 / Web）处理左右与底部安全区。iOS / Android 的页面头部只由页面自己的 `NavPage` 提供；App 级 `NavStack` 仅负责转场，其页面隐藏系统头部，避免出现多余空头部或重复返回按钮。
- 原生移动端的页面内容通过 `PageScaffold` / Chat 滚动区 / 输入区使用 `safeAreaInsets()` 补左右与底部；覆盖层（`ToastHost`、`FilePickerPage`）自行处理安全区。
- 原生 `PickerSheet` / `SheetPanel` 自己处理内部上下安全区并取 `max(inset, 最小内边距)`。
- 页面不要重复读取 `safeAreaInsets()` 或 `keyboardFrame()`；根壳和 Chat 分别通过 `keyboardHeight()` / `keyboardOpen()` 消费键盘状态。
- Chat 消息列表监听键盘高度滚动到底，滚动属性保持 `interactive`，其他页面统一 `on-drag`。

## 平台交互

- Chat 输入框回车行为统一使用 `chatInputKeyProps`（桌面提交，移动换行）。
- Chat 输入框可见控件只有 3 个：左侧「快捷动作」菜单、输入框、发送 / 停止；附件、快捷回复托盘与续写 / 代写 / 旁白 / 转写 / 隐藏消息都收进左侧菜单，输入 `/` 也可唤出快捷回复托盘。
- `terminal` idiom 下：文件选择走路径选择器，消息气泡取消最大宽度并左对齐；聊天输入区不采用绝对悬浮，而是作为普通底部 dock 参与布局，避免终端端忽略内容 padding 导致遮挡消息。
- iOS 输入框键盘外观继续使用 `colorScheme()`。
- iOS 系统导航栏按钮通过 `usesNativeIOSHeader()` 判断，页面本地保存按钮在系统头部模式下隐藏。

## 新页面/新功能检查表

- 宽度/平台判断是否只通过 `src/adaptation.ts` 的语义结果？
- 页面是否自己拥有 `NavStack` / `PageFrame` 外框，而不是把 header 动作冒泡给祖先？
- 列表/详情页是否用 `ListDetailLayout` + `initialListDetailRoutes` + `showListDetailRoute`，而没有自己写三分支和侧栏宽度？
- 主操作是否只声明一次（`HeaderAction`），并只通过 `PageFrame.primaryAction` 渲染？
- 页面内容是否用 `PageScaffold`，双列字段是否用 `FormRow`？
- 是否避免新增自定义弹窗外壳；短确认是否使用 `AlertDialog` / `confirmDelete`？
- 可滚动页面内容是否使用 `PageScaffold` / 普通 `Scroll`？
- 选择器和菜单是否用 `AppSelect` / `MoreMenu`？
- 是否没有直接读取 `windowSize`、`platform`、`host.params`（数据启动参数除外）、`safeAreaInsets`、`keyboardFrame`？
- 如果新增了平台或布局概念，是否先扩展 `src/adaptation.ts` 并更新本规范？
