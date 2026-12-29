import { Clipboard, effect, List, signal, Text, token, View } from "nsh";
import { Button, createNavStack, Input } from "nsh/base";
import { ListDetailLayout } from "../components/ListDetail";
import { closeOverlay } from "../store";
import { deleteQuickReplySet, loadQuickReplySets, nextQuickReplyItemId, quickRepliesError, quickRepliesLoading, quickRepliesNotice, quickRepliesSaving, quickReplySets, saveQuickReplySet, selectedQuickReplySet, useQuickReply, type QuickReplyItem, type QuickReplySet } from "../quickReplies";
import { confirmDelete, ItemContextMenu, PageScaffold, SwitchControl } from "../components/ui";
import { initialListDetailRoutes, isCompact, showListDetailRoute } from "../adaptation";
import { toastSignal } from "../toast";
import { type HeaderAction } from "../headerActions";
import { PageFrame } from "../components/PageFrame";

function quickReplySnapshot(name: string, items: QuickReplyItem[]): string {
  return JSON.stringify({
    name: name.trim(),
    items: items.map((item) => ({
      label: item.label,
      message: item.message,
      enabled: item.enabled,
    })),
  });
}

export function QuickRepliesPage(props: { embedded?: boolean } = {}) {
  const draftName = signal("");
  const draftItems = signal<QuickReplyItem[]>([]);
  const savedSnapshot = signal("");
  const userEditing = signal(false);
  type Route = { kind: "list" } | { kind: "editor" };
  const stack = createNavStack<Route>(
    initialListDetailRoutes<Route>({ kind: "list" }, { kind: "editor" }),
  );

  toastSignal(() => quickRepliesNotice(), () => quickRepliesNotice.set(""), { testID: "quick-replies-notice" });

  toastSignal(() => quickRepliesError(), () => quickRepliesError.set(""), { tone: "error", testID: "quick-replies-error" });

  function showRoute(route: Route) {
    showListDetailRoute(stack, route);
  }

  function syncDraftFromSelected(preferredName?: string) {
    const name = preferredName ?? selectedQuickReplySet();
    const set = quickReplySets().find((item) => item.name === name);
    if (set) {
      draftName.set(set.name);
      draftItems.set(set.items.map((item) => ({ ...item })));
      savedSnapshot.set(quickReplySnapshot(set.name, set.items));
    } else {
      draftName.set("");
      draftItems.set([]);
      savedSnapshot.set("");
    }
  }

  async function refresh(selectName?: string) {
    await loadQuickReplySets(selectName);
    if (!userEditing()) syncDraftFromSelected(selectName);
  }

  void refresh();

  async function beginNewSet() {
    await flushPendingSave();
    userEditing.set(true);
    showRoute({ kind: "editor" });
    selectedQuickReplySet.set("");
    const items: QuickReplyItem[] = [
      { id: "1", label: "", message: "", enabled: true },
    ];
    draftName.set("新快捷回复集");
    draftItems.set(items);
    savedSnapshot.set(quickReplySnapshot("新快捷回复集", items));
  }

  async function selectSet(set: QuickReplySet) {
    await flushPendingSave();
    userEditing.set(true);
    showRoute({ kind: "editor" });
    selectedQuickReplySet.set(set.name);
    draftName.set(set.name);
    draftItems.set(set.items.map((item) => ({ ...item })));
    savedSnapshot.set(quickReplySnapshot(set.name, set.items));
  }

  async function removeSelectedSet() {
    const name = selectedQuickReplySet();
    if (!name) return;
    const ok = await confirmDelete({
      title: "删除快捷回复集",
      description: `删除「${name}」后无法恢复。`,
    });
    if (!ok) return;
    await deleteQuickReplySet(name);
    userEditing.set(false);
    syncDraftFromSelected();
    if (isCompact()) stack.popToRoot();
  }

  async function removeSet(set: QuickReplySet) {
    const ok = await confirmDelete({
      title: "删除快捷回复集",
      description: `删除「${set.name}」后无法恢复。`,
    });
    if (!ok) return;
    await deleteQuickReplySet(set.name);
    if (selectedQuickReplySet() === set.name) {
      userEditing.set(false);
      selectedQuickReplySet.set("");
      syncDraftFromSelected("");
    }
    await refresh();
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

  let saveTimer: ReturnType<typeof setTimeout> | undefined;

  function queueSave(delay = 500) {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      saveTimer = undefined;
      void persist();
    }, delay);
  }

  async function persist(): Promise<void> {
    if (!userEditing()) return;
    const name = draftName().trim();
    if (!name) return;
    const items = draftItems().map((item) => ({ ...item }));
    const snapshot = quickReplySnapshot(name, items);
    if (snapshot === savedSnapshot()) return;
    if (quickRepliesSaving()) {
      queueSave(200);
      return;
    }
    const ok = await saveQuickReplySet(name, items);
    if (!ok) return;
    savedSnapshot.set(snapshot);
    if (
      userEditing() &&
      quickReplySnapshot(draftName(), draftItems()) !== savedSnapshot()
    ) {
      queueSave(500);
    }
  }

  async function flushPendingSave(): Promise<void> {
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = undefined;
    }
    await persist();
  }

  effect(() => {
    if (!userEditing()) return;
    const name = draftName().trim();
    if (!name) return;
    const snapshot = quickReplySnapshot(name, draftItems());
    if (snapshot === savedSnapshot()) return;
    queueSave(500);
    return () => {
      if (saveTimer) {
        clearTimeout(saveTimer);
        saveTimer = undefined;
      }
    };
  });

  effect(() => {
    return () => {
      if (saveTimer) {
        clearTimeout(saveTimer);
        saveTimer = undefined;
      }
      void persist();
    };
  });

  const newButton = () => (
    <Button
      testID="quick-reply-new"
      onPress={() => void beginNewSet()}
      class="h-9 items-center justify-center rounded-xl px-3 active:opacity-80"
      style={{ backgroundColor: token("primary") }}
    >
      <Text class="text-xs font-medium" style={{ color: token("primary-foreground") }}>
        新建
      </Text>
    </Button>
  );

  function quickReplyListActions(): HeaderAction[] {
    return [
      {
        key: "quick-reply-new",
        testID: "quick-reply-new",
        label: "新建快捷回复集",
        icon: "add",
        onPress: () => void beginNewSet(),
      },
    ];
  }

  const listView = (
    <>
      {isCompact() ? null : (
        <View
          class={`flex-row items-center justify-end border-b border-border px-4 py-3`}
        >
          {newButton()}
        </View>
      )}
      <List
        testID="quick-reply-list"
        each={quickReplySets()}
        keyExtractor={(set) => set.name}
        estimatedItemSize={58}
        class="flex-1"
        contentClass="pb-4"
        separator={<View class="h-px bg-border/60" />}
        empty={
          quickRepliesLoading() ? (
            <Text class="px-2 py-2 text-xs text-muted-foreground">读取中…</Text>
          ) : (
            <Text class="px-2 py-3 text-xs text-muted-foreground">还没有快捷回复集</Text>
          )
        }
      >
        {(set) => (
          <ItemContextMenu
            testID={`quick-reply-context-menu-${set().name}`}
            actions={[
              { id: "open", label: "打开快捷回复集", testID: `quick-reply-context-open-${set().name}` },
              {
                id: "delete",
                label: "删除快捷回复集…",
                testID: `quick-reply-context-delete-${set().name}`,
                destructive: true,
              },
            ]}
            onSelect={(id) => {
              const current = set();
              if (id === "open") void selectSet(current);
              if (id === "delete") void removeSet(current);
            }}
            trigger={
          <View
            testID={`quick-reply-set-${set().name}`}
            onPress={() => void selectSet(set())}
            class={`gap-0.5 px-4 py-2.5 active:bg-muted/60 ${
              selectedQuickReplySet() === set().name ? "bg-muted" : ""
            }`}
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
            }
          />
        )}
      </List>
    </>
  );

  const editorView = (
    <PageScaffold testID="quick-reply-editor" maxWidth={860}>
          <View class="flex-row flex-wrap items-end justify-between gap-3">
            <View class="flex-1 gap-1.5">
              <Text class="text-xs font-medium text-muted-foreground">快捷回复集名称</Text>
              <Input
                testID="quick-reply-set-name"
                accessibilityLabel="快捷回复集名称"
                value={draftName()}
                placeholder="快捷回复集名称"
                onChange={(event: { value: string }) => draftName.set(event.value)}
                class="rounded-xl bg-foreground/5 px-3 py-2 text-sm text-foreground"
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
            <View class="items-center rounded-2xl bg-foreground/5 py-10">
              <Text class="text-sm text-muted-foreground">还没有快捷回复</Text>
            </View>
          ) : null}

          <Each of={draftItems()} key="index">
            {(item, index) => (
              <View
                testID={`quick-reply-item-${index()}`}
                class="gap-3 rounded-2xl bg-foreground/5 p-4"
              >
                <View class="flex-row items-center gap-2">
                  <View class="flex-1 gap-1.5">
                    <Text class="text-xs font-medium text-muted-foreground">按钮名称</Text>
                    <Input
                      testID={`quick-reply-label-${index()}`}
                      accessibilityLabel="快捷回复名称"
                      value={item().label}
                      placeholder="按钮名称"
                      onChange={(event: { value: string }) =>
                        updateItem(index(), { label: event.value })
                      }
                      class="rounded-xl bg-foreground/5 px-3 py-2 text-sm text-foreground"
                    />
                  </View>
                  <View class="mt-4">
                    <SwitchControl
                      testID={`quick-reply-enabled-${index()}`}
                      checked={item().enabled}
                      label={item().enabled ? "启用" : "停用"}
                      onChange={(checked) =>
                        updateItem(index(), { enabled: checked })
                      }
                    />
                  </View>
                </View>
                <View class="gap-1.5">
                  <Text class="text-xs font-medium text-muted-foreground">回复内容</Text>
                  <Input
                    testID={`quick-reply-message-${index()}`}
                    accessibilityLabel="快捷回复内容"
                    value={item().message}
                    multiline
                    placeholder="回复内容"
                    onChange={(event: { value: string }) =>
                      updateItem(index(), { message: event.value })
                    }
                    class="rounded-xl bg-foreground/5 px-3 py-2 text-sm text-foreground"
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
            <View class="flex-1" />
            {selectedQuickReplySet() ? (
              <Button
                testID="quick-reply-delete-set"
                onPress={() => void removeSelectedSet()}
                class="h-10 items-center justify-center rounded-xl px-4 active:opacity-80"
                style={{ backgroundColor: token("muted") }}
              >
                <Text class="text-sm font-medium text-destructive">删除这一组</Text>
              </Button>
            ) : null}
          </View>
    </PageScaffold>
  );

  return (
    <View class="flex-1 bg-background">
      <ListDetailLayout<Route>
        testID="quick-replies"
        sidebarTitle="快捷回复"
        stack={stack}
        compactRoot={{ kind: "list" }}
        desktopRoot={{ kind: "editor" }}
        
        list={listView}
        isListRoute={(route) => route.kind === "list"}
        detail={(route) =>
          route.kind === "editor" ? editorView : <View />
        }
        detailPage={(_route, content) => (
          <PageFrame testID="quick-replies-editor-page" title="编辑快捷回复">
            {content}
          </PageFrame>
        )}
        compactPage={(_route, content, isList) => (
          props.embedded && isList ? (
            <View testID="quick-replies-list-page">{content}</View>
          ) : (
          <PageFrame
            testID={
              isList
                ? "quick-replies-list-page"
                : "quick-replies-editor-page"
            }
            title={isList ? "快捷回复" : "编辑快捷回复"}
            hidesBottomBarWhenPushed={!isList}
            rootBack={isList}
            
            onBack={
              isList
                ? closeOverlay
                : () => {
                    void flushPendingSave();
                    stack.pop();
                  }
            }
            backTestID={isList ? "library-back" : undefined}
            onBackPress={isList ? closeOverlay : undefined}
            onDismiss={() => {
              if (!isList) void flushPendingSave();
            }}
            actions={
              isList
                ? () => quickReplyListActions()
                : undefined
            }
          >
            {content}
          </PageFrame>
          )
        )}
      />
    </View>
  );
}
