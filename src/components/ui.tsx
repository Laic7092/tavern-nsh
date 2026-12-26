import { colorScheme, computed, host, platform, safeArea, safeAreaInsets, Scroll, signal, Text, token, windowSize, View } from "nsh";
import type { HeaderItem, JSX, Signal } from "nsh";
import { dismissToast, toasts } from "../toast";
import {
  Button,
  Collapsible,
  Dialog,
  Input,
  Menu,
  MenuButton,
  MenuItem,
  Radio,
  RadioGroup,
  Switch,
  Tab,
  Tabs,
} from "nsh/base";

export const compact = computed(() => windowSize().width < 760);
export const medium = computed(() => windowSize().width < 1040);
export const wide = computed(() => windowSize().width >= 1180);
export const iosMobile = computed(() => compact() && platform.os === "ios");

export interface IOSHeaderAction {
  key: string;
  label: string;
  symbol?: string;
  disabled?: boolean;
  onPress: () => void;
}

/** The save/primary action the active iOS page exposes in its native navigation bar. */
export const iosHeaderAction = signal<IOSHeaderAction | null>(null);

export function bindIOSHeaderAction(action: IOSHeaderAction): () => void {
  iosHeaderAction.set(action);
  return () => {
    if (iosHeaderAction()?.key === action.key) iosHeaderAction.set(null);
  };
}

export function iosSaveHeaderItems(
  action?: IOSHeaderAction | null,
): HeaderItem[] | undefined {
  if (!action) return undefined;
  return [
    {
      key: action.key,
      symbol: action.symbol ?? "checkmark",
      label: action.label,
      disabled: action.disabled,
      onPress: action.onPress,
    },
  ];
}
export const isTestHost = () =>
  (host.params as Record<string, unknown> | null)?.isolatedTestData === true;
/** Real iOS phone UI: tests keep the headed fallback buttons for assertions. */
export const nativeIOSHeader = computed(() => iosMobile() && !isTestHost());
/** Native SplitView columns for larger layouts; headless tests fall back to rows because the test host stacks columns at the same origin. */
export const nativeSplit = computed(() => !compact() && !isTestHost());
/** iOS/Android system headers are shown when a SplitView column is wrapped in NavPage. */
export const nativeSystemHeader = computed(
  () =>
    nativeSplit() &&
    (platform.os === "ios" || platform.os === "android"),
);

/** Shared native modal surface: pageSheet on iOS phones, centered dialog elsewhere. */
export function AppDialog(props: {
  open: boolean;
  testID: string;
  accessibilityLabel: string;
  onCancel: () => void;
  onOpenChange?: (event: { open: boolean }) => void;
  width?: number | `${number}%`;
  height?: `${number}%` | number;
  maxHeight?: `${number}%`;
  top?: number;
  fill?: boolean;
  panelTestID?: string;
  panelClass?: string;
  class?: string;
  animation?: "slide" | "fade" | "none";
  children?: JSX.Element;
}) {
  const sheet = iosMobile();
  return (
    <Dialog
      open={props.open}
      animation={props.animation ?? "fade"}
      presentation={sheet ? "pageSheet" : undefined}
      grabber={sheet}
      testID={props.testID}
      accessibilityLabel={props.accessibilityLabel}
      onCancel={props.onCancel}
      onOpenChange={(event) => {
        if (props.onOpenChange) props.onOpenChange(event);
        else if (!event.open) props.onCancel();
      }}
      class={
        sheet
          ? (props.class ?? "bg-card")
          : `w-full ${props.class ?? "gap-4 rounded-2xl border border-border bg-card p-4"}`
      }
      style={
        sheet
          ? { width: "100%", flex: 1 }
          : {
              width: props.width ?? 420,
              maxWidth: "94%",
              height: props.height,
              maxHeight: props.maxHeight ?? "82%",
              alignSelf: "center",
              marginTop: compact() ? 24 : (props.top ?? 48),
            }
      }
      backdropClass="bg-black/30"
    >
      <SheetPanel
        testID={props.panelTestID}
        class={props.panelClass ?? "gap-4"}
        fill={props.fill ?? sheet}
      >
        {props.children}
      </SheetPanel>
    </Dialog>
  );
}

