import { computed, signal, Text, View } from "nsh";
import {
  config,
  listProviderModels,
  messageOf,
  notice,
  saveOptions,
  saveProviderConfig,
  settingsError,
  settingsSection,
  testProviderConnection,
} from "../store";
import type { ProviderProbeRequest } from "../types";
import {
  ActionButton,
  Badge,
  CollapsibleCard,
  compact,
  Field,
  NoticeBar,
  PageScaffold,
  SaveBar,
  SectionCard,
  SegmentedChoice,
} from "../components/ui";
import { BackupPage } from "./BackupPage";

const PROVIDERS: {
  id: string;
  label: string;
  detail: string;
  endpoint: string;
  modelPlaceholder: string;
}[] = [
  {
    id: "custom",
    label: "自定义接口",
    detail: "任意 OpenAI / Claude / Gemini 兼容端点",
    endpoint: "",
    modelPlaceholder: "deepseek-chat",
  },
  {
    id: "openai",
    label: "OpenAI",
    detail: "api.openai.com 官方端点",
    endpoint: "https://api.openai.com/v1",
    modelPlaceholder: "gpt-4.1-mini",
  },
  {
    id: "claude",
    label: "Claude",
    detail: "Anthropic 官方 Messages API",
    endpoint: "https://api.anthropic.com/v1",
    modelPlaceholder: "claude-sonnet-4-5",
  },
  {
    id: "gemini",
    label: "Gemini",
    detail: "Google Gemini generateContent API",
    endpoint: "https://generativelanguage.googleapis.com",
    modelPlaceholder: "gemini-2.5-flash",
  },
  {
    id: "deepseek",
    label: "DeepSeek",
    detail: "api.deepseek.com 官方端点",
    endpoint: "https://api.deepseek.com/beta",
    modelPlaceholder: "deepseek-chat",
  },
  {
    id: "openrouter",
    label: "OpenRouter",
    detail: "openrouter.ai 聚合端点",
    endpoint: "https://openrouter.ai/api/v1",
    modelPlaceholder: "anthropic/claude-sonnet-4-5",
  },
];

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

