import { View } from "nsh";
import type { HeaderItem, JSX } from "nsh";
import { Button } from "nsh/base";
import { ActionButton, MoreMenu } from "./components/ui";
import { CharacterAvatar } from "./components/CharacterAvatar";
import { ICONS, type IconName } from "./icons";
import type { CharacterItem } from "./types";

export type HeaderIconName = IconName;


export interface HeaderActionMenuItem {
  id: string;
  label: string;
  testID?: string;
  icon?: HeaderIconName;
  destructive?: boolean;
  disabled?: boolean;
}

export interface HeaderAction {
  key: string;
  label: string;
  icon: HeaderIconName;
  testID?: string;
  disabled?: boolean;
  onPress?: () => void;
  menu?: HeaderActionMenuItem[];
  onSelect?: (id: string) => void;
  /** Render the action as this character's avatar instead of an icon. */
  avatar?: CharacterItem;
}

/** Per-page header actions registered with a shared tabbed/section frame. */
export interface HeaderActionProvider {
  actions?: () => HeaderAction[];
  primaryAction?: () => HeaderAction | undefined;
}

/** Shared fallback toolbar for the native headerRight (headless, web and Android). */
export function HeaderToolbar(props: {
  actions: () => HeaderAction[];
}): JSX.Element {
  return (
    <View class="flex-row items-center gap-0.5">
      <Each of={props.actions()} key={(action) => action.key}>
        {(action) => {
          const item = action();
          if (item.menu) {
            return (
              <MoreMenu
                testID={item.testID}
                accessibilityLabel={item.label}
                disabled={item.disabled}
                tone="ghost"
                size="sm"
                icon={item.icon}
                class="h-8 w-8 rounded-control px-0"
                items={item.menu.map((entry) => ({
                  id: entry.id,
                  label: entry.label,
                  testID: entry.testID,
                  disabled: entry.disabled,
                  destructive: entry.destructive,
                  symbol: ICONS[entry.icon ?? item.icon].symbol,
                }))}
                onSelect={(id) => item.onSelect?.(id)}
              />
            );
          }
          if (item.avatar) {
            return (
              <Button
                testID={item.testID}
                accessibilityLabel={item.label}
                disabled={item.disabled}
                onPress={item.onPress}
                class={`h-8 w-8 items-center justify-center rounded-full active:opacity-70 ${
                  item.disabled ? "opacity-50" : ""
                }`}
              >
                <CharacterAvatar
                  character={item.avatar}
                  size={28}
                  class="rounded-full"
                />
              </Button>
            );
          }
          return (
            <ActionButton
              testID={item.testID}
              label={item.label}
              accessibilityLabel={item.label}
              disabled={item.disabled}
              icon={item.icon}
              hideLabel
              tone="ghost"
              size="sm"
              hitSlop={4}
              class="h-8 w-8 rounded-control px-0"
              onPress={item.onPress}
            />
          );
        }}
      </Each>
    </View>
  );
}

/** Native iOS bar items for the same semantic actions (visual order reversed for UIKit). */
export function headerItems(actions: HeaderAction[]): HeaderItem[] {
  return [...actions].reverse().map((action) => {
    if (action.menu) {
      return {
        key: action.key,
        symbol: ICONS[action.icon].symbol,
        label: action.label,
        disabled: action.disabled,
        menu: action.menu.map((entry) => ({
          label: entry.label,
          symbol: ICONS[entry.icon ?? action.icon].symbol,
          disabled: entry.disabled,
          destructive: entry.destructive,
          onSelect: () => action.onSelect?.(entry.id),
        })),
      };
    }
    return {
      key: action.key,
      symbol: ICONS[action.icon].symbol,
      label: action.label,
      disabled: action.disabled,
      onPress: action.onPress,
    };
  });
}
