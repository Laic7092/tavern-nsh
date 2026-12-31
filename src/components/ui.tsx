import { colorScheme, computed, List, Overlay, reduceMotion, safeArea, safeAreaInsets, signal, Text, token, View } from "nsh";
import type { JSX, Signal } from "nsh";
import { dismissToast, toasts } from "../toast";
import { AppIcon, type IconName } from "../icons";
import { AlertDialog, Button, Collapsible, ContextMenu, Dialog, Input, Menu, MenuButton, MenuItem, Radio, RadioGroup, Select, Switch, Toast, ToastStack } from "nsh/base";
import type { SelectEntry } from "nsh/base";
import { dialogAnimation, isCompact, usesLiquidGlass, usesNativeMenu, usesNativeSheet, usesPageSafeArea } from "../adaptation";
import { chrome, continuous, control, layout, surface, tile, tileColor, type, type TileTone } from "../styles";
import { selectionHaptic } from "../haptics";
export type { TileTone } from "../styles";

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

/** Group header above a card / list section. */
export function SectionHeader(props: {
  title: string;
  subtitle?: string;
  action?: JSX.Element;
  class?: string;
}) {
  return (
    <View class={`${layout.rowBetween} px-1 ${props.class ?? ""}`}>
      <View class={layout.grow}>
        <Text class={type.section}>{props.title}</Text>
        {props.subtitle ? (
          <Text class={`${type.footnote} text-secondary-label`}>
            {props.subtitle}
          </Text>
        ) : null}
      </View>
      {props.action ?? null}
    </View>
  );
}

/** Tinted iOS Settings-style icon tile. */
export function IconTile(props: {
  icon: IconName;
  tone?: TileTone;
  large?: boolean;
  class?: string;
}) {
  const tone = props.tone ?? "gray";
  return (
    <View
      class={`${
        props.large ? control.iconTileLarge : tile[tone]
      } ${props.class ?? ""}`}
      style={
        props.large
          ? {
              ...continuous,
              backgroundColor: token(tone === "blue" ? "primary-soft" : "fill-tertiary"),
            }
          : continuous
      }
    >
      <AppIcon
        name={props.icon}
        size={props.large ? 20 : 16}
        color={token(
          props.large
            ? "primary"
            : (tileColor[tone] as Parameters<typeof token>[0]),
        )}
      />
    </View>
  );
}

/** Grouped inset card used by panels and sheets; iOS Settings visual grammar. */
export function GroupCard(props: {
  testID?: string;
  class?: string;
  sharedElement?: string;
  sharedBounds?: string;
  children?: JSX.Element;
}) {
  return (
    <View
      testID={props.testID}
      sharedElement={props.sharedElement}
      sharedBounds={props.sharedBounds}
      class={`${surface.card} gap-(--space-3) p-(--space-4) ${props.class ?? ""}`}
      style={continuous}
    >
      {props.children}
    </View>
  );
}

/** A rounded inset group with a section header outside the card. */
export function SettingsGroup(props: {
  title?: string;
  subtitle?: string;
  action?: JSX.Element;
  footer?: string;
  testID?: string;
  class?: string;
  children?: JSX.Element;
}) {
  return (
    <View testID={props.testID} class={`gap-2 ${props.class ?? ""}`}>
      {props.title || props.action ? (
        <View class="flex-row items-end justify-between gap-3 px-1">
          <View class="flex-1 gap-0.5">
            {props.title ? (
              <Text class={type.section}>{props.title}</Text>
            ) : null}
            {props.subtitle ? (
              <Text class={`${type.footnote} text-secondary-label`}>
                {props.subtitle}
              </Text>
            ) : null}
          </View>
          {props.action ?? null}
        </View>
      ) : null}
      <View class={`overflow-hidden ${surface.card}`} style={continuous}>{props.children}</View>
      {props.footer ? (
        <Text class={`px-1 ${type.footnote} text-secondary-label`}>
          {props.footer}
        </Text>
      ) : null}
    </View>
  );
}

