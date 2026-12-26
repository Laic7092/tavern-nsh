import { computed, effect, Scroll, signal, Text, untracked, View } from "nsh";
import { Button, Input } from "nsh/base";
import {
  config,
  listProviderModels,
  loadProviderCatalog,
  messageOf,
  notice,
  saveModelSettings,
  settingsError,
  settingsSection,
  testProviderConnection,
} from "../store";
import type {
  CustomHeaderEntry,
  ProviderCatalogEntry,
  ProviderProbeRequest,
} from "../types";
import {
  ActionButton,
  AppDialog,
  CollapsibleCard,
  compact,
  bindIOSHeaderAction,
  Field,
  nativeIOSHeader,
  ChoiceGroup,
  PageScaffold,
  SaveBar,
  SectionCard,
  SectionTabs,
} from "../components/ui";
import { BackupPage } from "./BackupPage";
import { dismissToastByTestID, toastSignal } from "../toast";

const EMPTY_PROVIDER: ProviderCatalogEntry = {
  id: "custom",
  name: "自定义接口",
  api_format: "openai_compat",
  base_url: "",
  default_model: "",
  models: [],
};

const API_FORMATS: { id: string; label: string; detail: string }[] = [
  { id: "openai_compat", label: "OpenAI Chat Completions", detail: "/chat/completions" },
  { id: "openai_responses", label: "OpenAI Responses", detail: "/responses" },
  { id: "claude_messages", label: "Claude Messages", detail: "/messages" },
  { id: "gemini_generate_content", label: "Gemini generateContent", detail: "/v1beta/models/...:generateContent" },
  { id: "gemini_interactions", label: "Gemini Interactions", detail: "/interactions" },
];

const CACHE_TTLS: { id: string; label: string }[] = [
  { id: "off", label: "关闭缓存" },
  { id: "5m", label: "5 分钟缓存" },
  { id: "1h", label: "1 小时缓存" },
];

const REASONING_EFFORTS: { id: string; label: string }[] = [
  { id: "", label: "自动" },
  { id: "none", label: "none" },
  { id: "minimal", label: "minimal" },
  { id: "low", label: "low" },
  { id: "medium", label: "medium" },
  { id: "high", label: "high" },
  { id: "max", label: "max" },
];

function numberText(value: number | null): string {
  return value === null || value === undefined ? "" : String(value);
}

function syncIfChanged<T>(
  target: { (): T; set(value: T): void },
  next: T,
) {
  if (!Object.is(target(), next)) target.set(next);
}

