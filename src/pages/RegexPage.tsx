import { List, signal, Text, token, View } from "nsh";
import { Button, createNavStack } from "nsh/base";
import { ListDetailLayout } from "../components/ListDetail";
import { closeOverlay } from "../store";
import { deleteRegexScript, loadRegexScripts, nextRegexScriptId, previewRegexScript, regexError, regexNotice, regexScripts, regexScriptsLoading, saveRegexScript, type RegexScript, type RegexTarget } from "../regexScripts";
import { ActionButton, Badge, ChoiceGroup, confirmDelete, EmptyState, Field, IconTile, ItemContextMenu, SwitchRow, FormRow, PageScaffold, GroupCard } from "../components/ui";
import { AppIcon } from "../icons";
import { surface, type, continuous } from "../styles";
import { initialListDetailRoutes, isCompact, showListDetailRoute } from "../adaptation";
import { toastSignal } from "../toast";
import { type HeaderAction, type HeaderActionProvider } from "../headerActions";
import { PageFrame } from "../components/PageFrame";

function targetLabel(target: RegexTarget): string {
  if (target === "user") return "用户输入";
  if (target === "ai") return "AI 回复";
  return "双向";
}

function targetValue(script: RegexScript): string {
  return targetLabel(script.target);
}

export function RegexPage(props: {
  embedded?: boolean;
  registerHeader?: (provider: HeaderActionProvider) => void;
} = {}) {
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
  type Route = { kind: "list" } | { kind: "editor" };
  const stack = createNavStack<Route>(
    initialListDetailRoutes<Route>({ kind: "list" }, { kind: "editor" }),
  );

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
    draftFlags.set(script.flags);
    draftTarget.set(script.target);
    draftEnabled.set(script.enabled);
    previewOutput.set("");
    previewError.set("");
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
    showRoute({ kind: "editor" });
  }

  async function currentScript(): Promise<RegexScript> {
    return {
      id: selectedId() || (await nextRegexScriptId(regexScripts())),
      name: draftName().trim(),
      find: draftFind(),
      replace: draftReplace(),
      flags: draftFlags().trim(),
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
  }

  async function removeSelected() {
    const id = selectedId();
    if (!id) return;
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

  const newButton = () => (
    <ActionButton
      testID="regex-new"
      label="新建"
      tone="primary"
      onPress={beginNew}
    />
  );

  function regexListActions(): HeaderAction[] {
    return [
      {
        key: "regex-new",
        testID: "regex-new",
        label: "新建正则脚本",
        icon: "add",
        onPress: beginNew,
      },
    ];
  }

  function regexSaveAction(): HeaderAction {
    return {
      key: "regex-save",
      testID: "regex-save",
      label: "保存脚本",
      icon: "save",
      onPress: () => void save(),
    };
  }

  const currentRoute = () => {
    const routes = stack.routes();
    return routes[routes.length - 1] ?? { kind: "list" as const };
  };
  props.registerHeader?.({
    actions: () =>
      isCompact() && currentRoute().kind !== "list"
        ? []
        : regexListActions(),
  });

  const listView = (
    <>
      {isCompact() ? null : (
        <View class="flex-row items-center justify-between gap-3 border-b-[0.5px] border-separator bg-background px-4 py-3">
          <Text class={`flex-1 ${type.title3}`}>正则脚本</Text>
          {props.embedded ? null : newButton()}
        </View>
      )}
      <List
        testID="regex-list"
        each={regexScripts()}
        keyExtractor={(script) => script.id}
        estimatedItemSize={68}
        class="flex-1 bg-background"
        contentClass="pb-4"
        separator={<View class={surface.insetSeparator} />}
        empty={
          regexScriptsLoading() ? (
            <Text class={`px-4 py-4 ${type.footnote} text-secondary-label`}>
              正在读取正则脚本…
            </Text>
          ) : (
            <EmptyState
              icon="wand"
              title="还没有正则脚本"
              class="py-10"
            />
          )
        }
      >
        {(script) => (
          <ItemContextMenu
            testID={`regex-context-menu-${script().id}`}
            actions={[
              { id: "edit", label: "编辑脚本", testID: `regex-context-edit-${script().id}` },
              {
                id: "delete",
                label: "删除脚本…",
                testID: `regex-context-delete-${script().id}`,
                destructive: true,
              },
            ]}
            onSelect={(id) => {
              const current = script();
              if (id === "edit") selectScript(current);
              if (id === "delete") {
                void confirmDelete({
                  title: "删除正则脚本",
                  description: `删除脚本「${current.name}」后无法恢复。`,
                }).then(async (ok) => {
                  if (!ok) return;
                  const deleted = await deleteRegexScript(current.id);
                  if (!deleted) return;
                  if (selectedId() === current.id) {
                    const next = regexScripts().find((item) => item.id !== current.id);
                    if (next) selectScript(next);
                    else {
                      selectedId.set("");
                      draftName.set("");
                      draftFind.set("");
                      draftReplace.set("");
                      previewOutput.set("");
                      previewError.set("");
                    }
                  }
                });
              }
            }}
            trigger={
          <Button
            testID={`regex-script-${script().id}`}
            accessibilityLabel={`编辑正则脚本 ${script().name}`}
            selected={!isCompact() && selectedId() === script().id}
            onPress={() => selectScript(script())}
            class={`min-h-14 w-full flex-row items-center gap-3 px-4 py-(--space-2) active:opacity-75 ${
              !isCompact() && selectedId() === script().id ? "bg-selection" : "bg-background"
            }`}
          >
            <IconTile icon="wand" tone={script().enabled ? "purple" : "gray"} />
            <View class="flex-1 gap-0.5">
              <View class="flex-row items-center gap-2">
                <Text
                  class={`flex-1 ${type.headline} text-card-foreground`}
                  style={{ numberOfLines: 1 }}
                >
                  {script().name}
                </Text>
                {script().enabled ? (
                  <Badge tone="success">
                    <Text class={`${type.caption2} font-medium text-success`}>启用</Text>
                  </Badge>
                ) : (
                  <Badge tone="muted">
                    <Text class={`${type.caption2} font-medium text-secondary-label`}>停用</Text>
                  </Badge>
                )}
              </View>
              <Text
                class={`${type.footnote} text-secondary-label`}
                style={{ numberOfLines: 1 }}
              >
                {targetValue(script())} · /{script().find}/{script().flags}
              </Text>
            </View>
            <AppIcon name="chevronRight" size={14} color={token("tertiary-label")} />
          </Button>
            }
          />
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
              <ActionButton
                testID="regex-delete"
                label="删除"
                icon="delete"
                tone="ghost"
                onPress={() => void removeSelected()}
              />
            ) : null}
          </View>
        </View>

              <GroupCard class="gap-4">
                <Field
                  inline
                  label="名称"
                  testID="regex-name"
                  value={draftName()}
                  placeholder="脚本名称"
                  onChange={(value) => draftName.set(value)}
                />
                <FormRow gap="lg">
                  <View class="flex-1">
                    <Field
                      label="查找表达式"
                      testID="regex-find"
                      value={draftFind()}
                      placeholder="\\s+"
                      onChange={(value) => draftFind.set(value)}
                    />
                  </View>
                  <View class="flex-1">
                    <Field
                      label="替换为"
                      testID="regex-replace"
                      value={draftReplace()}
                      placeholder="替换内容"
                      onChange={(value) => draftReplace.set(value)}
                    />
                  </View>
                </FormRow>
                <FormRow gap="lg">
                  <View class="flex-1">
                    <Field
                      inline
                      label="标志（flags）"
                      testID="regex-flags"
                      value={draftFlags()}
                      placeholder="g/i/m/s/x"
                      onChange={(value) => draftFlags.set(value)}
                    />
                  </View>
                  <View class="flex-1 gap-1.5">
                    <Text class={`${type.footnote} font-medium text-secondary-label`}>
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
                <SwitchRow
                  testID="regex-enabled"
                  checked={draftEnabled()}
                  label={draftEnabled() ? "已启用脚本" : "已停用脚本"}
                  onChange={(checked) => draftEnabled.set(checked)}
                />
              </GroupCard>

              <GroupCard class="gap-4">
                <Text class={type.title3}>
                  测试预览
                </Text>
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
                    class="gap-1.5 rounded-control bg-fill-tertiary p-(--space-4)"
                    style={continuous}
                  >
                    <Text class="text-footnote font-semibold text-secondary-label">
                      替换结果
                    </Text>
                    <Text class="text-subhead text-foreground">
                      {previewOutput()}
                    </Text>
                  </View>
                ) : null}
              </GroupCard>
    </PageScaffold>
  );

  const pageBody = (
    <View class="flex-1 flex-col bg-background">
      <ListDetailLayout<Route>
        testID="regex"
        sidebarTitle="正则脚本"
        stack={stack}
        compactRoot={{ kind: "list" }}
        desktopRoot={{ kind: "editor" }}
        
        list={listView}
        isListRoute={(route) => route.kind === "list"}
        detail={(route) =>
          route.kind === "editor" ? editorView : <View />
        }
        detailPage={(_route, content) => (
          <PageFrame
            testID="regex-editor-page"
            title={selectedId() ? "编辑正则脚本" : "新建正则脚本"}
            primaryAction={regexSaveAction}
          >
            {content}
          </PageFrame>
        )}
        compactPage={(_route, content, isList) => (
          props.embedded && isList ? (
            <View testID="regex-list-page" class="flex-1 flex-col bg-background">{content}</View>
          ) : (
          <PageFrame
            testID={isList ? "regex-list-page" : "regex-editor-page"}
            title={
              isList
                ? "正则脚本"
                : selectedId()
                  ? "编辑正则脚本"
                  : "新建正则脚本"
            }
            hidesBottomBarWhenPushed={!isList}
            rootBack={isList}
            
            onBack={isList ? closeOverlay : () => stack.pop()}
            backTestID={isList ? "library-back" : undefined}
            onBackPress={isList ? closeOverlay : undefined}
            actions={
              isList
                ? () => regexListActions()
                : undefined
            }
            primaryAction={isList ? undefined : regexSaveAction}
          >
            {content}
          </PageFrame>
          )
        )}
      />
    </View>
  );
  return pageBody;
}