/** One row of a grouped settings list, with optional leading tile and trailing control. */
export function SettingsRow(props: {
  testID?: string;
  title?: string;
  subtitle?: string;
  icon?: IconName;
  tone?: TileTone;
  trailing?: JSX.Element;
  onPress?: () => void;
  disabled?: boolean;
  divider?: boolean;
  class?: string;
  children?: JSX.Element;
}) {
  const content = (
    <View
      class={`min-h-11 flex-row items-center gap-3 px-4 py-1.5 ${props.class ?? ""}`}
    >
      {props.icon ? <IconTile icon={props.icon} tone={props.tone} /> : null}
      <View class="flex-1 gap-0.5">
        {props.title ? (
          <Text class={`${type.subhead} text-card-foreground`}>
            {props.title}
          </Text>
        ) : null}
        {props.subtitle ? (
          <Text class={`${type.footnote} text-secondary-label`}>
            {props.subtitle}
          </Text>
        ) : null}
        {props.children}
      </View>
      {props.trailing ??
        (props.onPress ? (
          <AppIcon
            name="chevronRight"
            size={13}
            color={token("tertiary-label")}
          />
        ) : null)}
    </View>
  );
  return (
    <View class="gap-0">
      {props.onPress ? (
        <Button
          testID={props.testID}
          accessibilityLabel={props.title}
          disabled={props.disabled}
          onPress={props.onPress}
          class="w-full active:bg-fill-tertiary"
        >
          {content}
        </Button>
      ) : (
        <View testID={props.testID}>{content}</View>
      )}
      {props.divider === false ? null : (
        <View
          class={
            props.icon
              ? surface.insetSeparatorWithIcon
              : surface.insetSeparator
          }
        />
      )}
    </View>
  );
}

/** One grouped iOS Settings row containing a leading label and trailing text field. */
export function SettingsFieldRow(props: {
  label: string;
  value: string;
  placeholder?: string;
  testID?: string;
  masked?: boolean;
  readOnly?: boolean;
  disabled?: boolean;
  divider?: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <View class="gap-0">
      <View class="min-h-11 flex-row items-center gap-3 px-4 py-(--space-1)">
        <Text class={`w-28 shrink-0 ${type.subhead} text-card-foreground`}>
          {props.label}
        </Text>
        <View class="flex-1">
          <Input
            testID={props.testID}
            accessibilityLabel={props.label}
            value={props.value}
            placeholder={props.placeholder}
            masked={props.masked ?? false}
            disabled={props.disabled}
            readonly={props.readOnly ?? false}
            autoCapitalize="none"
            autoCorrect={false}
            ios={{ keyboardAppearance: colorScheme() }}
            onChange={(event: { value: string }) => props.onChange(event.value)}
            class={`${control.field} ${
              props.readOnly ? control.fieldReadOnly : ""
            }`}
            style={continuous}
          />
        </View>
      </View>
      {props.divider === false ? null : (
        <View class={surface.insetSeparator} />
      )}
    </View>
  );
}

/** One grouped iOS Settings row with a leading title and trailing switch. */
export function SettingsSwitchRow(props: {
  testID?: string;
  label: string;
  description?: string;
  checked: boolean;
  disabled?: boolean;
  divider?: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <View class="gap-0">
      <View class="min-h-11 flex-row items-center gap-3 px-4 py-(--space-1)">
        <View class="flex-1 gap-0.5">
          <Text class={`${type.subhead} text-card-foreground`}>
            {props.label}
          </Text>
          {props.description ? (
            <Text class={`${type.footnote} text-secondary-label`}>
              {props.description}
            </Text>
          ) : null}
        </View>
        <SwitchControl
          testID={props.testID}
          checked={props.checked}
          label={props.label}
          hideLabel
          disabled={props.disabled}
          onChange={props.onChange}
        />
      </View>
      {props.divider === false ? null : (
        <View class={surface.insetSeparator} />
      )}
    </View>
  );
}

