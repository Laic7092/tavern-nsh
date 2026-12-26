import { Clipboard, Scroll, signal, Text, token, View } from "nsh";
import { Button, Input } from "nsh/base";
import {
  deleteQuickReplySet,
  loadQuickReplySets,
  nextQuickReplyItemId,
  quickRepliesError,
  quickRepliesLoading,
  quickRepliesNotice,
  quickRepliesSaving,
  quickReplySets,
  saveQuickReplySet,
  selectedQuickReplySet,
  useQuickReply,
  type QuickReplyItem,
  type QuickReplySet,
} from "../quickReplies";
import { ActionButton, compact } from "../components/ui";

export function QuickRepliesPage() {
  const draftName = signal("");
  const draftItems = signal<QuickReplyItem[]>([]);
  const confirmDeleteSet = signal(false);
  const userEditing = signal(false);
  const mobilePane = signal<"list" | "editor">("list");

  function syncDraftFromSelected(preferredName?: string) {
    const name = preferredName ?? selectedQuickReplySet();
    const set = quickReplySets().find((item) => item.name === name);
    if (set) {
      draftName.set(set.name);
      draftItems.set(set.items.map((item) => ({ ...item })));
    } else {
      draftName.set("");
      draftItems.set([]);
    }
    confirmDeleteSet.set(false);
  }

  async function refresh(selectName?: string) {
    await loadQuickReplySets(selectName);
    if (!userEditing()) syncDraftFromSelected(selectName);
  }

  void refresh();

  function beginNewSet() {
    userEditing.set(true);
    mobilePane.set("editor");
    selectedQuickReplySet.set("");
    confirmDeleteSet.set(false);
    draftName.set("新快捷回复集");
    draftItems.set([{ id: "1", label: "", message: "", enabled: true }]);
  }

  function selectSet(set: QuickReplySet) {
    userEditing.set(true);
    mobilePane.set("editor");
    selectedQuickReplySet.set(set.name);
    draftName.set(set.name);
    draftItems.set(set.items.map((item) => ({ ...item })));
    confirmDeleteSet.set(false);
  }

  async function removeSelectedSet() {
    await deleteQuickReplySet(selectedQuickReplySet());
    userEditing.set(false);
    syncDraftFromSelected();
  }

  async function addItem() {
    const items = draftItems();
    const id = await nextQuickReplyItemId(items);
    draftItems.set([
      ...items,
      { id, label: "", message: "", enabled: true },
    ]);
  }

  function updateItem(index: number, patch: Partial<QuickReplyItem>) {
    draftItems.update((items) =>
      items.map((item, current) =>
        current === index ? { ...item, ...patch } : item,
      ),
    );
  }

  function removeItem(index: number) {
    draftItems.update((items) => items.filter((_, current) => current !== index));
  }

  return (
    <View
      class="flex-1 bg-background"
      style={{ flexDirection: compact() ? "column" : "row" }}
    >
      {!compact() || mobilePane() === "list" ? (
      <View
        class={
          compact()
            ? "flex-1 flex-col bg-card"
            : "flex-col border-r border-border bg-card"
        }
        style={{ width: compact() ? "100%" : 300 }}
      >
        <View class="flex-row items-center justify-between border-b border-border px-4 py-3">
          <View class="gap-0.5">
            <Text class="text-lg font-semibold text-card-foreground">快捷回复</Text>
            <Text class="text-xs text-muted-foreground">
              共 {quickReplySets().length} 组
            </Text>
          </View>
          <Button
            testID="quick-reply-new"
            onPress={beginNewSet}
            class="h-9 items-center justify-center rounded-xl px-3 active:opacity-80"
            style={{ backgroundColor: token("primary") }}
          >
            <Text class="text-xs font-medium" style={{ color: token("primary-foreground") }}>
              新建
            </Text>
          </Button>
        </View>
        <View class="gap-1 px-3 py-2">
          {quickRepliesNotice() ? (
            <Text testID="quick-replies-notice" class="text-xs text-muted-foreground">
              {quickRepliesNotice()}
            </Text>
          ) : null}
          {quickRepliesError() ? (
            <Text testID="quick-replies-error" class="text-xs text-destructive">
              {quickRepliesError()}
            </Text>
          ) : null}
        </View>
        <Scroll class="flex-1">
          <View class="gap-1 px-2 pb-4">
            {quickRepliesLoading() ? (
              <Text class="px-2 py-2 text-xs text-muted-foreground">读取中…</Text>
            ) : null}
            {quickReplySets().length === 0 && !quickRepliesLoading() ? (
              <Text class="px-2 py-3 text-xs text-muted-foreground">
                还没有快捷回复集。点击「新建」创建第一组。
              </Text>
            ) : null}
            <Each of={quickReplySets()} key={(set) => set.name}>
              {(set) => (
                <View
                  testID={`quick-reply-set-${set().name}`}
                  onPress={() => selectSet(set())}
                  class="gap-0.5 rounded-xl px-3 py-2 active:opacity-80"
                  style={{
                    backgroundColor:
                      selectedQuickReplySet() === set().name
                        ? token("muted")
                        : token("card"),
                  }}
                >
                  <Text
                    class="text-sm font-medium text-card-foreground"
                    style={{ numberOfLines: 1 }}
                  >
                    {set().name}
                  </Text>
                  <Text class="text-xs text-muted-foreground" style={{ numberOfLines: 1 }}>
                    {set().items.length} 条快捷回复
                  </Text>
                </View>
              )}
            </Each>
          </View>
        </Scroll>
      </View>
      ) : null}

      {!compact() || mobilePane() === "editor" ? (
      <Scroll class="flex-1">
        <View
          testID="quick-reply-editor"
          class="gap-4"
          style={{
            paddingLeft: compact() ? 16 : 24,
            paddingRight: compact() ? 16 : 24,
            paddingTop: compact() ? 16 : 24,
            paddingBottom: 96,
            maxWidth: 860,
          }}
        >
          {compact() ? (
            <View class="flex-row">
              <ActionButton
                testID="quick-reply-back"
                label="← 返回快捷回复列表"
                onPress={() => mobilePane.set("list")}
              />
            </View>
          ) : null}
          <View class="flex-row flex-wrap items-end justify-between gap-3">
            <View class="flex-1 gap-1.5">
              <Text class="text-xs font-medium text-muted-foreground">快捷回复集名称</Text>
              <Input
                testID="quick-reply-set-name"
                accessibilityLabel="快捷回复集名称"
                value={draftName()}
                placeholder="例如：常用开场白"
                onChange={(event: { value: string }) => draftName.set(event.value)}
                class="rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground"
              />
            </View>
            <Button
              testID="quick-reply-add-item"
              onPress={() => void addItem()}
              class="h-10 items-center justify-center rounded-xl px-4 active:opacity-80"
              style={{ backgroundColor: token("muted") }}
            >
              <Text class="text-xs font-medium text-foreground">新增一条</Text>
            </Button>
          </View>

          {draftItems().length === 0 ? (
            <View class="items-center gap-1 rounded-2xl border border-border bg-card py-10">
              <Text class="text-sm text-muted-foreground">这一组还没有快捷回复</Text>
              <Text class="text-xs text-muted-foreground">点击「新增一条」开始编辑</Text>
            </View>
          ) : null}

          <Each of={draftItems()} key="index">
            {(item, index) => (
              <View
                testID={`quick-reply-item-${index()}`}
                class="gap-3 rounded-2xl border border-border bg-card p-4"
              >
                <View class="flex-row items-center gap-2">
                  <View class="flex-1 gap-1.5">
                    <Text class="text-xs font-medium text-muted-foreground">按钮名称</Text>
                    <Input
                      testID={`quick-reply-label-${index()}`}
                      accessibilityLabel="快捷回复名称"
                      value={item().label}
                      placeholder="例如：打招呼"
                      onChange={(event: { value: string }) =>
                        updateItem(index(), { label: event.value })
                      }
                      class="rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground"
                    />
                  </View>
                  <Button
                    testID={`quick-reply-enabled-${index()}`}
                    onPress={() => updateItem(index(), { enabled: !item().enabled })}
                    class="mt-4 h-10 rounded-xl px-3 active:opacity-70"
                    style={{
                      backgroundColor: item().enabled ? token("primary") : token("muted"),
                    }}
                  >
                    <Text
                      class="text-xs font-medium"
                      style={{
                        color: item().enabled
                          ? token("primary-foreground")
                          : token("muted-foreground"),
                      }}
                    >
                      {item().enabled ? "启用" : "停用"}
                    </Text>
                  </Button>
                </View>
                <View class="gap-1.5">
                  <Text class="text-xs font-medium text-muted-foreground">回复内容</Text>
                  <Input
                    testID={`quick-reply-message-${index()}`}
                    accessibilityLabel="快捷回复内容"
                    value={item().message}
                    multiline
                    placeholder="点击后填入聊天输入框的内容"
                    onChange={(event: { value: string }) =>
                      updateItem(index(), { message: event.value })
                    }
                    class="rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground"
                    style={{ minHeight: 76 }}
                  />
                </View>
                <View class="flex-row items-center gap-2">
                  <Button
                    testID={`quick-reply-use-${index()}`}
                    onPress={() => useQuickReply(item().message)}
                    class="rounded-lg px-3 py-1.5 active:opacity-70"
                    style={{ backgroundColor: token("primary") }}
                  >
                    <Text class="text-xs font-medium" style={{ color: token("primary-foreground") }}>
                      填入聊天
                    </Text>
                  </Button>
                  <Button
                    testID={`quick-reply-copy-${index()}`}
                    onPress={() => {
                      void Clipboard.writeText(item().message);
                      quickRepliesNotice.set("已复制快捷回复内容");
                    }}
                    class="rounded-lg px-3 py-1.5 active:opacity-70"
                    style={{ backgroundColor: token("muted") }}
                  >
                    <Text class="text-xs font-medium text-muted-foreground">复制</Text>
                  </Button>
                  <View class="flex-1" />
                  <Button
                    testID={`quick-reply-remove-${index()}`}
                    onPress={() => removeItem(index())}
                    class="rounded-lg px-3 py-1.5 active:opacity-70"
                    style={{ backgroundColor: token("muted") }}
                  >
                    <Text class="text-xs text-destructive">移除</Text>
                  </Button>
                </View>
              </View>
            )}
          </Each>

          <View class="flex-row items-center gap-2 border-t border-border pt-4">
            <Button
              testID="quick-reply-save"
              disabled={quickRepliesSaving()}
              onPress={() => void saveQuickReplySet(draftName(), draftItems())}
              class="h-10 items-center justify-center rounded-xl px-5 active:opacity-80 disabled:opacity-50"
              style={{ backgroundColor: token("primary") }}
            >
              <Text class="text-sm font-medium" style={{ color: token("primary-foreground") }}>
                {quickRepliesSaving() ? "保存中…" : "保存快捷回复集"}
              </Text>
            </Button>
            <Button
              testID="quick-reply-reload"
              onPress={() => {
                userEditing.set(false);
                void refresh();
              }}
              class="h-10 items-center justify-center rounded-xl px-4 active:opacity-80"
              style={{ backgroundColor: token("muted") }}
            >
              <Text class="text-sm font-medium text-muted-foreground">重新读取</Text>
            </Button>
            <View class="flex-1" />
            {selectedQuickReplySet() ? (
              confirmDeleteSet() ? (
                <View class="flex-row items-center gap-2">
                  <Button
                    testID="quick-reply-confirm-delete-set"
                    onPress={() => void removeSelectedSet()}
                    class="h-10 items-center justify-center rounded-xl px-4 active:opacity-80"
                    style={{ backgroundColor: token("destructive") }}
                  >
                    <Text
                      class="text-sm font-medium"
                      style={{ color: token("primary-foreground") }}
                    >
                      确认删除
                    </Text>
                  </Button>
                  <Button
                    onPress={() => confirmDeleteSet.set(false)}
                    class="h-10 items-center justify-center rounded-xl px-4 active:opacity-80"
                    style={{ backgroundColor: token("muted") }}
                  >
                    <Text class="text-sm font-medium text-muted-foreground">取消</Text>
                  </Button>
                </View>
              ) : (
                <Button
                  testID="quick-reply-delete-set"
                  onPress={() => confirmDeleteSet.set(true)}
                  class="h-10 items-center justify-center rounded-xl px-4 active:opacity-80"
                  style={{ backgroundColor: token("muted") }}
                >
                  <Text class="text-sm font-medium text-destructive">删除这一组</Text>
                </Button>
              )
            ) : null}
          </View>
        </View>
      </Scroll>
      ) : null}
    </View>
  );
}