/** Framework Tabs/Tab for horizontal category and filter navigation. */
export function SectionTabs<T extends string | number>(props: {
  items: { value: T; label: string; testID?: string }[];
  value: T;
  onChange: (value: T) => void;
  testID?: string;
  accessibilityLabel?: string;
}) {
  const list = (
    <Tabs
      orientation="horizontal"
      accessibilityLabel={props.accessibilityLabel}
      class="flex-row items-center gap-1.5"
    >
      <Each of={props.items} key={(item) => String(item.value)}>
        {(item) => {
          const active = () => Object.is(props.value, item().value);
          return (
            <Tab
              testID={item().testID}
              selected={active()}
              accessibilityLabel={item().label}
              hitSlop={compact() ? { top: 4, bottom: 4 } : undefined}
              onPress={() => props.onChange(item().value)}
              class={`group h-9 flex-row items-center justify-center rounded-full px-3.5 active:opacity-80 ${
                active() ? "bg-primary" : "bg-muted"
              }`}
            >
              <Text
                class="text-xs font-medium"
                style={{
                  color: active()
                    ? token("primary-foreground")
                    : token("muted-foreground"),
                }}
              >
                {item().label}
              </Text>
            </Tab>
          );
        }}
      </Each>
    </Tabs>
  );
  if (compact()) {
    return (
      <Scroll
        testID={props.testID}
        horizontal
        scrollbar={false}
        class="w-full"
      >
        <View class="pr-1">{list}</View>
      </Scroll>
    );
  }
  return (
    <View testID={props.testID} class="w-full">
      {list}
    </View>
  );
}

/** Mutually exclusive options using the framework RadioGroup/Radio behavior. */
export function ChoiceGroup<T extends string | number | boolean | null>(props: {
  items: { value: T; label: string; testID?: string; key?: string }[];
  value: T;
  onChange: (value: T) => void;
  disabled?: boolean;
  accessibilityLabel?: string;
  class?: string;
}) {
  return (
    <RadioGroup
      axis="horizontal"
      accessibilityLabel={props.accessibilityLabel}
      class={`flex-row flex-wrap gap-2 ${props.class ?? ""}`}
    >
      <Each
        of={props.items}
        key={(item) => item.key ?? String(item.value)}
      >
        {(item) => {
          const active = () => Object.is(props.value, item().value);
          return (
            <Radio
              testID={item().testID}
              checked={active()}
              disabled={props.disabled}
              accessibilityLabel={item().label}
              hitSlop={compact() ? { top: 2, bottom: 2 } : undefined}
              onChange={() => props.onChange(item().value)}
              class={`group h-10 flex-row items-center justify-center rounded-xl px-3.5 active:opacity-80 disabled:opacity-45 ${
                active() ? "bg-primary" : "bg-muted"
              }`}
            >
              <Text
                class="text-xs font-medium"
                style={{
                  color: active()
                    ? token("primary-foreground")
                    : token("muted-foreground"),
                }}
              >
                {item().label}
              </Text>
            </Radio>
          );
        }}
      </Each>
    </RadioGroup>
  );
}

/** Framework Switch with a compact label, used for boolean settings and flags. */
export function SwitchControl(props: {
  testID?: string;
  checked: boolean;
  label: string;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
  class?: string;
}) {
  return (
    <Switch
      testID={props.testID}
      checked={props.checked}
      disabled={props.disabled}
      accessibilityLabel={props.label}
      hitSlop={compact() ? 6 : undefined}
      onChange={(event: { checked: boolean }) => props.onChange(event.checked)}
      class={`flex-row items-center gap-2 active:opacity-80 ${props.class ?? ""}`}
      trackClass={`h-6 w-10 justify-center rounded-full px-0.5 ${
        props.checked ? "bg-primary" : "bg-muted"
      }`}
      thumbClass="h-5 w-5 rounded-full bg-card shadow-sm"
    >
      <Text class="text-xs font-medium text-muted-foreground">
        {props.label}
      </Text>
    </Switch>
  );
}

