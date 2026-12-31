/**
 * HIG design recipes shared by every screen.
 *
 * Colors, radii, type sizes and shadows come from `theme.json` / `nsh.json`
 * (`theme` + `tailwind`). Pages compose these recipes instead of hand-rolling
 * palette colors, radii or font sizes. See HIG.md.
 */

/** iOS-style continuous (squircle) corners for rounded surfaces and controls. */
export const continuous = { borderCurve: "continuous" as const };

/** Typographic hierarchy from HIG Typography (iOS Large defaults). */
export const type = {
  display: "text-display font-bold",
  largeTitle: "text-large-title font-bold",
  title1: "text-title1 font-bold",
  title2: "text-title2 font-bold",
  title3: "text-title3 font-semibold",
  title4: "text-title4 font-semibold",
  headline: "text-headline font-semibold",
  body: "text-body",
  callout: "text-callout",
  subhead: "text-subhead",
  footnote: "text-footnote",
  caption1: "text-caption1",
  caption2: "text-caption2",
  section: "text-footnote font-semibold text-secondary-label",
  eyebrow: "text-caption1 font-semibold tracking-wide text-secondary-label",
  mono: "text-footnote font-mono text-muted-foreground",
} as const;

/** Page-level layout: backgrounds, adaptive margins, headers and groups. */
export const layout = {
  page: "flex-1 flex-col bg-background",
  scroll: "flex-1",
  canvas:
    "gap-(--space-4) px-(--space-4) py-(--space-4) regular:gap-(--space-5) regular:px-(--space-8) regular:py-(--space-6) wide:px-(--space-10)",
  canvasTight:
    "gap-(--space-3) px-(--space-4) py-(--space-3) regular:gap-(--space-4) regular:px-(--space-6) regular:py-(--space-5)",
  header: "gap-(--space-1) pb-(--space-1)",
  headerRow: "flex-row items-center justify-between gap-(--space-3)",
  headerText: "flex-1 gap-(--space-1)",
  headerSubtitle: "text-footnote text-secondary-label",
  group: "gap-(--space-2)",
  groupLoose: "gap-(--space-5)",
  row: "flex-row items-center gap-(--space-3)",
  rowBetween: "flex-row items-center justify-between gap-(--space-3)",
  wrap: "flex-row flex-wrap items-center gap-(--space-2)",
  grow: "flex-1",
  center: "items-center justify-center",
} as const;

/** Surfaces: flat grouped base + inset grouped cards, no shadows on content. */
export const surface = {
  page: "flex-1 flex-col bg-background",
  card: "rounded-card bg-card",
  cardPadded: "rounded-card bg-card p-(--space-4)",
  cardOutlined: "rounded-card border-[0.5px] border-separator bg-card",
  cardInteractive:
    "rounded-card bg-card p-(--space-4) active:opacity-80 regular:hover:bg-card",
  cardSelected: "rounded-card bg-card ring-2 ring-primary",
  inset: "rounded-control bg-fill-tertiary p-(--space-3)",
  insetOutlined: "rounded-control border-[0.5px] border-separator bg-card p-(--space-3)",
  sectionHeader:
    "px-(--space-4) pt-(--space-4) pb-(--space-1) text-footnote font-semibold text-secondary-label",
  row: "min-h-11 flex-row items-center gap-(--space-3) px-(--space-4)",
  rowCompact:
    "min-h-11 flex-row items-center gap-(--space-2) px-(--space-3)",
  rowButton:
    "min-h-11 w-full flex-row items-center gap-(--space-3) rounded-control px-(--space-3) py-(--space-2) active:opacity-70",
  rowSelected: "bg-selection",
  separator: "h-(--hairline) bg-separator",
  insetSeparator: "mx-(--space-4) h-(--hairline) bg-separator",
  insetSeparatorWithIcon: "ml-[60px] h-(--hairline) bg-separator",
  chrome: "border-b-[0.5px] border-separator bg-background/95",
  sidebar: "flex-col bg-sidebar border-r-[0.5px] border-separator",
  overlayPanel:
    "flex-1 flex-col overflow-hidden rounded-sheet border-[0.5px] border-separator bg-background shadow-sheet",
  scrim:
    "flex-1 flex-col items-center justify-center bg-scrim p-(--space-5) regular:p-(--space-8)",
  popover:
    "rounded-card border-[0.5px] border-separator bg-popover p-(--space-2) shadow-overlay",
} as const;

/** Interaction: fields, chips, icon tiles and 44pt hit targets. */
export const control = {
  touchTarget: "min-h-(--touch-target) min-w-(--touch-target)",
  pressable: "active:opacity-60",
  selection: "bg-selection",
  link: "text-primary",
  field:
    "w-full min-h-11 rounded-control bg-transparent px-(--space-3) py-(--space-2) text-body text-foreground",
  fieldArea:
    "w-full min-h-11 rounded-control bg-fill-tertiary px-(--space-3) py-(--space-2) text-body text-foreground",
  fieldCompact:
    "w-full min-h-11 rounded-control bg-transparent px-(--space-3) py-(--space-2) text-subhead text-foreground",
  search:
    "min-h-11 flex-row items-center gap-(--space-2) rounded-control bg-fill-tertiary px-(--space-3)",
  fieldReadOnly: "text-muted-foreground",
  chip: "min-h-11 flex-row items-center gap-(--space-1) rounded-full bg-fill-tertiary px-(--space-3) py-(--space-1) active:opacity-70",
  chipActive: "bg-primary",
  chipLabel: "text-footnote font-medium text-secondary-label",
  chipLabelActive: "text-footnote font-medium text-primary-foreground",
  iconTile:
    "h-8 w-8 shrink-0 items-center justify-center rounded-tile bg-fill-tertiary",
  iconTileLarge:
    "h-11 w-11 shrink-0 items-center justify-center rounded-control bg-fill-tertiary",
  segmented:
    "flex-row items-center gap-(--space-1) rounded-control bg-fill-tertiary p-(--space-1)",
  segmentedItem:
    "min-h-8 flex-1 flex-row items-center justify-center rounded-segment px-(--space-3) py-(--space-1) active:opacity-75",
  segmentedItemActive: "bg-card shadow-card",
  hitSlopButton:
    "h-11 w-11 items-center justify-center rounded-full active:opacity-60",
} as const;

