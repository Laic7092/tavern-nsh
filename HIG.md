# HIG 设计规范（Apple Human Interface Guidelines 落地）

本文件是 Tavern NSH 界面样式与 Tailwind 用法的唯一约定。所有页面、组件、浮层都从 `theme.json` 的语义 token 和 `src/styles.ts` 的 class recipe 取值，不在业务代码里写死颜色、圆角、字号或阴影。

核对来源（Apple 官方文档 Markdown 版，2026 重读）：`https://developer.apple.com/design/human-interface-guidelines.md` 及其 Foundations / Patterns / Components 子页。

## 0. 与官方 HIG 的核对结果

已逐项核对，以下为上一版 `HIG.md` 中需要修正或补充的内容：

| 项 | 上一版 | 官方当前规范 |
|---|---|---|
| 设计原则 | 7 条（Purpose…Delight） | 8 条，新增 **Responsibility**（透明说明用途与数据、保护用户信息安全） |
| systemBlue | `#007AFF` / `#0A84FF` | `#0088FF` / `#0091FF` |
| systemRed | `#FF3B30` / `#FF453A` | `#FF383C` / `#FF4245` |
| systemOrange | `#FF9500` / `#FF9F0A` | `#FF8D28` / `#FF9230` |
| systemGreen | `#34C759` / `#30D158` | `#34C759` / `#30D158`（一致） |
| systemPurple | `#AF52DE` / `#BF5AF2` | `#CB30E0` / `#DB34F2` |
| systemPink | — | `#FF2D55` / `#FF375F` |
| 字号 | 正确 | iOS Large 字号/行高核对无误；macOS 使用 13pt 正文、26pt Large Title 尺度 |
| Liquid Glass | 仅提及真机可用 | 只用于控件/导航浮层（toolbar、tab bar、sidebar），**不得用于内容层**；内容层用 standard materials；clear 变体只用于媒体/视觉丰富背景之上 |
| 颜色可访问性 | 只提 light/dark | 还需考虑 Increase Contrast 变体；不能只靠颜色表达状态 |
| 按钮/浮层 | — | 按钮命中区域 ≥ 44×44pt；sheet 的 Done 必须搭配 Cancel 或 Back；图标按钮必须有无障碍标签与按压态 |

## 1. 核心原则（来自 HIG Design principles）

1. **Purpose**：每个界面回答“它为谁解决什么问题”，聚焦最重要的功能。
2. **Agency**：不挡路、可自由探索、可撤销/恢复（删除确认、可返回、可关闭）。
3. **Responsibility**：明确说明应用用途与数据范围；只采集功能必需数据；本地持久化数据与备份要可控。
4. **Familiarity**：使用用户熟悉的系统概念与一致的控件行为，提供清晰反馈。
5. **Flexibility**：适配不同输入方式（触控/键盘/指针）、尺寸类与外观；无障碍优先。
6. **Simplicity**：只保留必要内容，文字简洁，层级清晰。
7. **Craft**：视觉、动效、音效、文案质量一致且持续打磨。
8. **Delight**：有情绪与识别度，但不以装饰干扰任务。

落地规则：
- **层级先于装饰**：用字号、字重、间距、分隔线、背景层级区分主次；一屏只留一个主焦点。
- **内容与控件分层**：内容层用纯色/标准材质卡片；导航 chrome 与浮层才用玻璃/阴影。
- **语义色**：只按角色用色，不写调色板色（`bg-zinc-100`）或 hex/rgba。
- **深浅色成对**：每个颜色 token 同时提供 light / dark，业务代码不用 `dark:`。
- **可适应性**：按尺寸类布局；紧凑端命中共 ≥ 44×44；桌面更紧凑；支持 Dynamic Type/大字号换行。
- **克制的动效与阴影**：内容卡片无阴影；只有浮层/弹层/拖动条使用 elevation；按压有明确反馈。

## 2. 平台要点

