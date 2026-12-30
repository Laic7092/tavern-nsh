import { computed, effect, List, Scroll, signal, Text, token, View } from "nsh";
import { createNavStack, Input } from "nsh/base";
import { Tavern } from "tavern-nsh-native";
import { ListDetailLayout } from "../components/ListDetail";
import { addWorldEntry, config, currentChat, deleteWorldBook, deleteWorldEntry, exportWorldBook, importWorldBook, loadWorldBooks, messageOf, openWorldBook, runWorldScan, saveWorldEntry, saveWorldInfoSettings, selectedBookName, closeOverlay, toggleActiveWorldBook, worldBooks, worldEntries, worldError, worldLoading, worldNotice } from "../store";
import type { WorldActivation, WorldBookItem, WorldEntryItem, WorldEntryPatch, WorldInfoSettings } from "../types";
import { ActionButton, Badge, ChoiceGroup, CollapsibleCard, confirmDelete as confirmDestructiveDelete, EmptyState, Field, IconTile, ItemContextMenu, MoreMenu, SectionHeader, SwitchControl, FormRow } from "../components/ui";
import { AppIcon } from "../icons";
import { surface, type } from "../styles";
import { initialListDetailRoutes, isCompact, showListDetailRoute } from "../adaptation";
import { toastSignal } from "../toast";
import { type HeaderAction } from "../headerActions";
import { PageFrame } from "../components/PageFrame";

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
  sticky: string;
  cooldown: string;
  delay: string;
  outlet: string;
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

const POSITION_OPTIONS = [
  { value: 0, label: "角色前" },
  { value: 1, label: "角色后" },
  { value: 2, label: "作者注前" },
  { value: 3, label: "作者注后" },
  { value: 4, label: "指定深度" },
  { value: 5, label: "示例前" },
  { value: 6, label: "示例后" },
  { value: 7, label: "Outlet" },
];

const WORLD_INFO_EDITOR_DEFAULTS = JSON.parse(
  Tavern.worldInfoEditorDefaults(),
) as {
  entry: {
    comment: string;
    keys: string[];
    content: string;
    order: number;
    probability: number;
    constant: boolean;
    disabled: boolean;
    depth: number;
    position: number;
    secondary_keys: string[];
    selective: boolean;
    selective_logic: number;
    case_sensitive: boolean | null;
    match_whole_words: boolean | null;
    use_regex: boolean;
    exclude_recursion: boolean;
    prevent_recursion: boolean;
    delay_until_recursion: boolean;
    sticky: number;
    cooldown: number;
    delay: number;
    outlet_name: string;
    scan_depth: number | null;
    group: string;
    group_override: boolean;
    group_weight: number;
    role: string;
    ignore_budget: boolean;
    use_probability: boolean;
  };
};

function charCount(text: string): number {
  return Array.from(text).length;
}

