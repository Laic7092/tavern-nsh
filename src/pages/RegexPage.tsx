import { List, Scroll, signal, Text, token, View } from "nsh";
import { createNavStack, NavPage, NavStack, SplitView } from "nsh/base";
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
import {
  ActionButton,
  Badge,
  ChoiceGroup,
  compact,
  DesktopNavHeader,
  EmptyState,
  Field,
  nativeIOSHeader,
  medium,
  nativeSplit,
  NoticeBar,
  SwitchControl,
} from "../components/ui";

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
    nativeSplit()
      ? [{ kind: "editor" }]
      : compact()
        ? [{ kind: "list" }]
        : [{ kind: "list" }, { kind: "editor" }],
  );
  const sidebarStack = createNavStack(["list"]);

  function showRoute(route: Route) {
    if (nativeSplit()) {
      stack.setRoutes([route]);
    } else if (compact()) {
      const routes = stack.routes();
      if (routes[routes.length - 1]?.kind !== route.kind) stack.push(route);
    } else {
      const routes = stack.routes();
      if (routes.length > 1) stack.replace(route);
      else stack.setRoutes([{ kind: "list" }, route]);
    }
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
  const listView = (
    <View
      class={
        compact()
          ? "flex-1 flex-col bg-card"
          : "flex-1 flex-col border-r border-border bg-card"
      }
      style={
        nativeSplit()
          ? undefined
          : { width: compact() ? "100%" : medium() ? 264 : 296 }
      }
    >
      {nativeSplit() || compact() ? null : (
        <View class="flex-row items-center justify-between gap-3 border-b border-border px-4 py-3">
          <View class="flex-1 gap-0.5">
            <Text class="text-base font-semibold text-card-foreground">
              正则脚本
            </Text>
            <Text class="text-xs text-muted-foreground">
              共 {regexScripts().length} 条
            </Text>
          </View>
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
              description="新建脚本，在消息发送或模型回复时做查找替换。"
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
    </View>
  );

  const editorView = (
    <Scroll class="flex-1" keyboardDismissMode="on-drag" keyboardShouldPersistTaps="handled">
      <View
        class="gap-4 pb-24"
        style={{
          paddingLeft: compact() ? 16 : 24,
          paddingRight: compact() ? 16 : 24,
          paddingTop: compact() ? 16 : 24,
          maxWidth: 820,
        }}
      >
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
            {nativeIOSHeader() ? null : (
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
                  compact()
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
                <View class={compact() ? "gap-4" : "flex-row gap-4"}>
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
                </View>
                <View class={compact() ? "gap-4" : "flex-row gap-4"}>
                  <View class="flex-1">
                    <Field
                      label="标志（flags）"
                      testID="regex-flags"
                      value={draftFlags()}
                      placeholder="g/i/m/s/x"
                      hint="g 全部替换，i 忽略大小写，m 多行，s 点匹配换行，x 忽略空白"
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
                </View>
                <SwitchControl
                  testID="regex-enabled"
                  checked={draftEnabled()}
                  label={draftEnabled() ? "已启用脚本" : "已停用脚本"}
                  onChange={(checked) => draftEnabled.set(checked)}
                />
              </View>

              <View
                class={
                  compact()
                    ? "gap-3 rounded-xl border border-border bg-card p-3.5"
                    : "gap-4 rounded-2xl border border-border bg-card p-5"
                }
              >
                <View class="gap-1">
                  <Text
                    class={
                      compact()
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
                {previewError() ? (
                  <NoticeBar
                    testID="regex-preview-error"
                    message={previewError()}
                    tone="error"
                  />
                ) : null}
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
      </View>
    </Scroll>
  );

  const pageBody = (
    <View class="flex-1 flex-col bg-background">
      {regexNotice() || regexError() ? (
        <View class="gap-2 px-4 pt-3">
          <NoticeBar testID="regex-notice" message={regexNotice()} />
          <NoticeBar testID="regex-error" message={regexError()} tone="error" />
        </View>
      ) : null}
      {nativeSplit() ? (
        <SplitView
          testID="regex-split"
          class="flex-1"
          sidebarWidth={{
            min: 220,
            ideal: medium() ? 264 : 296,
            max: 400,
          }}
          sidebar={
            <NavStack
              testID="regex-sidebar-stack"
              class="flex-1"
              state={sidebarStack}
            >
              {() => (
                <NavPage
                  testID="regex-sidebar-page"
                  title="正则脚本"
                  header={
                    <DesktopNavHeader title="正则脚本" actions={newButton()} />
                  }
                  headerRight={newButton()}
                  headerStyle={headerStyle}
                >
                  {listView}
                </NavPage>
              )}
            </NavStack>
          }
          detail={
            <NavStack testID="regex-detail-stack" class="flex-1" state={stack}>
              {(route) => (
                <NavPage
                  testID="regex-editor-page"
                  title={selectedId() ? "编辑正则脚本" : "新建正则脚本"}
                  headerStyle={headerStyle}
                >
                  {route.kind === "editor" ? editorView : <View />}
                </NavPage>
              )}
            </NavStack>
          }
        />
      ) : compact() ? (
        <NavStack testID="regex-nav" class="flex-1" state={stack}>
          {(route) =>
            route.kind === "list" ? (
              <NavPage
                testID="regex-list-page"
                title="正则脚本"
                headerStyle={headerStyle}
                headerRight={nativeIOSHeader() ? undefined : newButton()}
                ios={
                  nativeIOSHeader()
                    ? {
                        headerRightItems: [
                          {
                            key: "regex-new",
                            symbol: "plus",
                            label: "新建正则脚本",
                            onPress: beginNew,
                          },
                        ],
                      }
                    : undefined
                }
              >
                {listView}
              </NavPage>
            ) : (
              <NavPage
                testID="regex-editor-page"
                title={selectedId() ? "编辑正则脚本" : "新建正则脚本"}
                headerStyle={headerStyle}
                ios={
                  nativeIOSHeader()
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
                {editorView}
              </NavPage>
            )
          }
        </NavStack>
      ) : (
        <View class="flex-1 flex-row">
          {listView}
          <View class="flex-1 bg-background">
            <NavStack testID="regex-detail-stack" class="flex-1" state={stack}>
              {(route) =>
                route.kind === "editor" ? (
                  <NavPage>{editorView}</NavPage>
                ) : (
                  <View />
                )
              }
            </NavStack>
          </View>
        </View>
      )}
    </View>
  );

  return pageBody;
}
