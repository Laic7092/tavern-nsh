import { Image, token } from "nsh";

/**
 * One semantic icon set for in-page UI. Native iOS bars/menus/tab bars use the
 * matching SF Symbols directly; everywhere else these line SVGs stand in.
 */
export const ICONS = {
  chat: {
    symbol: "bubble.left.and.bubble.right",
    path: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3h7A2.5 2.5 0 0 1 16 5.5v4A2.5 2.5 0 0 1 13.5 12H9l-4 3v-3.3A2.5 2.5 0 0 1 4 9.5z"/><path d="M16 9h2a2 2 0 0 1 2 2v2a2 2 0 0 1-1 1.7V17l-2.8-2.2"/>',
  },
  books: {
    symbol: "books.vertical",
    path: '<path d="M5 4h3v16H5zM10 4h3v16h-3zM15 5l3.5 1-3 14-3-1z"/>',
  },
  book: {
    symbol: "book",
    path: '<path d="M5 4.5A2.5 2.5 0 0 1 7.5 2H19v17H7.5A2.5 2.5 0 0 0 5 21.5z"/><path d="M5 4.5v17"/>',
  },
  person: {
    symbol: "person",
    path: '<circle cx="12" cy="8" r="3.5"/><path d="M5 20c0-3.5 3.1-6 7-6s7 2.5 7 6"/>',
  },
  users: {
    symbol: "person.2",
    path: '<circle cx="9" cy="8" r="3"/><path d="M3.5 19c0-3 2.5-5 5.5-5s5.5 2 5.5 5"/><circle cx="16.5" cy="9" r="2.5"/><path d="M16.5 14c2.5 0 4.5 1.6 4.5 4"/>',
  },
  persona: {
    symbol: "person.text.rectangle",
    path: '<rect x="3.5" y="4" width="17" height="16" rx="3"/><circle cx="9" cy="10" r="2"/><path d="M6 16c.6-1.7 1.7-2.5 3-2.5s2.4.8 3 2.5M14 9h3M14 12h3M14 15h2"/>',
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
  switch: {
    symbol: "arrow.left.arrow.right",
    path: '<path d="M8 3L4 7l4 4"/><path d="M4 7h16"/><path d="M16 21l4-4-4-4"/><path d="M20 17H4"/>',
  },
  builtin: {
    symbol: "wand.and.stars",
    path: '<path d="M5 19L16 8M14 5l1 2 2 1-2 1-1 2-1-2-2-1 2-1z"/>',
  },
  search: {
    symbol: "magnifyingglass",
    path: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
  },
  settings: {
    symbol: "gearshape",
    path: '<circle cx="12" cy="12" r="3"/><path d="M12 3.5v2M12 18.5v2M3.5 12h2M18.5 12h2M6 6l1.4 1.4M16.6 16.6L18 18M18 6l-1.4 1.4M7.4 16.6L6 18"/>',
  },
  palette: {
    symbol: "paintpalette",
    path: '<path d="M12 3a9 9 0 1 0 0 18h1.2a1.8 1.8 0 0 0 1.4-3 1.8 1.8 0 0 1 1.4-3H18a3 3 0 0 0 3-3c0-4-4-9-9-9z"/><circle cx="7.5" cy="10" r="1"/><circle cx="10" cy="7" r="1"/><circle cx="14" cy="7" r="1"/><circle cx="16.5" cy="10" r="1"/>',
  },
  image: {
    symbol: "photo.on.rectangle",
    path: '<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><circle cx="9" cy="9.5" r="1.5"/><path d="M4 17l5-4 3.5 3 2.5-2 5 4"/>',
  },
  puzzle: {
    symbol: "puzzlepiece.extension",
    path: '<path d="M9 4h3a1 1 0 0 1 1 1v1.5a1.5 1.5 0 1 0 3 0V5h1.5A1.5 1.5 0 0 1 19 6.5V10h-1.5a1.5 1.5 0 1 0 0 3H19v4.5a1.5 1.5 0 0 1-1.5 1.5H13v-1.5a1.5 1.5 0 1 0-3 0V19H6.5A1.5 1.5 0 0 1 5 17.5V14h1.5a1.5 1.5 0 1 0 0-3H5V5.5A1.5 1.5 0 0 1 6.5 4z"/>',
  },
  drive: {
    symbol: "externaldrive",
    path: '<rect x="4" y="4" width="16" height="16" rx="2.5"/><path d="M4 12h16"/><circle cx="8" cy="16" r="1"/><path d="M13 16h4"/>',
  },
  cloud: {
    symbol: "icloud",
    path: '<path d="M7 18h10a4 4 0 0 0 .7-7.9A6 6 0 0 0 6 9.5 4.3 4.3 0 0 0 7 18z"/>',
  },
  sparkles: {
    symbol: "sparkles",
    path: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M18.5 15l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7z"/>',
  },
  file: {
    symbol: "doc",
    path: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/>',
  },
  folder: {
    symbol: "folder",
    path: '<path d="M3.5 6.5A1.5 1.5 0 0 1 5 5h4l2 2h8a1.5 1.5 0 0 1 1.5 1.5v8A1.5 1.5 0 0 1 19 18H5a1.5 1.5 0 0 1-1.5-1.5z"/>',
  },
  attach: {
    symbol: "paperclip",
    path: '<path d="M20 11.5l-8.5 8.5a5 5 0 0 1-7-7l9-9a3.5 3.5 0 0 1 5 5l-9 9a2 2 0 0 1-3-3l8-8"/>',
  },
  info: {
    symbol: "info.circle",
    path: '<circle cx="12" cy="12" r="8"/><path d="M12 11v5M12 8h.01"/>',
  },
  more: {
    symbol: "ellipsis",
    path: '<circle cx="5" cy="12" r="1.2" fill="currentColor"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/><circle cx="19" cy="12" r="1.2" fill="currentColor"/>',
  },
  close: {
    symbol: "xmark",
    path: '<path d="M6 6l12 12M18 6L6 18"/>',
  },
  sidebar: {
    symbol: "sidebar.left",
    path: '<rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M9 4v16"/>',
  },
  chevronRight: {
    symbol: "chevron.right",
    path: '<path d="M9 6l6 6-6 6"/>',
  },
  chevronUpDown: {
    symbol: "chevron.up.chevron.down",
    path: '<path d="M8 9l4-4 4 4"/><path d="M8 15l4 4 4-4"/>',
  },
  chevronDown: {
    symbol: "chevron.down",
    path: '<path d="M6 9l6 6 6-6"/>',
  },
  chevronLeft: {
    symbol: "chevron.left",
    path: '<path d="M15 6l-6 6 6 6"/>',
  },
  send: {
    symbol: "arrow.up",
    path: '<path d="M12 19V5M6 11l6-6 6 6"/>',
  },
  stop: {
    symbol: "stop.fill",
    path: '<rect x="7" y="7" width="10" height="10" rx="2"/>',
  },
  copy: {
    symbol: "doc.on.doc",
    path: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h8"/>',
  },
  clock: {
    symbol: "clock",
    path: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  },
  star: {
    symbol: "star",
    path: '<path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9L3.5 9.7l5.9-.8z"/>',
  },
  translate: {
    symbol: "character.bubble",
    path: '<path d="M4 5h9M8.5 5v1.5c0 2.2-1.6 4.5-3.5 5.5M6 8c1 2 2.5 3.5 4.5 4.5"/><path d="M12.5 20l3.5-9 3.5 9M13.7 17h4.6"/>',
  },
  arrowDown: {
    symbol: "arrow.down",
    path: '<path d="M12 4v16M6 14l6 6 6-6"/>',
  },
  link: {
    symbol: "link",
    path: '<path d="M10 14a4 4 0 0 0 5.7 0l2.8-2.8a4 4 0 0 0-5.7-5.7L11 7.3"/><path d="M14 10a4 4 0 0 0-5.7 0l-2.8 2.8a4 4 0 0 0 5.7 5.7L13 16.7"/>',
  },
  wand: {
    symbol: "wand.and.stars",
    path: '<path d="M5 19L16 8M14 5l1 2 2 1-2 1-1 2-1-2-2-1 2-1z"/><path d="M18 14l.7 1.5L20 16l-1.3.7L18 18l-.7-1.3L16 16l1.3-.5z"/>',
  },
  bolt: {
    symbol: "bolt",
    path: '<path d="M13 2L5 13h6l-1 9 8-11h-6z"/>',
  },
  prompt: {
    symbol: "text.badge.checkmark",
    path: '<path d="M4 5.5A1.5 1.5 0 0 1 5.5 4h9A1.5 1.5 0 0 1 16 5.5V9"/><path d="M4 5.5v13A1.5 1.5 0 0 0 5.5 20h6"/><path d="M7.5 8.5h6M7.5 12h4"/><path d="M15 17l2 2 4-5"/>',
  },
} as const;

export type IconName = keyof typeof ICONS;

export function AppIcon(props: {
  name: IconName;
  size?: number;
  color?: string | number;
}) {
  const size = props.size ?? 18;
  const color = props.color ?? token("muted-foreground");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICONS[props.name].path}</svg>`;
  return (
    <Image
      src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`}
      style={{ width: size, height: size }}
    />
  );
}