| 维度 | iOS | iPadOS | macOS |
|---|---|---|---|
| 默认正文 | 17pt，最小 11pt | 17pt，最小 11pt | 13pt，最小 10pt |
| 触控/点击目标 | ≥ 44×44pt | ≥ 44×44pt | 指针目标约 24–32pt 高，行高 28–36pt；触屏 Mac 用更大目标但保持密度 |
| 导航 | 栈式 push/pop、侧滑返回、系统 header | 大屏优先侧栏 + 分栏（Split view），少用全屏模态 | 侧栏/工具栏/菜单栏，窗口可缩放/全屏，键盘快捷键 |
| 层级 | 减少同时可见控件，次要操作可发现 | 侧栏最多两级；利用横向空间，避免模态遮住内容 | 侧栏最多两级；大屏展开内容而非弹窗 |
| 浮层 | sheet / full page | popover / sheet | popover / 居中 dialog / 菜单锚定 |
| 边距 | 16pt 标准边距；分组列表 inset | 与 iOS 同，宽窗口可加宽 | 20pt 标准内边距，更高信息密度 |
| 材质 | 导航/工具栏/侧栏可用 Liquid Glass（真机） | 同 iOS，侧栏浮于内容之上 | 窗口/工具栏材质；列表用实心分组更清晰 |

本项目映射：
- `src/adaptation.ts`：紧凑断点 `760` → `regular:`；宽侧栏断点 `1040` → `wide:`。
- `isCompact()` / `isIOS` / `usesLiquidGlass()` / `usesSplitView()` 是适配唯一入口，Tailwind 断点只做样式兜底。
- 桌面端（非 compact）使用分栏：侧栏 240–420px，详情区自适应；浏览器/无原生 split view 宿主使用 inline 两栏。
- 紧凑端使用单栈 push/pop；桌面 pane 内容最大宽度 880–960px 居中。

## 3. Token 体系（`theme.json` → `nsh.json` `"theme"`）

`nsh.json` 通过 `"theme": "./theme.json"` 引用；`nsh check` 生成 `.nsh/types/nsh/tokens.d.ts`。Tailwind 语义类：`bg-background`、`text-secondary-label`、`bg-selection`、`rounded-card`、`text-body` 等。

### 颜色 token（Light / Dark）

