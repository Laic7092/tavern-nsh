import { computed, effect, List, Scroll, signal, Text, token, View } from "nsh";
import { createNavStack, Input, MenuItem, NavPage, NavStack, SplitView } from "nsh/base";
import {
  addWorldEntry,
  config,
  currentChat,
  deleteWorldBook,
  deleteWorldEntry,
  exportWorldBook,
  importWorldBook,
  importWorldBookFromUrl,
  messageOf,
  openWorldBook,
  runWorldScan,
  saveWorldEntry,
  saveWorldInfoSettings,
  selectedBookName,
  toggleActiveWorldBook,
  worldBooks,
  worldEntries,
  worldError,
  worldLoading,
  worldNotice,
} from "../store";
import type {
  WorldActivation,
  WorldBookItem,
  WorldEntryItem,
  WorldEntryPatch,
  WorldInfoSettings,
} from "../types";
import {
  ActionButton,
  AppDialog,
  Badge,
  ChoiceGroup,
  CollapsibleCard,
  compact,
  DesktopNavHeader,
  EmptyState,
  Field,
  MENU_ITEM_CLASS,
  MoreMenu,
  nativeIOSHeader,
  medium,
  nativeSplit,
  SwitchControl,
} from "../components/ui";
import { toastSignal } from "../toast";
import { bindLibraryHeaderActions, type HeaderAction } from "../headerActions";
import { librarySubpage } from "../uiState";

interface EntryDraft {
  comment: string;
  keys: string;
  content: string;
  order: string;
  probability: string;
  constant: boolean;
  disabled: boolean;
  depth: string;
  position: number;
  secondaryKeys: string;
  selective: boolean;
  selectiveLogic: number;
  caseSensitive: boolean | null;
  matchWholeWords: boolean | null;
  useRegex: boolean;
  excludeRecursion: boolean;
  preventRecursion: boolean;
  delayUntilRecursion: boolean;
  scanDepth: string;
  group: string;
  groupOverride: boolean;
  groupWeight: string;
  role: string;
  ignoreBudget: boolean;
  useProbability: boolean;
}

interface WorldSettingsDraft {
  activation: "static" | "keyword";
  scanDepth: string;
  includeNames: boolean;
  recursive: boolean;
  maxRecursion: string;
  caseSensitive: boolean;
  matchWholeWords: boolean;
  budgetChars: string;
  seed: string;
  entryFormat: string;
  separator: string;
}

const ROLE_OPTIONS = [
  { value: "system", label: "system" },
  { value: "user", label: "user" },
  { value: "assistant", label: "assistant" },
];

const LOGIC_OPTIONS = [
  { value: 0, label: "任一 (AND_ANY)" },
  { value: 1, label: "非全部 (NOT_ALL)" },
  { value: 2, label: "非任一 (NOT_ANY)" },
  { value: 3, label: "全部 (AND_ALL)" },
];

function parseKeys(raw: string): string[] {
  return raw
    .split(/[,，\n]/)
    .map((key) => key.trim())
    .filter((key) => key.length > 0);
}

function parseNumber(raw: string, fallback: number): number {
  const value = Number(raw.trim());
  return Number.isFinite(value) ? Math.trunc(value) : fallback;
}

function parseOptionalInt(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const value = Number(trimmed);
  return Number.isFinite(value) && value >= 0 ? Math.trunc(value) : null;
}

function charCount(text: string): number {
  return Array.from(text).length;
}

function blankEntryDraft(): EntryDraft {
  return {
    comment: "",
    keys: "",
    content: "",
    order: "100",
    probability: "100",
    constant: false,
    disabled: false,
    depth: "4",
    position: 0,
    secondaryKeys: "",
    selective: false,
    selectiveLogic: 0,
    caseSensitive: null,
    matchWholeWords: null,
    useRegex: false,
    excludeRecursion: false,
    preventRecursion: false,
    delayUntilRecursion: false,
    scanDepth: "",
    group: "",
    groupOverride: false,
    groupWeight: "100",
    role: "system",
    ignoreBudget: false,
    useProbability: true,
  };
}

function draftFromEntry(entry: WorldEntryItem): EntryDraft {
  return {
    comment: entry.comment,
    keys: entry.keys.join(", "),
    content: entry.content,
    order: String(entry.order),
    probability: String(entry.probability),
    constant: entry.constant,
    disabled: entry.disabled,
    depth: String(entry.depth),
    position: entry.position,
    secondaryKeys: entry.secondary_keys.join(", "),
    selective: entry.selective,
    selectiveLogic: entry.selective_logic,
    caseSensitive: entry.case_sensitive,
    matchWholeWords: entry.match_whole_words,
    useRegex: entry.use_regex,
    excludeRecursion: entry.exclude_recursion,
    preventRecursion: entry.prevent_recursion,
    delayUntilRecursion: entry.delay_until_recursion,
    scanDepth: entry.scan_depth === null ? "" : String(entry.scan_depth),
    group: entry.group,
    groupOverride: entry.group_override,
    groupWeight: String(entry.group_weight),
    role: entry.role,
    ignoreBudget: entry.ignore_budget,
    useProbability: entry.use_probability,
  };
}

function draftWorldSettings(settings: WorldInfoSettings): WorldSettingsDraft {
  return {
    activation: settings.activation === "keyword" ? "keyword" : "static",
    scanDepth: String(settings.scan_depth),
    includeNames: settings.include_names,
    recursive: settings.recursive,
    maxRecursion: String(settings.max_recursion),
    caseSensitive: settings.case_sensitive,
    matchWholeWords: settings.match_whole_words,
    budgetChars:
      settings.budget_chars === null ? "" : String(settings.budget_chars),
    seed: settings.seed === null ? "" : String(settings.seed),
    entryFormat: settings.entry_format ?? "",
    separator: settings.separator,
  };
}

