import { computed, Scroll, signal, Text, token, windowSize, View } from "nsh";
import type { JSX, Signal } from "nsh";
import { Button, Input } from "nsh/base";

export const compact = computed(() => windowSize().width < 760);
export const medium = computed(() => windowSize().width < 1040);
export const wide = computed(() => windowSize().width >= 1180);

export function Field(props: {
  label: string;
  value: string;
  placeholder?: string;
  testID?: string;
  hint?: string;
  multiline?: boolean;
  masked?: boolean;
  minHeight?: number;
  onChange: (value: string) => void;
}) {
  return (
    <View class="gap-1.5">
      <Text class="text-xs font-medium text-muted-foreground">{props.label}</Text>
      <Input
        testID={props.testID}
        accessibilityLabel={props.label}
        value={props.value}
        placeholder={props.placeholder}
        masked={props.masked ?? false}
        multiline={props.multiline ?? false}
        autoCapitalize="none"
        autoCorrect={false}
        onChange={(event: { value: string }) => props.onChange(event.value)}
        class="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground"
        style={props.multiline ? { minHeight: props.minHeight ?? 92 } : undefined}
      />
      {props.hint ? (
        <Text class="text-xs text-muted-foreground">{props.hint}</Text>
      ) : null}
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
    <View class={`gap-4 rounded-2xl border border-border bg-card p-5 ${props.class ?? ""}`}>
      {props.title || props.description || props.action ? (
        <View class="flex-row items-start justify-between gap-4">
          <View class="flex-1 gap-1">
            {props.title ? (
              <Text class="text-base font-semibold text-card-foreground">
                {props.title}
              </Text>
            ) : null}
            {props.description ? (
              <Text class="text-xs text-muted-foreground">{props.description}</Text>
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
      class={`gap-4 rounded-2xl border border-border bg-card p-5 ${props.class ?? ""}`}
    >
      <View class="flex-row flex-wrap items-start justify-between gap-3">
        <View class="flex-1 gap-1" style={{ minWidth: 180 }}>
          <View class="flex-row flex-wrap items-center gap-2">
            <Text class="text-base font-semibold text-card-foreground">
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
          {props.description ? (
            <Text class="text-xs text-muted-foreground">
              {props.description}
            </Text>
          ) : null}
        </View>
        <View class="flex-row flex-wrap items-center gap-2">
          {props.action ?? null}
          <ActionButton
            testID={props.toggleTestID}
            label={open() ? "收起" : "展开"}
            tone="outline"
            onPress={() => open.update((value) => !value)}
          />
        </View>
      </View>
      {open() ? <View class="gap-4">{props.children}</View> : null}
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
      <Scroll class="flex-1">
        <View
          testID={props.testID}
          class="gap-5"
          style={{
            alignSelf: "center",
            width: "100%",
            maxWidth,
            paddingLeft: compact() ? 16 : 32,
            paddingRight: compact() ? 16 : 32,
            paddingTop: props.hideHeader ? (compact() ? 12 : 16) : compact() ? 20 : 32,
            paddingBottom: props.footer ? 24 : 96,
          }}
        >
          {props.hideHeader ? null : (
            <PageHeader
              title={props.title}
              description={props.description}
              eyebrow={props.eyebrow}
            >
              {props.actions}
            </PageHeader>
          )}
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
    <View class="flex-row flex-wrap items-center justify-between gap-3">
      {props.children}
    </View>
  );
}

export function SegmentedChoice<T extends string | number>(props: {
  items: { value: T; label: string; testID?: string; detail?: string }[];
  value: T;
  onChange: (value: T) => void;
  disabled?: boolean;
  class?: string;
}) {
  return (
    <View class={`flex-row flex-wrap gap-2 ${props.class ?? ""}`}>
      <Each of={props.items} key={(item) => String(item.value)}>
        {(item) => (
          <Button
            testID={item().testID}
            disabled={props.disabled}
            accessibilityLabel={item().label}
            accessibilityState={{ selected: props.value === item().value }}
            onPress={() => props.onChange(item().value)}
            class={`h-10 items-center justify-center rounded-xl px-3.5 active:opacity-80 disabled:opacity-45 ${
              props.value === item().value ? "bg-primary" : "bg-muted"
            }`}
          >
            <Text
              class="text-xs font-medium"
              style={{
                color:
                  props.value === item().value
                    ? token("primary-foreground")
                    : token("muted-foreground"),
              }}
            >
              {item().label}
            </Text>
          </Button>
        )}
      </Each>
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
          <Text class="text-sm text-muted-foreground">{props.description}</Text>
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
    <View class={`items-center justify-center gap-2.5 px-8 py-10 ${props.class ?? ""}`}>
      <View class="h-12 w-12 items-center justify-center rounded-2xl border border-border bg-card">
        <Text class="text-lg text-muted-foreground">{props.glyph ?? "✦"}</Text>
      </View>
      <Text class="text-base font-medium text-foreground">{props.title}</Text>
      {props.description ? (
        <Text class="text-center text-xs text-muted-foreground">
          {props.description}
        </Text>
      ) : null}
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

export function ActionButton(props: {
  label: string;
  testID?: string;
  tone?: ButtonTone;
  size?: ButtonSize;
  disabled?: boolean;
  selected?: boolean;
  expanded?: boolean;
  accessibilityLabel?: string;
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