| Token | Light | Dark | 用途（HIG） |
|---|---|---|---|
| `background` | `#F2F2F7` | `#000000` | 页面/分组列表底层（systemGroupedBackground） |
| `foreground` | `#000000` | `#FFFFFF` | 主文本（label） |
| `card` | `#FFFFFF` | `#1C1C1E` | inset 分组卡片（secondarySystemGroupedBackground） |
| `card-foreground` | `#000000` | `#FFFFFF` | 卡片内主文本 |
| `popover` | `#FFFFFF` | `#2C2C2E` | 菜单/弹层 |
| `popover-foreground` | `#000000` | `#FFFFFF` | 弹层文本 |
| `muted` | `#E5E5EA` | `#2C2C2E` | 次级填充/未选中控件（systemGray5/4） |
| `muted-foreground` | `#3C3C4399` | `#EBEBF599` | 次级文本（secondaryLabel，60%） |
| `secondary-label` | `#3C3C4399` | `#EBEBF599` | 文本二级（60%） |
| `tertiary-label` | `#3C3C434D` | `#EBEBF54D` | 文本三级（30%） |
| `quaternary-label` | `#3C3C432E` | `#EBEBF52E` | 占位/四级（18%） |
| `placeholder` | `#3C3C434D` | `#EBEBF54D` | 输入占位符 |
| `primary` | `#0088FF` | `#0091FF` | 主操作/选中（systemBlue 2026） |
| `primary-foreground` | `#FFFFFF` | `#FFFFFF` | 主操作文字 |
| `secondary` | `#E5E5EA` | `#2C2C2E` | 次级按钮/填充 |
| `secondary-foreground` | `#000000` | `#FFFFFF` | 次级按钮文字 |
| `accent` | `#E5E5EA` | `#3A3A3C` | 选中/悬停轻填充 |
| `accent-foreground` | `#000000` | `#FFFFFF` | 选中文字 |
| `destructive` | `#FF383C` | `#FF4245` | 危险操作/错误（systemRed 2026） |
| `destructive-foreground` | `#FFFFFF` | `#FFFFFF` | 危险按钮文字 |
| `success` | `#34C759` | `#30D158` | 成功/可用状态 |
| `warning` | `#FF8D28` | `#FF9230` | 警告（systemOrange 2026） |
| `info` | `#0088FF` | `#0091FF` | 信息状态 |
| `border` / `separator` | `#3C3C434A` | `#545458A6` | 发丝分隔线 |
| `opaque-separator` | `#C6C6C8` | `#38383A` | 遮挡内容的实心分隔线 |
| `input` | `#3C3C434A` | `#545458A6` | 输入框边框 |
| `ring` | `#0088FF` | `#0091FF` | 焦点环 |
| `fill` / `fill-secondary` / `fill-tertiary` | `#78788033` / `#78788029` / `#7676801F` | `#7878805C` / `#78788052` / `#7676803D` | 控件填充（systemFill） |
| `selection` | `#0088FF1F` | `#0091FF33` | 选中行底色（12% / 20% 蓝） |
| `primary-soft` / `destructive-soft` / `success-soft` / `warning-soft` | 对应语义色 12% 透明 | 对应 dark 语义色 20% 透明 | 状态徽标/提示底色（新增 token） |
| `primary-border` | `#0088FF4D` | `#0091FF4D` | 主色描边（30% 透明，替代 `border-primary/30`） |
| `scrim` | `#00000059` | `#00000080` | 模态遮罩（新增 token，替代 `bg-black/25`） |
| `bar-background` / `bar-border` | `#F9F9F9F0` / border | `#1C1C1EF0` / border | 导航栏/工具栏 fallback |
| `glass-background` / `glass-border` | `#FFFFFFB8` / `#FFFFFF66` | `#1C1C1EC7` / `#FFFFFF1F` | 浮层/输入条玻璃 fallback（新增 token） |
| `sidebar` / `sidebar-*` | 与背景/卡片体系一致 | 同 | 桌面/iPad 侧栏 |
| `chart-1..5` | `#0088FF` / `#34C759` / `#FF8D28` / `#CB30E0` / `#FF383C` | `#0091FF` / `#30D158` / `#FF9230` / `#DB34F2` / `#FF4245` | 图表/功能图标色 |

> 主题强调色由 `preferences.ts` 的 `applyAccentTheme` 在 `theme.json` 基础上合并，只覆盖 `primary` / `primary-foreground` / `ring` / `sidebar-primary` / `sidebar-primary-foreground` / `sidebar-ring`。预设 ocean / forest / rose / amber 分别使用 HIG 系统色 systemBlue / systemGreen / systemPink / systemOrange（light + dark）；默认实体色使用 `primary`，不写 Tailwind 调色板色。
>
> 说明：NSH `theme` 仅支持 light/dark。Increase Contrast 目前通过保证文本/分隔线对比（label 60%/30% 三级 + 高对比主色）逼近；系统级 Increase Contrast 变体待框架支持后补充。

### 圆角、发丝线、触控尺寸、间距

| Token | 值 | Tailwind 类 | 用途 |
|---|---|---|---|
| `radius-control` | 12px | `rounded-control` | 按钮、输入框、小卡片 |
| `radius-card` | 16px | `rounded-card` | 分组卡片、列表容器、画廊卡 |
| `radius-sheet` | 20px | `rounded-sheet` | sheet / 对话框 / 大浮层 |
| `radius-segment` | 8px | `rounded-segment` | 分段控件内部选项（12 - 4 同心圆） |
| `radius-bubble` | 20px | `rounded-bubble` | 聊天气泡主体 |
| `radius-bubble-tail` | 6px | `rounded-br-bubble-tail` / `rounded-bl-bubble-tail` | 气泡尾角 |
| `radius-composer` | 24px | `rounded-composer` | 底部浮动输入条 |
| `radius-composer-inner` | 16px | `rounded-composer-inner` | 输入框 / 托盘（24 - 8 同心圆） |
| `radius-tile` | 8px | `rounded-tile` | 32px 设置项图标瓦片 |
| `radius-avatar` | 16px | `rounded-avatar` | 圆角头像选项 |
| `radius-avatar-square` | 6px | `rounded-avatar-square` | 方形头像选项 |
| `radius` | 16px | `rounded-(--radius)` | 通用表面默认 |
| `hairline` | 0.5px | `h-(--hairline)` / `border-*-[0.5px]` | 发丝分隔线；分隔线用独立 hairline View 或 0.5px 边框，禁止 1px 分隔线 |
| `touch-target` | 44px | `min-h-(--touch-target) min-w-(--touch-target)` | 触控最小目标 |
| `space-1..6` / `space-8` / `space-10` | 4/8/12/16/20/24/32/40px | `p-(--space-4)`、`gap-(--space-2)` 等 | 4pt 间距网格；recipes 使用 |

