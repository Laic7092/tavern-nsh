import { Scroll, signal, Text, token, View } from "nsh";
import { Button } from "nsh/base";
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
  compact,
  EmptyState,
  Field,
  medium,
  NoticeBar,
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
  const mobilePane = signal<"list" | "editor">("list");

  async function initialize() {
    await loadRegexScripts();
    const first = regexScripts()[0];
    if (first) selectScript(first);
  }

  void initialize();

  function selectScript(script: RegexScript) {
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
    mobilePane.set("editor");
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
    mobilePane.set("editor");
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

  return (
    <View class="flex-1 flex-col bg-background">
      {regexNotice() || regexError() ? (
        <View class="gap-2 px-4 pt-3">
          <NoticeBar testID="regex-notice" message={regexNotice()} />
          <NoticeBar testID="regex-error" message={regexError()} tone="error" />
        </View>
      ) : null}

      <View
        class="flex-1"
        style={{ flexDirection: compact() ? "column" : "row" }}
      >
        {!compact() || mobilePane() === "list" ? (
          <View
            class={
              compact()
                ? "flex-1 flex-col bg-card"
                : "flex-col border-r border-border bg-card"
            }
            style={{ width: compact() ? "100%" : medium() ? 264 : 296 }}
          >
            <View class="flex-row items-center justify-between gap-3 border-b border-border px-4 py-4">
              <View class="gap-0.5">
                <Text class="text-lg font-semibold text-card-foreground">
                  正则脚本
                </Text>
                <Text class="text-xs text-muted-foreground">
                  共 {regexScripts().length} 条，发送与接收时生效
                </Text>
              </View>
              <ActionButton
                testID="regex-new"
                label="新建"
                tone="primary"
                onPress={beginNew}
              />
            </View>
            <Scroll class="flex-1">
              <View class="gap-1.5 p-3">
                {regexScriptsLoading() ? (
                  <Text class="px-2 py-4 text-xs text-muted-foreground">
                    正在读取正则脚本…
                  </Text>
                ) : null}
                {regexScripts().length === 0 && !regexScriptsLoading() ? (
                  <EmptyState
                    glyph="🪄"
                    title="还没有正则脚本"
                    description="新建脚本，在消息发送或模型回复时做查找替换。"
                    class="py-10"
                  />
                ) : null}
                <Each of={regexScripts()} key={(script) => script.id}>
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
                </Each>
              </View>
            </Scroll>
          </View>
        ) : null}

        {!compact() || mobilePane() === "editor" ? (
          <Scroll class="flex-1">
            <View
              class="gap-4 pb-24"
              style={{
                paddingLeft: compact() ? 16 : 24,
                paddingRight: compact() ? 16 : 24,
                paddingTop: compact() ? 16 : 24,
                maxWidth: 820,
              }}
            >
              {compact() ? (
                <View class="flex-row">
                  <ActionButton
                    testID="regex-back"
                    label="← 返回脚本列表"
                    onPress={() => mobilePane.set("list")}
                  />
                </View>
              ) : null}
              <View class="flex-row flex-wrap items-center justify-between gap-3">
                <View class="flex-1 gap-1" style={{ minWidth: 180 }}>
                  <Text class="text-2xl font-semibold text-foreground">
                    {selectedId() ? "编辑正则脚本" : "新建正则脚本"}
                  </Text>
                  <Text class="text-xs text-muted-foreground">
                    用户输入在发送前替换；AI 回复在写入聊天前替换。支持 $1 捕获组。
                  </Text>
                </View>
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
                  <ActionButton
                    testID="regex-save"
                    label="保存脚本"
                    tone="primary"
                    size="md"
                    onPress={() => void save()}
                  />
                </View>
              </View>

              <View class="gap-4 rounded-2xl border border-border bg-card p-5">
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
                    <View class="flex-row flex-wrap gap-2">
                      <Button
                        testID="regex-target-user"
                        onPress={() => selectTarget("user")}
                        class="h-10 flex-1 items-center justify-center rounded-xl active:opacity-80"
                        style={{
                          backgroundColor:
                            draftTarget() === "user"
                              ? token("primary")
                              : token("muted"),
                        }}
                      >
                        <Text
                          class="text-xs font-medium"
                          style={{
                            color:
                              draftTarget() === "user"
                                ? token("primary-foreground")
                                : token("muted-foreground"),
                          }}
                        >
                          用户输入
                        </Text>
                      </Button>
                      <Button
                        testID="regex-target-ai"
                        onPress={() => selectTarget("ai")}
                        class="h-10 flex-1 items-center justify-center rounded-xl active:opacity-80"
                        style={{
                          backgroundColor:
                            draftTarget() === "ai"
                              ? token("primary")
                              : token("muted"),
                        }}
                      >
                        <Text
                          class="text-xs font-medium"
                          style={{
                            color:
                              draftTarget() === "ai"
                                ? token("primary-foreground")
                                : token("muted-foreground"),
                          }}
                        >
                          AI 回复
                        </Text>
                      </Button>
                      <Button
                        testID="regex-target-both"
                        onPress={() => selectTarget("both")}
                        class="h-10 flex-1 items-center justify-center rounded-xl active:opacity-80"
                        style={{
                          backgroundColor:
                            draftTarget() === "both"
                              ? token("primary")
                              : token("muted"),
                        }}
                      >
                        <Text
                          class="text-xs font-medium"
                          style={{
                            color:
                              draftTarget() === "both"
                                ? token("primary-foreground")
                                : token("muted-foreground"),
                          }}
                        >
                          双向
                        </Text>
                      </Button>
                    </View>
                  </View>
                </View>
                <View class="flex-row items-center gap-3">
                  <Text class="text-xs font-medium text-muted-foreground">
                    启用脚本
                  </Text>
                  <Button
                    testID="regex-enabled"
                    onPress={() => draftEnabled.set(!draftEnabled())}
                    class="h-9 items-center justify-center rounded-xl px-4 active:opacity-80"
                    style={{
                      backgroundColor: draftEnabled()
                        ? token("primary")
                        : token("muted"),
                    }}
                  >
                    <Text
                      class="text-xs font-medium"
                      style={{
                        color: draftEnabled()
                          ? token("primary-foreground")
                          : token("muted-foreground"),
                      }}
                    >
                      {draftEnabled() ? "已启用" : "已停用"}
                    </Text>
                  </Button>
                </View>
              </View>

              <View class="gap-4 rounded-2xl border border-border bg-card p-5">
                <View class="gap-1">
                  <Text class="text-base font-semibold text-card-foreground">
                    测试预览
                  </Text>
                  <Text class="text-xs text-muted-foreground">
                    使用当前编辑中的脚本对文本执行替换，不会保存修改。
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
                  <Text class="text-xs text-muted-foreground">
                    表达式与标志无效时会提示错误。
                  </Text>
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
        ) : null}
      </View>
    </View>
  );
}
