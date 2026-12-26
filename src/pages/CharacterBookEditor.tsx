import { computed, Scroll, signal, Text, token, View } from "nsh";
import { Button } from "nsh/base";
import {
  bookCharacter,
  bookDraft,
  bookError,
  bookLoading,
  bookNotice,
  bookSaving,
  bookWorld,
  closeCharacterBook,
  nextBookEntryId,
  saveCharacterBook,
  type CharacterBookDraft,
  type CharacterBookEntry,
} from "../characterBook";
import {
  ActionButton,
  Badge,
  compact,
  EmptyState,
  Field,
  NoticeBar,
} from "../components/ui";

function parseKeys(raw: string): string[] {
  return raw
    .split(/[,，\n]/)
    .map((key) => key.trim())
    .filter((key) => key.length > 0);
}

function parseIntValue(raw: string, fallback: number): number {
  const value = Number(raw.trim());
  return Number.isFinite(value) ? Math.trunc(value) : fallback;
}

function parseNumberValue(raw: string, fallback: number): number {
  const value = Number(raw.trim());
  return Number.isFinite(value) ? value : fallback;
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
      <View class="flex-row items-center justify-between gap-3">
        <View class="gap-0.5">
          <Text class="text-base font-semibold text-card-foreground">
            {props.isNew ? "新增世界书条目" : "编辑世界书条目"}
          </Text>
          <Text class="text-xs text-muted-foreground">
            保存后会写入角色卡 character_book 并同步关联世界书。
          </Text>
        </View>
        <Badge tone="secondary">
          <Text class="text-xs">{props.isNew ? "新条目" : "编辑中"}</Text>
        </Badge>
      </View>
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
      <View class={compact() ? "gap-3" : "flex-row gap-3"}>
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
      </View>
      <View class={compact() ? "gap-3" : "flex-row gap-3"}>
        <View class="flex-1 gap-1.5">
          <Text class="text-xs font-medium text-muted-foreground">注入位置</Text>
          <View class="flex-row gap-2">
            <Button
              testID="book-edit-position-before"
              onPress={() => props.onPosition(0)}
              class="h-10 flex-1 items-center justify-center rounded-xl active:opacity-80"
              style={{
                backgroundColor:
                  props.position === 0 ? token("primary") : token("muted"),
              }}
            >
              <Text
                class="text-xs font-medium"
                style={{
                  color:
                    props.position === 0
                      ? token("primary-foreground")
                      : token("muted-foreground"),
                }}
              >
                角色前
              </Text>
            </Button>
            <Button
              testID="book-edit-position-after"
              onPress={() => props.onPosition(1)}
              class="h-10 flex-1 items-center justify-center rounded-xl active:opacity-80"
              style={{
                backgroundColor:
                  props.position === 1 ? token("primary") : token("muted"),
              }}
            >
              <Text
                class="text-xs font-medium"
                style={{
                  color:
                    props.position === 1
                      ? token("primary-foreground")
                      : token("muted-foreground"),
                }}
              >
                角色后
              </Text>
            </Button>
          </View>
        </View>
        <View class="flex-1 gap-1.5">
          <Text class="text-xs font-medium text-muted-foreground">常驻</Text>
          <Button
            testID="book-edit-constant"
            onPress={props.onToggleConstant}
            class="h-10 w-full items-center justify-center rounded-xl active:opacity-80"
            style={{
              backgroundColor: props.constant ? token("primary") : token("muted"),
            }}
          >
            <Text
              class="text-xs font-medium"
              style={{
                color: props.constant
                  ? token("primary-foreground")
                  : token("muted-foreground"),
              }}
            >
              {props.constant ? "是" : "否"}
            </Text>
          </Button>
        </View>
        <View class="flex-1 gap-1.5">
          <Text class="text-xs font-medium text-muted-foreground">选择性</Text>
          <Button
            testID="book-edit-selective"
            onPress={props.onToggleSelective}
            class="h-10 w-full items-center justify-center rounded-xl active:opacity-80"
            style={{
              backgroundColor: props.selective ? token("primary") : token("muted"),
            }}
          >
            <Text
              class="text-xs font-medium"
              style={{
                color: props.selective
                  ? token("primary-foreground")
                  : token("muted-foreground"),
              }}
            >
              {props.selective ? "是" : "否"}
            </Text>
          </Button>
        </View>
        <View class="flex-1 gap-1.5">
          <Text class="text-xs font-medium text-muted-foreground">启用</Text>
          <Button
            testID="book-edit-enabled"
            onPress={props.onToggleEnabled}
            class="h-10 w-full items-center justify-center rounded-xl active:opacity-80"
            style={{
              backgroundColor: props.enabled ? token("primary") : token("destructive"),
            }}
          >
            <Text
              class="text-xs font-medium"
              style={{
                color: token("primary-foreground"),
              }}
            >
              {props.enabled ? "启用" : "禁用"}
            </Text>
          </Button>
        </View>
      </View>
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
  const editOrder = signal("100");
  const editDepth = signal("4");
  const editProbability = signal("100");
  const editPosition = signal(0);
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
    editOrder.set("100");
    editDepth.set("4");
    editProbability.set("100");
    editPosition.set(0);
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
    const entry: CharacterBookEntry = {
      id,
      comment: editComment().trim(),
      keys: parseKeys(editKeys()),
      secondaryKeys: parseKeys(editSecondaryKeys()),
      content: editContent(),
      enabled: editEnabled(),
      constant: editConstant(),
      selective: editSelective(),
      order: parseIntValue(editOrder(), 100),
      position: editPosition(),
      depth: parseIntValue(editDepth(), 4),
      probability: parseNumberValue(editProbability(), 100),
      raw: existing?.raw ?? {},
    };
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

  return (
    <View class="flex-1 flex-col bg-background">
      {bookNotice() || bookError() ? (
        <View class="gap-2 px-4 pt-3">
          <NoticeBar testID="book-notice" message={bookNotice()} />
          <NoticeBar testID="book-error" message={bookError()} tone="error" />
        </View>
      ) : null}
      <Scroll class="flex-1">
        <View
          testID="character-book-editor"
          class="gap-4 pb-24"
          style={{
            maxWidth: 900,
            paddingLeft: compact() ? 16 : 28,
            paddingRight: compact() ? 16 : 28,
            paddingTop: compact() ? 16 : 24,
          }}
        >
          <View class="flex-row flex-wrap items-center justify-between gap-3">
            <View class="flex-1 gap-1" style={{ minWidth: 200 }}>
              <View class="flex-row">
                <ActionButton
                  testID="book-back"
                  label="← 返回角色"
                  onPress={closeCharacterBook}
                />
              </View>
              <Text class="text-2xl font-semibold text-foreground">
                {bookCharacter()?.name ?? "角色"} · 角色世界书
              </Text>
              <Text class="text-xs text-muted-foreground">
                编辑角色卡内嵌 character_book，并与条目格式兼容的世界书同步。
              </Text>
              {bookWorld() ? (
                <Badge tone="secondary">
                  <Text class="text-xs">关联世界书：{bookWorld()}</Text>
                </Badge>
              ) : null}
            </View>
            <View class="flex-row flex-wrap items-center gap-2">
              <ActionButton
                testID="book-add-entry"
                label="新增条目"
                tone="primary"
                disabled={editingNew() || !bookDraft()}
                onPress={beginCreateEntry}
              />
              <ActionButton
                testID="save-character-book"
                label={bookSaving() ? "保存中…" : "保存世界书"}
                tone="primary"
                size="md"
                disabled={bookSaving() || !bookDraft()}
                onPress={() => void saveCharacterBook()}
              />
            </View>
          </View>

          {bookLoading() ? (
            <Text class="px-1 py-6 text-xs text-muted-foreground">
              正在读取角色世界书…
            </Text>
          ) : bookDraft() ? (
            <View class="gap-4">
              <View class="gap-4 rounded-2xl border border-border bg-card p-5">
                <View class="flex-row flex-wrap items-start justify-between gap-3">
                  <View class="flex-1 gap-1" style={{ minWidth: 180 }}>
                    <Text class="text-base font-semibold text-card-foreground">
                      世界书信息
                    </Text>
                    <Text class="text-xs text-muted-foreground">
                      共 {bookDraft()!.entries.length} 条条目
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
                <View class={compact() ? "gap-3" : "flex-row gap-3"}>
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
                          scanDepth: value.trim()
                            ? parseIntValue(value, 0)
                            : null,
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
                          tokenBudget: value.trim()
                            ? parseIntValue(value, 0)
                            : null,
                        })
                      }
                    />
                  </View>
                  <View class="flex-1 gap-1.5">
                    <Text class="text-xs font-medium text-muted-foreground">
                      递归扫描
                    </Text>
                    <Button
                      testID="book-recursive-scanning"
                      onPress={() =>
                        updateDraft({
                          recursiveScanning: !(bookDraft()?.recursiveScanning ?? false),
                        })
                      }
                      class="h-10 w-full items-center justify-center rounded-xl active:opacity-80"
                      style={{
                        backgroundColor: bookDraft()?.recursiveScanning
                          ? token("primary")
                          : token("muted"),
                      }}
                    >
                      <Text
                        class="text-xs font-medium"
                        style={{
                          color: bookDraft()?.recursiveScanning
                            ? token("primary-foreground")
                            : token("muted-foreground"),
                        }}
                      >
                        {bookDraft()?.recursiveScanning ? "是" : "否"}
                      </Text>
                    </Button>
                  </View>
                </View>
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
                      onChange={(value) => query.set(value)}
                    />
                  </View>
                </View>

                {editingNew() || editingId() !== "" ? (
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
                ) : null}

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
                      description={
                        (bookDraft()?.entries.length ?? 0) === 0
                          ? "点击「新增条目」编写角色专属世界设定。"
                          : "换个关键词或清空搜索条件。"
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
                      <View class="flex-row flex-wrap items-center gap-2">
                        <Text class="text-sm font-semibold text-card-foreground">
                          {entry().comment || `条目 #${entry().id}`}
                        </Text>
                        {entry().constant ? (
                          <Badge tone="secondary">
                            <Text class="text-xs">常驻</Text>
                          </Badge>
                        ) : null}
                        {entry().selective ? (
                          <Badge tone="outline">
                            <Text class="text-xs">选择性</Text>
                          </Badge>
                        ) : null}
                        {!entry().enabled ? (
                          <Badge tone="outline">
                            <Text class="text-xs">禁用</Text>
                          </Badge>
                        ) : null}
                        <View class="flex-1" />
                        <Text class="text-xs text-muted-foreground">
                          {entry().position === 0 ? "角色前" : "角色后"} · 深度 {entry().depth} · 概率 {entry().probability}%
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
              description="可以点击「新增条目」开始编写，或返回角色详情。"
              class="py-12"
            />
          )}
        </View>
      </Scroll>
    </View>
  );
}
