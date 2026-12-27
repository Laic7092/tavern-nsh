import { Image, Text, token, View } from "nsh";
import type { HeaderItem, JSX } from "nsh";
import { Button, Menu, MenuButton, MenuItem } from "nsh/base";
import { usesNativeMenu } from "./adaptation";

/** One semantic icon set: SF Symbols for native bars, matching line icons as fallback. */
export const HEADER_ICONS = {
  search: {
    symbol: "magnifyingglass",
    path: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
  },
  add: {
    symbol: "plus",
    path: '<path d="M12 5v14M5 12h14"/>',
  },
  import: {
    symbol: "square.and.arrow.down",
    path: '<path d="M12 4v11M7.5 10.5L12 15l4.5-4.5"/><path d="M5 19h14"/>',
  },
  export: {
    symbol: "square.and.arrow.up",
    path: '<path d="M12 16V5M7.5 9.5L12 5l4.5 4.5"/><path d="M5 19h14"/>',
  },
  link: {
    symbol: "link",
    path: '<path d="M10 14a4 4 0 0 0 5.7 0l2.8-2.8a4 4 0 0 0-5.7-5.7L11 7.3"/><path d="M14 10a4 4 0 0 0-5.7 0l-2.8 2.8a4 4 0 0 0 5.7 5.7L13 16.7"/>',
  },
  more: {
    symbol: "ellipsis.circle",
    path: '<circle cx="12" cy="12" r="8"/><circle cx="8.5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="15.5" cy="12" r="1"/>',
  },
  settings: {
    symbol: "slider.horizontal.3",
    path: '<path d="M5 7h14M5 12h14M5 17h14"/><circle cx="9" cy="7" r="2"/><circle cx="15" cy="12" r="2"/><circle cx="10" cy="17" r="2"/>',
  },
  info: {
    symbol: "info.circle",
    path: '<circle cx="12" cy="12" r="8"/><path d="M12 11v5M12 8h.01"/>',
  },
  save: {
    symbol: "checkmark",
    path: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  },
  delete: {
    symbol: "trash",
    path: '<path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12"/>',
  },
  edit: {
    symbol: "pencil",
    path: '<path d="M5 19l3.5-1 10-10-2.5-2.5-10 10z"/>',
  },
  duplicate: {
    symbol: "doc.on.doc",
    path: '<path d="M9 5h7l4 4v10H9z"/><path d="M5 9v10h9"/>',
  },
  reload: {
    symbol: "arrow.clockwise",
    path: '<path d="M19 12a7 7 0 1 1-2-4.9"/><path d="M19 5v4h-4"/>',
  },
  builtin: {
    symbol: "wand.and.stars",
    path: '<path d="M5 19L16 8M14 5l1 2 2 1-2 1-1 2-1-2-2-1 2-1z"/>',
  },
} as const;

export type HeaderIconName = keyof typeof HEADER_ICONS;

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
}

function ToolbarIcon(props: { name: HeaderIconName }) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="${token(
    "primary",
  )}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${
    HEADER_ICONS[props.name].path
  }</svg>`;
  return (
    <Image
      src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`}
      style={{ width: 19, height: 19 }}
    />
  );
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
            if (usesNativeMenu()) {
              return (
                <MenuButton
                  testID={item.testID}
                  accessibilityLabel={item.label}
                  disabled={item.disabled}
                  title={item.label}
                  items={item.menu.map((entry) => ({
                    id: entry.id,
                    label: entry.label,
                    icon: HEADER_ICONS[entry.icon ?? item.icon].symbol,
                    disabled: entry.disabled,
                    destructive: entry.destructive,
                  }))}
                  onSelect={(event) => item.onSelect?.(event.id)}
                  class="h-8 w-8 items-center justify-center rounded-lg active:opacity-70 disabled:opacity-40"
                >
                  <ToolbarIcon name={item.icon} />
                </MenuButton>
              );
            }
            return (
              <Menu
                placement="bottom"
                align="end"
                popupClass="min-w-48 rounded-xl border border-border bg-card p-1.5"
                trigger={
                  <Button
                    testID={item.testID}
                    accessibilityLabel={item.label}
                    disabled={item.disabled}
                    hitSlop={4}
                    class="h-8 w-8 items-center justify-center rounded-lg active:opacity-70 disabled:opacity-40"
                  >
                    <ToolbarIcon name={item.icon} />
                  </Button>
                }
              >
                <Each of={item.menu} key={(entry) => entry.id}>
                  {(entry) => (
                    <MenuItem
                      testID={entry().testID}
                      disabled={entry().disabled}
                      destructive={entry().destructive}
                      onSelect={() => item.onSelect?.(entry().id)}
                      class="rounded-lg px-3 py-2 text-sm text-card-foreground hover:bg-muted active:opacity-80"
                    >
                      <Text
                        class={`text-sm ${
                          entry().destructive
                            ? "text-destructive"
                            : "text-card-foreground"
                        }`}
                      >
                        {entry().label}
                      </Text>
                    </MenuItem>
                  )}
                </Each>
              </Menu>
            );
          }
          return (
            <Button
              testID={item.testID}
              accessibilityLabel={item.label}
              disabled={item.disabled}
              hitSlop={4}
              onPress={item.onPress}
              class="h-8 w-8 items-center justify-center rounded-lg active:opacity-70 disabled:opacity-40"
            >
              <ToolbarIcon name={item.icon} />
            </Button>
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
        symbol: HEADER_ICONS[action.icon].symbol,
        label: action.label,
        disabled: action.disabled,
        menu: action.menu.map((entry) => ({
          label: entry.label,
          symbol: HEADER_ICONS[entry.icon ?? action.icon].symbol,
          disabled: entry.disabled,
          destructive: entry.destructive,
          onSelect: () => action.onSelect?.(entry.id),
        })),
      };
    }
    return {
      key: action.key,
      symbol: HEADER_ICONS[action.icon].symbol,
      label: action.label,
      disabled: action.disabled,
      onPress: action.onPress,
    };
  });
}