/** A dialog body that keeps the sheet's safe area on iOS phones. */
export function SheetPanel(props: {
  testID?: string;
  class?: string;
  fill?: boolean;
  children?: JSX.Element;
}) {
  const insets = safeAreaInsets();
  const padded = compact();
  const grow = props.fill === true || (padded && props.fill !== false);
  return (
    <View
      testID={props.testID}
      class={props.class}
      style={
        padded || grow
          ? {
              flex: grow ? 1 : undefined,
              ...(padded
                ? {
                    paddingTop: Math.max(insets().top, 12),
                    paddingBottom: Math.max(insets().bottom, 12),
                    paddingLeft: Math.max(insets().left, 16),
                    paddingRight: Math.max(insets().right, 16),
                  }
                : {}),
            }
          : undefined
      }
    >
      {props.children}
    </View>
  );
}

export function Field(props: {
  label: string;
  value: string;
  placeholder?: string;
  testID?: string;
  hint?: string;
  multiline?: boolean;
  masked?: boolean;
  minHeight?: number;
  hideLabel?: boolean;
  readOnly?: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <View class={compact() ? "gap-1" : "gap-1.5"}>
      {props.hideLabel ? null : (
        <Text class="text-xs font-medium text-muted-foreground">{props.label}</Text>
      )}
      <Input
        testID={props.testID}
        accessibilityLabel={props.label}
        value={props.value}
        placeholder={props.placeholder}
        masked={props.masked ?? false}
        multiline={props.multiline ?? false}
        readonly={props.readOnly ?? false}
        autoCapitalize="none"
        autoCorrect={false}
        ios={{ keyboardAppearance: colorScheme() }}
        onChange={(event: { value: string }) => props.onChange(event.value)}
        class={`w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground ${
          props.readOnly ? "text-muted-foreground" : ""
        }`}
        style={props.multiline ? { minHeight: props.minHeight ?? 92 } : undefined}
      />
    </View>
  );
}

export function SectionCard(props: {
  title?: string;
  description?: string;
  action?: JSX.Element;
  class?: string;
  children?: JSX.Element;
}) {
  return (
    <View
      class={`border border-border bg-card ${
        compact() ? "gap-3 rounded-xl p-3.5" : "gap-3 rounded-2xl p-4"
      } ${props.class ?? ""}`}
    >
      {props.title || props.action ? (
        <View class="flex-row items-start justify-between gap-3">
          <View class="flex-1">
            {props.title ? (
              <Text class="text-sm font-semibold text-card-foreground">
                {props.title}
              </Text>
            ) : null}
          </View>
          {props.action ?? null}
        </View>
      ) : null}
      {props.children}
    </View>
  );
}

export function CollapsibleCard(props: {
  title: string;
  description?: string;
  testID?: string;
  toggleTestID?: string;
  action?: JSX.Element;
  defaultOpen?: boolean;
  openSignal?: Signal<boolean>;
  advanced?: boolean;
  badge?: string;
  class?: string;
  children?: JSX.Element;
}) {
  const localOpen = signal(props.defaultOpen ?? false);
  const open = props.openSignal ?? localOpen;
  return (
    <View
      testID={props.testID}
      class={`border border-border bg-card ${
        compact() ? "rounded-xl p-3.5" : "rounded-2xl p-4"
      } ${props.class ?? ""}`}
    >
      <Collapsible
        open={open()}
        class="gap-3"
        content={<View class="gap-3">{props.children}</View>}
      >
        <View class="flex-row flex-wrap items-center justify-between gap-3">
          <View class="flex-1" style={{ minWidth: 140 }}>
            <View class="flex-row flex-wrap items-center gap-2">
              <Text class="text-sm font-semibold text-card-foreground">
                {props.title}
              </Text>
              {props.advanced ? (
                <Badge tone="outline">
                  <Text class="text-xs">高级</Text>
                </Badge>
              ) : null}
              {props.badge ? (
                <Badge tone="secondary">
                  <Text class="text-xs">{props.badge}</Text>
                </Badge>
              ) : null}
            </View>
          </View>
          <View class="flex-row flex-wrap items-center gap-2">
            {props.action ?? null}
            <ActionButton
              testID={props.toggleTestID}
              label={open() ? "收起" : "展开"}
              tone="outline"
              expanded={open()}
              onPress={() => open.update((value) => !value)}
            />
          </View>
        </View>
      </Collapsible>
    </View>
  );
}