`nsh.json` `tailwind.radius`：`rounded-control`、`rounded-card`、`rounded-sheet`、`rounded-pill`、`rounded-segment`、`rounded-bubble`、`rounded-bubble-tail`、`rounded-composer`、`rounded-composer-inner`、`rounded-tile`、`rounded-avatar`、`rounded-avatar-square`；`shadow`：`shadow-card`、`shadow-overlay`、`shadow-sheet`、`shadow-composer`；`breakpoints`：`regular:`（≥760）、`wide:`（≥1040）。

圆角表面统一使用 iOS 连续曲率圆角：`src/styles.ts` 导出 `continuous`（`{ borderCurve: "continuous" }`），卡片、按钮、气泡、输入条、弹层、列表行等圆角控件都通过 `style` 合并该值；嵌套圆角按同心圆公式 `inner = outer - inset` 计算。间距统一取 4pt 网格 token，仅在文字基线/图标微调时保留 2/6px 光学间距。

## 4. 字体层级（HIG Typography，Large 默认）

| HIG 样式 | 字号/行高 | Tailwind 类 | 典型用途 |
|---|---|---|---|
| Large Title | 34 / 41 | `text-large-title font-bold` | 首页/大标题（桌面可降低至 Title1） |
| Title 1 | 28 / 34 | `text-title1 font-bold` | 页面主标题 |
| Title 2 | 22 / 28 | `text-title2 font-bold` | 分区大标题 |
| Title 3 | 20 / 25 | `text-title3 font-semibold` | 子分区/卡片标题 |
| Headline | 17 / 22 | `text-headline font-semibold` | 行主标题/主按钮 |
| Body | 17 / 22 | `text-body` | 正文/输入/列表主文本 |
| Callout | 16 / 21 | `text-callout` | 强调正文/次级按钮 |
| Subhead | 15 / 20 | `text-subhead` | 列表次级信息 |
| Footnote | 13 / 18 | `text-footnote` | 辅助说明/时间戳 |
| Caption 1 | 12 / 16 | `text-caption1` | 标签/元信息 |
| Caption 2 | 11 / 13 | `text-caption2` | 极小元信息（谨慎） |
| Display（本项目扩展） | 40 / 46 | `text-display` | 桌面/首页展示标题 |
| Title 4（本项目扩展） | 18 / 23 | `text-title4` | 卡片/设置分组标题 |

- 全局使用系统字体（`font-sans`），不引入第三方字体；避免 Light/Thin；CJK 不加宽字距、不全大写。
- 不用固定高度夹住文字；用 `min-h-11` / `min-h-(--touch-target)` 等内容驱动高度，允许大字号换行/堆叠。
- 桌面端（macOS）正文采用 13–15px 尺度；紧凑端采用 iOS 17pt 正文体系；页面标题使用 `text-title1` / `text-title2`；不再散落 `text-xs`、`text-[13px]`、`text-2xl`。
- 大标题与分组列表组合：页面顶部使用 `layout.header` / `layout.headerRow`（Title1/大标题 + 副标题 + 操作），分组之间用 `surface.sectionHeader`（Footnote 大写或加粗次级色）。

## 5. 统一 class recipes（`src/styles.ts`）

页面只组合 recipe，不拼颜色/圆角/字号：

```ts
import { type, surface, control, chrome, layout, chat, responsive } from "../styles";
```

