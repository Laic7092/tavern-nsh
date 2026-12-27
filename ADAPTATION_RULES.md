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

App 只负责聊天根界面、覆盖层宿主（管理与资产 / 设置 / 搜索）和全局 Dialog；**每个页面自己拥有页面外框**：

- 页面组件创建自己的 `NavStack` / `PageFrame` / `NavPage`，标题、返回、工具栏动作和主操作都由页面直接声明。
- 不允许再往 App 或某个祖先页面“冒泡”页面头部动作（不再有全局 header action signal）。
- `SettingsPage` 拥有设置栈，各设置子页通过 `SettingsFrame` 拥有自己的 page frame；`settingsSection` 由 `settingsStack` 栈顶派生，不再单独存一份。
- 列表详情页通过 `ListDetailLayout` 拥有 compact/split/inline 三种外框；库内的普通页面通过 `LibrarySectionFrame` 拥有 compact page frame。
- `PageFrame` 的 `rootBack`：用于“从上一级根页面 push 进来、但不在同一个 NavStack 里”的分区根页，让紧凑原生头部也有可点的返回按钮（例如移动端管理分区返回管理目录）。
- 页面主操作只声明一次，返回 `HeaderAction`（`label` / `disabled` / `onPress` / `testID`）：
  - `PageFrame` 的 `primaryAction`：在真实 iOS 紧凑模式放进系统导航栏 `headerRightItems`；
  - 本地按钮通过 `PageActionButton`（或页面自己的 `SaveBar`）渲染同一份 action，并可在原生 iOS header 生效时自动隐藏。
- 顶部工具栏动作通过 `PageFrame` 的 `actions` 声明；`searchAction()` 是所有紧凑页头共用的搜索动作。

### App 外壳

- 聊天是唯一根界面：`ChatPage` 常驻挂载，不随覆盖层打开而卸载；覆盖层关闭时只隐藏，保留聊天侧栏、搜索与滚动状态。
- 桌面端聊天侧栏通过 `ListDetailLayout` 的 `sidebarHidden` 收起 / 恢复；split 布局使用受控 `SplitView.columnVisibility`（`all` / `detailOnly`），内联回退使用 `sidebarVisible` 响应式条件。收起按钮位于侧栏标题右端，收起后由聊天内容左缘竖条按钮恢复；仅宽度变化，不改变功能暴露。桌面端上下文检查器在切换聊天时保持打开并跟随当前对话。
- 覆盖层（管理与资产 / 设置 / 搜索）共用一个宿主：非 compact 为聊天之上的居中面板，顶部只保留标题与关闭（局部模式为返回）动作，不再提供浮层内全局切换条；compact 铺满可用区域，由页面自己的 `PageFrame` / `NavPage` 提供返回。
- 外壳状态收敛为 `page`（当前壳层）+ `mountedOverlays`（访问过的覆盖层保活）；`chat` 始终挂载。`resetMountedOverlays()` 只在整库恢复后清掉缓存覆盖层。
- `⌘K` 与 `⌘F` 打开同一个「搜索与跳转」浮层，不再维护独立命令面板；快速跳转条目来自 `src/commands.ts`。
- 桌面聊天全局入口（搜索 / 管理与资产 / 设置）位于聊天侧栏底部；移动端在根列表页头部。对话头部只保留返回、角色 / 会话身份、右上角「本次对话」入口和模型缺失提示，不放搜索、设置或聊天管理菜单。
- 上下文只有一个入口：聊天头部右上角的「本次对话」动作（`chat-context`），不再显示摘要条；移动端点击进入标题为「本次对话」的 push 页，桌面切换右侧检查器；聊天输入框快捷菜单不再重复上下文入口。
- 聊天管理属于侧栏会话行：当前会话行提供可见的更多菜单（`chat-more`），其他会话行通过右键 / 长按菜单管理（重命名、复制、导出、删除）；`chat-more` 不再是头部动作。
- 从上下文检查器进入资产编辑使用 `contextAsset` 局部模式：隐藏管理分类侧栏，标题为“本次对话 · <资产>”，关闭/返回后回到聊天上下文（桌面保留检查器，移动端回到上下文页）。
- 从聊天进入模型配置 / 模型与生成设置使用 `contextualSettings` 局部模式：桌面隐藏设置分类侧栏，标题为“本次对话 · <设置项>”，返回后回到聊天上下文；`contextAsset` 与 `contextualSettings` 桌面覆盖层宽度上限 980，顶部只保留返回与标题。
- 管理导航只有一份状态 `libraryStack`（`home | section`）：桌面端是 `[section]`，管理面板内部侧栏切换分类；移动端从 `home`（管理目录）进入 `[home, section]`，返回 `home`，管理目录根返回聊天（`closeOverlay()`）。
- 聊天侧栏是唯一主导航：继续上次 + 角色列表；当前角色展开为第二级会话列表（含分支树）。管理覆盖层不占主导航位置。
- 不再有 `LibraryTabs` 顶部横向分类条；分类切换放在管理面板内部侧栏 / 管理首页卡片网格，访问过的分类保持挂载并只隐藏旧页面。
- 聊天移动端也只有一份栈 `chatStack`（`list | chat | context`）：外部入口统一调用 `openChatPane()`，`chatPaneOpen()` 由栈派生，不再用额外信号 + effect 同步面板状态。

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
- 桌面端（含内联回退）管理面板由内部侧栏切换分类；`LibraryPage` 对访问过的分类保活（只隐藏旧页面，不卸载其栈与滚动/筛选状态）。移动端使用管理目录 + `LibrarySectionFrame` / 各 section 的 `ListDetailLayout`，分区根页通过 `rootBack` / `showLibraryHome()` 返回目录。