/** Grouped settings row whose control sits below its title (segmented choices, custom editors). */
export function SettingsOptionRow(props: {
  title: string;
  subtitle?: string;
  testID?: string;
  divider?: boolean;
  children?: JSX.Element;
}) {
  return (
    <View testID={props.testID} class="gap-0">
      <View class="gap-(--space-2) px-(--space-4) py-(--space-3)">
        <View class="gap-0.5">
          <Text class={`${type.subhead} text-card-foreground`}>
            {props.title}
          </Text>
          {props.subtitle ? (
            <Text class={`${type.footnote} text-secondary-label`}>
              {props.subtitle}
            </Text>
          ) : null}
        </View>
        {props.children}
      </View>
      {props.divider === false ? null : (
        <View class={surface.insetSeparator} />
      )}
    </View>
  );
}

/** A tappable grouped disclosure section, matching iOS Settings expandable cards. */
export function SettingsDisclosure(props: {
  title: string;
  subtitle?: string;
  testID?: string;
  toggleTestID?: string;
  defaultOpen?: boolean;
  openSignal?: Signal<boolean>;
  footer?: string;
  children?: JSX.Element;
}) {
  const localOpen = signal(props.defaultOpen ?? false);
  const open = props.openSignal ?? localOpen;
  return (
    <View testID={props.testID} class="gap-2">
      <View class={`overflow-hidden ${surface.card}`} style={continuous}>
        <Collapsible
          open={open()}
          reveal
          class="gap-0"
          content={
            <View class="gap-0 border-t-[0.5px] border-separator">
              {props.children}
            </View>
          }
        >
          <Button
            testID={props.toggleTestID}
            accessibilityLabel={props.title}
            accessibilityState={{ expanded: open() }}
            onPress={() => {
              selectionHaptic();
              open.update((value) => !value);
            }}
            class="min-h-11 w-full flex-row items-center gap-3 px-(--space-4) py-(--space-2) active:bg-fill-tertiary"
          >
            <View class="flex-1 gap-0.5">
              <Text class={`${type.subhead} font-medium text-card-foreground`}>
                {props.title}
              </Text>
              {props.subtitle ? (
                <Text class={`${type.footnote} text-secondary-label`}>
                  {props.subtitle}
                </Text>
              ) : null}
            </View>
            <AppIcon
              name={open() ? "chevronDown" : "chevronRight"}
              size={14}
              color={token("tertiary-label")}
            />
          </Button>
        </Collapsible>
      </View>
      {props.footer ? (
        <Text class={`px-1 ${type.footnote} text-secondary-label`}>
          {props.footer}
        </Text>
      ) : null}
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
      class={`${control.segmented} flex-wrap ${props.class ?? ""}`}
      style={continuous}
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
              onChange={() => {
                selectionHaptic();
                props.onChange(item().value);
              }}
              hitSlop={6}
              style={continuous}
              class={`group ${control.segmentedItem} disabled:opacity-45 ${
                active() ? control.segmentedItemActive : ""
              }`}
            >
              <Text
                class={`${type.footnote} font-medium ${
                  active() ? "text-foreground" : "text-secondary-label"
                }`}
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
  hideLabel?: boolean;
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
      onChange={(event: { checked: boolean }) => {
        selectionHaptic();
        props.onChange(event.checked);
      }}
      class={`min-h-11 flex-row items-center gap-(--space-2) active:opacity-80 ${props.class ?? ""}`}
      trackClass={`h-7 w-12 justify-center rounded-full px-0.5 ${
        props.checked ? "bg-success" : "bg-fill"
      }`}
      thumbClass="h-6 w-6 rounded-full bg-card shadow-sm"
    >
      {props.hideLabel ? null : (
        <Text class={`${type.subhead} text-foreground`}>
          {props.label}
        </Text>
      )}
    </Switch>
  );
}

/** Grouped settings row: leading label/subtitle, trailing switch. */
export function SwitchRow(props: {
  testID?: string;
  checked: boolean;
  label: string;
  description?: string;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
  class?: string;
}) {
  return (
    <View
      class={`min-h-11 w-full flex-row items-center justify-between gap-3 ${props.class ?? ""}`}
    >
      <View class="flex-1 gap-0.5">
        <Text class={`${type.subhead} text-card-foreground`}>
          {props.label}
        </Text>
        {props.description ? (
          <Text class={`${type.footnote} text-secondary-label`}>
            {props.description}
          </Text>
        ) : null}
      </View>
      <SwitchControl
        testID={props.testID}
        checked={props.checked}
        label={props.label}
        hideLabel
        disabled={props.disabled}
        onChange={props.onChange}
      />
    </View>
  );
}