| Recipe | 内容 | 对应 HIG |
|---|---|---|
| `layout.page` | `flex-1 flex-col bg-background` | 页面底层 |
| `layout.canvas` | `gap-(--space-4) px-(--space-4) py-(--space-4)`（桌面 `regular:gap-(--space-5) regular:px-(--space-8) regular:py-(--space-6)`） | 自适应边距 |
| `layout.header` / `layout.headerRow` | `gap-(--space-1) pb-(--space-1)` / 标题与操作横排 | 大标题 + 操作 |
| `layout.group` | `gap-(--space-2)` | 分组间距 |
| `surface.page` | `flex-1 flex-col bg-background` | 分组列表底层 |
| `surface.card` | `rounded-card bg-card`（`continuous` 曲率） | inset grouped 卡片（无阴影） |
| `surface.cardPadded` | `rounded-card bg-card p-(--space-4)` | 带内边距卡片 |
| `surface.cardOutlined` | `rounded-card border-[0.5px] border-separator bg-card` | 需要边界时 |
| `surface.inset` | `rounded-control bg-fill-tertiary p-(--space-3)` | 嵌套信息块/内嵌卡 |
| `surface.sectionHeader` | `px-(--space-4) pt-(--space-4) pb-(--space-1) text-footnote font-semibold text-secondary-label` | 分组标题 |
| `surface.row` | `min-h-11 flex-row items-center gap-(--space-3) px-(--space-4)` | 44pt 列表行 |
| `surface.rowCompact` | `min-h-11 flex-row items-center gap-(--space-2) px-(--space-3)` | 桌面/紧凑列表行 |
| `surface.separator` | `h-(--hairline) bg-separator` | 发丝线 |
| `surface.insetSeparator` / `insetSeparatorWithIcon` | 发丝线左缩 `space-4`；带图标设置行左缩 60px 对齐文字 | 列表内嵌分隔线 |
| `surface.chrome` | `bg-background/95 border-b-[0.5px] border-separator` | 导航/工具栏（无原生玻璃时的 fallback） |
| `control.touchTarget` | `min-h-(--touch-target) min-w-(--touch-target)` | 触控最小尺寸 |
| `control.field` | `w-full min-h-11 rounded-control bg-transparent px-(--space-3) py-(--space-2) text-body text-foreground` | 输入框（无背景填充） |
| `control.pressable` | `active:opacity-60` | 按压反馈 |
| `control.selection` | `bg-selection` | 选中底色 |
| `control.chip` | `min-h-11 rounded-full bg-fill-tertiary px-(--space-3) py-(--space-1) text-footnote` | 标签/筛选 chip |
| `control.iconTile` | `h-8 w-8 items-center justify-center rounded-tile` | 设置项图标瓦片 |
| `chrome.bar` | `bg-bar-background border-b-[0.5px] border-separator` | 导航/工具栏 |
| `chrome.toolbarButton` | `h-11 w-11 items-center justify-center rounded-full active:opacity-60` | 圆形工具栏图标按钮 |
| `chat.bubbleUser` / `chat.bubbleAssistant` | 用户主色气泡 / 助手卡片气泡 | 消息气泡 |
| `chat.composer` | 浮动输入条容器 recipe | Liquid Glass fallback |
| `responsive.compactOnly` / `regularOnly` / `wideOnly` | `regular:hidden` / `hidden regular:flex` / `hidden wide:flex` | 尺寸类切换 |

## 6. 组件约定与视觉新规范