function blankEntryDraft(): EntryDraft {
  const entry = WORLD_INFO_EDITOR_DEFAULTS.entry;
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
    sticky: String(entry.sticky ?? 0),
    cooldown: String(entry.cooldown ?? 0),
    delay: String(entry.delay ?? 0),
    outlet: entry.outlet_name ?? "",
    scanDepth: entry.scan_depth === null ? "" : String(entry.scan_depth),
    group: entry.group,
    groupOverride: entry.group_override,
    groupWeight: String(entry.group_weight),
    role: entry.role,
    ignoreBudget: entry.ignore_budget,
    useProbability: entry.use_probability,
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
    sticky: String(entry.sticky ?? 0),
    cooldown: String(entry.cooldown ?? 0),
    delay: String(entry.delay ?? 0),
    outlet: entry.outlet ?? "",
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
  return JSON.parse(
    Tavern.normalizeWorldInfoSettingsDraft(JSON.stringify(draft)),
  ) as Partial<WorldInfoSettings>;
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
      class="gap-4 rounded-card border border-primary/30 bg-primary-soft p-4"
    >
      <Text class="text-body font-semibold text-card-foreground">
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
        placeholder="逗号分隔"
        onChange={(value) => props.onChange({ keys: value })}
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
      >
      <FormRow gap="md">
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
      </FormRow>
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

      <View class="gap-3 rounded-control bg-fill-tertiary p-4">
        <Text class={`${type.caption1} font-semibold text-secondary-label`}>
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
        <Field
          label="次关键词（逗号分隔）"
          testID="world-edit-secondary-keys"
          value={props.draft.secondaryKeys}
          onChange={(value) => props.onChange({ secondaryKeys: value })}
        />
        <View class="flex-row flex-wrap items-center gap-2">
          <Text class={`${type.footnote} text-secondary-label`}>次关键词逻辑</Text>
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
          <Text class={`${type.footnote} text-secondary-label`}>大小写</Text>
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
          <Text class={`${type.footnote} text-secondary-label`}>整词匹配</Text>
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

      <View class="gap-3 rounded-control bg-fill-tertiary p-4">
        <Text class={`${type.caption1} font-semibold text-secondary-label`}>
          分组、扫描深度与角色
        </Text>
        <FormRow gap="md">
          <View class="flex-1">
            <Field
              label="分组"
              testID="world-edit-group"
              value={props.draft.group}
              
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
              placeholder="继承全局"
              onChange={(value) => props.onChange({ scanDepth: value })}
            />
          </View>
        </FormRow>
        <FormRow gap="md">
          <View class="flex-1">
            <Field
              label="Sticky 持续消息数"
              testID="world-edit-sticky"
              value={props.draft.sticky}
              placeholder="0"
              onChange={(value) => props.onChange({ sticky: value })}
            />
          </View>
          <View class="flex-1">
            <Field
              label="Cooldown 冷却消息数"
              testID="world-edit-cooldown"
              value={props.draft.cooldown}
              placeholder="0"
              onChange={(value) => props.onChange({ cooldown: value })}
            />
          </View>
          <View class="flex-1">
            <Field
              label="Delay 起始延迟消息数"
              testID="world-edit-delay"
              value={props.draft.delay}
              placeholder="0"
              onChange={(value) => props.onChange({ delay: value })}
            />
          </View>
          <View class="flex-1">
            <Field
              label="Outlet 名称（Position=Outlet）"
              testID="world-edit-outlet"
              value={props.draft.outlet}
              placeholder="例如 outlet"
              onChange={(value) => props.onChange({ outlet: value })}
            />
          </View>
        </FormRow>
        <View class="flex-row flex-wrap items-center gap-2">
          <SwitchControl
            testID="world-edit-group-override"
            checked={props.draft.groupOverride}
            label="分组覆盖"
            onChange={(checked) => props.onChange({ groupOverride: checked })}
          />
        </View>
        <View class="flex-row flex-wrap items-center gap-2">
          <Text class={`${type.footnote} text-secondary-label`}>注入位置</Text>
          <ChoiceGroup
            accessibilityLabel="注入位置"
            items={POSITION_OPTIONS.map((option) => ({
              value: option.value,
              label: option.label,
              testID: `world-edit-position-${option.value}`,
            }))}
            value={props.draft.position}
            onChange={(value) =>
              props.onChange({ position: value as number })
            }
          />
        </View>
        <View class="flex-row flex-wrap items-center gap-2">
          <Text class={`${type.footnote} text-secondary-label`}>注入角色</Text>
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

      <View class="flex-row justify-end gap-2 border-t border-separator pt-4">
        <ActionButton
          testID="cancel-world-entry"
          label="取消"
          onPress={props.onCancel}
        />
      </View>
    </View>
  );
}

