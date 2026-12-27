import { colorScheme, computed, List, safeArea, safeAreaInsets, Scroll, signal, Text, token, View } from "nsh";
import type { JSX, Signal } from "nsh";
import { dismissToast, toasts } from "../toast";
import { AppIcon, type IconName } from "../icons";
import {
  AlertDialog,
  Button,
  Collapsible,
  Dialog,
  Input,
  Menu,
  MenuButton,
  MenuItem,
  Radio,
  RadioGroup,
  Select,
  Switch,
  Tab,
  Tabs,
} from "nsh/base";
import type { SelectEntry } from "nsh/base";
import {
  DIALOG_WIDTHS,
  isCompact,
  pageSpacing,
  usesNativeMenu,
  usesNativeSheet,
  type DialogSize,
} from "../adaptation";


/** Native system confirmation for destructive actions. */
export async function confirmDelete(options: {
  title?: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
}): Promise<boolean> {
  const result = await AlertDialog.show({
    title: options.title ?? "确认删除",
    description: options.description ?? null,
    actions: [
      { id: "cancel", label: options.cancelLabel ?? "取消", role: "cancel" },
      { id: "delete", label: options.confirmLabel ?? "删除", role: "destructive" },
    ],
  });
  return result.action === "delete";
}

/** Shared modal surface: pageSheet on real iOS, centered dialog elsewhere. */
export function AppDialog(props: {
  open: boolean;
  testID: string;
  accessibilityLabel: string;
  onCancel: () => void;
  /** Width token; compact hosts and native sheets fill the available width. */
  size: DialogSize;
  panelTestID?: string;
  panelClass?: string;
  children?: JSX.Element;
}) {
  const sheet = usesNativeSheet();
  const compact = () => isCompact();
  const defaultClass = "gap-4 rounded-2xl border border-border bg-card p-4";
  return (
    <Dialog
      open={props.open}
      animation="fade"
      presentation={sheet ? "pageSheet" : undefined}
      grabber={sheet}
      testID={props.testID}
      accessibilityLabel={props.accessibilityLabel}
      onCancel={props.onCancel}
      onOpenChange={(event) => {
        if (!event.open) props.onCancel();
      }}
      class={sheet ? "bg-card" : `w-full ${defaultClass}`}
      style={
        sheet
          ? { width: "100%", flex: 1 }
          : {
              width: compact() ? "100%" : DIALOG_WIDTHS[props.size],
              maxWidth: compact() ? undefined : "94%",
              maxHeight: "82%",
              alignSelf: "center",
              marginTop: compact() ? 24 : 48,
            }
      }
      backdropClass="bg-black/30"
    >
      <SheetPanel
        testID={props.panelTestID}
        class={props.panelClass ?? "gap-4"}
        fill={sheet}
      >
        {props.children}
      </SheetPanel>
    </Dialog>
  );
}

/** Scrollable dialog body: fills compact dialogs, capped on larger screens. */
export function DialogScroll(props: { children?: JSX.Element }) {
  return (
    <Scroll
      class={isCompact() ? "flex-1" : ""}
      style={isCompact() ? undefined : { maxHeight: 600 }}
      keyboardDismissMode="on-drag"
      keyboardShouldPersistTaps="handled"
    >
      {props.children}
    </Scroll>
  );
}