### 视觉方向
- **整体气质**：iOS 26 / HIG 2026 — 干净的分组列表、通透的导航 chrome、克制的语义色、清晰的排版层级。
- **层级结构**：`background`（分组底）→ `card`（白色/深灰卡片）→ `card` 内用 `fill-tertiary`/`separator` 区分嵌套内容；卡片圆角 16，控件圆角 12。
- **颜色预算**：每屏主色只给主操作与当前选中；功能图标使用 5 个系统色（`chart-1..5`）或 `primary-soft` 底 + `primary` 图标；状态使用 `success/warning/destructive` 及对应 `*-soft` 底色。
- **工具栏/头部**：桌面头部使用 `surface.chrome`（背景 95% + 细分隔线）；紧凑端沿用系统 header。标题使用 Title 样式，附一行 Footnote 副标题。
- **侧栏**：桌面侧栏 `bg-sidebar` + 右侧 `border-separator`；选中项 `bg-selection` + `primary` 图标/文字 + 左侧指示条可选；分组标题用 Footnote 次级色，最多两级。
- **卡片**：`SectionCard` / `CollapsibleCard` 使用 `rounded-card bg-card`，标题 Headline；可折叠头部点击区域 ≥44；内容间距 12–16；不在内容卡片加阴影、玻璃。
- **分组设置列表**：设置项采用「图标瓦片 + 标题/副标题 + 右侧值/开关/箭头」的 iOS Settings 行；分组标题独立，分组之间 20–28px；整组卡片圆角 16，行间发丝线内缩对齐文字而非整行。
- **按钮**：唯一主操作 `primary`；次级 `secondary`/`muted`；轻量/工具栏 `ghost`；危险 `destructive`；尺寸最小命中 44×44（紧凑端用 `hitSlop` 或 `min-h-11` 视觉不膨胀也可）；图标按钮必须有 `accessibilityLabel`，禁止字符箭头当图标（统一 `AppIcon`）。
- **操作位置**：主操作放导航栏/工具栏（`PageFrame` 的 `primaryAction`/`actions`）；表单与弹窗操作使用 `FormActions` 全宽纵向按钮组（主操作在上，次要在下），禁止在卡片或弹窗底部用 `justify-end` 拼右侧按钮行；列表条目操作收进 `ItemContextMenu`、滑动操作或 `MoreMenu`，不常驻卡片右下角。
- **输入框**：`fill-tertiary` 底、`rounded-control`、无重边框；聚焦态由 `ring` 表示；多行输入内容驱动高度。
- **列表**：紧凑端行高 ≥44；主文本 Body/Subhead，副文本 Footnote；右侧 accessory 用 `secondary-label`/`tertiary-label`；桌面主从分栏当前项用 `bg-selection` 并保留文字/图标状态。紧凑端 push 列表不显示常驻选中态（`selected` / `bg-selection` 仅用于 `!isCompact()`），避免返回列表后残留“已选中”高亮。
- **输入框与选择器**：单行 `control.field` 与 `AppSelect` 触发器保持透明背景，靠分组行、标签与系统 Menu/Picker 提供结构；搜索框使用 `control.search` / `filled`，多行 textarea 使用 `control.fieldArea`，统一铺 `bg-fill-tertiary` 背景。
- **选择器/菜单**：统一 `AppSelect` / `PickerSheet` / `MoreMenu` / `ItemContextMenu`；移动端用原生 Menu/Sheet；桌面 fallback 使用 `bg-popover`、`rounded-card`、`shadow-overlay`。
- **浮层**：桌面 overlay 用 `rounded-sheet bg-background shadow-sheet` + `bg-scrim` 遮罩；header 使用 `surface.chrome`；sheet 保持 Cancel/Close + 主操作成对。
- **聊天气泡**：用户消息右对齐、`primary` 底 `primary-foreground` 字、`rounded-bubble` 20（`rounded-br-bubble-tail` 6）；助手消息左对齐、`card` 底 `card-foreground` 字、带发丝边框/轻填充，不用阴影；元信息 Footnote 次级色；操作条弱化（ghost 小按钮）。
- **输入条**：底部悬浮玻璃条（真机玻璃 / fallback `glass-background` + blur + `shadow-overlay`），外圆角 `radius-composer` 24，8px 内边距配 `radius-composer-inner` 16（同心圆），输入框无边框，发送/停止为 44pt 圆形主色/危险按钮。
- **空状态**：图标瓦片 `fill-tertiary` + Title3 标题 + Footnote 说明 + 可选主按钮；垂直居中留白充足。

### 组件归属
- 通用组件放在 `src/components/ui.tsx` 与 `src/components/`，暴露 `variant`/`size`/状态，不把颜色/圆角作为页面参数传入。
- 页面只负责布局（flex/grid、间距、宽高、滚动）与内容，视觉交给 recipe 与 ui 组件。