/** Desktop/web page header for NavPage.header (native platforms use the system header). */
export function DesktopNavHeader(props: {
  title: string;
  onBack?: () => void;
  backTestID?: string;
  backLabel?: string;
  actions?: JSX.Element;
  testID?: string;
}) {
  return (
    <View
      testID={props.testID}
      class="flex-row items-center gap-3 border-b border-border bg-card px-4 py-3"
    >
      {props.onBack ? (
        <ActionButton
          testID={props.backTestID}
          label={props.backLabel ?? "← 返回"}
          tone="ghost"
          onPress={props.onBack}
        />
      ) : null}
      <Text
        class="flex-1 text-base font-semibold text-card-foreground"
        style={{ numberOfLines: 1 }}
      >
        {props.title}
      </Text>
      {props.actions ?? null}
    </View>
  );
}

export function PageScaffold(props: {
  title: string;
  description?: string;
  eyebrow?: string;
  actions?: JSX.Element;
  testID?: string;
  maxWidth?: number;
  footer?: JSX.Element;
  hideHeader?: boolean;
  children?: JSX.Element;
}) {
  const maxWidth = props.maxWidth ?? 880;
  return (
    <View class="flex-1 flex-col">
      <Scroll class="flex-1" keyboardDismissMode="on-drag" keyboardShouldPersistTaps="handled">
        <View
          testID={props.testID}
          class={compact() ? "gap-3" : "gap-4"}
          style={{
            alignSelf: "center",
            width: "100%",
            maxWidth,
            paddingLeft: compact() ? 16 : 28,
            paddingRight: compact() ? 16 : 28,
            paddingTop: compact() ? 12 : 20,
            paddingBottom: props.footer ? 24 : compact() ? 72 : 80,
          }}
        >
          {props.children}
        </View>
      </Scroll>
      {props.footer ? (
        <View class="border-t border-border bg-card">
          <View
            class="gap-2"
            style={{
              alignSelf: "center",
              width: "100%",
              maxWidth,
              paddingLeft: compact() ? 16 : 32,
              paddingRight: compact() ? 16 : 32,
              paddingTop: 12,
              paddingBottom: compact() ? 12 : 16,
            }}
          >
            {props.footer}
          </View>
        </View>
      ) : null}
    </View>
  );
}

export function SaveBar(props: { children?: JSX.Element }) {
  return (
    <View
      class={
        compact()
          ? "flex-col items-stretch gap-2"
          : "flex-row flex-wrap items-center justify-between gap-3"
      }
    >
      {props.children}
    </View>
  );
}

export function PageHeader(props: {
  title: string;
  description?: string;
  eyebrow?: string;
  children?: JSX.Element;
}) {
  return (
    <View class="flex-row flex-wrap items-start justify-between gap-4">
      <View class="flex-1 gap-1.5" style={{ minWidth: 220 }}>
        {props.eyebrow ? (
          <Text class="text-xs font-medium text-muted-foreground">
            {props.eyebrow}
          </Text>
        ) : null}
        <Text
          class={compact() ? "text-xl font-semibold text-foreground" : "text-2xl font-semibold text-foreground"}
        >
          {props.title}
        </Text>
        {props.description ? (
          <Text
            class="text-sm text-muted-foreground"
            style={compact() ? { numberOfLines: 2 } : undefined}
          >
            {props.description}
          </Text>
        ) : null}
      </View>
      {props.children ? (
        <View class="flex-row flex-wrap items-center gap-2">{props.children}</View>
      ) : null}
    </View>
  );
}

const BADGE_TONES: Record<string, string> = {
  muted: "bg-muted text-muted-foreground",
  primary: "bg-primary text-primary-foreground",
  secondary: "bg-secondary text-secondary-foreground",
  outline: "border border-border bg-transparent text-muted-foreground",
  destructive: "bg-destructive text-primary-foreground",
};

