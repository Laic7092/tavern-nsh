import { computed, effect, List, Scroll, signal, Text, token, View } from "nsh";
import { createNavStack, NavPage } from "nsh/base";
import { ListDetailLayout } from "../components/ListDetail";
import {
  deleteRegexScript,
  loadRegexScripts,
  nextRegexScriptId,
  previewRegexScript,
  regexError,
  regexNotice,
  regexScripts,
  regexScriptsLoading,
  saveRegexScript,
  type RegexScript,
  type RegexTarget,
} from "../regexScripts";
import { ActionButton, Badge, ChoiceGroup, EmptyState, Field, SwitchControl, FormRow, PageScaffold } from "../components/ui";
import { initialListDetailRoutes, isCompact, showListDetailRoute, usesNativeIOSHeader } from "../adaptation";
import { toastSignal } from "../toast";
import { bindLibraryHeaderActions, type HeaderAction } from "../headerActions";
import { syncLibrarySubpage } from "../uiState";

function targetLabel(target: RegexTarget): string {
  if (target === "user") return "用户输入";
  if (target === "ai") return "AI 回复";
  return "双向";
}

function targetValue(script: RegexScript): string {
  return targetLabel(script.target);
}

export function RegexPage() {
  const selectedId = signal("");
  const draftName = signal("");
  const draftFind = signal("");
  const draftReplace = signal("");
  const draftFlags = signal("g");
  const draftTarget = signal<RegexTarget>("both");
  const draftEnabled = signal(true);
  const previewInput = signal("你好，世界！Hello 123");
  const previewOutput = signal("");
  const previewError = signal("");
  const previewBusy = signal(false);
  const confirmDelete = signal(false);
  type Route = { kind: "list" } | { kind: "editor" };
  const stack = createNavStack<Route>(
    initialListDetailRoutes<Route>({ kind: "list" }, { kind: "editor" }),
  );
  const sidebarStack = createNavStack(["list"]);

  toastSignal(() => regexNotice(), () => regexNotice.set(""), { testID: "regex-notice" });

  toastSignal(() => regexError(), () => regexError.set(""), { tone: "error", testID: "regex-error" });

  toastSignal(() => previewError(), () => previewError.set(""), { tone: "error", testID: "regex-preview-error" });

  function showRoute(route: Route) {
    showListDetailRoute(stack, route);
  }

  async function initialize() {
    await loadRegexScripts();
    const first = regexScripts()[0];
    if (first) selectScript(first, false);
  }

  void initialize();

  function selectScript(script: RegexScript, navigate = true) {
    selectedId.set(script.id);
    draftName.set(script.name);
    draftFind.set(script.find);
    draftReplace.set(script.replace);
    draftFlags.set(script.flags || "g");
    draftTarget.set(script.target);
    draftEnabled.set(script.enabled);
    previewOutput.set("");
    previewError.set("");
    confirmDelete.set(false);
    if (navigate) showRoute({ kind: "editor" });
  }

  function beginNew() {
    selectedId.set("");
    draftName.set("新正则脚本");
    draftFind.set("");
    draftReplace.set("");
    draftFlags.set("g");
    draftTarget.set("both");
    draftEnabled.set(true);
    previewOutput.set("");
    previewError.set("");
    confirmDelete.set(false);
    showRoute({ kind: "editor" });
  }

  async function currentScript(): Promise<RegexScript> {
    return {
      id: selectedId() || (await nextRegexScriptId(regexScripts())),
      name: draftName().trim(),
      find: draftFind(),
      replace: draftReplace(),
      flags: draftFlags().trim() || "g",
      target: draftTarget(),
      enabled: draftEnabled(),
    };
  }

  async function save() {
    const script = await currentScript();
    if (!script.name) {
      previewError.set("脚本名称不能为空");
      return;
    }
    const ok = await saveRegexScript(script);
    if (!ok) return;
    selectedId.set(script.id);
    confirmDelete.set(false);
  }

  async function removeSelected() {
    const id = selectedId();
    if (!id) return;
    confirmDelete.set(false);
    const ok = await deleteRegexScript(id);
    if (!ok) return;
    const next = regexScripts()[0];
    if (next) {
      selectScript(next);
    } else {
      selectedId.set("");
      draftName.set("");
      draftFind.set("");
      draftReplace.set("");
      previewOutput.set("");
      previewError.set("");
    }
  }

  async function runPreview() {
    if (previewBusy()) return;
    previewError.set("");
    previewOutput.set("");
    previewBusy.set(true);
    try {
      const script = await currentScript();
      const output = await previewRegexScript(script, previewInput());
      previewOutput.set(output);
    } catch (error) {
      previewError.set(
        error instanceof Error ? error.message : String(error).replace(/^Error:\s*/, ""),
      );
    } finally {
      previewBusy.set(false);
    }
  }

  function selectTarget(target: RegexTarget) {
    draftTarget.set(target);
  }

  const headerStyle = {
    backgroundColor: token("card"),
    color: token("card-foreground"),
    tintColor: token("primary"),
  };
  const newButton = () => (
    <ActionButton
      testID="regex-new"
      label="新建"
      tone="primary"
      onPress={beginNew}
    />
  );

  effect(() => {
    if (!isCompact()) return;
    const routes = stack.routes();
    const top = routes[routes.length - 1];
    if (top && top.kind !== "list") return;
    const actions: HeaderAction[] = [
      {
        key: "regex-new",
        testID: "regex-new",
        label: "新建正则脚本",
        icon: "add",
        onPress: beginNew,
      },
    ];
    return bindLibraryHeaderActions(actions);
  });

  const listView = (
    <>
      {isCompact() ? null : (
        <View class="flex-row items-center justify-end border-b border-border px-4 py-3">
          {newButton()}
        </View>
      )}
      <List
        testID="regex-list"
        each={regexScripts()}
        keyExtractor={(script) => script.id}
        estimatedItemSize={64}
        class="flex-1"
        contentClass="gap-1.5 p-3"
        empty={
          regexScriptsLoading() ? (
            <Text class="px-2 py-4 text-xs text-muted-foreground">
              正在读取正则脚本…
            </Text>
          ) : (
            <EmptyState
              glyph="🪄"
              title="还没有正则脚本"
              class="py-10"
            />
          )
        }
      >
        {(script) => (
          <View
            testID={`regex-script-${script().id}`}
            onPress={() => selectScript(script())}
            class={`gap-1 rounded-2xl border px-3 py-2.5 active:opacity-80 ${
              selectedId() === script().id
                ? "border-border bg-muted"
                : "border-transparent bg-card"
            }`}
          >
            <View class="flex-row items-center gap-2">
              <Text
                class="flex-1 text-sm font-medium text-card-foreground"
                style={{ numberOfLines: 1 }}
              >
                {script().name}
              </Text>
              {script().enabled ? (
                <Badge tone="primary">
                  <Text class="text-xs">启用</Text>
                </Badge>
              ) : (
                <Badge tone="outline">
                  <Text class="text-xs">停用</Text>
                </Badge>
              )}
            </View>
            <Text
              class="text-xs text-muted-foreground"
              style={{ numberOfLines: 1 }}
            >
              {targetValue(script())} · /{script().find}/{script().flags}
            </Text>
          </View>
        )}
      </List>
    </>
  );

  const editorView = (
    <PageScaffold maxWidth={820}>
        <View class="flex-row flex-wrap items-center justify-between gap-3">
          <View class="flex-1" />
          <View class="flex-row flex-wrap items-center gap-2">
            {selectedId() ? (
              confirmDelete() ? (
                <View class="flex-row items-center gap-2">
                  <ActionButton
                    testID="regex-confirm-delete"
                    label="确认删除"
                    tone="destructive"
                    onPress={() => void removeSelected()}
                  />
                  <ActionButton
                    label="取消"
                    onPress={() => confirmDelete.set(false)}
                  />
                </View>
              ) : (
                <ActionButton
                  testID="regex-delete"
                  label="删除"
                  onPress={() => confirmDelete.set(true)}
                />
              )
            ) : null}
            {usesNativeIOSHeader() ? null : (
              <ActionButton
                testID="regex-save"
                label="保存脚本"
                tone="primary"
                size="md"
                onPress={() => void save()}
              />
            )}
          </View>
        </View>

              <View
                class={
                  isCompact()
                    ? "gap-3 rounded-xl border border-border bg-card p-3.5"
                    : "gap-4 rounded-2xl border border-border bg-card p-5"
                }
              >
                <Field
                  label="名称"
                  testID="regex-name"
                  value={draftName()}
                  placeholder="例如：清理多余空格"
                  onChange={(value) => draftName.set(value)}
                />
                <FormRow gap="lg">
                  <View class="flex-1">
                    <Field
                      label="查找表达式"
                      testID="regex-find"
                      value={draftFind()}
                      placeholder="例如：\\s+"
                      onChange={(value) => draftFind.set(value)}
                    />
                  </View>
                  <View class="flex-1">
                    <Field
                      label="替换为"
                      testID="regex-replace"
                      value={draftReplace()}
                      placeholder="例如：一个空格"
                      onChange={(value) => draftReplace.set(value)}
                    />
                  </View>
                </FormRow>
                <FormRow gap="lg">
                  <View class="flex-1">
                    <Field
                      label="标志（flags）"
                      testID="regex-flags"
                      value={draftFlags()}
                      placeholder="g/i/m/s/x"
                      onChange={(value) => draftFlags.set(value)}
                    />
                  </View>
                  <View class="flex-1 gap-1.5">
                    <Text class="text-xs font-medium text-muted-foreground">
                      生效范围
                    </Text>
                    <ChoiceGroup
                      accessibilityLabel="生效范围"
                      items={[
                        { value: "user", label: "用户输入", testID: "regex-target-user" },
                        { value: "ai", label: "AI 回复", testID: "regex-target-ai" },
                        { value: "both", label: "双向", testID: "regex-target-both" },
                      ]}
                      value={draftTarget()}
                      onChange={(value) => selectTarget(value as RegexTarget)}
                      class="flex-1"
                    />
                  </View>
                </FormRow>
                <SwitchControl
                  testID="regex-enabled"
                  checked={draftEnabled()}
                  label={draftEnabled() ? "已启用脚本" : "已停用脚本"}
                  onChange={(checked) => draftEnabled.set(checked)}
                />
              </View>

              <View
                class={
                  isCompact()
                    ? "gap-3 rounded-xl border border-border bg-card p-3.5"
                    : "gap-4 rounded-2xl border border-border bg-card p-5"
                }
              >
                <View class="gap-1">
                  <Text
                    class={
                      isCompact()
                        ? "text-sm font-semibold text-card-foreground"
                        : "text-base font-semibold text-card-foreground"
                    }
                  >
                    测试预览
                  </Text>
                </View>
                <Field
                  label="输入文本"
                  testID="regex-preview-input"
                  value={previewInput()}
                  multiline
                  minHeight={84}
                  onChange={(value) => {
                    previewInput.set(value);
                    previewError.set("");
                  }}
                />
                <View class="flex-row items-center gap-2">
                  <ActionButton
                    testID="regex-preview-run"
                    label={previewBusy() ? "执行中…" : "运行测试"}
                    tone="primary"
                    disabled={previewBusy()}
                    onPress={() => void runPreview()}
                  />
                </View>
                {previewOutput() ? (
                  <View
                    testID="regex-preview-output"
                    class="gap-1.5 rounded-xl border border-border bg-background p-3.5"
                  >
                    <Text class="text-xs font-semibold text-muted-foreground">
                      替换结果
                    </Text>
                    <Text class="text-sm text-foreground">
                      {previewOutput()}
                    </Text>
                  </View>
                ) : null}
              </View>
    </PageScaffold>
  );

  const pageBody = (
    <View class="flex-1 flex-col bg-background">
      <ListDetailLayout
        testID="regex"
        sidebarTitle="正则脚本"
        sidebarStack={sidebarStack}
        stack={stack}
        headerStyle={headerStyle}
        list={listView}
        isListRoute={(route) => route.kind === "list"}
        detail={(route) =>
          route.kind === "editor" ? editorView : <View />
        }
        detailPage={(route, content) => (
          <NavPage
            testID="regex-editor-page"
            title={selectedId() ? "编辑正则脚本" : "新建正则脚本"}
            headerStyle={headerStyle}
          >
            {content}
          </NavPage>
        )}
        compactPage={(route, content, isList) =>
          isList ? (
            <NavPage
              testID="regex-list-page"
              title="正则脚本"
              headerVisible={false}
              headerStyle={headerStyle}
            >
              {content}
            </NavPage>
          ) : (
            <NavPage
              testID="regex-editor-page"
              title={selectedId() ? "编辑正则脚本" : "新建正则脚本"}
              hidesBottomBarWhenPushed
              headerStyle={headerStyle}
              ios={
                usesNativeIOSHeader()
                  ? {
                      headerRightItems: [
                        {
                          key: "regex-save",
                          symbol: "checkmark",
                          label: "保存脚本",
                          onPress: () => void save(),
                        },
                      ],
                    }
                  : undefined
              }
            >
              {content}
            </NavPage>
          )
        }
        onCompactChange={(routes) => {
          const top = routes[routes.length - 1];
          syncLibrarySubpage(top?.kind);
        }}
      />
    </View>
  );
  return pageBody;
}