## 7. 改进流程

1. 新界面先找 `theme.json` 语义 token 与 `src/styles.ts` recipe；缺角色先加 token（light+dark），不就地写值。
2. 新组件放进 `src/components/ui.tsx` 或 `src/components/`，复用好现有变体。
3. 页面只负责布局与内容。
4. 变更后跑 `nsh check`（验证 token 与 Tailwind 类名）与 `nsh test`。

## 8. 反模式清单

- ❌ `bg-zinc-100`、`text-[#333]`、`rgba(...)`、`bg-black/25` 出现在页面或组件里。
- ❌ 每个控件各自发明圆角/阴影/字号；散落 `text-xs`/`text-sm`/`text-2xl` 替代 HIG 字号。
- ❌ 内容卡片加阴影、通屏玻璃、多层嵌套卡片。
- ❌ 用颜色单独表达状态，或无 `accessibilityLabel` 的图标按钮。
- ❌ 把 `text-sm` 等固定高度用于大字号容器导致裁切。
- ❌ 用 `dark:` 手动切颜色（应使用 token 双外观值）。
- ❌ 在紧凑端使用小于 44pt 的触控目标（视觉可小，hit target 必须够）。
- ❌ 用 `▾ › … ⋯` 等字符当图标、用 `‹ ›` 字符当轮播按钮（改用 `AppIcon`）。


## 9. 原生组件优先（2026-12 修订，强制）

之前的落地方式把 HIG 写成了 Tailwind recipe，页面用 `View/Text/Scroll` 手写了大量 iOS 控件；颜色对了，但缺少系统组件的行为、动效、无障碍与原生控件观感。后续新增或修改界面必须遵守：

- **列表用 `List`**：可滚动的行列表、侧栏，不用 `Scroll + View` 堆行；行内容可以是自定义布局，但滚动/复用/分隔线走 `nsh` 的 `List`。
- **页面 title 用 `NavPage`**：所有页面统一使用标准（inline）系统 header，不启用 `headerLargeTitle`；不要把 `text-large-title` 写进滚动内容里，返回手势、系统 header、阴影控制走 `NavPage`。原生 header 统一传 `headerStyle={nativeHeaderStyle()}`（`background` / `foreground` / `primary` token），避免系统默认材质导致状态栏与页头在不同页面颜色不一致。
- **Tab 用 `Tabs` / `Tab`**：分段切换用 `ToggleGroup` 或 `Tabs`，不要用 `ActionButton` 拼一排再用 `display: none` 切页。
- **弹层用 `Dialog` / `Sheet` / `AlertDialog`**：编辑表单、确认框、图片/Token/连接配置等弹层一律用原生 modal/sheet；禁止在页面流里用 `View` + `display: none` 或绝对定位 `bg-scrim` 模拟模态框。
- **选择器用 `AppSelect`**：页面不得直接 import `nsh/base` 的 `Select` 并手写 trigger，否则 iOS 上无法走原生 Menu / PickerSheet。
- **反馈用 `ToastStack` / `Toast`**：全局提示不使用绝对定位自绘 `ToastHost`；触感反馈使用 `Haptics`（移动端），并尊重 `reduceMotion`。
- **按钮用 `Button`**：任何可点击行/图标必须用 `Button`（或 `Toggle`/`Tab`/`MenuButton`），不要在 `View` 上挂 `onPress`；嵌套按钮必须拆成并列控件。
- **图标**：原生 header / menu / TabBar 用 SF Symbol（`symbol` 字段）；正文内由于框架暂未暴露通用 Symbol View，才允许 `AppIcon` 的 SVG fallback，且必须保留语义标签。
- **AppIcon / recipe 只负责“长什么样”**，不能替代原生组件的行为。HIG 规范的视觉 token 与原生组件是两层，不能互相替代。

反模式（代码审查直接打回）：