export function WorldInfoPage() {
  void loadWorldBooks();
  const searchQuery = signal("");
  const editingId = signal("");
  const savingEntry = signal(false);
  type Route = { kind: "list" } | { kind: "detail" };
  const stack = createNavStack<Route>(
    initialListDetailRoutes<Route>({ kind: "list" }, { kind: "detail" }),
  );

  toastSignal(() => worldNotice(), () => worldNotice.set(""), { testID: "world-notice" });

  toastSignal(() => worldError(), () => worldError.set(""), { tone: "error", testID: "world-error" });

  function showRoute(route: Route) {
    showListDetailRoute(stack, route);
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

  const normalizedWorldSettings = computed(
    () => worldSettingsPatch(worldSettings()),
  );

  const budgetOver = computed(() => {
    const budget = normalizedWorldSettings().budget_chars ?? null;
    return budget !== null && enabledEntryChars() > budget;
  });

  const budgetSummary = computed(() => {
    const budget = normalizedWorldSettings().budget_chars ?? null;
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
    editingId.set("__new__");
    entryDraft.set(blankEntryDraft());
  }

  function beginEditEntry(entry: WorldEntryItem) {
    editingId.set(entry.id);
    entryDraft.set(draftFromEntry(entry));
  }

  function entryPatch(): WorldEntryPatch {
    const draft = entryDraft();
    return JSON.parse(
      Tavern.normalizeWorldEntryDraft(
        JSON.stringify({
          comment: draft.comment,
          keys: draft.keys,
          content: draft.content,
          disabled: draft.disabled,
          constant: draft.constant,
          order: draft.order,
          probability: draft.probability,
          depth: draft.depth,
          position: draft.position,
          secondary_keys: draft.secondaryKeys,
          selective: draft.selective,
          selective_logic: draft.selectiveLogic,
          case_sensitive: draft.caseSensitive,
          match_whole_words: draft.matchWholeWords,
          use_regex: draft.useRegex,
          exclude_recursion: draft.excludeRecursion,
          prevent_recursion: draft.preventRecursion,
          delay_until_recursion: draft.delayUntilRecursion,
          sticky: draft.sticky,
          cooldown: draft.cooldown,
          delay: draft.delay,
          outlet_name: draft.outlet,
          scan_depth: draft.scanDepth,
          group: draft.group,
          group_override: draft.groupOverride,
          group_weight: draft.groupWeight,
          role: draft.role,
          ignore_budget: draft.ignoreBudget,
          use_probability: draft.useProbability,
        }),
      ),
    ) as WorldEntryPatch;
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

  function worldListActions(): HeaderAction[] {
    return [
      {
        key: "world-import",
        testID: "world-import",
        label: "导入世界书",
        icon: "import",
        onPress: importWorldBook,
      },
    ];
  }

  function worldEntrySaveAction(): HeaderAction {
    return {
      key: "save-world-entry",
      testID: "save-world-entry",
      label: savingEntry() ? "保存中…" : "保存条目",
      icon: "save",
      disabled: savingEntry(),
      onPress: () => void saveEntry(),
    };
  }

  const listView = (
    <>
            {isCompact() ? null : (
              <View class="flex-row items-center justify-between gap-3 border-b border-separator bg-background px-4 py-3">
                <View class="flex-1 gap-0.5">
                  <Text class={type.title3}>世界书</Text>
                  <Text class={`${type.footnote} text-secondary-label`}>
                    {worldBooks().length} 本 · 关键词触发注入
                  </Text>
                </View>
                <ActionButton
                  testID="world-import"
                  label="导入"
                  icon="import"
                  tone="primary"
                  onPress={importWorldBook}
                />
              </View>
            )}

            <View class="flex-1 bg-background">
              <List
                testID="world-list"
                each={worldBooks()}
                keyExtractor={(book) => book.file_id}
                estimatedItemSize={68}
                class="flex-1"
                contentClass="pb-4"
                separator={<View class={surface.insetSeparator} />}
                header={
                  worldLoading() ? (
                    <Text class={`px-4 py-4 ${type.footnote} text-secondary-label`}>
                      正在读取世界书…
                    </Text>
                  ) : worldBooks().length === 0 ? (
                    <EmptyState
                      icon="book"
                      title="还没有世界书"
                      class="py-10"
                    />
                  ) : undefined
                }
              >
                {(book) => (
                    <ItemContextMenu
                      testID={`world-book-context-menu-${book().file_id}`}
                      actions={[
                        { id: "open", label: "打开世界书", testID: `world-context-open-${book().file_id}` },
                        {
                          id: "toggle",
                          label: isActive(book().file_id) ? "停用注入" : "启用注入",
                          testID: `world-context-toggle-${book().file_id}`,
                        },
                        { id: "export", label: "导出世界书 JSON", testID: `world-context-export-${book().file_id}` },
                        {
                          id: "delete",
                          label: "删除世界书…",
                          testID: `world-context-delete-${book().file_id}`,
                          destructive: true,
                        },
                      ]}
                      onSelect={(id) => {
                        const current = book();
                        if (id === "open") {
                          editingId.set("");
                          scanResult.set(null);
                          showRoute({ kind: "detail" });
                          void openWorldBook(current);
                        }
                        if (id === "toggle") void toggleActiveWorldBook(current.file_id);
                        if (id === "export") void exportWorldBook(current);
                        if (id === "delete") {
                          void confirmDestructiveDelete({
                            title: "删除世界书",
                            description: `删除「${current.name || current.file_id}」后无法恢复。`,
                          }).then((ok) => {
                            if (ok) void deleteWorldBook(current);
                          });
                        }
                      }}
                      trigger={
                    <View
                      testID={`world-book-${book().file_id}`}
                      onPress={() => {
                        editingId.set("");
                        scanResult.set(null);
                        showRoute({ kind: "detail" });
                        void openWorldBook(book());
                      }}
                      class={`min-h-14 flex-row items-center gap-3 px-4 py-2.5 active:opacity-75 ${
                        selectedBookName() === book().file_id
                          ? "bg-selection"
                          : ""
                      }`}
                    >
                      <IconTile icon="book" tone={isActive(book().file_id) ? "orange" : "gray"} />
                      <View class="flex-1 gap-0.5">
                        <Text
                          class={`${type.headline} text-card-foreground`}
                          style={{ numberOfLines: 1 }}
                        >
                          {book().name || book().file_id}
                        </Text>
                        {book().name && book().name !== book().file_id ? (
                          <Text
                            class={`${type.footnote} text-secondary-label`}
                            style={{ numberOfLines: 1 }}
                          >
                            {book().file_id}
                          </Text>
                        ) : null}
                      </View>
                      {isActive(book().file_id) ? (
                        <Badge tone="success">
                          <Text class={`${type.caption2} font-medium text-success`}>已启用</Text>
                        </Badge>
                      ) : null}
                      <AppIcon name="chevronRight" size={14} color={token("tertiary-label")} />
                    </View>
                      }
                    />
                )}
              </List>
            </View>
    </>
  );

  const detailView = (
    <>
    <If when={editingId() !== ""}>
      {() => (
    <View
      testID="world-entry-dialog"
      class="flex-1 flex-col bg-background"
    >
      <Scroll class="flex-1" keyboardDismissMode="on-drag" keyboardShouldPersistTaps="handled">
        <View class="p-4">
          <EntryEditor
            isNew={editingId() === "__new__"}
            draft={entryDraft()}
            saving={savingEntry()}
            onChange={patchEntryDraft}
            onSave={() => void saveEntry()}
            onCancel={() => editingId.set("")}
          />
        </View>
      </Scroll>
    </View>
      )}
    </If>
    <View
      class="flex-1 flex-col bg-background"
      style={{ display: editingId() === "" ? "flex" : "none" }}
    >
            {selectedBook() ? (
              <View class="flex-1 flex-col">
                <View class={`gap-3 px-4 py-3 ${surface.chrome}`}>
                  <View class="flex-row flex-wrap items-center justify-between gap-2">
                    <View class="flex-row flex-wrap items-center gap-2">
                      <ActionButton
                        testID="toggle-world-active"
                        label={
                          isActive(selectedBook()!.file_id)
                            ? "已启用注入"
                            : "启用注入"
                        }
                        tone="primary"
                        onPress={() => {
                          const book = selectedBook();
                          if (book) void toggleActiveWorldBook(book.file_id);
                        }}
                      />
                      <ActionButton
                        testID="add-world-entry"
                        label="新增条目"
                        tone="primary"
                        disabled={editingId() === "__new__"}
                        onPress={beginCreateEntry}
                      />
                      <MoreMenu
                        testID="world-detail-more"
                        accessibilityLabel="更多世界书操作"
                        items={[
                          { id: "export", label: "导出世界书 JSON", testID: "export-world" },
                          { id: "delete", label: "删除世界书", testID: "delete-world", destructive: true },
                        ]}
                        onSelect={(id) => {
                          const book = selectedBook();
                          if (!book) return;
                          if (id === "export") void exportWorldBook(book);
                          if (id === "delete") {
                            void confirmDestructiveDelete({
                              title: "删除世界书",
                              description: `删除「${book.name || book.file_id}」后无法恢复。`,
                            }).then((ok) => {
                              if (ok) void deleteWorldBook(book);
                            });
                          }
                        }}
                      />
                    </View>
                  </View>
                  <View class="h-10 flex-row items-center gap-2 rounded-control bg-fill-tertiary px-3">
                    <AppIcon name="search" size={16} color={token("secondary-label")} />
                    <Input
                      testID="world-search"
                      accessibilityLabel="搜索条目"
                      value={searchQuery()}
                      placeholder="搜索关键词或内容…"
                      onChange={(event: { value: string }) =>
                        searchQuery.set(event.value)
                      }
                      class="flex-1 border-0 bg-transparent px-0 py-0 text-body text-foreground"
                    />
                  </View>
                </View>

                <Scroll class="flex-1" keyboardDismissMode="on-drag" keyboardShouldPersistTaps="handled">
                  <View
                    class="gap-4 pb-24"
                    style={{
                      paddingLeft: 16,
                      paddingRight: 16,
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
                        class="text-footnote"
                        style={{
                          color: budgetOver()
                            ? token("destructive")
                            : token("muted-foreground"),
                        }}
                      >
                        {budgetSummary()}
                      </Text>
                      <View class="gap-2 rounded-control bg-fill-tertiary p-4">
                        <View class="flex-row flex-wrap items-center justify-between gap-2">
                          <Text class={`${type.caption1} font-semibold text-secondary-label`}>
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
                          placeholder="输入测试文本"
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
                            class="gap-2 rounded-control bg-fill-tertiary p-3"
                          >
                            <Text class={`${type.footnote} font-medium text-card-foreground`}>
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
                                  class="flex-row flex-wrap items-center gap-2 rounded-control bg-fill-tertiary px-2.5 py-1.5"
                                >
                                  <Badge tone="primary">
                                    <Text class="text-footnote">常驻</Text>
                                  </Badge>
                                  <Text class={`${type.footnote} font-medium text-card-foreground`}>
                                    {entry().comment || `条目 #${entry().uid}`}
                                  </Text>
                                  <Text class={`${type.footnote} text-secondary-label`}>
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
                                  class="flex-row flex-wrap items-center gap-2 rounded-control bg-fill-tertiary px-2.5 py-1.5"
                                >
                                  <Badge tone="secondary">
                                    <Text class="text-footnote">动态</Text>
                                  </Badge>
                                  <Text class={`${type.footnote} font-medium text-card-foreground`}>
                                    {entry().comment || `条目 #${entry().uid}`}
                                  </Text>
                                  <Text class={`${type.footnote} text-secondary-label`}>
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
                                  class="flex-row flex-wrap items-center gap-2 rounded-control bg-fill-tertiary px-2.5 py-1.5"
                                >
                                  <Badge tone="outline">
                                    <Text class="text-footnote">未激活</Text>
                                  </Badge>
                                  <Text class={`${type.footnote} font-medium text-card-foreground`}>
                                    {entry().comment || `条目 #${entry().uid}`}
                                  </Text>
                                  <Text class={`${type.footnote} text-secondary-label`}>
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
                          icon="sparkles"
                          title={
                            worldEntries().length === 0
                              ? "这本世界书还没有条目"
                              : "没有匹配的条目"
                          }
                          class="py-12"
                        />
                      </View>
                    ) : null}

                    <View class="overflow-hidden rounded-card border border-separator bg-card">
                    <Each of={filteredEntries()} key={(entry) => entry.id}>
                      {(entry, index) => (
                        <>
                        {index() > 0 ? <View class={surface.separator} /> : null}
                        <ItemContextMenu
                          testID={`world-entry-context-menu-${entry().id}`}
                          actions={[
                            { id: "edit", label: "编辑条目", testID: `world-entry-context-edit-${entry().id}` },
                            {
                              id: "delete",
                              label: "删除条目…",
                              testID: `world-entry-context-delete-${entry().id}`,
                              destructive: true,
                            },
                          ]}
                          onSelect={(id) => {
                            const current = entry();
                            if (id === "edit") beginEditEntry(current);
                            if (id === "delete") {
                              void confirmDestructiveDelete({
                                title: "删除条目",
                                description: `删除「${current.comment || `条目 #${current.id}`}」后无法恢复。`,
                              }).then((ok) => {
                                if (ok) void removeEntry(current.id);
                              });
                            }
                          }}
                          trigger={
                        <View
                          testID={`world-entry-${entry().id}`}
                          class="gap-2 px-4 py-3.5"
                        >
                          <View class="gap-1">
                            <Text class={`${type.headline} text-card-foreground`}>
                              {entry().comment || `条目 #${entry().id}`}
                            </Text>
                            <Text class={`${type.footnote} text-secondary-label`}>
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
                                  <View class="rounded-control bg-fill-tertiary px-2 py-0.5">
                                    <Text class={`${type.footnote} text-secondary-label`}>
                                      {key()}
                                    </Text>
                                  </View>
                                )}
                              </Each>
                            </View>
                          ) : null}

                          <Text class="text-subhead text-card-foreground">
                            {entry().content || "（空内容）"}
                          </Text>

                          <View class="flex-row flex-wrap items-center gap-2">
                            <ActionButton
                              testID={`edit-world-entry-${entry().id}`}
                              label="编辑"
                              onPress={() => beginEditEntry(entry())}
                            />
                            <ActionButton
                              testID={`delete-world-entry-${entry().id}`}
                              label="删除"
                              onPress={() => {
                                void confirmDestructiveDelete({
                                  title: "删除条目",
                                  description: `删除「${entry().comment || `条目 #${entry().id}`}」后无法恢复。`,
                                }).then((ok) => {
                                  if (ok) void removeEntry(entry().id);
                                });
                              }}
                            />
                          </View>
                        </View>
                          }
                        />
                        </>
                      )}
                    </Each>
                    </View>
                  </View>
                </Scroll>
              </View>
            ) : (
              <EmptyState
                icon="book"
                title="选择或导入一本世界书"
                class="flex-1"
              />
            )}
    </View>
    </>
  );
  const routeTitle = (route: Route) =>
    route.kind === "list"
      ? "世界书"
      : selectedBook()?.name || selectedBook()?.file_id || "世界书";

  return (
    <View class="flex-1 flex-col bg-background">
      <ListDetailLayout<Route>
        testID="world"
        sidebarTitle="世界书"
        stack={stack}
        compactRoot={{ kind: "list" }}
        desktopRoot={{ kind: "detail" }}
        
        list={listView}
        isListRoute={(route) => route.kind === "list"}
        detail={(route) =>
          route.kind === "detail" ? detailView : <View />
        }
        detailPage={(route, content) => (
          <PageFrame
            testID={`world-detail-${route.kind}`}
            title={routeTitle(route)}
            primaryAction={() =>
              route.kind === "detail" && editingId()
                ? worldEntrySaveAction()
                : undefined
            }
          >
            {content}
          </PageFrame>
        )}
        compactPage={(route, content, isList) => (
          <PageFrame
            testID={`world-page-${route.kind}`}
            title={routeTitle(route)}
            hidesBottomBarWhenPushed={!isList}
            rootBack={isList}
            
            onBack={isList ? closeOverlay : () => stack.pop()}
            backTestID={isList ? "library-back" : undefined}
            onBackPress={isList ? closeOverlay : undefined}
            actions={isList ? () => worldListActions() : undefined}
            primaryAction={
              () =>
                route.kind === "detail" && editingId()
                  ? worldEntrySaveAction()
                  : undefined
            }
          >
            {content}
          </PageFrame>
        )}
      />
    </View>
  );
}