/** Two fields side by side on larger screens, stacked on compact. */
export function FormRow(props: {
  testID?: string;
  gap?: "sm" | "md" | "lg";
  align?: "start" | "center" | "end";
  class?: string;
  children?: JSX.Element;
}) {
  const gap = props.gap === "sm" ? "gap-2" : props.gap === "lg" ? "gap-4" : "gap-3";
  const align = props.align ? `items-${props.align}` : "";
  return (
    <View
      testID={props.testID}
      class={`${
        isCompact() ? "flex-col" : `flex-row ${align}`
      } ${gap} ${props.class ?? ""}`}
    >
      {props.children}
    </View>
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
              onPress={() => props.onChange(item().value)}
              class={`group h-9 px-3.5 flex-row items-center justify-center rounded-full active:opacity-80 ${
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
  return (
    <>
      {isCompact() ? (
        <Scroll
          testID={props.testID}
          horizontal
          scrollbar={false}
          bounces={false}
          scrollsToTop={false}
          keyboardShouldPersistTaps="handled"
          contentInset={{ left: 2, right: 2 }}
          class="w-full shrink-0"
        >
          <View class="pr-1">{list}</View>
        </Scroll>
      ) : (
        <View testID={props.testID} class="w-full">
          {list}
        </View>
      )}
    </>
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

/** A dialog body that keeps the sheet's safe area on iOS. */
export function SheetPanel(props: {
  testID?: string;
  class?: string;
  fill?: boolean;
  children?: JSX.Element;
}) {
  const insets = safeAreaInsets();
  function padded() {
    return isCompact() || usesNativeSheet();
  }
  function grow() {
    return props.fill === true || (padded() && props.fill !== false);
  }
  return (
    <View
      testID={props.testID}
      class={props.class}
      style={
        padded() || grow()
          ? {
              flex: grow() ? 1 : undefined,
              ...(padded()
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

export interface PickerSheetItem {
  value: string;
  title: string;
  disabled?: boolean;
  group?: string | null;
}

/** Native iOS pageSheet picker: system sheet/detents/grabber, native text field, native list scrolling. */
export function PickerSheet(props: {
  open: boolean;
  title: string;
  accessibilityLabel?: string;
  items: PickerSheetItem[];
  value: string | null;
  searchable?: boolean;
  searchPlaceholder?: string;
  searchTestID?: string;
  searchAccessibilityLabel?: string;
  empty?: JSX.Element;
  renderItem?: (entry: SelectEntry) => JSX.Element;
  onSelect: (value: string) => void;
  onCancel: () => void;
}) {
  const query = signal("");
  const filtered = computed(() => {
    const q = query().trim().toLowerCase();
    if (!q) return props.items;
    return props.items.filter((entry) =>
      entry.title.toLowerCase().includes(q),
    );
  });
  const insets = safeAreaInsets();
  return (
    <Dialog
      open={props.open}
      presentation="pageSheet"
      detents={["large"]}
      defaultDetent="large"
      grabber
      animation="slide"
      accessibilityLabel={props.accessibilityLabel ?? props.title}
      class="bg-card"
      style={{ width: "100%", flex: 1 }}
      backdropClass="bg-black/30"
      onCancel={props.onCancel}
      onOpenChange={(event) => {
        if (!event.open) props.onCancel();
      }}
      onOpen={() => query.set("")}
    >
      <View
        class="flex-1 bg-card"
        style={{
          paddingTop: Math.max(insets().top, 12),
          paddingBottom: Math.max(insets().bottom, 8),
        }}
      >
        <View class="gap-2 px-4 pb-2">
          <Text
            role="header"
            class="text-base font-semibold text-card-foreground"
          >
            {props.title}
          </Text>
          {props.searchable ? (
            <Input
              testID={props.searchTestID}
              accessibilityLabel={
                props.searchAccessibilityLabel ??
                props.searchPlaceholder ??
                "搜索"
              }
              value={query()}
              placeholder={props.searchPlaceholder ?? "搜索"}
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="search"
              ios={{ keyboardAppearance: colorScheme() }}
              onChange={(event: { value: string }) => query.set(event.value)}
              class="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground"
            />
          ) : null}
        </View>
        <List
          class="flex-1"
          each={filtered()}
          keyExtractor={(entry) => entry.value}
          estimatedItemSize={props.renderItem ? 56 : 48}
          keyboardDismissMode="on-drag"
          keyboardShouldPersistTaps="handled"
          separator={<View class="h-px bg-border/60" />}
          contentClass="pb-2"
          empty={
            props.empty ?? (
              <Text class="px-4 py-6 text-center text-sm text-muted-foreground">
                没有选项
              </Text>
            )
          }
        >
          {(entry, index) => {
            const option = () => ({
              value: entry().value,
              title: entry().title,
              disabled: entry().disabled ?? false,
              index: index(),
              group: entry().group ?? null,
            });
            return (
              <Button
                role="option"
                accessibilityLabel={entry().title}
                selected={entry().value === props.value}
                disabled={entry().disabled}
                onPress={() => props.onSelect(entry().value)}
                class={`w-full flex-row items-center bg-card active:bg-muted disabled:opacity-45 ${
                  props.renderItem ? "" : "px-4 py-3"
                }`}
              >
                {props.renderItem ? (
                  <View class="flex-1">{props.renderItem(option())}</View>
                ) : (
                  <>
                    <Text
                      class="flex-1 text-sm text-card-foreground"
                      style={{ numberOfLines: 1 }}
                    >
                      {entry().title}
                    </Text>
                    {entry().value === props.value ? (
                      <Text class="text-sm font-semibold text-primary">✓</Text>
                    ) : null}
                  </>
                )}
              </Button>
            );
          }}
        </List>
      </View>
    </Dialog>
  );
}

export interface AppSelectItem {
  value: string;
  title: string;
  disabled?: boolean;
  group?: string | null;
}

/** Short option lists use the native system menu instead of a full picker sheet. */
const SELECT_NATIVE_MENU_MAX = 8;

/**
 * App-level select field. On mobile, short lists open a native system menu;
 * longer or searchable lists open a native iOS pageSheet picker. Elsewhere
 * and in tests it falls back to the framework Select so desktop/web behavior
 * and testIDs stay.
 */
export function AppSelect(props: {
  testID?: string;
  triggerTestID?: string;
  items: AppSelectItem[];
  value: string | null;
  accessibilityLabel: string;
  pickerTitle?: string;
  placeholder?: string;
  triggerLabel?: string;
  trigger?: JSX.Element;
  triggerContent?: JSX.Element;
  triggerClass?: string;
  triggerTone?: ButtonTone;
  triggerSize?: ButtonSize;
  disabled?: boolean;
  searchable?: boolean;
  searchPlaceholder?: string;
  searchTestID?: string;
  searchAccessibilityLabel?: string;
  empty?: JSX.Element;
  renderItem?: (entry: SelectEntry) => JSX.Element;
  onChange: (event: { value: string | null }) => void;
}) {
  const open = signal(false);
  const selected = computed(
    () => props.items.find((item) => item.value === props.value) ?? null,
  );
  const displayLabel = computed(() => {
    if (props.triggerLabel) return props.triggerLabel;
    const current = selected();
    if (current) return current.title;
    return props.placeholder ?? props.accessibilityLabel;
  });
  const close = () => {
    open.set(false);
  };
  if (usesNativeMenu() && props.items.length <= SELECT_NATIVE_MENU_MAX) {
    return (
      <View testID={props.testID}>
        <MenuButton
          testID={props.triggerTestID}
          disabled={props.disabled}
          accessibilityLabel={props.accessibilityLabel}
          title={props.pickerTitle ?? null}
          items={props.items.map((item, index) => ({
            id: String(index),
            label: item.title,
            checked: item.value === props.value,
            disabled: item.disabled,
          }))}
          onSelect={(event) => {
            const item = props.items[Number(event.id)];
            if (item && !item.disabled) props.onChange({ value: item.value });
          }}
          class={`w-full flex-row items-center justify-between gap-2 rounded-xl border border-border bg-card px-3 active:bg-muted disabled:opacity-45 ${props.triggerClass ?? ""}`}
          style={{ minHeight: 36 }}
        >
          {props.triggerContent ? (
            <View class="flex-1">{props.triggerContent}</View>
          ) : (
            <Text
              class="flex-1 text-sm font-medium text-card-foreground"
              style={{ numberOfLines: 1 }}
            >
              {displayLabel()}
            </Text>
          )}
          <Text class="text-xs text-muted-foreground">▾</Text>
        </MenuButton>
      </View>
    );
  }
  if (!usesNativeSheet()) {
    const fallbackTrigger = props.trigger ?? (
      <ActionButton
        testID={props.triggerTestID}
        label={displayLabel()}
        tone={props.triggerTone ?? "outline"}
        size={props.triggerSize}
        disabled={props.disabled}
        accessibilityLabel={props.accessibilityLabel}
      />
    );
    return (
      <Select
        testID={props.testID}
        items={props.items.map((item) => ({
          value: item.value,
          title: item.title,
          disabled: item.disabled,
          group: item.group,
        }))}
        value={props.value}
        disabled={props.disabled}
        accessibilityLabel={props.accessibilityLabel}
        placeholder={props.placeholder}
        searchable={props.searchable}
        searchTestID={props.searchTestID}
        searchAccessibilityLabel={props.searchAccessibilityLabel}
        searchPlaceholder={props.searchPlaceholder}
        empty={props.empty}
        renderItem={props.renderItem}
        popupClass="min-w-56 rounded-xl border border-border bg-card p-1.5"
        searchClass="mx-1 mt-1 rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
        itemClass="group rounded-xl focus:bg-muted selected:bg-muted"
        trigger={fallbackTrigger}
        onChange={props.onChange}
      />
    );
  }
  return (
    <View testID={props.testID}>
      <Button
        testID={props.triggerTestID}
        disabled={props.disabled}
        accessibilityLabel={props.accessibilityLabel}
        accessibilityState={{ expanded: open() }}
        onPress={() => open.set(true)}
        class={`w-full flex-row items-center justify-between gap-2 rounded-xl border border-border bg-card px-3 active:bg-muted disabled:opacity-45 ${props.triggerClass ?? ""}`}
        style={{ minHeight: 36 }}
      >
        {props.triggerContent ? (
          <View class="flex-1">{props.triggerContent}</View>
        ) : (
          <Text
            class="flex-1 text-sm font-medium text-card-foreground"
            style={{ numberOfLines: 1 }}
          >
            {displayLabel()}
          </Text>
        )}
        <Text class="text-xs text-muted-foreground">▾</Text>
      </Button>
      <PickerSheet
        open={open()}
        title={props.pickerTitle ?? props.accessibilityLabel}
        accessibilityLabel={props.accessibilityLabel}
        items={props.items}
        value={props.value}
        searchable={props.searchable}
        searchPlaceholder={props.searchPlaceholder}
        searchTestID={props.searchTestID}
        searchAccessibilityLabel={props.searchAccessibilityLabel}
        empty={props.empty}
        renderItem={props.renderItem}
        onSelect={(value) => {
          close();
          props.onChange({ value });
        }}
        onCancel={close}
      />
    </View>
  );
}

export function Field(props: {
  label: string;
  value: string;
  placeholder?: string;
  testID?: string;
  multiline?: boolean;
  masked?: boolean;
  minHeight?: number;
  hideLabel?: boolean;
  readOnly?: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <View class="gap-1.5">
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
  action?: JSX.Element;
  class?: string;
  children?: JSX.Element;
}) {
  return (
    <View
      class={`gap-3 rounded-2xl border border-border bg-card p-4 ${props.class ?? ""}`}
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
      class={`rounded-2xl border border-border bg-card p-4 ${props.class ?? ""}`}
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
  leading?: JSX.Element;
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
      {props.leading ?? null}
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
  testID?: string;
  maxWidth?: number;
  footer?: JSX.Element;
  children?: JSX.Element;
}) {
  const maxWidth = props.maxWidth ?? 880;
  const spacing = pageSpacing;
  return (
    <View class="flex-1 flex-col">
      <Scroll class="flex-1" keyboardDismissMode="on-drag" keyboardShouldPersistTaps="handled">
        <View
          testID={props.testID}
          class={spacing().gapClass}
          style={{
            alignSelf: "center",
            width: "100%",
            maxWidth,
            paddingLeft: spacing().x,
            paddingRight: spacing().x,
            paddingTop: spacing().top,
            paddingBottom: props.footer ? spacing().bottomWithFooter : spacing().bottom,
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
              paddingLeft: spacing().footerX,
              paddingRight: spacing().footerX,
              paddingTop: spacing().footerTop,
              paddingBottom: spacing().footerBottom,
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
        isCompact()
          ? "flex-col items-stretch gap-2"
          : "flex-row flex-wrap items-center justify-between gap-3"
      }
    >
      {props.children}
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
  icon?: IconName;
  title: string;
  children?: JSX.Element;
  class?: string;
}) {
  return (
    <View
      class={`items-center justify-center gap-2.5 px-8 py-10 ${props.class ?? ""}`}
    >
      <View class="h-12 w-12 items-center justify-center rounded-2xl border border-border bg-card">
        <AppIcon name={props.icon ?? "sparkles"} size={20} />
      </View>
      <Text class="text-base font-medium text-foreground">{props.title}</Text>
      {props.children}
    </View>
  );
}

type ButtonTone = "primary" | "secondary" | "muted" | "destructive" | "outline" | "ghost";
type ButtonSize = "sm" | "md" | "lg";

const BUTTON_TONES: Record<
  ButtonTone,
  { box: string; text: string; icon: Parameters<typeof token>[0] }
> = {
  primary: { box: "bg-primary", text: "text-primary-foreground", icon: "primary-foreground" },
  secondary: { box: "bg-secondary", text: "text-secondary-foreground", icon: "secondary-foreground" },
  muted: { box: "bg-muted", text: "text-foreground", icon: "foreground" },
  destructive: { box: "bg-destructive", text: "text-primary-foreground", icon: "primary-foreground" },
  outline: { box: "border border-border bg-card", text: "text-foreground", icon: "foreground" },
  ghost: { box: "bg-transparent", text: "text-muted-foreground", icon: "muted-foreground" },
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
  icon?: IconName;
  tone?: ButtonTone;
  size?: ButtonSize;
  class?: string;
  items: MenuAction[];
  onSelect: (id: string) => void;
}) {
  const label = props.label;
  const icon = props.icon ?? (label ? undefined : "more");
  const tone = BUTTON_TONES[props.tone ?? "outline"];
  const size = props.size ?? "sm";
  const sizing = size === "lg" ? "h-10 px-5" : size === "md" ? "h-9 px-4" : "h-8 px-3";
  const textSize = size === "lg" || size === "md" ? "text-sm" : "text-xs";
  if (usesNativeMenu()) {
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
        {icon ? (
          <AppIcon name={icon} size={size === "sm" ? 16 : 18} color={token(tone.icon)} />
        ) : (
          <Text class={`${textSize} font-medium ${tone.text}`}>{label}</Text>
        )}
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
          label={label ?? props.accessibilityLabel ?? "更多操作"}
          icon={icon}
          hideLabel={!!icon}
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
        top: (isCompact() ? insets().top : 16) + 8,
        bottom: 0,
        zIndex: 9999,
        flexDirection: "column",
        alignItems: "center",
        pointerEvents: "none",
      }}
    >
      <View
        class="gap-2 items-center"
        style={{ width: isCompact() ? "90%" : 360, pointerEvents: "none" }}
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
  icon?: IconName;
  hideLabel?: boolean;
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
  // Read props inside closures so tone/size changes from callers stay reactive.
  const tone = () => BUTTON_TONES[props.tone ?? "muted"];
  const size = () => props.size ?? "sm";
  const sizing = () =>
    size() === "lg"
      ? "h-10 px-5"
      : size() === "md"
        ? "h-9 px-4"
        : "h-8 px-3";
  const textSize = () => (size() === "lg" || size() === "md" ? "text-sm" : "text-xs");
  const hasState = () =>
    props.selected !== undefined || props.expanded !== undefined;
  return (
    <Button
      testID={props.testID}
      disabled={props.disabled}
      accessibilityLabel={props.accessibilityLabel ?? props.label}
      hitSlop={props.hitSlop}
      accessibilityState={
        hasState()
          ? {
              selected: props.selected,
              expanded: props.expanded,
            }
          : undefined
      }
      onPress={props.onPress}
      class={`items-center justify-center rounded-xl active:opacity-80 disabled:opacity-45 ${sizing()} ${tone().box} ${props.class ?? ""}`}
    >
      {props.icon ? (
        <AppIcon
          name={props.icon}
          size={size() === "sm" ? 15 : 18}
          color={token(tone().icon)}
        />
      ) : null}
      {props.hideLabel ? null : (
        <Text class={`${textSize()} font-medium ${tone().text}`}>{props.label}</Text>
      )}
    </Button>
  );
}