/**
 * Tinted icon tiles (iOS Settings style). Full literal class names per tone
 * so Tailwind can see them.
 */
export const tile = {
  blue: "h-8 w-8 shrink-0 items-center justify-center rounded-tile bg-primary-soft",
  green:
    "h-8 w-8 shrink-0 items-center justify-center rounded-tile bg-success-soft",
  orange:
    "h-8 w-8 shrink-0 items-center justify-center rounded-tile bg-warning-soft",
  red: "h-8 w-8 shrink-0 items-center justify-center rounded-tile bg-destructive-soft",
  purple:
    "h-8 w-8 shrink-0 items-center justify-center rounded-tile bg-fill-tertiary",
  gray: "h-8 w-8 shrink-0 items-center justify-center rounded-tile bg-fill-tertiary",
} as const;

export type TileTone = keyof typeof tile;

export const tileColor = {
  blue: "primary",
  green: "success",
  orange: "warning",
  red: "destructive",
  purple: "chart-4",
  gray: "muted-foreground",
} as const;

/** Navigation chrome: bars and toolbar actions. */
export const chrome = {
  bar: "border-b-[0.5px] border-separator bg-bar-background",
  toolbarButton:
    "h-11 w-11 items-center justify-center rounded-full active:opacity-60",
  toolbarButtonPrimary:
    "h-11 w-11 items-center justify-center rounded-full bg-primary active:opacity-75",
  toolbarButtonSoft:
    "h-11 w-11 items-center justify-center rounded-full bg-fill-tertiary active:opacity-60",
  sidebarTitle:
    "px-(--space-4) pt-(--space-3) pb-(--space-1) text-title3 font-semibold text-sidebar-foreground",
  sidebarGroup:
    "px-(--space-3) pt-(--space-4) pb-(--space-1) text-caption1 font-semibold text-secondary-label",
  sidebarRow:
    "min-h-11 w-full flex-row items-center gap-(--space-2) rounded-control px-(--space-2) py-(--space-2) active:opacity-75",
  sidebarRowSelected: "bg-selection",
} as const;

/** Chat bubbles, message metadata and the floating composer. */
export const chat = {
  row: "w-full flex-col gap-(--space-1) px-(--space-4) py-(--space-1)",
  bubbleUser:
    "gap-(--space-2) rounded-bubble rounded-br-bubble-tail bg-primary px-(--space-4) py-(--space-3)",
  bubbleAssistant:
    "gap-(--space-2) rounded-bubble rounded-bl-bubble-tail border-[0.5px] border-separator bg-card px-(--space-4) py-(--space-3)",
  bubbleMeta: "flex-row flex-wrap items-center gap-(--space-2)",
  metaUser: "text-caption1 font-medium text-primary-foreground",
  metaAssistant: "text-caption1 font-medium text-secondary-label",
  actionBar: "flex-row flex-wrap items-center gap-(--space-1)",
  reasoning:
    "gap-(--space-1) rounded-control bg-fill-tertiary px-(--space-3) py-(--space-2)",
  transcript: "text-footnote leading-relaxed text-muted-foreground",
  composerDock: "gap-(--space-2)",
  composer:
    "gap-(--space-2) rounded-composer border border-glass-border bg-glass-background p-(--space-2) shadow-composer",
  composerInput:
    "w-full min-h-11 rounded-composer-inner bg-transparent px-(--space-3) py-(--space-2) text-body text-foreground",
  composerAction:
    "h-11 w-11 items-center justify-center rounded-full active:opacity-70",
  composerSend:
    "h-11 w-11 items-center justify-center rounded-full bg-primary active:opacity-75",
  composerStop:
    "h-11 w-11 items-center justify-center rounded-full bg-destructive active:opacity-75",
  composerTray:
    "gap-(--space-2) rounded-composer-inner bg-card p-(--space-3)",
} as const;

/** Status tone soft surfaces for badges, banners and toast messages. */
export const status = {
  info: "rounded-card bg-info-soft",
  success: "rounded-card bg-success-soft",
  warning: "rounded-card bg-warning-soft",
  destructive: "rounded-card bg-destructive-soft",
  neutral: "rounded-card bg-fill-tertiary",
} as const;

/** Platform adaptation helpers matching `src/adaptation.ts` breakpoints. */
export const responsive = {
  compactOnly: "regular:hidden",
  regularOnly: "hidden regular:flex",
  wideOnly: "hidden wide:flex",
} as const;