export function SettingsPage() {
  const initial = untracked(() => config());
  const provider = signal(initial.provider || "custom");
  const apiFormat = signal(initial.api_format || "openai_compat");
  const baseUrl = signal(initial.base_url || "");
  const model = signal(initial.model || "");
  const apiKey = signal("");
  const contextWindow = signal(numberText(initial.context_window ?? null));
  const temperature = signal(numberText(initial.temperature));
  const maxTokens = signal(numberText(initial.max_tokens));
  const topP = signal(numberText(initial.top_p));
  const frequencyPenalty = signal(numberText(initial.frequency_penalty));
  const presencePenalty = signal(numberText(initial.presence_penalty));
  const topK = signal(numberText(initial.top_k));
  const reasoningEffort = signal(initial.reasoning_effort ?? "");
  const includeReasoning = signal<"default" | "on" | "off">(
    initial.include_reasoning === true
      ? "on"
      : initial.include_reasoning === false
        ? "off"
        : "default",
  );
  const cacheTtl = signal(initial.prompt_cache_ttl || "5m");
  const customHeaders = signal<CustomHeaderEntry[]>(
    initial.custom_headers ?? [],
  );
  const extraBody = signal(
    initial.extra_body ? JSON.stringify(initial.extra_body, null, 2) : "",
  );
  const saving = signal(false);
  const probing = signal(false);
  const models = signal<string[]>([]);
  const modelsError = signal("");
  const probeNotice = signal("");
  const probeError = signal("");
  const providerCatalog = signal<ProviderCatalogEntry[]>([]);
  const providerPickerOpen = signal(false);
  const providerQuery = signal("");
  const modelPickerOpen = signal(false);
  const modelQuery = signal("");

  toastSignal(() => settingsError(), () => settingsError.set(""), { tone: "error", testID: "settings-error" });

  toastSignal(() => notice(), () => notice.set(""), { testID: "settings-notice" });

  toastSignal(() => probeNotice(), () => probeNotice.set(""), { testID: "settings-connection-notice" });

  toastSignal(() => probeError(), () => probeError.set(""), { tone: "error", testID: "settings-connection-error" });

  toastSignal(() => modelsError(), () => modelsError.set(""), { tone: "error", testID: "settings-models-error" });

  async function initializeProviderCatalog() {
    try {
      const catalog = await loadProviderCatalog();
      providerCatalog.set(catalog.providers);
    } catch {
      providerCatalog.set([EMPTY_PROVIDER]);
    }
  }
  void initializeProviderCatalog();

  const allProviders = computed(() => {
    const list = providerCatalog();
    return list.length > 0 ? list : [EMPTY_PROVIDER];
  });
  const providerMeta = computed(
    () => allProviders().find((item) => item.id === provider()) ?? EMPTY_PROVIDER,
  );
  const filteredProviders = computed(() => {
    const query = providerQuery().trim().toLowerCase();
    if (!query) return allProviders();
    return allProviders().filter(
      (item) =>
        item.name.toLowerCase().includes(query) ||
        item.id.toLowerCase().includes(query),
    );
  });
  const modelPlaceholder = computed(() =>
    provider() === "custom"
      ? "例如 deepseek-chat"
      : providerMeta().default_model || "模型名称",
  );
  const availableModels = computed(() =>
    models().length > 0 ? models() : providerMeta().models,
  );
  const filteredModels = computed(() => {
    const query = modelQuery().trim().toLowerCase();
    if (!query) return availableModels();
    return availableModels().filter((item) =>
      item.toLowerCase().includes(query),
    );
  });
  const configured = computed(
    () =>
      config().model !== "" &&
      (config().provider !== "custom" || config().base_url !== ""),
  );
  const configuredLabel = computed(() => {
    if (!configured()) return "尚未配置模型连接";
    const meta = allProviders().find((item) => item.id === config().provider);
    return `已配置：${meta?.name ?? config().provider} · ${config().model}`;
  });

  function resetProbe() {
    modelsError.set("");
    probeNotice.set("");
    probeError.set("");
  }

  function updateHeader(index: number, patch: Partial<CustomHeaderEntry>) {
    customHeaders.update((items) =>
      items.map((entry, current) =>
        current === index ? { ...entry, ...patch } : entry,
      ),
    );
  }

  function addHeader() {
    customHeaders.update((items) => [...items, { name: "", value: "" }]);
  }

  function removeHeader(index: number) {
    customHeaders.update((items) =>
      items.filter((_, current) => current !== index),
    );
  }

  function probeHeaders(): CustomHeaderEntry[] {
    return customHeaders()
      .filter((entry) => entry.name.trim() !== "" || entry.value.trim() !== "")
      .map((entry) => ({ name: entry.name, value: entry.value }));
  }

  function chooseProvider(id: string) {
    const meta = allProviders().find((item) => item.id === id);
    if (!meta) return;
    provider.set(id);
    if (id === "custom") {
      if (
        baseUrl() === "" ||
        allProviders().some(
          (item) => item.id !== "custom" && item.base_url === baseUrl(),
        )
      ) {
        baseUrl.set("");
      }
    } else {
      baseUrl.set(meta.base_url);
      apiFormat.set(meta.api_format || "openai_compat");
    }
    models.set([]);
    resetProbe();
  }

  function chooseApiFormat(id: string) {
    apiFormat.set(id);
    models.set([]);
    resetProbe();
  }

  function probeRequest(): ProviderProbeRequest {
    return {
      provider: provider(),
      api_format: apiFormat(),
      base_url: baseUrl().trim(),
      api_key: apiKey().trim(),
      custom_headers: probeHeaders(),
    };
  }

  async function probe(mode: "test" | "fetch") {
    if (probing()) return;
    dismissToastByTestID("settings-connection-error");
    dismissToastByTestID("settings-connection-notice");
    dismissToastByTestID("settings-models-error");
    try {
      probing.set(true);
      settingsError.set("");
      notice.set("");
      modelsError.set("");
      probeNotice.set("");
      probeError.set("");
      const result =
        mode === "test"
          ? await testProviderConnection(probeRequest())
          : await listProviderModels(probeRequest());
      const found = result.models ?? [];
      models.set(found);
      probing.set(false);
      if (mode === "test") {
        probeNotice.set(
          `连接成功：${providerMeta().name} 可用模型 ${result.count} 个`,
        );
      } else {
        probeNotice.set(`已拉取 ${result.count} 个模型，点击模型名称即可填入`);
      }
    } catch (error) {
      const prefix = mode === "test" ? "连接测试失败" : "拉取模型失败";
      const message = `${prefix}：${messageOf(error)}`;
      probing.set(false);
      if (mode === "test") {
        probeError.set(message);
      } else {
        modelsError.set(message);
      }
    } finally {
      probing.set(false);
    }
  }

  async function save() {
    if (saving()) return;
    const submittedKey = apiKey();
    try {
      saving.set(true);
      settingsError.set("");
      const updated = await saveModelSettings({
        provider: provider(),
        api_format: apiFormat(),
        base_url: baseUrl(),
        model: model(),
        api_key: submittedKey,
        top_k: topK().trim() === "" ? null : topK().trim(),
        reasoning_effort:
          reasoningEffort().trim() === "" ? null : reasoningEffort().trim(),
        include_reasoning:
          includeReasoning() === "default" ? null : includeReasoning() === "on",
        custom_headers: customHeaders(),
        extra_body: extraBody().trim() === "" ? null : extraBody(),
        prompt_cache_ttl: cacheTtl(),
        context_window:
          contextWindow().trim() === "" ? null : contextWindow().trim(),
        temperature: temperature(),
        max_tokens: maxTokens(),
        top_p: topP(),
        frequency_penalty: frequencyPenalty(),
        presence_penalty: presencePenalty(),
      });
      // Clear the key only if the user did not type a new one while saving.
      if (apiKey() === submittedKey) apiKey.set("");
      // Apply only canonical values that actually differ. Rebuilding the whole
      // form (including headers/models/probe state) caused visible redraws.
      syncIfChanged(provider, updated.provider || provider());
      syncIfChanged(apiFormat, updated.api_format || apiFormat());
      syncIfChanged(baseUrl, updated.base_url || baseUrl());
      syncIfChanged(model, updated.model || model());
      syncIfChanged(topK, numberText(updated.top_k));
      syncIfChanged(reasoningEffort, updated.reasoning_effort ?? "");
      syncIfChanged(
        includeReasoning,
        updated.include_reasoning === true
          ? "on"
          : updated.include_reasoning === false
            ? "off"
            : "default",
      );
      syncIfChanged(cacheTtl, updated.prompt_cache_ttl || cacheTtl());
      syncIfChanged(contextWindow, numberText(updated.context_window ?? null));
      syncIfChanged(temperature, numberText(updated.temperature));
      syncIfChanged(maxTokens, numberText(updated.max_tokens));
      syncIfChanged(topP, numberText(updated.top_p));
      syncIfChanged(frequencyPenalty, numberText(updated.frequency_penalty));
      syncIfChanged(presencePenalty, numberText(updated.presence_penalty));
      notice.set("设置已保存");
    } catch (error) {
      settingsError.set(`保存失败：${messageOf(error)}`);
    } finally {
      saving.set(false);
    }
  }

  effect(() => {
    if (!nativeIOSHeader() || settingsSection() !== "model") return;
    return bindIOSHeaderAction({
      key: "save-settings",
      label: saving() ? "保存中…" : "保存设置",
      disabled: saving(),
      onPress: () => void save(),
    });
  });

  return (
    <View class="flex-1">
    <PageScaffold
      title="设置"
      testID="settings-panel"
      hideHeader={compact()}
      maxWidth={860}
      footer={
        settingsSection() === "model" && !nativeIOSHeader() ? (
          <SaveBar>
            <View class="flex-1" />
            <ActionButton
              testID="save-settings"
              label={saving() ? "保存中…" : "保存设置"}
              tone="primary"
              size="lg"
              disabled={saving()}
              onPress={save}
            />
          </SaveBar>
        ) : undefined
      }
    >
      <SectionTabs
        testID="settings-tabs"
        accessibilityLabel="设置分类"
        items={[
          { value: "model", label: "模型与生成", testID: "settings-tab-model" },
          { value: "data", label: "数据与备份", testID: "settings-tab-data" },
        ]}
        value={settingsSection()}
        onChange={(value) => settingsSection.set(value)}
      />

      {settingsSection() === "data" ? (
        <BackupPage embedded />
      ) : (
        <>
          <SectionCard
            title="模型服务"
          >
            <View class="flex-row items-center gap-2 rounded-xl border border-border bg-background px-3.5 py-2.5">
              <View
                class={`h-2.5 w-2.5 rounded-full ${
                  configured() ? "bg-primary" : "bg-muted-foreground"
                }`}
              />
              <Text class="flex-1 text-xs text-muted-foreground">
                {configuredLabel()}
              </Text>
            </View>

            <View class="gap-2">
              <Text class="text-xs font-medium text-muted-foreground">
                服务商
              </Text>
              <ActionButton
                testID="settings-provider-select"
                label={providerMeta().name}
                tone="outline"
                accessibilityLabel={`选择服务商，当前 ${providerMeta().name}`}
                onPress={() => {
                  providerQuery.set("");
                  providerPickerOpen.set(true);
                }}
              />
            </View>

            {provider() === "custom" ? (
              <View class="gap-2">
                <Text class="text-xs font-medium text-muted-foreground">
                  API 格式
                </Text>
                <ChoiceGroup
                  accessibilityLabel="API 格式"
                  items={API_FORMATS.map((item) => ({
                    value: item.id,
                    label: item.label,
                    testID: `settings-format-${item.id}`,
                  }))}
                  value={apiFormat()}
                  onChange={(value) => chooseApiFormat(value)}
                />

              </View>
            ) : null}

            <Field
              label="Base URL"
              testID="settings-base-url"
              value={baseUrl()}
              placeholder={
                provider() === "custom"
                  ? "https://api.deepseek.com/v1"
                  : providerMeta().base_url
              }
              readOnly={provider() !== "custom"}
              onChange={(value) => baseUrl.set(value)}
            />
            <View class="flex-row items-end gap-2">
              <View class="flex-1">
                <Field
                  label="模型"
                  testID="settings-model"
                  value={model()}
                  placeholder={modelPlaceholder()}
                  onChange={(value) => model.set(value)}
                />
              </View>
              <ActionButton
                testID="settings-model-select"
                label="选择模型"
                tone="outline"
                accessibilityLabel="选择模型"
                disabled={availableModels().length === 0}
                onPress={() => {
                  modelQuery.set("");
                  modelPickerOpen.set(true);
                }}
              />
            </View>
            <Field
              label="API Key"
              testID="settings-key"
              value={apiKey()}
              masked
              placeholder={config().has_key ? "已保存，留空保持原 Key" : "sk-…"}
              onChange={(value) => apiKey.set(value)}
            />

            <View class="flex-row flex-wrap items-center gap-2">
              <ActionButton
                testID="settings-test-connection"
                label={probing() ? "测试中…" : "测试连接"}
                tone="secondary"
                disabled={probing()}
                onPress={() => void probe("test")}
              />
              <ActionButton
                testID="settings-fetch-models"
                label={probing() ? "拉取中…" : "拉取模型列表"}
                disabled={probing()}
                onPress={() => void probe("fetch")}
              />
            </View>

          </SectionCard>

          <CollapsibleCard
            title="高级：Provider 参数"
            toggleTestID="toggle-settings-provider"
          >
            <View class={compact() ? "gap-4" : "flex-row gap-4"}>
              <View class="flex-1">
                <Field
                  label="Top K"
                  testID="settings-top-k"
                  value={topK()}
                  placeholder="接口默认，例如 40"
                  onChange={(value) => topK.set(value)}
                />
              </View>
              <View class="flex-1">
                <Field
                  label="Reasoning Effort"
                  testID="settings-reasoning-effort"
                  value={reasoningEffort()}
                  placeholder="auto / low / medium / high / max"
                  onChange={(value) => reasoningEffort.set(value)}
                />
              </View>
            </View>
            <ChoiceGroup
              accessibilityLabel="推理强度"
              items={REASONING_EFFORTS.map((item) => ({
                value: item.id,
                label: item.label,
                testID: `settings-reasoning-${item.id || "auto"}`,
              }))}
              value={
                REASONING_EFFORTS.find(
                  (item) =>
                    item.id === reasoningEffort().trim().toLowerCase(),
                )?.id ?? ""
              }
              onChange={(value) => reasoningEffort.set(value)}
            />
            <View class="gap-2 rounded-xl border border-border bg-background px-3.5 py-3">
              <View class="gap-0.5">
                <Text class="text-sm text-card-foreground">
                  思考输出
                </Text>

              </View>
              <ChoiceGroup
                accessibilityLabel="思考输出"
                items={[
                  {
                    value: "default",
                    label: "跟随默认",
                    testID: "settings-include-reasoning-default",
                  },
                  {
                    value: "on",
                    label: "开启",
                    testID: "settings-include-reasoning-on",
                  },
                  {
                    value: "off",
                    label: "关闭",
                    testID: "settings-include-reasoning-off",
                  },
                ]}
                value={includeReasoning()}
                onChange={(value) =>
                  includeReasoning.set(value as "default" | "on" | "off")
                }
              />
            </View>

            <View testID="settings-cache-ttl" class="gap-2">
              <Text class="text-xs font-medium text-muted-foreground">
                Claude Prompt Cache 断点
              </Text>
              <ChoiceGroup
                accessibilityLabel="Claude Prompt Cache 断点"
                items={CACHE_TTLS.map((item) => ({
                  value: item.id,
                  label: item.label,
                  testID: `settings-cache-${item.id}`,
                }))}
                value={cacheTtl()}
                onChange={(value) => cacheTtl.set(value)}
              />

            </View>

            <View
              testID="settings-custom-headers"
              class="gap-2 rounded-xl border border-border bg-background px-3.5 py-3"
            >
              <View class="flex-row items-center justify-between gap-2">
                <Text class="text-xs font-medium text-muted-foreground">
                  自定义请求头
                </Text>
                <ActionButton
                  testID="settings-header-add"
                  label="添加"
                  tone="outline"
                  onPress={addHeader}
                />
              </View>
              <Each of={customHeaders()} key="index">
                {(entry, index) => (
                  <View
                    class={
                      compact()
                        ? "gap-2"
                        : "flex-row items-center gap-2"
                    }
                  >
                    <Input
                      testID={`settings-header-name-${index()}`}
                      accessibilityLabel="请求头名称"
                      value={entry().name}
                      placeholder="Header 名称"
                      autoCapitalize="none"
                      autoCorrect={false}
                      onChange={(event: { value: string }) =>
                        updateHeader(index(), { name: event.value })
                      }
                      class={`rounded-xl border border-border bg-background px-3 py-1.5 text-sm text-foreground ${
                        compact() ? "w-full" : "flex-1"
                      }`}
                    />
                    <Input
                      testID={`settings-header-value-${index()}`}
                      accessibilityLabel="请求头值"
                      value={entry().value}
                      placeholder="Header 值"
                      autoCapitalize="none"
                      autoCorrect={false}
                      onChange={(event: { value: string }) =>
                        updateHeader(index(), { value: event.value })
                      }
                      class={`rounded-xl border border-border bg-background px-3 py-1.5 text-sm text-foreground ${
                        compact() ? "w-full" : "flex-1"
                      }`}
                    />
                    <ActionButton
                      testID={`settings-header-remove-${index()}`}
                      label="移除"
                      tone="ghost"
                      onPress={() => removeHeader(index())}
                    />
                  </View>
                )}
              </Each>
            </View>

            <Field
              label="额外请求体（JSON）"
              testID="settings-extra-body"
              value={extraBody()}
              placeholder='例如 {"thinking": {"type": "enabled"}}'
              multiline
              minHeight={80}
              onChange={(value) => extraBody.set(value)}
            />
          </CollapsibleCard>

          <SectionCard
            title="生成默认"
          >
            <Field
              label="上下文窗口 context_window"
              testID="generation-context-window"
              value={contextWindow()}
              placeholder="接口默认，例如 8192"
              onChange={(value) => contextWindow.set(value)}
            />
            <View class={compact() ? "gap-4" : "flex-row gap-4"}>
              <View class="flex-1">
                <Field
                  label="Temperature"
                  testID="generation-temperature"
                  value={temperature()}
                  placeholder="接口默认"
                  onChange={(value) => temperature.set(value)}
                />
              </View>
              <View class="flex-1">
                <Field
                  label="Top P"
                  testID="generation-top-p"
                  value={topP()}
                  placeholder="接口默认"
                  onChange={(value) => topP.set(value)}
                />
              </View>
              <View class="flex-1">
                <Field
                  label="Max Tokens"
                  testID="generation-max-tokens"
                  value={maxTokens()}
                  placeholder="接口默认"
                  onChange={(value) => maxTokens.set(value)}
                />
              </View>
            </View>
            <View class={compact() ? "gap-4" : "flex-row gap-4"}>
              <View class="flex-1">
                <Field
                  label="Frequency Penalty"
                  testID="generation-frequency-penalty"
                  value={frequencyPenalty()}
                  placeholder="接口默认"
                  onChange={(value) => frequencyPenalty.set(value)}
                />
              </View>
              <View class="flex-1">
                <Field
                  label="Presence Penalty"
                  testID="generation-presence-penalty"
                  value={presencePenalty()}
                  placeholder="接口默认"
                  onChange={(value) => presencePenalty.set(value)}
                />
              </View>
            </View>

          </SectionCard>
        </>
      )}
    </PageScaffold>
    <AppDialog
      open={providerPickerOpen()}
      animation="fade"
      testID="provider-picker"
      accessibilityLabel="选择服务商"
      width={compact() ? "100%" : 460}
      height={compact() ? "82%" : "72%"}
      onCancel={() => providerPickerOpen.set(false)}
      panelClass="gap-3"
    >
      <View class="flex-row items-center justify-between gap-2">
        <Text class="text-sm font-semibold text-card-foreground">
          选择服务商
        </Text>
        <ActionButton
          testID="provider-picker-close"
          label="关闭"
          onPress={() => providerPickerOpen.set(false)}
        />
      </View>
      <Input
        testID="provider-picker-search"
        accessibilityLabel="搜索服务商"
        value={providerQuery()}
        placeholder="搜索服务商…"
        autoCapitalize="none"
        autoCorrect={false}
        onChange={(event: { value: string }) => providerQuery.set(event.value)}
        class="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground"
      />
      <Scroll class="flex-1">
        <View class="gap-1 pb-2">
          <Each of={filteredProviders()} key={(item) => item.id}>
            {(item) => (
              <Button
                testID={`settings-provider-${item().id}`}
                onPress={() => {
                  chooseProvider(item().id);
                  providerPickerOpen.set(false);
                }}
                class={`w-full flex-row items-center rounded-xl px-3 py-2.5 active:opacity-80 ${
                  provider() === item().id ? "bg-muted" : ""
                }`}
              >
                <Text class="flex-1 text-left text-sm text-card-foreground">
                  {item().name}
                </Text>
                {provider() === item().id ? (
                  <Text class="text-xs text-primary">当前</Text>
                ) : null}
              </Button>
            )}
          </Each>
        </View>
      </Scroll>
    </AppDialog>
    <AppDialog
      open={modelPickerOpen()}
      animation="fade"
      testID="model-picker"
      accessibilityLabel="选择模型"
      width={compact() ? "100%" : 460}
      height={compact() ? "82%" : "72%"}
      onCancel={() => modelPickerOpen.set(false)}
      panelClass="gap-3"
    >
      <View class="flex-row items-center justify-between gap-2">
        <Text class="text-sm font-semibold text-card-foreground">
          选择模型
        </Text>
        <ActionButton
          testID="model-picker-close"
          label="关闭"
          onPress={() => modelPickerOpen.set(false)}
        />
      </View>
      <Input
        testID="model-picker-search"
        accessibilityLabel="搜索模型"
        value={modelQuery()}
        placeholder="搜索模型…"
        autoCapitalize="none"
        autoCorrect={false}
        onChange={(event: { value: string }) => modelQuery.set(event.value)}
        class="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground"
      />
      {filteredModels().length === 0 ? (
        <Text class="px-2 py-6 text-center text-xs text-muted-foreground">
          没有匹配的模型
        </Text>
      ) : (
        <Scroll class="flex-1">
          <View class="gap-1 pb-2">
            <Each of={filteredModels()} key={(item) => item}>
              {(item) => (
                <Button
                  testID={`settings-model-option-${item()}`}
                  onPress={() => {
                    model.set(item());
                    modelPickerOpen.set(false);
                  }}
                  class={`w-full flex-row items-center rounded-xl px-3 py-2.5 active:opacity-80 ${
                    model() === item() ? "bg-muted" : ""
                  }`}
                >
                  <Text class="flex-1 text-left text-sm text-card-foreground">
                    {item()}
                  </Text>
                  {model() === item() ? (
                    <Text class="text-xs text-primary">当前</Text>
                  ) : null}
                </Button>
              )}
            </Each>
          </View>
        </Scroll>
      )}
    </AppDialog>
    </View>
  );
}