export function SettingsPage() {
  const initial = config();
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
  const saving = signal(false);
  const probing = signal(false);
  const models = signal<string[]>([]);
  const modelsError = signal("");
  const probeNotice = signal("");
  const probeError = signal("");

  const providerMeta = computed(
    () => PROVIDERS.find((item) => item.id === provider()) ?? PROVIDERS[0],
  );
  const formatMeta = computed(
    () => API_FORMATS.find((item) => item.id === apiFormat()) ?? API_FORMATS[0],
  );
  const modelPlaceholder = computed(() => providerMeta().modelPlaceholder);
  const configured = computed(
    () =>
      config().model !== "" &&
      (config().provider !== "custom" || config().base_url !== ""),
  );
  const configuredLabel = computed(() => {
    if (!configured()) return "尚未配置模型连接";
    const meta = PROVIDERS.find((item) => item.id === config().provider);
    return `已配置：${meta?.label ?? config().provider} · ${config().model}`;
  });
  const includeReasoningLabel = computed(() => {
    const value = includeReasoning();
    if (value === "on") return "思考输出：开启";
    if (value === "off") return "思考输出：关闭";
    return "思考输出：跟随默认";
  });
  const visibleModels = computed(() => models().slice(0, 80));

  function resetProbe() {
    modelsError.set("");
    probeNotice.set("");
    probeError.set("");
  }

  function chooseProvider(id: string) {
    const meta = PROVIDERS.find((item) => item.id === id);
    if (!meta) return;
    provider.set(id);
    if (id === "custom") {
      if (
        baseUrl() === "" ||
        PROVIDERS.some((item) => item.id !== "custom" && item.endpoint === baseUrl())
      ) {
        baseUrl.set("");
      }
    } else {
      baseUrl.set(meta.endpoint);
    }
    models.set([]);
    resetProbe();
  }

  function chooseApiFormat(id: string) {
    apiFormat.set(id);
    models.set([]);
    resetProbe();
  }

  function cycleIncludeReasoning() {
    const current = includeReasoning();
    includeReasoning.set(
      current === "default" ? "on" : current === "on" ? "off" : "default",
    );
  }

  function probeRequest(): ProviderProbeRequest {
    return {
      provider: provider(),
      api_format: apiFormat(),
      base_url: baseUrl().trim(),
      api_key: apiKey().trim(),
    };
  }

  async function probe(mode: "test" | "fetch") {
    if (probing()) return;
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
      if (mode === "test") {
        probeNotice.set(
          `连接成功：${providerMeta().label} 可用模型 ${result.count} 个`,
        );
      } else {
        probeNotice.set(`已拉取 ${result.count} 个模型，点击模型名称即可填入`);
      }
    } catch (error) {
      const prefix = mode === "test" ? "连接测试失败" : "拉取模型失败";
      const message = `${prefix}：${messageOf(error)}`;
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
    try {
      saving.set(true);
      settingsError.set("");
      notice.set("");
      const providerUpdated = await saveProviderConfig({
        provider: provider(),
        api_format: apiFormat(),
        base_url: baseUrl(),
        model: model(),
        api_key: apiKey(),
        top_k: topK().trim() === "" ? null : topK().trim(),
        reasoning_effort:
          reasoningEffort().trim() === "" ? null : reasoningEffort().trim(),
        include_reasoning:
          includeReasoning() === "default" ? null : includeReasoning() === "on",
        prompt_cache_ttl: cacheTtl(),
      });
      const updated = await saveOptions({
        context_window:
          contextWindow().trim() === "" ? null : contextWindow().trim(),
        temperature: temperature(),
        max_tokens: maxTokens(),
        top_p: topP(),
        frequency_penalty: frequencyPenalty(),
        presence_penalty: presencePenalty(),
      });
      apiKey.set("");
      provider.set(providerUpdated.provider || provider());
      apiFormat.set(providerUpdated.api_format || apiFormat());
      baseUrl.set(providerUpdated.base_url || baseUrl());
      model.set(providerUpdated.model || model());
      topK.set(numberText(providerUpdated.top_k));
      reasoningEffort.set(providerUpdated.reasoning_effort ?? "");
      includeReasoning.set(
        providerUpdated.include_reasoning === true
          ? "on"
          : providerUpdated.include_reasoning === false
            ? "off"
            : "default",
      );
      cacheTtl.set(providerUpdated.prompt_cache_ttl || cacheTtl());
      contextWindow.set(numberText(updated.context_window ?? null));
      temperature.set(numberText(updated.temperature));
      maxTokens.set(numberText(updated.max_tokens));
      topP.set(numberText(updated.top_p));
      frequencyPenalty.set(numberText(updated.frequency_penalty));
      presencePenalty.set(numberText(updated.presence_penalty));
      models.set([]);
      resetProbe();
      notice.set("设置已保存");
    } catch (error) {
      settingsError.set(`保存失败：${messageOf(error)}`);
    } finally {
      saving.set(false);
    }
  }

  return (
    <PageScaffold
      title="设置"
      description="配置模型服务与默认生成参数，以及本地数据备份。用户人设和提示词预设属于内容资产，放在「库」中管理。"
      testID="settings-panel"
      maxWidth={860}
      footer={
        settingsSection() === "model" ? (
          <SaveBar>
            <View class="flex-1 gap-2" style={{ minWidth: 180 }}>
              <NoticeBar
                testID="settings-error"
                message={settingsError()}
                tone="error"
              />
              <NoticeBar testID="settings-notice" message={notice()} />
              {!settingsError() && !notice() ? (
                <Text class="text-xs text-muted-foreground">
                  修改后点击保存，模型连接与生成默认会用于下一次对话。
                </Text>
              ) : null}
            </View>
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
      <SegmentedChoice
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
            title="1. 模型服务"
            description="连接模型接口：先选服务商，再填写模型与 API Key。固定服务商使用内置端点，自定义接口可指定 API 格式。"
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
              {configured() ? (
                <Badge tone="primary">
                  <Text class="text-xs">已就绪</Text>
                </Badge>
              ) : (
                <Badge tone="outline">
                  <Text class="text-xs">未完成</Text>
                </Badge>
              )}
            </View>

            <View class="gap-2">
              <Text class="text-xs font-medium text-muted-foreground">
                服务商
              </Text>
              <View class="flex-row flex-wrap gap-2">
                <Each of={PROVIDERS} key={(item) => item.id}>
                  {(item) => (
                    <ActionButton
                      testID={`settings-provider-${item().id}`}
                      label={item().label}
                      tone={provider() === item().id ? "primary" : "outline"}
                      onPress={() => chooseProvider(item().id)}
                    />
                  )}
                </Each>
              </View>
              <Text class="text-xs text-muted-foreground">
                {providerMeta().detail}
              </Text>
            </View>

            {provider() === "custom" ? (
              <View class="gap-2">
                <Text class="text-xs font-medium text-muted-foreground">
                  API 格式
                </Text>
                <SegmentedChoice
                  items={API_FORMATS.map((item) => ({
                    value: item.id,
                    label: item.label,
                    testID: `settings-format-${item.id}`,
                  }))}
                  value={apiFormat()}
                  onChange={(value) => chooseApiFormat(value)}
                />
                <Text class="text-xs text-muted-foreground">
                  {`当前格式 ${formatMeta().label}：请求路径 ${formatMeta().detail}`}
                </Text>
              </View>
            ) : null}

            <Field
              label="Base URL"
              testID="settings-base-url"
              value={baseUrl()}
              placeholder={
                provider() === "custom"
                  ? "https://api.deepseek.com/v1"
                  : providerMeta().endpoint
              }
              hint={
                provider() === "custom"
                  ? "请求地址会拼接对应 API 格式路径，请包含版本路径"
                  : `使用内置端点 ${providerMeta().endpoint}`
              }
              onChange={(value) => baseUrl.set(value)}
            />
            <Field
              label="模型"
              testID="settings-model"
              value={model()}
              placeholder={modelPlaceholder()}
              hint="可手动输入，也可拉取模型列表后点击选择"
              onChange={(value) => model.set(value)}
            />
            <Field
              label="API Key"
              testID="settings-key"
              value={apiKey()}
              masked
              placeholder={config().has_key ? "已保存，留空保持原 Key" : "sk-…"}
              hint={
                config().has_key
                  ? "已保存当前 Provider 的 API Key，留空则不修改"
                  : "本地自定义免鉴权接口可留空"
              }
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

            <NoticeBar
              testID="settings-connection-notice"
              message={probeNotice()}
            />
            <NoticeBar
              testID="settings-connection-error"
              message={probeError()}
              tone="error"
            />
            <NoticeBar
              testID="settings-models-error"
              message={modelsError()}
              tone="error"
            />

            {models().length > 0 ? (
              <View testID="settings-model-list" class="gap-2">
                <View class="flex-row flex-wrap items-center justify-between gap-2">
                  <Text class="text-xs font-medium text-muted-foreground">
                    {`可选模型 ${models().length} 个`}
                  </Text>
                  {models().length > visibleModels().length ? (
                    <Text class="text-xs text-muted-foreground">
                      {`仅显示前 ${visibleModels().length} 个`}
                    </Text>
                  ) : null}
                </View>
                <View class="flex-row flex-wrap gap-2">
                  <Each of={visibleModels()} key={(item) => item}>
                    {(item) => (
                      <ActionButton
                        testID={`settings-model-option-${item()}`}
                        label={item()}
                        tone={model() === item() ? "primary" : "outline"}
                        onPress={() => model.set(item())}
                      />
                    )}
                  </Each>
                </View>
              </View>
            ) : null}
          </SectionCard>

          <CollapsibleCard
            title="高级：Provider 参数"
            description="推理强度、top_k、思考输出与 Claude 显式缓存断点。留空或选择自动时使用 Provider 默认行为。"
            toggleTestID="toggle-settings-provider"
          >
            <View class={compact() ? "gap-4" : "flex-row gap-4"}>
              <View class="flex-1">
                <Field
                  label="Top K"
                  testID="settings-top-k"
                  value={topK()}
                  placeholder="接口默认，例如 40"
                  hint="Claude、Gemini 与部分兼容接口支持，0 表示默认"
                  onChange={(value) => topK.set(value)}
                />
              </View>
              <View class="flex-1">
                <Field
                  label="Reasoning Effort"
                  testID="settings-reasoning-effort"
                  value={reasoningEffort()}
                  placeholder="auto / low / medium / high / max"
                  hint="支持 none、minimal、low、medium、high、xhigh、max"
                  onChange={(value) => reasoningEffort.set(value)}
                />
              </View>
            </View>
            <View class="flex-row flex-wrap gap-2">
              <Each of={REASONING_EFFORTS} key="index">
                {(item) => (
                  <ActionButton
                    testID={`settings-reasoning-${item().id || "auto"}`}
                    label={item().label}
                    tone={
                      (reasoningEffort().trim().toLowerCase() === "" &&
                        item().id === "") ||
                      reasoningEffort().trim().toLowerCase() === item().id
                        ? "primary"
                        : "outline"
                    }
                    onPress={() => reasoningEffort.set(item().id)}
                  />
                )}
              </Each>
            </View>
            <View class="flex-row flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-background px-3.5 py-3">
              <View class="flex-1 gap-0.5" style={{ minWidth: 180 }}>
                <Text class="text-sm text-card-foreground">
                  {includeReasoningLabel()}
                </Text>
                <Text class="text-xs text-muted-foreground">
                  控制是否把模型思考内容作为流式输出的一部分
                </Text>
              </View>
              <ActionButton
                testID="settings-include-reasoning"
                label={
                  includeReasoning() === "on"
                    ? "已开启"
                    : includeReasoning() === "off"
                      ? "已关闭"
                      : "跟随默认"
                }
                tone={includeReasoning() === "on" ? "primary" : "outline"}
                onPress={cycleIncludeReasoning}
              />
            </View>

            <View testID="settings-cache-ttl" class="gap-2">
              <Text class="text-xs font-medium text-muted-foreground">
                Claude Prompt Cache 断点
              </Text>
              <View class="flex-row flex-wrap gap-2">
                <Each of={CACHE_TTLS} key={(item) => item.id}>
                  {(item) => (
                    <ActionButton
                      testID={`settings-cache-${item().id}`}
                      label={item().label}
                      tone={cacheTtl() === item().id ? "primary" : "outline"}
                      onPress={() => cacheTtl.set(item().id)}
                    />
                  )}
                </Each>
              </View>
              <Text class="text-xs text-muted-foreground">
                稳定前缀（系统提示词/角色设定/用户人设/启用的世界书）与历史交界处会插入 cache_control 断点，不改写历史消息。
              </Text>
            </View>
          </CollapsibleCard>

          <SectionCard
            title="2. 生成默认"
            description="控制每次回复的上下文窗口、随机性与最大输出；留空表示使用接口默认值。对所有角色与提示词预设生效。"
          >
            <Field
              label="上下文窗口 context_window"
              testID="generation-context-window"
              value={contextWindow()}
              placeholder="接口默认，例如 8192"
              hint="留空使用默认 8192；超出预算时会自动截断较早历史"
              onChange={(value) => contextWindow.set(value)}
            />
            <View class={compact() ? "gap-4" : "flex-row gap-4"}>
              <View class="flex-1">
                <Field
                  label="Temperature"
                  testID="generation-temperature"
                  value={temperature()}
                  placeholder="接口默认"
                  hint="越高回复越随机，常见 0.8–1.0"
                  onChange={(value) => temperature.set(value)}
                />
              </View>
              <View class="flex-1">
                <Field
                  label="Top P"
                  testID="generation-top-p"
                  value={topP()}
                  placeholder="接口默认"
                  hint="核采样范围，常见 0.9–1.0"
                  onChange={(value) => topP.set(value)}
                />
              </View>
              <View class="flex-1">
                <Field
                  label="Max Tokens"
                  testID="generation-max-tokens"
                  value={maxTokens()}
                  placeholder="接口默认"
                  hint="单次回复最大长度"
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
            <Text class="text-xs text-muted-foreground">
              用户名字与用户人设在「库 → 人设」；提示词拼接模板在「库 → 提示词预设」；世界书触发与启用状态在「库 → 世界书」。这里只放模型响应本身的参数。
            </Text>
          </SectionCard>
        </>
      )}
    </PageScaffold>
  );
}