- ❌ `<Scroll>` 里用 `<Each>` 堆列表行 / 手写大标题
- ❌ `<View onPress>` 代替 `Button`
- ❌ `display: "none"` 切换页面/tab/编辑器
- ❌ `ActionButton` 拼 tab、手写 `Radio` 药丸当 segmented control（应使用 `Tabs`/`ToggleGroup`/`RadioGroup` 的 segmented recipe）
- ❌ 页面里直接 `<Select>` 自造 trigger
- ❌ 自绘 `ToastHost` / 自绘遮罩模态框

## 10. 表单 label 混合规范（2026-12）

iOS设置页与编辑表单是两种语法，禁止把所有表单统一成“label 在顶部”或统一成“label 在左侧”：

- **设置项 / 短值项用左侧 label**：
  - 开关用 `SwitchRow`（左侧标题/说明，右侧系统 `Switch`），不要在一行里塞多个 label 在左侧的裸开关。
  - 短 label 的单行数值/文本字段用 `Field inline`（左侧 label，右侧输入框）。
  - 短 label 的选择项可用 `InlineControl` 包 `AppSelect`。
- **编辑 / 长文本字段保持顶部 label**：
  - 多行文本、系统提示词、描述、正则、API Key、Base URL、长 label 或可能触发校验说明的字段，继续使用 `Field` 默认顶部 label。
- **原则**：左侧 label 只用于短标题 + 短值的 Settings 行；长文本与复杂编辑器保持全宽输入，避免窄屏截断与挤压。不要为了“统一”把多行字段改成左右布局。

### 设置面板分组（强制）

面板里的设置区不要再用「`SectionCard` 大卡片 + 一排裸 `Field`」堆叠，应按 iOS Settings / SwiftUI Form 的分组语法：

- 分组容器用 `SettingsGroup`（卡片外标题 + `overflow-hidden rounded-card bg-card`）。
- 字段行用 `SettingsFieldRow`（左 label / 右输入框 + 内缩发丝线）。
- 开关行用 `SettingsSwitchRow`（左标题/说明 / 右系统 Switch + 发丝线）。
- 分段选择与复杂控件用 `SettingsOptionRow`（行内标题 + 控件）。
- 可展开的高级设置在设置面板里用 `SettingsDisclosure`（整行可点、chevron 展开、内容仍是分组行），不要用 `CollapsibleCard` 包一堆裸字段。
- 每组的最后一行传 `divider={false}`，避免底部多余发丝线；请求头/JSON 等长编辑器在分组内保留顶部 label 的 `Field` 并加 `px-4 py-3`。

## 11. 文案克制（2026-12）

iOS 原生界面的高级感来自留白、分组与控件，不靠解释文案。除必要的状态、错误、危险操作确认与动态数据外，禁止堆叠说明文字：

- 侧栏/列表项默认只保留一个标题；不要每行都加副标题描述。
- 页面/列表头不要重复数量与说明（如“N 本 · 关键词触发注入”），标题本身足够。
- 设置分组不要加 hint/footer 教学句；选项标签要自解释。
- 空状态只保留一句标题 + 必要操作按钮，不写第二行用法说明。
- 字段标签不要带括号解释（如“深度 depth”“支持 <FIELDNAME>”）；占位符已是示例时不再重复描述。
- 仅保留：动态状态（备份时间、Token 用量、错误/成功提示）、破坏性操作警告（可压缩到一句短句）、确实不可推断的限制。

### 聊天输入区与键盘避让

- 输入区保持**悬浮玻璃条**：消息列表铺满内容区，输入区绝对定位在底部浮在消息之上。
- 输入区内部结构固定为两行：第一行是占满宽度的多行输入框，第二行左侧放常用操作（`MoreMenu`），右侧放发送/停止按钮；不要左右固定高度控件夹住输入框。
- 但不要手写 `bottom: keyboardHeight` / `insets().bottom + 固定值` 公式：键盘避让在聊天列用 `env(keyboard-inset-height)`，输入区用 `env(safe-area-inset-*)` 和 `position: absolute; bottom: 0`。
- 消息列表底部留白通过测量输入区高度（`onLayout`）动态预留，不硬编码 104/116；`回到底部` 按钮也跟随测量高度浮在输入区上方，只显示 44pt 纯图标圆钮（不显示文字胶囊）。
