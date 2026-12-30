/**
 * HIG design recipes shared by every screen.
 *
 * Colors, radii, type sizes and shadows come from `theme.json` / `nsh.json`
 * (`theme` + `tailwind`). Pages compose these recipes instead of hand-rolling
 * palette colors, radii or font sizes. See HIG.md.
 */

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
    "gap-4 px-4 py-4 regular:gap-5 regular:px-8 regular:py-6 wide:px-10",
  canvasTight:
    "gap-3 px-4 py-3 regular:gap-4 regular:px-6 regular:py-5",
  header: "gap-1 pb-1",
  headerRow: "flex-row items-center justify-between gap-3",
  headerText: "flex-1 gap-1",
  headerSubtitle: "text-footnote text-secondary-label",
  group: "gap-2",
  groupLoose: "gap-5",
  row: "flex-row items-center gap-3",
  rowBetween: "flex-row items-center justify-between gap-3",
  wrap: "flex-row flex-wrap items-center gap-2",
  grow: "flex-1",
  center: "items-center justify-center",
} as const;

/** Surfaces: flat grouped base + inset grouped cards, no shadows on content. */
export const surface = {
  page: "flex-1 flex-col bg-background",
  card: "rounded-card bg-card",
  cardPadded: "rounded-card bg-card p-4",
  cardOutlined: "rounded-card border border-separator bg-card",
  cardInteractive:
    "rounded-card bg-card p-4 active:opacity-80 regular:hover:bg-card",
  cardSelected: "rounded-card bg-card ring-2 ring-primary",
  inset: "rounded-control bg-fill-tertiary p-3",
  insetOutlined: "rounded-control border border-separator bg-card p-3",
  sectionHeader:
    "px-4 pt-4 pb-1.5 text-footnote font-semibold text-secondary-label",
  row: "min-h-11 flex-row items-center gap-3 px-4",
  rowCompact: "min-h-10 flex-row items-center gap-2.5 px-3",
  rowButton:
    "min-h-11 w-full flex-row items-center gap-3 rounded-control px-3 py-2.5 active:opacity-70",
  rowSelected: "bg-selection",
  separator: "h-px bg-separator",
  insetSeparator: "mx-4 h-px bg-separator",
  chrome: "border-b border-separator bg-background/95",
  sidebar: "flex-col bg-sidebar border-r border-separator",
  overlayPanel:
    "flex-1 flex-col overflow-hidden rounded-sheet border border-separator bg-background shadow-sheet",
  scrim: "flex-1 flex-col items-center justify-center bg-scrim p-5 regular:p-8",
  popover: "rounded-card border border-separator bg-popover p-1.5 shadow-overlay",
} as const;

/** Interaction: fields, chips, icon tiles and 44pt hit targets. */
export const control = {
  touchTarget: "min-h-11 min-w-11",
  pressable: "active:opacity-60",
  selection: "bg-selection",
  link: "text-primary",
  field:
    "w-full rounded-control bg-fill-tertiary px-3 py-2.5 text-body text-foreground",
  fieldCompact:
    "w-full rounded-control bg-fill-tertiary px-3 py-2 text-subhead text-foreground",
  fieldReadOnly: "text-muted-foreground",
  chip: "flex-row items-center gap-1.5 rounded-full bg-fill-tertiary px-3 py-1.5 active:opacity-70",
  chipActive: "bg-primary",
  chipLabel: "text-footnote font-medium text-secondary-label",
  chipLabelActive: "text-footnote font-medium text-primary-foreground",
  iconTile:
    "h-8 w-8 shrink-0 items-center justify-center rounded-control bg-fill-tertiary",
  iconTileLarge:
    "h-11 w-11 shrink-0 items-center justify-center rounded-control bg-fill-tertiary",
  segmented:
    "flex-row items-center gap-1 rounded-control bg-fill-tertiary p-1",
  segmentedItem:
    "min-h-8 flex-1 flex-row items-center justify-center rounded-[9px] px-3 py-1.5 active:opacity-75",
  segmentedItemActive: "bg-card shadow-card",
  hitSlopButton: "h-9 w-9 items-center justify-center rounded-full active:opacity-60",
} as const;

/**
 * Tinted icon tiles (iOS Settings style). Full literal class names per tone
 * so Tailwind can see them.
 */
export const tile = {
  blue: "h-8 w-8 shrink-0 items-center justify-center rounded-control bg-primary-soft",
  green:
    "h-8 w-8 shrink-0 items-center justify-center rounded-control bg-success-soft",
  orange:
    "h-8 w-8 shrink-0 items-center justify-center rounded-control bg-warning-soft",
  red: "h-8 w-8 shrink-0 items-center justify-center rounded-control bg-destructive-soft",
  purple:
    "h-8 w-8 shrink-0 items-center justify-center rounded-control bg-fill-tertiary",
  gray: "h-8 w-8 shrink-0 items-center justify-center rounded-control bg-fill-tertiary",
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
  bar: "border-b border-separator bg-bar-background",
  toolbarButton: "h-9 w-9 items-center justify-center rounded-full active:opacity-60",
  toolbarButtonPrimary:
    "h-9 w-9 items-center justify-center rounded-full bg-primary active:opacity-75",
  toolbarButtonSoft:
    "h-9 w-9 items-center justify-center rounded-full bg-fill-tertiary active:opacity-60",
  sidebarTitle: "px-4 pt-3 pb-1 text-title3 font-semibold text-sidebar-foreground",
  sidebarGroup: "px-3 pt-4 pb-1.5 text-caption1 font-semibold text-secondary-label",
  sidebarRow:
    "min-h-10 w-full flex-row items-center gap-2.5 rounded-control px-2.5 py-2 active:opacity-75",
  sidebarRowSelected: "bg-selection",
} as const;

/** Chat bubbles, message metadata and the floating composer. */
export const chat = {
  row: "w-full flex-col gap-1.5 px-4 py-1.5",
  bubbleUser:
    "gap-2 rounded-[20px] rounded-br-[6px] bg-primary px-4 py-3",
  bubbleAssistant:
    "gap-2 rounded-[20px] rounded-bl-[6px] border border-separator bg-card px-4 py-3",
  bubbleMeta: "flex-row flex-wrap items-center gap-2",
  metaUser: "text-caption1 font-medium text-primary-foreground",
  metaAssistant: "text-caption1 font-medium text-secondary-label",
  actionBar: "flex-row flex-wrap items-center gap-0.5",
  reasoning: "gap-1.5 rounded-control bg-fill-tertiary px-3 py-2.5",
  transcript:
    "text-footnote leading-relaxed text-muted-foreground",
  composerDock: "gap-2",
  composer:
    "gap-2 rounded-[24px] border border-glass-border bg-glass-background px-3 py-2 shadow-composer",
  composerInput:
    "w-full rounded-[18px] bg-fill-tertiary px-3.5 py-2.5 text-body text-foreground",
  composerAction:
    "h-10 w-10 items-center justify-center rounded-full active:opacity-70",
  composerSend: "h-10 w-10 items-center justify-center rounded-full bg-primary active:opacity-75",
  composerStop:
    "h-10 w-10 items-center justify-center rounded-full bg-destructive active:opacity-75",
  composerTray: "gap-2 rounded-[18px] bg-card p-3",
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