### 页面内容

- `PageScaffold`：统一 `pageSpacing()` 的间距、左右 16/28、上 12/20、下 80（有 footer 时 24）、footer 左右 16/32。页面不再自己复制 padding。
- `FormRow`：`compact` 纵向堆叠，非 compact 横向排列；`gap` 取 `sm`(2) / `md`(3) / `lg`(4)。两列/多列表单字段使用它。
- 页面级横向滚动/紧凑布局仍可直接消费 `isCompact()`，但不得读取底层环境信号。

### 弹窗

- 统一使用 `AppDialog`，只传 `size` 档位和可选的 `panelClass` / `panelTestID`：
  - `sm = 380`、`md = 540`、`lg = 680`
  - `compact` 或原生 sheet 下自动占满宽度
  - 动画固定为淡入，不再传 `animation`
  - 垂直位置固定为紧凑 24 / 非紧凑 48，不再传 `top`
  - 默认最大高度 82%；`variant="palette"` 用于搜索面板，自动处理高度和填充
- `size` 必填，调用方不传宽度、高度、`maxHeight`、`top`、`fill` 等旧参数。
- 可滚动内容使用 `DialogScroll`（compact 填满弹窗，非 compact 限制 600 高度）。
- 对话框内输入框的自动聚焦直接写 `autoFocus={!isCompact()}`，不再单独造语义 token。
- `SheetPanel` / `PickerSheet` 自己处理安全区。

### 选择器 / 菜单 / Toast

- `AppSelect`：`usesNativeSheet()` 为真时用原生 `PickerSheet`，否则用框架 `Select`。
- `MoreMenu`：`usesNativeMenu()` 为真时用原生菜单，否则用框架 `Menu`。
- `ToastHost`：`compact` 时贴安全区顶部，非 compact 时距顶 24；宽度 `90% / 360`。

## 安全区与键盘

- 根壳负责：左右安全区始终加；顶部安全区仅在非 compact 加（compact 交给 `NavPage` 系统头部）；底部优先键盘高度，否则 `insets.bottom`。
- 原生 `PickerSheet` / `SheetPanel` 自己处理内部上下安全区并取 `max(inset, 最小内边距)`。
- 页面不要重复读取 `safeAreaInsets()` 或 `keyboardFrame()`；根壳和 Chat 分别通过 `keyboardHeight()` / `keyboardOpen()` 消费键盘状态。
- Chat 消息列表监听键盘高度滚动到底，滚动属性保持 `interactive`，其他页面统一 `on-drag`。

## 平台交互

- Chat 输入框回车行为统一使用 `chatInputKeyProps`（桌面提交，移动换行）。
- `terminal` idiom 下：文件选择走路径选择器，消息气泡取消最大宽度并左对齐；聊天输入区不采用绝对悬浮，而是作为普通底部 dock 参与布局，避免终端端忽略内容 padding 导致遮挡消息。
- iOS 输入框键盘外观继续使用 `colorScheme()`。
- iOS 系统导航栏按钮通过 `usesNativeIOSHeader()` 判断，页面本地保存按钮在系统头部模式下隐藏。

## 新页面/新功能检查表

- 宽度/平台判断是否只通过 `src/adaptation.ts` 的语义结果？
- 页面是否自己拥有 `NavStack` / `PageFrame` 外框，而不是把 header 动作冒泡给祖先？
- 列表/详情页是否用 `ListDetailLayout` + `initialListDetailRoutes` + `showListDetailRoute`，而没有自己写三分支和侧栏宽度？
- 主操作是否只声明一次（`HeaderAction`），再由 `PageFrame` 的 `primaryAction` 和本地 `PageActionButton` 共用？
- 页面内容是否用 `PageScaffold`，双列字段是否用 `FormRow`？
- 弹窗是否用 `AppDialog` 的 `sm / md / lg`，而不是传宽度、高度、`top` 或 `animation`？
- 滚动内容是否用 `DialogScroll`？
- 选择器和菜单是否用 `AppSelect` / `MoreMenu`？
- 是否没有直接读取 `windowSize`、`platform`、`host.params`（数据启动参数除外）、`safeAreaInsets`、`keyboardFrame`？
- 如果新增了平台或布局概念，是否先扩展 `src/adaptation.ts` 并更新本规范？