function worldSettingsPatch(
  draft: WorldSettingsDraft,
): Partial<WorldInfoSettings> {
  return {
    activation: draft.activation,
    scan_depth: parseNumber(draft.scanDepth, 4),
    include_names: draft.includeNames,
    recursive: draft.recursive,
    max_recursion: parseNumber(draft.maxRecursion, 10),
    case_sensitive: draft.caseSensitive,
    match_whole_words: draft.matchWholeWords,
    budget_chars: parseOptionalInt(draft.budgetChars),
    seed: parseOptionalInt(draft.seed),
    entry_format: draft.entryFormat.trim() ? draft.entryFormat : null,
    separator: draft.separator,
  };
}

function settingsSnapshot(draft: WorldSettingsDraft): string {
  return JSON.stringify(worldSettingsPatch(draft));
}

function EntryEditor(props: {
  isNew: boolean;
  draft: EntryDraft;
  saving: boolean;
  onChange: (patch: Partial<EntryDraft>) => void;
  onSave: () => void;
  onCancel: () => void;
}) {
  return (
    <View
      testID="world-entry-editor"
      class={
        compact()
          ? "gap-3 rounded-xl border border-primary bg-card p-3.5"
          : "gap-4 rounded-2xl border border-primary bg-card p-5"
      }
    >
      <Text
        class={
          compact()
            ? "text-sm font-semibold text-card-foreground"
            : "text-base font-semibold text-card-foreground"
        }
      >
        {props.isNew ? "新增条目" : "编辑条目"}
      </Text>
      <Field
        label="备注"
        testID="world-edit-comment"
        value={props.draft.comment}
        placeholder="条目备注"
        onChange={(value) => props.onChange({ comment: value })}
      />
      <Field
        label="关键词（逗号分隔）"
        testID="world-edit-keys"
        value={props.draft.keys}
        placeholder="例如：森林, 石碑"
        onChange={(value) => props.onChange({ keys: value })}
      />
      <Field
        label="次关键词（逗号分隔）"
        testID="world-edit-secondary-keys"
        value={props.draft.secondaryKeys}
        placeholder="选择性触发时检查的次关键词"
        onChange={(value) => props.onChange({ secondaryKeys: value })}
      />
      <Field
        label="内容"
        testID="world-edit-content"
        value={props.draft.content}
        multiline
        minHeight={112}
        onChange={(value) => props.onChange({ content: value })}
      />
      <CollapsibleCard
        title="高级字段"
        toggleTestID="toggle-world-entry-advanced"
        class="border-border bg-background p-4"
      >
      <View class={compact() ? "gap-3" : "flex-row gap-3"}>
        <View class="flex-1">
          <Field
            label="顺序"
            testID="world-edit-order"
            value={props.draft.order}
            onChange={(value) => props.onChange({ order: value })}
          />
        </View>
        <View class="flex-1">
          <Field
            label="概率 %"
            testID="world-edit-probability"
            value={props.draft.probability}
            onChange={(value) => props.onChange({ probability: value })}
          />
        </View>
        <View class="flex-1">
          <Field
            label="深度 depth"
            testID="world-edit-depth"
            value={props.draft.depth}
            onChange={(value) => props.onChange({ depth: value })}
          />
        </View>
      </View>
      <View class="flex-row flex-wrap items-center gap-4">
        <SwitchControl
          testID="world-edit-constant"
          checked={props.draft.constant}
          label="常驻"
          onChange={(checked) => props.onChange({ constant: checked })}
        />
        <SwitchControl
          testID="world-edit-disabled"
          checked={props.draft.disabled}
          label="禁用"
          onChange={(checked) => props.onChange({ disabled: checked })}
        />
        <SwitchControl
          testID="world-edit-use-probability"
          checked={props.draft.useProbability}
          label="概率生效"
          onChange={(checked) => props.onChange({ useProbability: checked })}
        />
        <SwitchControl
          testID="world-edit-ignore-budget"
          checked={props.draft.ignoreBudget}
          label="忽略预算"
          onChange={(checked) => props.onChange({ ignoreBudget: checked })}
        />
      </View>

      <View class="gap-3 rounded-xl border border-border bg-background p-4">
        <Text class="text-xs font-semibold text-muted-foreground">
          匹配规则与递归
        </Text>
        <View class="flex-row flex-wrap items-center gap-4">
          <SwitchControl
            testID="world-edit-selective"
            checked={props.draft.selective}
            label="选择性触发"
            onChange={(checked) => props.onChange({ selective: checked })}
          />
          <SwitchControl
            testID="world-edit-regex"
            checked={props.draft.useRegex}
            label="正则匹配"
            onChange={(checked) => props.onChange({ useRegex: checked })}
          />
        </View>
        <View class="flex-row flex-wrap items-center gap-2">
          <Text class="text-xs text-muted-foreground">次关键词逻辑</Text>
          <ChoiceGroup
            accessibilityLabel="次关键词逻辑"
            items={LOGIC_OPTIONS.map((option) => ({
              value: option.value,
              label: option.label,
              testID: `world-edit-logic-${option.value}`,
            }))}
            value={props.draft.selectiveLogic}
            onChange={(value) =>
              props.onChange({ selectiveLogic: value as number })
            }
          />
        </View>
        <View class="flex-row flex-wrap items-center gap-2">
          <Text class="text-xs text-muted-foreground">大小写</Text>
          <ChoiceGroup
            accessibilityLabel="大小写"
            items={[
              { value: null, label: "继承全局", testID: "world-edit-case-inherit" },
              { value: true, label: "区分", testID: "world-edit-case-on" },
              { value: false, label: "忽略", testID: "world-edit-case-off" },
            ] as { value: boolean | null; label: string; testID: string }[]}
            value={props.draft.caseSensitive}
            onChange={(value) =>
              props.onChange({ caseSensitive: value as boolean | null })
            }
          />
        </View>
        <View class="flex-row flex-wrap items-center gap-2">
          <Text class="text-xs text-muted-foreground">整词匹配</Text>
          <ChoiceGroup
            accessibilityLabel="整词匹配"
            items={[
              { value: null, label: "继承全局", testID: "world-edit-whole-inherit" },
              { value: true, label: "整词", testID: "world-edit-whole-on" },
              { value: false, label: "子串", testID: "world-edit-whole-off" },
            ] as { value: boolean | null; label: string; testID: string }[]}
            value={props.draft.matchWholeWords}
            onChange={(value) =>
              props.onChange({ matchWholeWords: value as boolean | null })
            }
          />
        </View>
        <View class="flex-row flex-wrap items-center gap-4">
          <SwitchControl
            testID="world-edit-exclude-recursion"
            checked={props.draft.excludeRecursion}
            label="禁止递归触发"
            onChange={(checked) => props.onChange({ excludeRecursion: checked })}
          />
          <SwitchControl
            testID="world-edit-prevent-recursion"
            checked={props.draft.preventRecursion}
            label="不触发递归"
            onChange={(checked) => props.onChange({ preventRecursion: checked })}
          />
          <SwitchControl
            testID="world-edit-delay-recursion"
            checked={props.draft.delayUntilRecursion}
            label="延迟到递归"
            onChange={(checked) =>
              props.onChange({ delayUntilRecursion: checked })
            }
          />
        </View>
      </View>

      <View class="gap-3 rounded-xl border border-border bg-background p-4">
        <Text class="text-xs font-semibold text-muted-foreground">
          分组、扫描深度与角色
        </Text>
        <View class={compact() ? "gap-3" : "flex-row gap-3"}>
          <View class="flex-1">
            <Field
              label="分组"
              testID="world-edit-group"
              value={props.draft.group}
              placeholder="同组条目按权重择优"
              onChange={(value) => props.onChange({ group: value })}
            />
          </View>
          <View class="flex-1">
            <Field
              label="分组权重"
              testID="world-edit-group-weight"
              value={props.draft.groupWeight}
              onChange={(value) => props.onChange({ groupWeight: value })}
            />
          </View>
          <View class="flex-1">
            <Field
              label="扫描深度 scanDepth"
              testID="world-edit-scan-depth"
              value={props.draft.scanDepth}
              placeholder="留空继承全局"
              onChange={(value) => props.onChange({ scanDepth: value })}
            />
          </View>
        </View>
        <View class="flex-row flex-wrap items-center gap-2">
          <SwitchControl
            testID="world-edit-group-override"
            checked={props.draft.groupOverride}
            label="分组覆盖"
            onChange={(checked) => props.onChange({ groupOverride: checked })}
          />
        </View>
        <View class="flex-row flex-wrap items-center gap-2">
          <Text class="text-xs text-muted-foreground">注入角色</Text>
          <ChoiceGroup
            accessibilityLabel="注入角色"
            items={ROLE_OPTIONS.map((option) => ({
              value: option.value,
              label: option.label,
              testID: `world-edit-role-${option.value}`,
            }))}
            value={props.draft.role}
            onChange={(value) => props.onChange({ role: value })}
          />
        </View>
      </View>

      </CollapsibleCard>

      <View class="flex-row justify-end gap-2 border-t border-border pt-4">
        <ActionButton
          testID="cancel-world-entry"
          label="取消"
          onPress={props.onCancel}
        />
        {nativeIOSHeader() ? null : (
          <ActionButton
            testID="save-world-entry"
            label={props.saving ? "保存中…" : "保存条目"}
            tone="primary"
            onPress={props.onSave}
          />
        )}
      </View>
    </View>
  );
}