export function Badge(props: {
  tone?: "muted" | "primary" | "secondary" | "outline" | "destructive";
  testID?: string;
  class?: string;
  children?: JSX.Element;
}) {
  const tone = props.tone ?? "muted";
  return (
    <View
      testID={props.testID}
      class={`rounded-full px-2.5 py-1 ${BADGE_TONES[tone]} ${props.class ?? ""}`}
    >
      {props.children}
    </View>
  );
}

export function TagList(props: { tags: string[] }) {
  return (
    <View class="flex-row flex-wrap gap-1.5">
      <Each of={props.tags} key="index">
        {(tag) => (
          <View class="rounded-full border border-border bg-background px-2.5 py-1">
            <Text class="text-xs text-muted-foreground">{tag()}</Text>
          </View>
        )}
      </Each>
    </View>
  );
}

export function NoticeBar(props: {
  message: string;
  tone?: "info" | "error";
  testID?: string;
}) {
  const error = props.tone === "error";
  return (
    <If when={props.message}>
      {(message) => (
        <View
          testID={props.testID}
          class={`rounded-xl border px-3.5 py-2.5 ${
            error ? "border-destructive bg-card" : "border-border bg-secondary"
          }`}
        >
          <Text
            class={`text-xs ${
              error ? "text-destructive" : "text-secondary-foreground"
            }`}
          >
            {message()}
          </Text>
        </View>
      )}
    </If>
  );
}

export function EmptyState(props: {
  glyph?: string;
  title: string;
  description?: string;
  children?: JSX.Element;
  class?: string;
}) {
  return (
    <View
      class={`items-center justify-center gap-2.5 px-8 ${
        compact() ? "py-7" : "py-10"
      } ${props.class ?? ""}`}
    >
      <View class="h-12 w-12 items-center justify-center rounded-2xl border border-border bg-card">
        <Text class="text-lg text-muted-foreground">{props.glyph ?? "✦"}</Text>
      </View>
      <Text class="text-base font-medium text-foreground">{props.title}</Text>
      {props.children}
    </View>
  );
}

type ButtonTone = "primary" | "secondary" | "muted" | "destructive" | "outline" | "ghost";
type ButtonSize = "sm" | "md" | "lg";

const BUTTON_TONES: Record<ButtonTone, { box: string; text: string }> = {
  primary: { box: "bg-primary", text: "text-primary-foreground" },
  secondary: { box: "bg-secondary", text: "text-secondary-foreground" },
  muted: { box: "bg-muted", text: "text-foreground" },
  destructive: { box: "bg-destructive", text: "text-primary-foreground" },
  outline: { box: "border border-border bg-card", text: "text-foreground" },
  ghost: { box: "bg-transparent", text: "text-muted-foreground" },
};


export const MENU_ITEM_CLASS =
  "rounded-lg px-3 py-2 text-sm text-card-foreground hover:bg-muted active:opacity-80";

export interface MenuAction {
  id: string;
  label: string;
  testID?: string;
  destructive?: boolean;
  disabled?: boolean;
  symbol?: string;
}