/** Leading label with a trailing control, for short settings rows. */
export function InlineControl(props: {
  label: string;
  testID?: string;
  class?: string;
  children?: JSX.Element;
}) {
  return (
    <View
      testID={props.testID}
      class={`min-h-11 w-full flex-row items-center gap-3 ${props.class ?? ""}`}
    >
      <Text class={`w-28 shrink-0 ${type.subhead} text-card-foreground`}>
        {props.label}
      </Text>
      <View class="flex-1">{props.children}</View>
    </View>
  );
}

export interface PickerSheetItem {
  value: string;
  title: string;
  disabled?: boolean;
  group?: string | null;
}

/** Native iOS pageSheet picker: system sheet/detents/grabber, native list scrolling. */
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
      animation={dialogAnimation()}
      accessibilityLabel={props.accessibilityLabel ?? props.title}
      class="bg-card"
      style={{ width: "100%", flex: 1 }}
      backdropClass="bg-scrim"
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
        <View class="gap-(--space-2) px-4 pb-2 pt-1">
          <Text role="header" class={type.title3}>
            {props.title}
          </Text>
          {props.searchable ? (
            <View class={control.search} style={continuous}>
              <AppIcon name="search" size={16} color={token("secondary-label")} />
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
                class="flex-1 border-0 bg-transparent px-0 py-0 text-body text-foreground"
              />
            </View>
          ) : null}
        </View>
        <List
          class="flex-1"
          each={filtered()}
          keyExtractor={(entry) => entry.value}
          estimatedItemSize={props.renderItem ? 60 : 52}
          keyboardDismissMode="on-drag"
          keyboardShouldPersistTaps="handled"
          separator={<View class={surface.insetSeparator} />}
          contentClass="pb-2"
          empty={
            props.empty ?? (
              <Text class={`px-4 py-6 text-center ${type.footnote} text-secondary-label`}>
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
                class={`w-full flex-row items-center bg-card active:bg-fill-tertiary disabled:opacity-45 ${
                  props.renderItem ? "" : "min-h-12 px-4 py-(--space-2)"
                }`}
              >
                {props.renderItem ? (
                  <View class="flex-1">{props.renderItem(option())}</View>
                ) : (
                  <>
                    <Text
                      class={`flex-1 ${type.body} text-card-foreground`}
                      style={{ numberOfLines: 1 }}
                    >
                      {entry().title}
                    </Text>
                    {entry().value === props.value ? (
                      <AppIcon name="save" size={18} color={token("primary")} />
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
  const triggerBox = `min-h-11 w-full flex-row items-center justify-between gap-(--space-2) rounded-control bg-transparent px-(--space-3) active:opacity-70 disabled:opacity-45 ${props.triggerClass ?? ""}`;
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
          class={triggerBox}
          style={continuous}
        >
          {props.triggerContent ? (
            <View class="flex-1">{props.triggerContent}</View>
          ) : (
            <Text
              class={`flex-1 ${type.subhead} font-medium text-foreground`}
              style={{ numberOfLines: 1 }}
            >
              {displayLabel()}
            </Text>
          )}
          <AppIcon name="chevronUpDown" size={14} color={token("tertiary-label")} />
        </MenuButton>
      </View>
    );
  }
  if (!usesNativeSheet()) {
    const fallbackTrigger = props.trigger ?? (
      <Button
        testID={props.triggerTestID}
        disabled={props.disabled}
        accessibilityLabel={props.accessibilityLabel}
        class={triggerBox}
        style={continuous}
      >
        {props.triggerContent ? (
          <View class="flex-1">{props.triggerContent}</View>
        ) : (
          <Text
            class={`flex-1 ${type.subhead} font-medium text-foreground`}
            style={{ numberOfLines: 1 }}
          >
            {displayLabel()}
          </Text>
        )}
        <AppIcon name="chevronUpDown" size={14} color={token("tertiary-label")} />
      </Button>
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
        popupClass={`min-w-56 ${surface.popover}`}
        popupStyle={continuous}
        searchClass={`mx-1 mt-1 rounded-control bg-fill-tertiary px-3 py-2 ${type.subhead} text-foreground`}
        itemClass="group min-h-9 rounded-control px-3 py-2 text-subhead text-popover-foreground focus:bg-fill-tertiary selected:bg-selection"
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
        class={triggerBox}
        style={continuous}
      >
        {props.triggerContent ? (
          <View class="flex-1">{props.triggerContent}</View>
        ) : (
          <Text
            class={`flex-1 ${type.subhead} font-medium text-foreground`}
            style={{ numberOfLines: 1 }}
          >
            {displayLabel()}
          </Text>
        )}
        <AppIcon name="chevronUpDown" size={14} color={token("tertiary-label")} />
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
  /** Give a single-line input the search/field surface background. */
  filled?: boolean;
  /** Short single-line settings row: label on the left, input on the right. */
  inline?: boolean;
  onChange: (value: string) => void;
}) {
  const input = (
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
      class={`${props.multiline || props.filled ? control.fieldArea : control.field} ${
        props.readOnly ? control.fieldReadOnly : ""
      }`}
      style={[
        continuous,
        props.multiline ? { minHeight: props.minHeight ?? 96 } : undefined,
      ]}
    />
  );
  if (props.inline) {
    return (
      <View class="min-h-11 w-full flex-row items-center gap-3">
        {props.hideLabel ? null : (
          <Text class={`w-28 shrink-0 ${type.subhead} text-card-foreground`}>
            {props.label}
          </Text>
        )}
        <View class="flex-1">{input}</View>
      </View>
    );
  }
  return (
    <View class="gap-1.5">
      {props.hideLabel ? null : (
        <Text class={`${type.footnote} font-medium text-secondary-label`}>
          {props.label}
        </Text>
      )}
      {input}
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
    <SettingsGroup title={props.title} action={props.action} class={props.class}>
      <View class="gap-(--space-3) p-(--space-4)">{props.children}</View>
    </SettingsGroup>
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
      class={`${surface.card} ${props.class ?? ""}`}
    >
      <Collapsible
        open={open()}
        reveal
        class="gap-0"
        content={<View class="gap-3 border-t-[0.5px] border-separator px-4 pb-4 pt-3">{props.children}</View>}
      >
        <View class="min-h-12 flex-row flex-wrap items-center justify-between gap-3 px-4 py-(--space-2)">
          <View class="flex-1" style={{ minWidth: 140 }}>
            <View class="flex-row flex-wrap items-center gap-2">
              <Text class={`${type.headline} text-card-foreground`}>
                {props.title}
              </Text>
              {props.advanced ? (
                <Badge tone="outline">
                  <Text class={type.caption1}>高级</Text>
                </Badge>
              ) : null}
              {props.badge ? (
                <Badge tone="secondary">
                  <Text class={type.caption1}>{props.badge}</Text>
                </Badge>
              ) : null}
            </View>
          </View>
          <View class="flex-row flex-wrap items-center gap-2">
            {props.action ?? null}
            <ActionButton
              testID={props.toggleTestID}
              label={open() ? "收起" : "展开"}
              icon={open() ? "chevronDown" : "chevronRight"}
              tone="ghost"
              expanded={open()}
              onPress={() => open.update((value) => !value)}
            />
          </View>
        </View>
      </Collapsible>
    </View>
  );
}

export interface PageScaffoldCell {
  key: string;
  content: JSX.Element;
}

export function PageScaffold(props: {
  testID?: string;
  maxWidth?: number;
  footer?: JSX.Element;
  /**
   * Optional grouped cells: each entry becomes its own virtualized native List
   * row while keeping the same centered page gutter. Use this for long
   * settings/editor pages so each section is a native list cell.
   */
  cells?: () => PageScaffoldCell[];
  children?: JSX.Element;
}) {
  const maxWidth = props.maxWidth ?? 920;
  const pageInsets = safeAreaInsets();
  const insets = () =>
    usesPageSafeArea()
      ? pageInsets()
      : { top: 0, right: 0, bottom: 0, left: 0 };
  const sidePadding = () => (isCompact() ? 16 : 24);
  const cellStyle = (index: number, last: boolean, extraBottom?: number) => ({
    alignSelf: "center" as const,
    width: "100%" as const,
    maxWidth,
    paddingLeft: sidePadding() + insets().left,
    paddingRight: sidePadding() + insets().right,
    paddingTop: index === 0 ? (isCompact() ? 12 : 20) : 0,
    paddingBottom:
      (last ? (props.footer ? 24 : 40) : extraBottom ?? (isCompact() ? 16 : 20)) +
      (last ? insets().bottom : 0),
  });
  const cells = () =>
    props.cells?.() ??
    (props.children !== undefined
      ? [{ key: "body", content: props.children }]
      : []);
  const hasCells = !!props.cells;
  return (
    <View class="flex-1 flex-col bg-background">
      <List
        class="flex-1"
        each={hasCells ? (cells() as unknown as number[]) : [0]}
        keyExtractor={(cell, index) =>
          hasCells ? (cell as unknown as PageScaffoldCell).key : String(index)
        }
        estimatedItemSize={hasCells ? 180 : 720}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        contentClass="pb-0"
      >
        {(cell, index) =>
          hasCells ? (
            <View
              testID={index() === 0 ? props.testID : undefined}
              style={cellStyle(index(), index() === cells().length - 1)}
            >
              {(cell as unknown as PageScaffoldCell).content}
            </View>
          ) : (
            <View
              testID={props.testID}
              class="gap-4 regular:gap-5"
              style={cellStyle(0, true)}
            >
              {props.children}
            </View>
          )
        }
      </List>
      {props.footer ? (
        <View class={surface.chrome}>
          <View
            class="gap-2"
            style={{
              alignSelf: "center",
              width: "100%",
              maxWidth,
              paddingLeft: sidePadding() + insets().left,
              paddingRight: sidePadding() + insets().right,
              paddingTop: 10,
              paddingBottom: 12 + insets().bottom,
            }}
          >
            {props.footer}
          </View>
        </View>
      ) : null}
    </View>
  );
}

const BADGE_TONES: Record<string, string> = {
  muted: "bg-fill-tertiary text-secondary-label",
  primary: "bg-primary-soft text-primary",
  secondary: "bg-secondary text-secondary-foreground",
  outline: "border-[0.5px] border-separator bg-transparent text-secondary-label",
  destructive: "bg-destructive-soft text-destructive",
  success: "bg-success-soft text-success",
  warning: "bg-warning-soft text-warning",
  info: "bg-info-soft text-primary",
};

export function Badge(props: {
  tone?: "muted" | "primary" | "secondary" | "outline" | "destructive" | "success" | "warning" | "info";
  testID?: string;
  class?: string;
  children?: JSX.Element;
}) {
  const tone = props.tone ?? "muted";
  return (
    <View
      testID={props.testID}
      class={`rounded-full px-2 py-0.5 ${BADGE_TONES[tone]} ${props.class ?? ""}`}
    >
      {props.children}
    </View>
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
      class={`items-center justify-center gap-3 px-8 py-12 ${props.class ?? ""}`}
    >
      <View class={`h-14 w-14 items-center justify-center ${surface.cardOutlined}`} style={continuous}>
        <AppIcon name={props.icon ?? "sparkles"} size={24} color={token("secondary-label")} />
      </View>
      <Text class={`${type.title3} text-center text-foreground`}>
        {props.title}
      </Text>
      {props.children}
    </View>
  );
}

type ButtonTone = "primary" | "secondary" | "muted" | "destructive" | "outline" | "ghost";
type ButtonSize = "sm" | "md" | "lg";

function actionGlassStyle(tone: ButtonTone) {
  const fill: Record<ButtonTone, string> = {
    primary: token("primary-soft"),
    secondary: token("fill"),
    muted: token("fill-tertiary"),
    destructive: token("destructive-soft"),
    outline: token("fill-tertiary"),
    ghost: token("fill-tertiary"),
  };
  return {
    glassTintColor: fill[tone],
    backdropFilter: "blur(24px) saturate(190%)",
    glassEffect:
      tone === "ghost"
        ? ("clear interactive" as const)
        : ("regular interactive" as const),
    overflow: "hidden" as const,
  };
}

const BUTTON_TONES: Record<
  ButtonTone,
  { box: string; text: string; icon: Parameters<typeof token>[0] }
> = {
  primary: { box: "bg-primary", text: "text-primary-foreground", icon: "primary-foreground" },
  secondary: { box: "bg-secondary", text: "text-secondary-foreground", icon: "secondary-foreground" },
  muted: { box: "bg-fill-tertiary", text: "text-foreground", icon: "foreground" },
  destructive: { box: "bg-destructive", text: "text-destructive-foreground", icon: "destructive-foreground" },
  outline: { box: "bg-fill-tertiary", text: "text-foreground", icon: "foreground" },
  ghost: { box: "bg-transparent", text: "text-secondary-label", icon: "secondary-label" },
};

export const MENU_ITEM_CLASS =
  "min-h-9 flex-row items-center gap-2 rounded-control px-3 py-2 text-subhead text-popover-foreground hover:bg-fill-tertiary active:opacity-80";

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
  const sizing =
    size === "lg"
      ? "h-11 px-5"
      : size === "md"
        ? "h-11 px-4"
        : usesNativeMenu()
          ? "min-h-11 min-w-11 px-3"
          : "h-8 px-3";
  const textSize = `${type.subhead} font-medium`;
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
        class={`items-center justify-center rounded-full active:opacity-70 disabled:opacity-45 ${
          props.tone === "ghost" ? "bg-transparent" : tone.box
        } ${props.class ?? ""} ${sizing}`}
        style={continuous}
      >
        {icon ? (
          <AppIcon name={icon} size={size === "sm" ? 16 : 18} color={token(tone.icon)} />
        ) : (
          <Text class={`${textSize} ${tone.text}`}>{label}</Text>
        )}
      </MenuButton>
    );
  }
  return (
    <Menu
      placement="bottom"
      align="end"
      popupClass={`min-w-48 ${surface.popover}`}
      popupStyle={continuous}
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
            style={continuous}
            class={`${MENU_ITEM_CLASS} ${
              item().destructive
                ? "data-destructive:text-destructive data-destructive:hover:bg-destructive-soft"
                : ""
            }`}
          >
            <Text
              class={`${type.subhead} ${
                item().destructive
                  ? "text-destructive"
                  : "text-popover-foreground"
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

export interface ItemContextAction {
  id: string;
  label: string;
  disabled?: boolean;
  destructive?: boolean;
  testID?: string;
}

/** Long-press / right-click context menu for list items: native system menu on mobile, drawn menu elsewhere. */
export function ItemContextMenu(props: {
  testID?: string;
  trigger: JSX.Element;
  preview?: JSX.Element;
  actions: ItemContextAction[];
  onSelect: (id: string) => void;
}) {
  return (
    <ContextMenu
      testID={props.testID}
      trigger={props.trigger}
      preview={props.preview}
      popupClass={`min-w-48 ${surface.popover}`}
      popupStyle={continuous}
      items={props.actions}
      onSelect={(event) => props.onSelect(event.id)}
    >
      <Each of={props.actions} key={(action) => action.id}>
        {(action) => (
          <MenuItem
            testID={action().testID}
            disabled={action().disabled}
            destructive={action().destructive}
            onSelect={() => props.onSelect(action().id)}
            style={continuous}
            class={`${MENU_ITEM_CLASS} ${
              action().destructive ? "text-destructive" : ""
            }`}
          >
            <Text
              class={`${type.subhead} ${
                action().destructive ? "text-destructive" : "text-popover-foreground"
              }`}
            >
              {action().label}
            </Text>
          </MenuItem>
        )}
      </Each>
    </ContextMenu>
  );
}

/** Global transient feedback, rendered above every tab and dialog. */
export function ToastHost() {
  const insets = safeArea;
  return (
    <Overlay
      style={{
        left: 0,
        right: 0,
        top: (isCompact() ? insets().top : 16) + 8,
        alignItems: "center",
        pointerEvents: "box-none",
      }}
    >
      <ToastStack
        placement="topCenter"
        motion={
          reduceMotion()
            ? { duration: 0, exitDuration: 0 }
            : undefined
        }
        class="items-center"
        style={{
          width: isCompact() ? "90%" : 400,
          pointerEvents: "box-none",
        }}
      >
        <Each of={toasts()} key={(item) => item.id}>
          {(item) => (
            <Toast
              testID={item().testID}
              role="alert"
              accessibilityLabel={item().message}
              transitionStatus="present"
              swipeDirection="right"
              onDismissRequest={() => dismissToast(item().id)}
              class={`w-full flex-row items-center gap-(--space-2) ${surface.cardOutlined} px-4 py-3 shadow-overlay`}
              style={continuous}
            >
              <View
                class={`h-6 w-6 items-center justify-center rounded-full ${
                  item().tone === "error" ? "bg-destructive-soft" : "bg-success-soft"
                }`}
              >
                <AppIcon
                  name={item().tone === "error" ? "info" : "save"}
                  size={13}
                  color={token(item().tone === "error" ? "destructive" : "success")}
                />
              </View>
              <Text
                class={`flex-1 ${type.subhead} ${
                  item().tone === "error"
                    ? "text-destructive"
                    : "text-card-foreground"
                }`}
              >
                {item().message}
              </Text>
            </Toast>
          )}
        </Each>
      </ToastStack>
    </Overlay>
  );
}

export function ActionButton(props: {
  label: string;
  icon?: IconName;
  hideLabel?: boolean;
  /** Stretch to the full width of the parent (iOS form action style). */
  fullWidth?: boolean;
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
      ? "min-h-11 px-5"
      : size() === "md"
        ? "min-h-10 px-4"
        : "min-h-8 px-3";
  const textSize = () =>
    size() === "sm" ? `${type.footnote} font-medium` : `${type.subhead} font-medium`;
  const hasState = () =>
    props.selected !== undefined || props.expanded !== undefined;
  return (
    <Button
      testID={props.testID}
      disabled={props.disabled}
      accessibilityLabel={props.accessibilityLabel ?? props.label}
      hitSlop={
        props.hitSlop ??
        (size() === "sm" ? 6 : size() === "md" ? 2 : undefined)
      }
      accessibilityState={
        hasState()
          ? {
              selected: props.selected,
              expanded: props.expanded,
            }
          : undefined
      }
      onPress={props.onPress}
      style={[
        continuous,
        usesLiquidGlass() ? actionGlassStyle(props.tone ?? "muted") : undefined,
      ]}
      class={`flex-row items-center justify-center gap-1.5 rounded-control active:opacity-75 disabled:opacity-45 ${sizing()} ${
        props.fullWidth ? "w-full" : ""
      } ${
        usesLiquidGlass() ? "" : tone().box
      } ${props.class ?? ""}`}
    >
      {props.icon ? (
        <AppIcon
          name={props.icon}
          size={size() === "sm" ? 15 : 17}
          color={token(tone().icon)}
        />
      ) : null}
      {props.hideLabel ? null : (
        <Text class={`${textSize()} ${tone().text}`}>{props.label}</Text>
      )}
    </Button>
  );
}

/**
 * iOS form-aligned action stack: full-width buttons stacked vertically,
 * primary first. Replaces hand-drawn `justify-end` button rows in forms and
 * dialogs.
 */
export function FormActions(props: {
  children: JSX.Element;
  class?: string;
}) {
  return <View class={`gap-2 ${props.class ?? ""}`}>{props.children}</View>;
}