export function WorldInfoPage() {
  const confirmDelete = signal(false);
  const confirmDeleteEntry = signal("");
  const searchQuery = signal("");
  const editingId = signal("");
  const savingEntry = signal(false);
  type Route = { kind: "list" } | { kind: "detail" };
  const stack = createNavStack<Route>(
    compact() ? [{ kind: "list" }] : [{ kind: "detail" }],
  );
  const sidebarStack = createNavStack(["list"]);

  toastSignal(() => worldNotice(), () => worldNotice.set(""), { testID: "world-notice" });

  toastSignal(() => worldError(), () => worldError.set(""), { tone: "error", testID: "world-error" });

  function showRoute(route: Route) {
    if (!compact() && route.kind === "detail") {
      stack.setRoutes([route]);
      return;
    }
    const routes = stack.routes();
    const top = routes[routes.length - 1];
    if (top?.kind !== route.kind) stack.push(route);
    else stack.replace(route);
  }
  const entryDraft = signal<EntryDraft>(blankEntryDraft());
  const worldSettings = signal<WorldSettingsDraft>(
    draftWorldSettings(config().world_info),
  );
  const savedSettingsSnapshot = signal(settingsSnapshot(worldSettings()));
  const savingSettings = signal(false);
  const scanText = signal("");
  const scanning = signal(false);
  const scanResult = signal<WorldActivation | null>(null);

  const selectedBook = computed<WorldBookItem | null>(() => {
    const name = selectedBookName();
    return worldBooks().find((book) => book.file_id === name) ?? null;
  });

  const filteredEntries = computed(() => {
    const query = searchQuery().trim().toLowerCase();
    const list = worldEntries();
    if (!query) return list;
    return list.filter((entry) => {
      if (entry.comment.toLowerCase().includes(query)) return true;
      if (entry.content.toLowerCase().includes(query)) return true;
      if (entry.keys.some((key) => key.toLowerCase().includes(query))) {
        return true;
      }
      return entry.secondary_keys.some((key) =>
        key.toLowerCase().includes(query),
      );
    });
  });

  const enabledEntryChars = computed(() =>
    worldEntries()
      .filter((entry) => !entry.disabled)
      .reduce(
        (total, entry) =>
          total + charCount(entry.content) + charCount(entry.comment) + 4,
        0,
      ),
  );

  const budgetOver = computed(() => {
    const budget = parseOptionalInt(worldSettings().budgetChars);
    return budget !== null && enabledEntryChars() > budget;
  });

  const budgetSummary = computed(() => {
    const budget = parseOptionalInt(worldSettings().budgetChars);
    if (budget === null) {
      return `预算：未限制 · 当前已启用条目估算 ${enabledEntryChars()} 字符`;
    }
    return `预算：${enabledEntryChars()} / ${budget} 字符${
      enabledEntryChars() > budget ? "（已超出，超出条目会被跳过）" : ""
    }`;
  });

  function patchEntryDraft(patch: Partial<EntryDraft>) {
    entryDraft.update((draft) => ({ ...draft, ...patch }));
  }

  function patchWorldSettings(patch: Partial<WorldSettingsDraft>) {
    worldSettings.update((draft) => ({ ...draft, ...patch }));
  }

  function beginCreateEntry() {
    confirmDeleteEntry.set("");
    editingId.set("__new__");
    entryDraft.set(blankEntryDraft());
  }

  function beginEditEntry(entry: WorldEntryItem) {
    confirmDeleteEntry.set("");
    editingId.set(entry.id);
    entryDraft.set(draftFromEntry(entry));
  }

  function entryPatch(): WorldEntryPatch {
    const draft = entryDraft();
    return {
      comment: draft.comment.trim(),
      keys: parseKeys(draft.keys),
      content: draft.content.trim(),
      disabled: draft.disabled,
      constant: draft.constant,
      order: parseNumber(draft.order, 0),
      probability: parseNumber(draft.probability, 100),
      depth: parseNumber(draft.depth, 4),
      position: draft.position,
      secondary_keys: parseKeys(draft.secondaryKeys),
      selective: draft.selective,
      selective_logic: draft.selectiveLogic,
      case_sensitive: draft.caseSensitive,
      match_whole_words: draft.matchWholeWords,
      use_regex: draft.useRegex,
      exclude_recursion: draft.excludeRecursion,
      prevent_recursion: draft.preventRecursion,
      delay_until_recursion: draft.delayUntilRecursion,
      scan_depth: parseOptionalInt(draft.scanDepth),
      group: draft.group.trim(),
      group_override: draft.groupOverride,
      group_weight: parseNumber(draft.groupWeight, 100),
      role: draft.role,
      ignore_budget: draft.ignoreBudget,
      use_probability: draft.useProbability,
    };
  }

  async function saveEntry() {
    const book = selectedBook();
    if (!book || savingEntry()) return;
    savingEntry.set(true);
    try {
      if (editingId() === "__new__") {
        await addWorldEntry(book.file_id, entryPatch());
      } else {
        await saveWorldEntry(book.file_id, editingId(), entryPatch());
      }
      if (!worldError()) {
        editingId.set("");
        scanResult.set(null);
      }
    } finally {
      savingEntry.set(false);
    }
  }

  async function removeEntry(entryId: string) {
    const book = selectedBook();
    if (!book) return;
    confirmDeleteEntry.set("");
    await deleteWorldEntry(book.file_id, entryId);
    scanResult.set(null);
  }

  async function saveSettings() {
    const draft = worldSettings();
    const snapshot = settingsSnapshot(draft);
    if (snapshot === savedSettingsSnapshot()) return;
    if (savingSettings()) {
      queueSettingsSave(200);
      return;
    }
    savingSettings.set(true);
    worldError.set("");
    worldNotice.set("");
    try {
      const updated = await saveWorldInfoSettings(worldSettingsPatch(draft));
      savedSettingsSnapshot.set(settingsSnapshot(draftWorldSettings(updated)));
      if (settingsSnapshot(worldSettings()) === snapshot) {
        worldSettings.set(draftWorldSettings(updated));
      }
      worldNotice.set(
        updated.activation === "keyword"
          ? "世界书设置已保存：关键词动态模式（触发条目放尾部）"
          : "世界书设置已保存：静态全量模式（全部进入稳定前缀）",
      );
    } catch (error) {
      worldError.set(`保存世界书设置失败：${messageOf(error)}`);
    } finally {
      savingSettings.set(false);
      if (settingsSnapshot(worldSettings()) !== savedSettingsSnapshot()) {
        queueSettingsSave(500);
      }
    }
  }

  let settingsTimer: ReturnType<typeof setTimeout> | undefined;

  function queueSettingsSave(delay = 500) {
    if (settingsTimer) clearTimeout(settingsTimer);
    settingsTimer = setTimeout(() => {
      settingsTimer = undefined;
      void saveSettings();
    }, delay);
  }

  effect(() => {
    const snapshot = settingsSnapshot(worldSettings());
    if (snapshot === savedSettingsSnapshot()) return;
    queueSettingsSave(500);
    return () => {
      if (settingsTimer) {
        clearTimeout(settingsTimer);
        settingsTimer = undefined;
      }
    };
  });

  effect(() => {
    return () => {
      if (settingsTimer) {
        clearTimeout(settingsTimer);
        settingsTimer = undefined;
      }
      void saveSettings();
    };
  });

  async function testScan() {
    const book = selectedBook();
    if (!book || scanning()) return;
    scanning.set(true);
    worldError.set("");
    worldNotice.set("");
    try {
      const result = await runWorldScan(
        book.file_id,
        scanText(),
        worldSettingsPatch(worldSettings()),
      );
      scanResult.set(result);
      worldNotice.set(
        `扫描完成：常驻 ${result.static_entries.length} · 动态 ${result.dynamic_entries.length}`,
      );
    } catch (error) {
      worldError.set(`关键词扫描失败：${messageOf(error)}`);
    } finally {
      scanning.set(false);
    }
  }

  function fillLastMessage() {
    const messages = currentChat()?.messages ?? [];
    for (let index = messages.length - 1; index >= 0; index -= 1) {
      const text = messages[index].mes.trim();
      if (text) {
        scanText.set(text);
        return;
      }
    }
  }

  function isActive(fileId: string): boolean {
    return config().active_world_books.includes(fileId);
  }

  const headerStyle = {
    backgroundColor: token("card"),
    color: token("card-foreground"),
    tintColor: token("primary"),
  };

  effect(() => {
    if (!compact()) return;
    const routes = stack.routes();
    const top = routes[routes.length - 1];
    if (top && top.kind !== "list") return;
    const actions: HeaderAction[] = [
      {
        key: "world-import",
        testID: "world-import",
        label: "导入世界书",
        icon: "import",
        onPress: importWorldBook,
      },
      {
        key: "world-more",
        testID: "world-more",
        label: "更多世界书操作",
        icon: "more",
        menu: [
          {
            id: "url",
            label: "从链接导入",
            testID: "world-import-url",
            icon: "link",
          },
        ],
        onSelect: () => void importWorldBookFromUrl(),
      },
    ];
    return bindLibraryHeaderActions(actions);
  });

  const listView = (
<View
            class={
              compact()
                ? "flex-1 flex-col bg-card"
                : nativeSplit()
                  ? "flex-1 flex-col border-r border-border bg-card"
                  : "flex-col border-r border-border bg-card"
            }
            style={
              nativeSplit()
                ? undefined
                : { width: compact() ? "100%" : medium() ? 264 : 296 }
            }
          >
            {compact() ? null : (
              <View class="flex-row items-center justify-end gap-3 border-b border-border px-4 py-4">
                <View class="flex-row items-center gap-2">
                  <ActionButton
                    testID="world-import"
                    label="导入"
                    tone="primary"
                    onPress={importWorldBook}
                  />
                  <MoreMenu
                    testID="world-more"
                    accessibilityLabel="更多世界书操作"
                    items={[
                      { id: "url", label: "从链接导入", testID: "world-import-url" },
                    ]}
                    onSelect={() => void importWorldBookFromUrl()}
                  />
                </View>
              </View>
            )}

            <View class="flex-1">
              <List
                testID="world-list"
                each={worldBooks()}
                keyExtractor={(book) => book.file_id}
                estimatedItemSize={64}
                class="flex-1"
                contentClass="gap-1.5 p-3"
                header={
                  worldLoading() ? (
                    <Text class="px-2 py-4 text-xs text-muted-foreground">
                      正在读取世界书…
                    </Text>
                  ) : worldBooks().length === 0 ? (
                    <EmptyState
                      glyph="📖"
                      title="还没有世界书"
                      class="py-10"
                    />
                  ) : undefined
                }
              >
                {(book) => (
                    <View
                      testID={`world-book-${book().file_id}`}
                      onPress={() => {
                        confirmDelete.set(false);
                        confirmDeleteEntry.set("");
                        editingId.set("");
                        scanResult.set(null);
                        showRoute({ kind: "detail" });
                        void openWorldBook(book());
                      }}
                      class={`gap-1 rounded-2xl border px-3 py-2.5 active:opacity-80 ${
                        selectedBookName() === book().file_id
                          ? "border-border bg-muted"
                          : "border-transparent bg-card"
                      }`}
                    >
                      <View class="flex-row items-center gap-2">
                        <Text
                          class="flex-1 text-sm font-medium text-card-foreground"
                          style={{ numberOfLines: 1 }}
                        >
                          {book().name || book().file_id}
                        </Text>
                        {isActive(book().file_id) ? (
                          <Badge tone="primary">
                            <Text class="text-xs">已启用</Text>
                          </Badge>
                        ) : null}
                      </View>
                      {book().name && book().name !== book().file_id ? (
                        <Text
                          class="text-xs text-muted-foreground"
                          style={{ numberOfLines: 1 }}
                        >
                          {book().file_id}
                        </Text>
                      ) : null}
                    </View>
                )}
              </List>
            </View>
          </View>
  );
  const detailView = (
    <View class="flex-1 bg-background">
            {selectedBook() ? (
              <View class="flex-1 flex-col">
                <View class={compact() ? "gap-2 border-b border-border bg-card px-3 py-2.5" : "gap-3 border-b border-border bg-card px-4 py-3"}>
                  <View class="flex-row flex-wrap items-center justify-between gap-2">
                    <View class="flex-row flex-wrap items-center gap-2">
                      {isActive(selectedBook()!.file_id) ? (
                        <ActionButton
                          testID="toggle-world-active"
                          label="已启用注入"
                          tone="primary"
                          onPress={() => {
                            const book = selectedBook();
                            if (book) void toggleActiveWorldBook(book.file_id);
                          }}
                        />
                      ) : (
                        <ActionButton
                          testID="toggle-world-active"
                          label="启用注入"
                          onPress={() => {
                            const book = selectedBook();
                            if (book) void toggleActiveWorldBook(book.file_id);
                          }}
                        />
                      )}
                      <ActionButton
                        testID="add-world-entry"
                        label="新增条目"
                        tone="primary"
                        disabled={editingId() === "__new__"}
                        onPress={beginCreateEntry}
                      />
                      {confirmDelete() ? (
                        <View class="flex-row items-center gap-2">
                          <ActionButton
                            testID="confirm-delete-world"
                            label="确认删除"
                            tone="destructive"
                            onPress={() => {
                              const book = selectedBook();
                              confirmDelete.set(false);
                              if (book) void deleteWorldBook(book);
                            }}
                          />
                          <ActionButton
                            label="取消"
                            onPress={() => confirmDelete.set(false)}
                          />
                        </View>
                      ) : (
                        <MoreMenu
                          testID="world-detail-more"
                          accessibilityLabel="更多世界书操作"
                          items={[
                            { id: "export", label: "导出世界书 JSON", testID: "export-world" },
                            { id: "delete", label: "删除世界书", testID: "delete-world", destructive: true },
                          ]}
                          onSelect={(id) => {
                            if (id === "export") {
                              const book = selectedBook();
                              if (book) void exportWorldBook(book);
                            }
                            if (id === "delete") confirmDelete.set(true);
                          }}
                        />
                      )}
                    </View>
                  </View>
                  <Input
                    testID="world-search"
                    accessibilityLabel="搜索条目"
                    value={searchQuery()}
                    placeholder="搜索关键词或内容…"
                    onChange={(event: { value: string }) =>
                      searchQuery.set(event.value)
                    }
                    class="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground"
                  />
                </View>

                <Scroll class="flex-1" keyboardDismissMode="on-drag" keyboardShouldPersistTaps="handled">
                  <View
                    class="gap-4 pb-24"
                    style={{
                      paddingLeft: compact() ? 16 : 20,
                      paddingRight: compact() ? 16 : 20,
                      paddingTop: 16,
                    }}
                  >
                    <CollapsibleCard
                      title="激活、扫描与预算设置"
                      testID="world-settings-panel"
                      toggleTestID="toggle-world-settings"
                    >
                      <View class="flex-row flex-wrap items-center gap-2">
                        <ChoiceGroup
                          accessibilityLabel="世界书激活模式"
                          items={[
                            {
                              value: "static",
                              label: "静态全量（前缀）",
                              testID: "world-mode-static",
                            },
                            {
                              value: "keyword",
                              label: "关键词动态（尾部）",
                              testID: "world-mode-keyword",
                            },
                          ]}
                          value={worldSettings().activation}
                          onChange={(value) =>
                            patchWorldSettings({
                              activation: value as "static" | "keyword",
                            })
                          }
                        />
                      </View>
                      <View class="flex-row flex-wrap gap-3">
                        <View style={{ flex: 1, minWidth: 140 }}>
                          <Field
                            label="扫描深度 scanDepth"
                            testID="world-settings-scan-depth"
                            value={worldSettings().scanDepth}
                            onChange={(value) =>
                              patchWorldSettings({ scanDepth: value })
                            }
                          />
                        </View>
                        <View style={{ flex: 1, minWidth: 140 }}>
                          <Field
                            label="最大递归层数"
                            testID="world-settings-max-recursion"
                            value={worldSettings().maxRecursion}
                            onChange={(value) =>
                              patchWorldSettings({ maxRecursion: value })
                            }
                          />
                        </View>
                        <View style={{ flex: 1, minWidth: 140 }}>
                          <Field
                            label="预算字符 budget_chars"
                            testID="world-settings-budget"
                            value={worldSettings().budgetChars}
                            placeholder="留空不限制"
                            onChange={(value) =>
                              patchWorldSettings({ budgetChars: value })
                            }
                          />
                        </View>
                      </View>
                      <View class="flex-row flex-wrap gap-3">
                        <View style={{ flex: 1, minWidth: 140 }}>
                          <Field
                            label="随机种子 seed"
                            testID="world-settings-seed"
                            value={worldSettings().seed}
                            placeholder="留空为 0"
                            onChange={(value) =>
                              patchWorldSettings({ seed: value })
                            }
                          />
                        </View>
                        <View style={{ flex: 1, minWidth: 180 }}>
                          <Field
                            label="条目格式模板"
                            testID="world-settings-entry-format"
                            value={worldSettings().entryFormat}
                            placeholder="留空为默认格式"
                            onChange={(value) =>
                              patchWorldSettings({ entryFormat: value })
                            }
                          />
                        </View>
                      </View>
                      <View class="flex-row flex-wrap items-center gap-4">
                        <SwitchControl
                          testID="world-settings-include-names"
                          checked={worldSettings().includeNames}
                          label="包含角色名"
                          onChange={(checked) =>
                            patchWorldSettings({ includeNames: checked })
                          }
                        />
                        <SwitchControl
                          testID="world-settings-recursive"
                          checked={worldSettings().recursive}
                          label="递归扫描"
                          onChange={(checked) =>
                            patchWorldSettings({ recursive: checked })
                          }
                        />
                        <SwitchControl
                          testID="world-settings-case-sensitive"
                          checked={worldSettings().caseSensitive}
                          label="默认区分大小写"
                          onChange={(checked) =>
                            patchWorldSettings({ caseSensitive: checked })
                          }
                        />
                        <SwitchControl
                          testID="world-settings-whole-words"
                          checked={worldSettings().matchWholeWords}
                          label="默认整词匹配"
                          onChange={(checked) =>
                            patchWorldSettings({ matchWholeWords: checked })
                          }
                        />
                      </View>
                      <Text
                        testID="world-budget-usage"
                        class="text-xs"
                        style={{
                          color: budgetOver()
                            ? token("destructive")
                            : token("muted-foreground"),
                        }}
                      >
                        {budgetSummary()}
                      </Text>
                      <View class="gap-2 rounded-xl border border-border bg-background p-4">
                        <View class="flex-row flex-wrap items-center justify-between gap-2">
                          <Text class="text-xs font-semibold text-muted-foreground">
                            关键词扫描 / 测试
                          </Text>
                          <ActionButton
                            testID="world-scan-fill-last"
                            label="填入聊天最后消息"
                            onPress={fillLastMessage}
                          />
                        </View>
                        <Field
                          label="测试消息"
                          testID="world-scan-text"
                          value={scanText()}
                          placeholder="输入一段文本，检查当前世界书哪些条目会被激活"
                          multiline
                          minHeight={72}
                          onChange={(value) => scanText.set(value)}
                        />
                        <View class="flex-row flex-wrap items-center gap-2">
                          <ActionButton
                            testID="world-scan-button"
                            label={scanning() ? "扫描中…" : "测试扫描（当前设置草稿）"}
                            tone="primary"
                            disabled={scanning()}
                            onPress={() => void testScan()}
                          />
                        </View>
                        {scanResult() ? (
                          <View
                            testID="world-scan-result"
                            class="gap-2 rounded-xl border border-border bg-card p-3"
                          >
                            <Text class="text-xs font-medium text-card-foreground">
                              模式：{scanResult()!.mode} · 常驻{" "}
                              {scanResult()!.static_entries.length} · 动态{" "}
                              {scanResult()!.dynamic_entries.length} · 未激活{" "}
                              {scanResult()!.inactive_entries.length}
                            </Text>
                            <Each
                              of={scanResult()!.static_entries}
                              key={(entry) => entry.uid}
                            >
                              {(entry) => (
                                <View
                                  testID={`world-scan-static-${entry().uid}`}
                                  class="flex-row flex-wrap items-center gap-2 rounded-lg border border-border bg-background px-2.5 py-1.5"
                                >
                                  <Badge tone="primary">
                                    <Text class="text-xs">常驻</Text>
                                  </Badge>
                                  <Text class="text-xs font-medium text-card-foreground">
                                    {entry().comment || `条目 #${entry().uid}`}
                                  </Text>
                                  <Text class="text-xs text-muted-foreground">
                                    {entry().reason} · {entry().role}
                                  </Text>
                                </View>
                              )}
                            </Each>
                            <Each
                              of={scanResult()!.dynamic_entries}
                              key={(entry) => entry.uid}
                            >
                              {(entry) => (
                                <View
                                  testID={`world-scan-dynamic-${entry().uid}`}
                                  class="flex-row flex-wrap items-center gap-2 rounded-lg border border-border bg-background px-2.5 py-1.5"
                                >
                                  <Badge tone="secondary">
                                    <Text class="text-xs">动态</Text>
                                  </Badge>
                                  <Text class="text-xs font-medium text-card-foreground">
                                    {entry().comment || `条目 #${entry().uid}`}
                                  </Text>
                                  <Text class="text-xs text-muted-foreground">
                                    {entry().reason} · 深度{" "}
                                    {entry().recursion_depth} · {entry().role}
                                  </Text>
                                </View>
                              )}
                            </Each>
                            <Each
                              of={scanResult()!.inactive_entries}
                              key={(entry) => entry.uid}
                            >
                              {(entry) => (
                                <View
                                  testID={`world-scan-inactive-${entry().uid}`}
                                  class="flex-row flex-wrap items-center gap-2 rounded-lg border border-border bg-background px-2.5 py-1.5"
                                >
                                  <Badge tone="outline">
                                    <Text class="text-xs">未激活</Text>
                                  </Badge>
                                  <Text class="text-xs font-medium text-card-foreground">
                                    {entry().comment || `条目 #${entry().uid}`}
                                  </Text>
                                  <Text class="text-xs text-muted-foreground">
                                    {entry().reason}
                                  </Text>
                                </View>
                              )}
                            </Each>
                          </View>
                        ) : null}
                      </View>
                    </CollapsibleCard>

                    {filteredEntries().length === 0 && editingId() === "" ? (
                      <View testID="world-empty">
                        <EmptyState
                          glyph="✦"
                          title={
                            worldEntries().length === 0
                              ? "这本世界书还没有条目"
                              : "没有匹配的条目"
                          }
                          class="py-12"
                        />
                      </View>
                    ) : null}

                    <Each of={filteredEntries()} key={(entry) => entry.id}>
                      {(entry) => (
                        <View
                          testID={`world-entry-${entry().id}`}
                          class="gap-3 rounded-2xl border border-border bg-card p-4"
                        >
                          <View class="gap-1">
                            <Text class="text-sm font-semibold text-card-foreground">
                              {entry().comment || `条目 #${entry().id}`}
                            </Text>
                            <Text class="text-xs text-muted-foreground">
                              {entry().constant ? "常驻 · " : ""}
                              {entry().disabled ? "禁用 · " : ""}
                              {entry().use_regex ? "正则 · " : ""}
                              {entry().selective ? "选择性 · " : ""}
                              {entry().group ? `分组 ${entry().group} · ` : ""}
                              {entry().role !== "system"
                                ? `${entry().role} · `
                                : ""}
                              顺序 {entry().order} · 概率 {entry().probability}%
                              {entry().scan_depth !== null
                                ? ` · 扫描 ${entry().scan_depth}`
                                : ""}
                            </Text>
                          </View>

                          {entry().keys.length > 0 ? (
                            <View class="flex-row flex-wrap gap-1.5">
                              <Each of={entry().keys} key="index">
                                {(key) => (
                                  <View class="rounded-lg border border-border bg-background px-2 py-0.5">
                                    <Text class="text-xs text-muted-foreground">
                                      {key()}
                                    </Text>
                                  </View>
                                )}
                              </Each>
                            </View>
                          ) : null}

                          {entry().secondary_keys.length > 0 ? (
                            <View class="flex-row flex-wrap items-center gap-1.5">
                              <Text class="text-xs text-muted-foreground">
                                次关键词
                              </Text>
                              <Each of={entry().secondary_keys} key="index">
                                {(key) => (
                                  <View class="rounded-lg border border-border bg-muted px-2 py-0.5">
                                    <Text class="text-xs text-muted-foreground">
                                      {key()}
                                    </Text>
                                  </View>
                                )}
                              </Each>
                            </View>
                          ) : null}

                          <Text class="text-sm text-card-foreground">
                            {entry().content || "（空内容）"}
                          </Text>

                          <View class="flex-row flex-wrap items-center gap-2 border-t border-border pt-3">
                            <ActionButton
                              testID={`edit-world-entry-${entry().id}`}
                              label="编辑"
                              onPress={() => beginEditEntry(entry())}
                            />
                            {confirmDeleteEntry() === entry().id ? (
                              <View class="flex-row items-center gap-2">
                                <ActionButton
                                  testID={`confirm-delete-world-entry-${entry().id}`}
                                  label="确认删除"
                                  tone="destructive"
                                  onPress={() => void removeEntry(entry().id)}
                                />
                                <ActionButton
                                  label="取消"
                                  onPress={() => confirmDeleteEntry.set("")}
                                />
                              </View>
                            ) : (
                              <ActionButton
                                testID={`delete-world-entry-${entry().id}`}
                                label="删除"
                                onPress={() => confirmDeleteEntry.set(entry().id)}
                              />
                            )}
                          </View>
                        </View>
                      )}
                    </Each>
                  </View>
                </Scroll>
              </View>
            ) : (
              <EmptyState
                glyph="📖"
                title="选择或导入一本世界书"
                class="flex-1"
              />
            )}
    </View>
  );
  const routeTitle = (route: Route) =>
    route.kind === "list"
      ? "世界书"
      : selectedBook()?.name || selectedBook()?.file_id || "世界书";

  return (
    <View class="flex-1 flex-col bg-background">
      {editingId() !== "" ? (
        <AppDialog
          open={editingId() !== ""}
          animation="fade"
          testID="world-entry-dialog"
          accessibilityLabel={editingId() === "__new__" ? "新增世界书条目" : "编辑世界书条目"}
          width={compact() ? "100%" : 620}
          top={40}
          panelClass="gap-2"
          onCancel={() => editingId.set("")}
        >
          <Scroll
            class={compact() ? "flex-1" : ""}
            style={compact() ? undefined : { maxHeight: 600 }}
            keyboardDismissMode="on-drag"
            keyboardShouldPersistTaps="handled"
          >
            <EntryEditor
              isNew={editingId() === "__new__"}
              draft={entryDraft()}
              saving={savingEntry()}
              onChange={patchEntryDraft}
              onSave={() => void saveEntry()}
              onCancel={() => editingId.set("")}
            />
          </Scroll>
        </AppDialog>
      ) : null}
      {nativeSplit() ? (
        <SplitView
          testID="world-split"
          class="flex-1"
          sidebarWidth={{
            min: 220,
            ideal: medium() ? 264 : 296,
            max: 400,
          }}
          sidebar={
            <NavStack
              testID="world-sidebar-stack"
              class="flex-1"
              state={sidebarStack}
            >
              {() => (
                <NavPage
                  testID="world-sidebar-page"
                  title="世界书"
                  headerVisible={false}
                  headerStyle={headerStyle}
                >
                  {listView}
                </NavPage>
              )}
            </NavStack>
          }
          detail={
            <NavStack testID="world-detail-stack" class="flex-1" state={stack}>
              {(route) => (
                <NavPage
                  testID={`world-detail-${route.kind}`}
                  title={routeTitle(route)}
                  headerStyle={headerStyle}
                >
                  {route.kind === "detail" ? detailView : <View />}
                </NavPage>
              )}
            </NavStack>
          }
        />
      ) : compact() ? (
        <NavStack
          testID="world-nav"
          class="flex-1"
          state={stack}
          onChange={(event) => {
            const top = event.routes[event.routes.length - 1];
            librarySubpage.set(compact() && !!top && top.kind !== "list");
          }}
        >
          {(route) => (
            <NavPage
              testID={`world-page-${route.kind}`}
              title={routeTitle(route)}
              headerVisible={route.kind !== "list"}
              hidesBottomBarWhenPushed={route.kind !== "list"}
              headerStyle={headerStyle}
              ios={
                nativeIOSHeader() && route.kind === "detail" && editingId()
                  ? {
                      headerRightItems: [
                        {
                          key: "save-world-entry",
                          symbol: "checkmark",
                          label: savingEntry() ? "保存中…" : "保存条目",
                          disabled: savingEntry(),
                          onPress: () => void saveEntry(),
                        },
                      ],
                    }
                  : undefined
              }
            >
              {route.kind === "list" ? listView : detailView}
            </NavPage>
          )}
        </NavStack>
      ) : (
        <View class="flex-1 flex-row">
          {listView}
          <View class="flex-1 bg-background">
            <NavStack testID="world-detail-stack" class="flex-1" state={stack}>
              {(route) => (
                <NavPage
                  testID={`world-detail-${route.kind}`}
                  title={routeTitle(route)}
                  headerStyle={headerStyle}
                >
                  {route.kind === "detail" ? detailView : <View />}
                </NavPage>
              )}
            </NavStack>
          </View>
        </View>
      )}
    </View>
  );
}
