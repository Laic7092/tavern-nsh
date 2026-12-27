import { computed, Scroll, signal, Text, View } from "nsh";
import { Tavern } from "tavern-nsh-native";
import {
  bookCharacter,
  bookDraft,
  bookError,
  bookLoading,
  bookNotice,
  bookWorld,
  closeCharacterBook,
  characterBookSaveAction,
  nextBookEntryId,
  type CharacterBookDraft,
  type CharacterBookEntry,
} from "../characterBook";
import { ActionButton, AppDialog, Badge, ChoiceGroup, EmptyState, Field, SwitchControl, DialogScroll, FormRow, PageScaffold } from "../components/ui";
import { PageActionButton } from "../components/PageFrame";
import { isCompact } from "../adaptation";
import { toastSignal } from "../toast";

const BOOK_ENTRY_DEFAULTS = JSON.parse(
  Tavern.normalizeCharacterBookEntryDraft("{}"),
) as CharacterBookEntry;

function parseOptionalBookNumber(raw: string): number | null {
  return JSON.parse(
    Tavern.parseOptionalNonnegativeInt(raw),
  ) as number | null;
}

function EntryEditor(props: {
  isNew: boolean;
  comment: string;
  keys: string;
  secondaryKeys: string;
  content: string;
  order: string;
  depth: string;
  probability: string;
  position: number;
  constant: boolean;
  selective: boolean;
  enabled: boolean;
  onComment: (value: string) => void;
  onKeys: (value: string) => void;
  onSecondaryKeys: (value: string) => void;
  onContent: (value: string) => void;
  onOrder: (value: string) => void;
  onDepth: (value: string) => void;
  onProbability: (value: string) => void;
  onPosition: (value: number) => void;
  onToggleConstant: () => void;
  onToggleSelective: () => void;
  onToggleEnabled: () => void;
  onSave: () => void;
  onCancel: () => void;
}) {
  return (
    <View
      testID="book-entry-editor"
      class="gap-4 rounded-2xl border border-primary bg-card p-5"
    >
      <Text class="text-base font-semibold text-card-foreground">
        {props.isNew ? "新增世界书条目" : "编辑世界书条目"}
      </Text>
      <Field
        label="备注"
        testID="book-edit-comment"
        value={props.comment}
        placeholder="条目备注"
        onChange={props.onComment}
      />
      <Field
        label="关键词（逗号分隔）"
        testID="book-edit-keys"
        value={props.keys}
        placeholder="例如：遗迹, ruins"
        onChange={props.onKeys}
      />
      <Field
        label="次要关键词（逗号分隔）"
        testID="book-edit-secondary-keys"
        value={props.secondaryKeys}
        placeholder="可选：只在同时命中时启用的补充词"
        onChange={props.onSecondaryKeys}
      />
      <Field
        label="内容"
        testID="book-edit-content"
        value={props.content}
        multiline
        minHeight={104}
        onChange={props.onContent}
      />
      <FormRow gap="md">
        <View class="flex-1">
          <Field
            label="顺序"
            testID="book-edit-order"
            value={props.order}
            onChange={props.onOrder}
          />
        </View>
        <View class="flex-1">
          <Field
            label="深度"
            testID="book-edit-depth"
            value={props.depth}
            onChange={props.onDepth}
          />
        </View>
        <View class="flex-1">
          <Field
            label="概率 %"
            testID="book-edit-probability"
            value={props.probability}
            onChange={props.onProbability}
          />
        </View>
      </FormRow>
      <FormRow gap="md">
        <View class="flex-1 gap-1.5">
          <Text class="text-xs font-medium text-muted-foreground">注入位置</Text>
          <ChoiceGroup
            accessibilityLabel="注入位置"
            items={[
              { value: 0, label: "角色前", testID: "book-edit-position-before" },
              { value: 1, label: "角色后", testID: "book-edit-position-after" },
            ]}
            value={props.position}
            onChange={(value) => props.onPosition(value as number)}
          />
        </View>
        <View class="flex-1 gap-1.5">
          <Text class="text-xs font-medium text-muted-foreground">常驻</Text>
          <SwitchControl
            testID="book-edit-constant"
            checked={props.constant}
            label={props.constant ? "是" : "否"}
            onChange={() => props.onToggleConstant()}
          />
        </View>
        <View class="flex-1 gap-1.5">
          <Text class="text-xs font-medium text-muted-foreground">选择性</Text>
          <SwitchControl
            testID="book-edit-selective"
            checked={props.selective}
            label={props.selective ? "是" : "否"}
            onChange={() => props.onToggleSelective()}
          />
        </View>
        <View class="flex-1 gap-1.5">
          <Text class="text-xs font-medium text-muted-foreground">启用</Text>
          <SwitchControl
            testID="book-edit-enabled"
            checked={props.enabled}
            label={props.enabled ? "启用" : "禁用"}
            onChange={() => props.onToggleEnabled()}
          />
        </View>
      </FormRow>
      <View class="flex-row justify-end gap-2 border-t border-border pt-4">
        <ActionButton
          testID="cancel-book-entry"
          label="取消"
          onPress={props.onCancel}
        />
        <ActionButton
          testID="save-book-entry"
          label="保存条目"
          tone="primary"
          onPress={props.onSave}
        />
      </View>
    </View>
  );
}