/** A compact overflow menu: the native system menu on mobile, framework Menu elsewhere. */
export function MoreMenu(props: {
  testID?: string;
  accessibilityLabel?: string;
  disabled?: boolean;
  label?: string;
  tone?: ButtonTone;
  size?: ButtonSize;
  class?: string;
  items: MenuAction[];
  onSelect: (id: string) => void;
}) {
  const label = props.label ?? "⋯";
  const tone = BUTTON_TONES[props.tone ?? "outline"];
  const size = props.size ?? "sm";
  const sizing = size === "lg" ? "h-10 px-5" : size === "md" ? "h-9 px-4" : "h-8 px-3";
  const textSize = size === "lg" || size === "md" ? "text-sm" : "text-xs";
  if (nativeIOSHeader()) {
    return (
      <MenuButton
        testID={props.testID}
        accessibilityLabel={props.accessibilityLabel ?? "更多操作"}
        disabled={props.disabled}
        items={props.items.map((item) => ({
          id: item.id,
          label: item.label,
          destructive: item.destructive,
          disabled: item.disabled,
          icon: item.symbol,
        }))}
        onSelect={(event) => props.onSelect(event.id)}
        class={`items-center justify-center rounded-xl active:opacity-80 disabled:opacity-45 ${sizing} ${tone.box} ${props.class ?? ""}`}
      >
        <Text class={`${textSize} font-medium ${tone.text}`}>{label}</Text>
      </MenuButton>
    );
  }
  return (
    <Menu
      placement="bottom"
      align="end"
      popupClass="min-w-48 rounded-xl border border-border bg-card p-1.5"
      trigger={
        <ActionButton
          testID={props.testID}
          label={label}
          tone={props.tone ?? "outline"}
          size={props.size}
          disabled={props.disabled}
          accessibilityLabel={props.accessibilityLabel ?? "更多操作"}
          class={props.class}
        />
      }
    >
      <Each of={props.items} key={(item) => item.id}>
        {(item) => (
          <MenuItem
            testID={item().testID}
            disabled={item().disabled}
            destructive={item().destructive}
            onSelect={() => props.onSelect(item().id)}
            class={`${MENU_ITEM_CLASS} ${
              item().destructive
                ? "data-destructive:text-destructive data-destructive:hover:bg-destructive/10"
                : ""
            }`}
          >
            <Text
              class={`text-sm ${
                item().destructive
                  ? "text-destructive"
                  : "text-card-foreground"
              }`}
            >
              {item().label}
            </Text>
          </MenuItem>
        )}
      </Each>
    </Menu>
  );
}

/** Global transient feedback, rendered above every tab and dialog. */
export function ToastHost() {
  const insets = safeArea;
  return (
    <View
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        top: (compact() ? insets().top : 16) + 8,
        bottom: 0,
        zIndex: 9999,
        flexDirection: "column",
        alignItems: "center",
        pointerEvents: "none",
      }}
    >
      <View
        class="gap-2 items-center"
        style={{ width: compact() ? "90%" : 360, pointerEvents: "none" }}
      >
        <Each of={toasts()} key={(item) => item.id}>
          {(item) => (
            <View
              testID={item().testID}
              role="alert"
              accessibilityLabel={item().message}
              class={`w-full rounded-xl border px-3.5 py-2.5 shadow-sm ${
                item().tone === "error"
                  ? "border-destructive bg-card"
                  : "border-border bg-card"
              }`}
            >
              <Text
                class={`text-xs ${
                  item().tone === "error"
                    ? "text-destructive"
                    : "text-card-foreground"
                }`}
              >
                {item().message}
              </Text>
            </View>
          )}
        </Each>
      </View>
    </View>
  );
}

export function ActionButton(props: {
  label: string;
  testID?: string;
  tone?: ButtonTone;
  size?: ButtonSize;
  disabled?: boolean;
  selected?: boolean;
  expanded?: boolean;
  accessibilityLabel?: string;
  hitSlop?: number | { top?: number; right?: number; bottom?: number; left?: number };
  onPress?: () => void;
  class?: string;
}) {
  const tone = BUTTON_TONES[props.tone ?? "muted"];
  const size = props.size ?? "sm";
  const sizing =
    size === "lg"
      ? "h-10 px-5"
      : size === "md"
        ? "h-9 px-4"
        : "h-8 px-3";
  const textSize = size === "lg" || size === "md" ? "text-sm" : "text-xs";
  const hasState =
    props.selected !== undefined || props.expanded !== undefined;
  return (
    <Button
      testID={props.testID}
      disabled={props.disabled}
      accessibilityLabel={props.accessibilityLabel ?? props.label}
      hitSlop={
        props.hitSlop ??
        (compact() ? { top: 6, bottom: 6, left: 2, right: 2 } : undefined)
      }
      accessibilityState={
        hasState
          ? {
              selected: props.selected,
              expanded: props.expanded,
            }
          : undefined
      }
      onPress={props.onPress}
      class={`items-center justify-center rounded-xl active:opacity-80 disabled:opacity-45 ${sizing} ${tone.box} ${props.class ?? ""}`}
    >
      <Text class={`${textSize} font-medium ${tone.text}`}>{props.label}</Text>
    </Button>
  );
}