export function CharacterBookEditor() {
  const query = signal("");
  const editingId = signal("");
  const editingNew = signal(false);
  const confirmDeleteId = signal("");
  const editComment = signal("");
  const editKeys = signal("");
  const editSecondaryKeys = signal("");
  const editContent = signal("");
  const editOrder = signal(String(BOOK_ENTRY_DEFAULTS.order));
  const editDepth = signal(String(BOOK_ENTRY_DEFAULTS.depth));
  const editProbability = signal(String(BOOK_ENTRY_DEFAULTS.probability));
  const editPosition = signal(BOOK_ENTRY_DEFAULTS.position);
  const editConstant = signal(false);
  const editSelective = signal(false);
  const editEnabled = signal(true);

  const filteredEntries = computed(() => {
    const current = bookDraft();
    if (!current) return [];
    const needle = query().trim().toLowerCase();
    if (!needle) return current.entries;
    return current.entries.filter((entry) => {
      if (entry.comment.toLowerCase().includes(needle)) return true;
      if (entry.content.toLowerCase().includes(needle)) return true;
      return entry.keys.some((key) => key.toLowerCase().includes(needle));
    });
  });

  function updateDraft(patch: Partial<CharacterBookDraft>) {
    const current = bookDraft();
    if (!current) return;
    bookDraft.set({ ...current, ...patch });
  }

  function updateEntries(entries: CharacterBookEntry[]) {
    updateDraft({ entries });
  }

  function resetEntryEditor() {
    editingId.set("");
    editingNew.set(false);
    editComment.set("");
    editKeys.set("");
    editSecondaryKeys.set("");
    editContent.set("");
    editOrder.set(String(BOOK_ENTRY_DEFAULTS.order));
    editDepth.set(String(BOOK_ENTRY_DEFAULTS.depth));
    editProbability.set(String(BOOK_ENTRY_DEFAULTS.probability));
    editPosition.set(BOOK_ENTRY_DEFAULTS.position);
    editConstant.set(false);
    editSelective.set(false);
    editEnabled.set(true);
  }

  function beginCreateEntry() {
    confirmDeleteId.set("");
    resetEntryEditor();
    editingNew.set(true);
  }

  function beginEditEntry(entry: CharacterBookEntry) {
    confirmDeleteId.set("");
    editingNew.set(false);
    editingId.set(entry.id);
    editComment.set(entry.comment);
    editKeys.set(entry.keys.join(", "));
    editSecondaryKeys.set(entry.secondaryKeys.join(", "));
    editContent.set(entry.content);
    editOrder.set(String(entry.order));
    editDepth.set(String(entry.depth));
    editProbability.set(String(entry.probability));
    editPosition.set(entry.position);
    editConstant.set(entry.constant);
    editSelective.set(entry.selective);
    editEnabled.set(entry.enabled);
  }

  async function saveEntry() {
    const current = bookDraft();
    if (!current) return;
    const id = editingNew()
      ? await nextBookEntryId(current.entries)
      : editingId();
    const existing = current.entries.find((entry) => entry.id === id);
    const entry = JSON.parse(
      Tavern.normalizeCharacterBookEntryDraft(
        JSON.stringify({
          id,
          comment: editComment(),
          keys: editKeys(),
          secondaryKeys: editSecondaryKeys(),
          content: editContent(),
          enabled: editEnabled(),
          constant: editConstant(),
          selective: editSelective(),
          order: editOrder(),
          position: editPosition(),
          depth: editDepth(),
          probability: editProbability(),
          raw: existing?.raw ?? BOOK_ENTRY_DEFAULTS.raw,
        }),
      ),
    ) as CharacterBookEntry;
    if (editingNew()) {
      updateEntries([...current.entries, entry]);
    } else {
      updateEntries(
        current.entries.map((item) => (item.id === entry.id ? entry : item)),
      );
    }
    resetEntryEditor();
  }

  function removeEntry(id: string) {
    const current = bookDraft();
    if (!current) return;
    confirmDeleteId.set("");
    updateEntries(current.entries.filter((entry) => entry.id !== id));
    if (editingId() === id) resetEntryEditor();
  }

  toastSignal(() => bookNotice(), () => bookNotice.set(""), { testID: "book-notice" });

  toastSignal(() => bookError(), () => bookError.set(""), { tone: "error", testID: "book-error" });

  return (
    <View class="flex-1 flex-col bg-background">
      <PageScaffold testID="character-book-editor" maxWidth={900}>
          <View class="flex-row flex-wrap items-center justify-between gap-3">
            {bookWorld() ? (
              <Badge tone="secondary">
                <Text class="text-xs">关联世界书：{bookWorld()}</Text>
              </Badge>
            ) : (
              <View />
            )}
            <View class="flex-row flex-wrap items-center gap-2">
              <ActionButton
                testID="book-add-entry"
                label="新增条目"
                tone="primary"
                disabled={editingNew() || !bookDraft()}
                onPress={beginCreateEntry}
              />
              <PageActionButton
                action={characterBookSaveAction}
                tone="primary"
                size="md"
                hideOnNativeHeader
              />
            </View>
          </View>

          {bookLoading() ? (
            <Text class="px-1 py-6 text-xs text-muted-foreground">
              正在读取角色世界书…
            </Text>
          ) : bookDraft() ? (
            <View class="gap-4">
              <View
                class={
                  isCompact()
                    ? "gap-3 rounded-xl border border-border bg-card p-3.5"
                    : "gap-4 rounded-2xl border border-border bg-card p-5"
                }
              >
                <View class="flex-row flex-wrap items-start justify-between gap-3">
                  <View class="flex-1 gap-1" style={{ minWidth: 180 }}>
                    <Text
                      class={
                        isCompact()
                          ? "text-sm font-semibold text-card-foreground"
                          : "text-base font-semibold text-card-foreground"
                      }
                    >
                      世界书信息
                    </Text>
                  </View>
                  <View class="rounded-full bg-secondary px-2.5 py-1">
                    <Text class="text-xs text-secondary-foreground">
                      {bookDraft()!.entries.length} 条
                    </Text>
                  </View>
                </View>
                <Field
                  label="世界书名称"
                  testID="book-name"
                  value={bookDraft()!.name}
                  placeholder="角色世界书名称"
                  onChange={(value) => updateDraft({ name: value })}
                />
                <Field
                  label="描述"
                  testID="book-description"
                  value={bookDraft()!.description}
                  multiline
                  minHeight={64}
                  onChange={(value) => updateDraft({ description: value })}
                />
                <FormRow gap="md">
                  <View class="flex-1">
                    <Field
                      label="扫描深度（留空不限制）"
                      testID="book-scan-depth"
                      value={
                        bookDraft()!.scanDepth === null
                          ? ""
                          : String(bookDraft()!.scanDepth)
                      }
                      placeholder=""
                      onChange={(value) =>
                        updateDraft({
                          scanDepth: parseOptionalBookNumber(value),
                        })
                      }
                    />
                  </View>
                  <View class="flex-1">
                    <Field
                      label="Token 预算（留空不限制）"
                      testID="book-token-budget"
                      value={
                        bookDraft()!.tokenBudget === null
                          ? ""
                          : String(bookDraft()!.tokenBudget)
                      }
                      placeholder=""
                      onChange={(value) =>
                        updateDraft({
                          tokenBudget: parseOptionalBookNumber(value),
                        })
                      }
                    />
                  </View>
                  <View class="flex-1 gap-1.5">
                    <Text class="text-xs font-medium text-muted-foreground">
                      递归扫描
                    </Text>
                    <SwitchControl
                      testID="book-recursive-scanning"
                      checked={bookDraft()?.recursiveScanning ?? false}
                      label={bookDraft()?.recursiveScanning ? "是" : "否"}
                      onChange={(checked) =>
                        updateDraft({ recursiveScanning: checked })
                      }
                    />
                  </View>
                </FormRow>
              </View>

              <View class="gap-3">
                <View class="flex-row flex-wrap items-center justify-between gap-3">
                  <Text class="text-base font-semibold text-foreground">
                    条目
                  </Text>
                  <View class="flex-1" style={{ minWidth: 160 }}>
                    <Field
                      label="搜索条目"
                      testID="book-entry-search"
                      value={query()}
                      placeholder="搜索备注、关键词或内容…"
                      hideLabel={isCompact()}
                      onChange={(value) => query.set(value)}
                    />
                  </View>
                </View>

                {filteredEntries().length === 0 &&
                !editingNew() &&
                editingId() === "" ? (
                  <View testID="book-empty">
                    <EmptyState
                      glyph="📖"
                      title={
                        (bookDraft()?.entries.length ?? 0) === 0
                          ? "角色世界书还没有条目"
                          : "没有匹配的条目"
                      }
                      class="py-12"
                    />
                  </View>
                ) : null}

                <Each of={filteredEntries()} key={(entry) => entry.id}>
                  {(entry) => (
                    <View
                      testID={`book-entry-${entry().id}`}
                      class="gap-3 rounded-2xl border border-border bg-card p-4"
                    >
                      <View class="gap-1">
                        <Text class="text-sm font-semibold text-card-foreground">
                          {entry().comment || `条目 #${entry().id}`}
                        </Text>
                        <Text class="text-xs text-muted-foreground">
                          {entry().constant ? "常驻 · " : ""}
                          {entry().selective ? "选择性 · " : ""}
                          {!entry().enabled ? "禁用 · " : ""}
                          {entry().position === 0 ? "角色前" : "角色后"} · 深度{" "}
                          {entry().depth} · 概率 {entry().probability}%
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
                      <Text class="text-sm text-card-foreground">
                        {entry().content || "（空内容）"}
                      </Text>
                      <View class="flex-row flex-wrap items-center gap-2 border-t border-border pt-3">
                        <ActionButton
                          testID={`edit-book-entry-${entry().id}`}
                          label="编辑"
                          onPress={() => beginEditEntry(entry())}
                        />
                        {confirmDeleteId() === entry().id ? (
                          <View class="flex-row items-center gap-2">
                            <ActionButton
                              testID={`confirm-delete-book-entry-${entry().id}`}
                              label="确认删除"
                              tone="destructive"
                              onPress={() => removeEntry(entry().id)}
                            />
                            <ActionButton
                              label="取消"
                              onPress={() => confirmDeleteId.set("")}
                            />
                          </View>
                        ) : (
                          <ActionButton
                            testID={`delete-book-entry-${entry().id}`}
                            label="删除"
                            onPress={() => confirmDeleteId.set(entry().id)}
                          />
                        )}
                      </View>
                    </View>
                  )}
                </Each>
              </View>
            </View>
          ) : (
            <EmptyState
              glyph="📖"
              title="还没有读取到世界书"
              class="py-12"
            />
          )}
      </PageScaffold>
      {editingNew() || editingId() !== "" ? (
        <AppDialog
          open={editingNew() || editingId() !== ""}
          testID="book-entry-dialog"
          accessibilityLabel={editingNew() ? "新增世界书条目" : "编辑世界书条目"}
          size="lg"
          panelClass="gap-2"
          onCancel={resetEntryEditor}
        >
          <DialogScroll>
            <EntryEditor
              isNew={editingNew()}
              comment={editComment()}
              keys={editKeys()}
              secondaryKeys={editSecondaryKeys()}
              content={editContent()}
              order={editOrder()}
              depth={editDepth()}
              probability={editProbability()}
              position={editPosition()}
              constant={editConstant()}
              selective={editSelective()}
              enabled={editEnabled()}
              onComment={(value) => editComment.set(value)}
              onKeys={(value) => editKeys.set(value)}
              onSecondaryKeys={(value) => editSecondaryKeys.set(value)}
              onContent={(value) => editContent.set(value)}
              onOrder={(value) => editOrder.set(value)}
              onDepth={(value) => editDepth.set(value)}
              onProbability={(value) => editProbability.set(value)}
              onPosition={(value) => editPosition.set(value)}
              onToggleConstant={() => editConstant.set(!editConstant())}
              onToggleSelective={() => editSelective.set(!editSelective())}
              onToggleEnabled={() => editEnabled.set(!editEnabled())}
              onSave={() => void saveEntry()}
              onCancel={resetEntryEditor}
            />
          </DialogScroll>
        </AppDialog>
      ) : null}
    </View>
  );
}
