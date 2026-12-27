import { computed, effect, Scroll, signal, Text, untracked, View } from "nsh";
import { Button, Input, Select } from "nsh/base";
import {
  activateConnectionProfile,
  config,
  deleteConnectionProfile,
  listProviderModels,
  loadProviderCatalog,
  messageOf,
  notice,
  renameConnectionProfile,
  saveConnectionProfile,
  openSettings,
  saveModelSettings,
  settingsError,
  testProviderConnection,
} from "../store";
import { t } from "../i18n";
import type {
  ConnectionProfile,
  CustomHeaderEntry,
  ProviderCatalogEntry,
  ProviderProbeRequest,
} from "../types";
import {
  ActionButton,
  AppDialog,
  Badge,
  CollapsibleCard,
  compact,
  bindIOSHeaderAction,
  Field,
  nativeIOSHeader,
  ChoiceGroup,
  PageScaffold,
  SaveBar,
  SectionCard,
} from "../components/ui";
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
  { id: "text_completion", label: "文本补全 (Legacy)", detail: "/completions" },
];

const LOCAL_PROVIDER_IDS = new Set(["ollama", "lmstudio", "llamacpp", "vllm"]);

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

function SettingsEntry(props: {
  testID: string;
  glyph: string;
  title: string;
  detail: string;
  badge?: string;
  disabled?: boolean;
  onPress?: () => void;
}) {
  return (
    <Button
      testID={props.testID}
      accessibilityLabel={props.title}
      disabled={props.disabled}
      onPress={props.onPress}
      class="w-full flex-row items-center gap-3 bg-card px-4 py-3.5 active:opacity-80 disabled:opacity-45"
    >
      <View class="h-9 w-9 items-center justify-center rounded-xl bg-muted">
        <Text class="text-base">{props.glyph}</Text>
      </View>
      <View class="flex-1 gap-0.5">
        <View class="flex-row items-center gap-2">
          <Text class="text-sm font-medium text-card-foreground">
            {props.title}
          </Text>
          {props.badge ? (
            <Badge tone="muted">
              <Text class="text-[11px] text-muted-foreground">
                {props.badge}
              </Text>
            </Badge>
          ) : null}
        </View>
        <Text
          class="text-xs text-muted-foreground"
          style={{ numberOfLines: 2 }}
        >
          {props.detail}
        </Text>
      </View>
      {props.disabled ? null : (
        <Text class="text-base text-muted-foreground">›</Text>
      )}
    </Button>
  );
}

export function MyPage(props: {
  onOpenModel: () => void;
  onOpenData: () => void;
  onOpenAppearance: () => void;
  onOpenMedia: () => void;
  onOpenExtensions: () => void;
}) {
  return (
    <PageScaffold title={t("my.title")} testID="settings-panel" maxWidth={720}>
      <View
        testID="settings-profile-card"
        class="flex-row items-center gap-3 rounded-2xl border border-border bg-card p-4"
      >
        <View class="h-11 w-11 items-center justify-center rounded-full bg-muted">
          <Text class="text-lg">👤</Text>
        </View>
        <View class="flex-1 gap-0.5">
          <Text class="text-sm font-semibold text-card-foreground">
            {t("my.profile")}
          </Text>
          <Text class="text-xs text-muted-foreground">
            {t("my.profileDetail")}
          </Text>
        </View>
        <Badge tone="muted">
          <Text class="text-[11px] text-muted-foreground">
            {t("my.placeholder")}
          </Text>
        </Badge>
      </View>

      <View class="overflow-hidden rounded-2xl border border-border bg-card">
        <SettingsEntry
          testID="settings-entry-model"
          glyph="⚙️"
          title={t("my.entry.model")}
          detail={t("my.entry.modelDetail")}
          onPress={props.onOpenModel}
        />
        <View class="mx-4 h-px bg-border" />
        <SettingsEntry
          testID="settings-entry-appearance"
          glyph="🎨"
          title={t("my.entry.appearance")}
          detail={t("my.entry.appearanceDetail")}
          onPress={props.onOpenAppearance}
        />
        <View class="mx-4 h-px bg-border" />
        <SettingsEntry
          testID="settings-entry-media"
          glyph="🖼️"
          title={t("my.entry.media")}
          detail={t("my.entry.mediaDetail")}
          onPress={props.onOpenMedia}
        />
        <View class="mx-4 h-px bg-border" />
        <SettingsEntry
          testID="settings-entry-extensions"
          glyph="🧩"
          title={t("my.entry.extensions")}
          detail={t("my.entry.extensionsDetail")}
          onPress={props.onOpenExtensions}
        />
        <View class="mx-4 h-px bg-border" />
        <SettingsEntry
          testID="settings-entry-data"
          glyph="💾"
          title={t("my.entry.data")}
          detail={t("my.entry.dataDetail")}
          onPress={props.onOpenData}
        />
        <View class="mx-4 h-px bg-border" />
        <SettingsEntry
          testID="settings-entry-sync"
          glyph="☁️"
          title={t("my.entry.sync")}
          detail={t("my.entry.syncDetail")}
          badge={t("my.soon")}
          disabled
        />
      </View>
    </PageScaffold>
  );
}

export function ModelSettingsPage() {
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
  const profiles = signal<ConnectionProfile[]>(
    initial.connection_profiles ?? [],
  );
  const activeProfileId = signal(
    initial.active_connection_profile_id ??
      initial.connection_profiles?.[0]?.id ??
      "",
  );
  const profileDialog = signal<"" | "new" | "rename" | "delete">("");
  const profileNameDraft = signal("");
  const profileBusy = signal(false);
  const activeProfile = computed(
    () => profiles().find((profile) => profile.id === activeProfileId()) ?? null,
  );
  const editableEndpoint = computed(
    () => provider() === "custom" || LOCAL_PROVIDER_IDS.has(provider()),
  );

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
  const modelPlaceholder = computed(() =>
    provider() === "custom"
      ? "例如 deepseek-chat"
      : providerMeta().default_model || "模型名称",
  );
  const availableModels = computed(() =>
    models().length > 0 ? models() : providerMeta().models,
  );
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

  function setIfChanged<T>(
    target: { (): T; set(value: T): void },
    next: T,
  ) {
    if (!Object.is(target(), next)) target.set(next);
  }

  function syncFromConfig(updated: ReturnType<typeof config>) {
    setIfChanged(provider, updated.provider || "custom");
    setIfChanged(apiFormat, updated.api_format || "openai_compat");
    setIfChanged(baseUrl, updated.base_url || "");
    setIfChanged(model, updated.model || "");
    setIfChanged(contextWindow, numberText(updated.context_window ?? null));
    setIfChanged(temperature, numberText(updated.temperature));
    setIfChanged(maxTokens, numberText(updated.max_tokens));
    setIfChanged(topP, numberText(updated.top_p));
    setIfChanged(frequencyPenalty, numberText(updated.frequency_penalty));
    setIfChanged(presencePenalty, numberText(updated.presence_penalty));
    setIfChanged(topK, numberText(updated.top_k));
    setIfChanged(reasoningEffort, updated.reasoning_effort ?? "");
    setIfChanged(
      includeReasoning,
      updated.include_reasoning === true
        ? "on"
        : updated.include_reasoning === false
          ? "off"
          : "default",
    );
    setIfChanged(cacheTtl, updated.prompt_cache_ttl || "5m");
    setIfChanged(customHeaders, updated.custom_headers ?? []);
    setIfChanged(
      extraBody,
      updated.extra_body ? JSON.stringify(updated.extra_body, null, 2) : "",
    );
    setIfChanged(profiles, updated.connection_profiles ?? []);
    setIfChanged(
      activeProfileId,
      updated.active_connection_profile_id ??
        updated.connection_profiles?.[0]?.id ??
        "",
    );
    apiKey.set("");
    models.set([]);
    resetProbe();
  }

  async function chooseProfile(profileId: string) {
    if (!profileId || profileId === activeProfileId() || profileBusy()) return;
    try {
      profileBusy.set(true);
      settingsError.set("");
      const updated = await activateConnectionProfile(profileId);
      syncFromConfig(updated);
      notice.set(
        `已切换连接配置：${updated.connection_profiles?.find((profile) => profile.id === profileId)?.name ?? profileId}`,
      );
    } catch (error) {
      settingsError.set(`切换连接配置失败：${messageOf(error)}`);
    } finally {
      profileBusy.set(false);
    }
  }

  async function submitProfileDialog() {
    if (profileBusy()) return;
    try {
      profileBusy.set(true);
      settingsError.set("");
      const mode = profileDialog();
      if (mode === "new") {
        const name = profileNameDraft().trim() || "新连接";
        const updated = await saveConnectionProfile({ name });
        syncFromConfig(updated);
        profileDialog.set("");
        notice.set(`已创建连接配置：${name}`);
      } else if (mode === "rename") {
        const id = activeProfileId();
        const name = profileNameDraft().trim();
        if (!id || !name) return;
        const updated = await renameConnectionProfile(id, name);
        syncFromConfig(updated);
        profileDialog.set("");
        notice.set(`连接配置已重命名为：${name}`);
      } else if (mode === "delete") {
        const id = activeProfileId();
        if (!id) return;
        const updated = await deleteConnectionProfile(id);
        syncFromConfig(updated);
        profileDialog.set("");
        notice.set("连接配置已删除");
      }
    } catch (error) {
      settingsError.set(`操作连接配置失败：${messageOf(error)}`);
    } finally {
      profileBusy.set(false);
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
      syncIfChanged(profiles, updated.connection_profiles ?? profiles());
      syncIfChanged(
        activeProfileId,
        updated.active_connection_profile_id ?? activeProfileId(),
      );
      notice.set("设置已保存");
    } catch (error) {
      settingsError.set(`保存失败：${messageOf(error)}`);
    } finally {
      saving.set(false);
    }
  }

  effect(() => {
    if (!nativeIOSHeader()) return;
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
      title={t("settings.model.title")}
      testID="settings-model-panel"
      hideHeader={compact()}
      maxWidth={860}
      footer={
        !nativeIOSHeader() ? (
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
          <SectionCard title="连接配置">
            <View class="gap-2">
              <Select
                testID="profile-select"
                items={profiles().map((profile) => ({
                  value: profile.id,
                  title: profile.name,
                }))}
                value={activeProfileId()}
                accessibilityLabel="选择连接配置"
                popupClass="min-w-56 rounded-xl border border-border bg-card p-1.5"
                itemClass="group rounded-xl focus:bg-muted selected:bg-muted"
                trigger={
                  <ActionButton
                    testID="settings-profile-select"
                    label={activeProfile()?.name ?? "选择连接配置"}
                    tone="outline"
                  />
                }
                renderItem={(entry) => (
                  <View
                    testID={`settings-profile-option-${entry.value}`}
                    class="flex-row items-center gap-2 px-3 py-2.5"
                  >
                    <Text class="flex-1 text-sm text-card-foreground">
                      {entry.title}
                    </Text>
                    {activeProfileId() === entry.value ? (
                      <Text class="text-xs text-primary">当前</Text>
                    ) : null}
                  </View>
                )}
                onChange={(event) => {
                  if (event.value) void chooseProfile(event.value);
                }}
              />
              <View class="flex-row flex-wrap items-center gap-2">
                <ActionButton
                  testID="settings-profile-new"
                  label="新建配置"
                  tone="outline"
                  disabled={profileBusy()}
                  onPress={() => {
                    profileNameDraft.set("新连接");
                    profileDialog.set("new");
                  }}
                />
                <ActionButton
                  testID="settings-profile-rename"
                  label="重命名"
                  tone="outline"
                  disabled={!activeProfile() || profileBusy()}
                  onPress={() => {
                    profileNameDraft.set(activeProfile()?.name ?? "");
                    profileDialog.set("rename");
                  }}
                />
                <ActionButton
                  testID="settings-profile-delete"
                  label="删除当前配置"
                  tone="ghost"
                  disabled={!activeProfile() || profileBusy()}
                  onPress={() => profileDialog.set("delete")}
                />
              </View>
              <Text
                testID="settings-profile-current"
                class="text-xs text-muted-foreground"
              >
                当前配置：{activeProfile()?.name ?? "未选择"} ·{" "}
                {activeProfile()?.provider ?? provider()} ·{" "}
                {activeProfile()?.model ?? model()}
              </Text>
            </View>
          </SectionCard>

          <View class="flex-row justify-end">
            <ActionButton
              testID="settings-open-media"
              label={t("settings.model.openMedia")}
              tone="outline"
              onPress={() => openSettings("media")}
            />
          </View>
          <SectionCard
            title={t("settings.model.service")}
          >
            <View class="gap-2">
              <Text class="text-xs font-medium text-muted-foreground">
                服务商
              </Text>
              <Select
                testID="provider-select"
                items={allProviders().map((item) => ({
                  value: item.id,
                  title: item.name,
                }))}
                value={provider()}
                searchable
                searchTestID="provider-picker-search"
                searchAccessibilityLabel="搜索服务商"
                searchPlaceholder="搜索服务商"
                accessibilityLabel={`选择服务商，当前 ${providerMeta().name}`}
                popupClass="min-w-64 rounded-xl border border-border bg-card p-1.5"
                searchClass="mx-1 mt-1 rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
                itemClass="group rounded-xl focus:bg-muted selected:bg-muted"
                empty={
                  <Text class="px-3 py-4 text-center text-xs text-muted-foreground">
                    没有匹配的服务商
                  </Text>
                }
                renderItem={(entry) => (
                  <View
                    testID={`settings-provider-${entry.value}`}
                    class="flex-row items-center gap-2 px-3 py-2.5"
                  >
                    <Text class="flex-1 text-sm text-card-foreground">
                      {entry.title}
                    </Text>
                    {provider() === entry.value ? (
                      <Text class="text-xs text-primary">当前</Text>
                    ) : null}
                  </View>
                )}
                trigger={
                  <ActionButton
                    testID="settings-provider-select"
                    label={providerMeta().name}
                    tone="outline"
                    accessibilityLabel={`选择服务商，当前 ${providerMeta().name}`}
                  />
                }
                onChange={(event) => {
                  if (event.value) chooseProvider(event.value);
                }}
              />
            </View>

            {editableEndpoint() ? (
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
              readOnly={!editableEndpoint()}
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
              <Select
                testID="model-select"
                items={availableModels().map((item) => ({
                  value: item,
                  title: item,
                }))}
                value={
                  availableModels().includes(model()) ? model() : null
                }
                disabled={availableModels().length === 0}
                searchable
                searchTestID="model-picker-search"
                searchAccessibilityLabel="搜索模型"
                searchPlaceholder="搜索模型"
                accessibilityLabel="选择模型"
                popupClass="min-w-64 rounded-xl border border-border bg-card p-1.5"
                searchClass="mx-1 mt-1 rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
                itemClass="group rounded-xl focus:bg-muted selected:bg-muted"
                empty={
                  <Text class="px-3 py-4 text-center text-xs text-muted-foreground">
                    没有匹配的模型
                  </Text>
                }
                renderItem={(entry) => (
                  <View
                    testID={`settings-model-option-${entry.value}`}
                    class="flex-row items-center gap-2 px-3 py-2.5"
                  >
                    <Text class="flex-1 text-sm text-card-foreground">
                      {entry.title}
                    </Text>
                    {model() === entry.value ? (
                      <Text class="text-xs text-primary">当前</Text>
                    ) : null}
                  </View>
                )}
                trigger={
                  <ActionButton
                    testID="settings-model-select"
                    label="选择模型"
                    tone="outline"
                    accessibilityLabel="选择模型"
                  />
                }
                onChange={(event) => {
                  if (event.value) model.set(event.value);
                }}
              />
            </View>
            <Field
              label="API Key"
              testID="settings-key"
              value={apiKey()}
              masked
              placeholder={
                LOCAL_PROVIDER_IDS.has(provider())
                  ? "本地服务通常无需 Key，留空即可"
                  : config().has_key
                    ? "已保存，留空保持原 Key"
                    : "sk-…"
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

          </SectionCard>

          <CollapsibleCard
            title={t("settings.model.advanced")}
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
            title={t("settings.model.defaults")}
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
                  onChange={(value) => temperature.set(value)}
                />
              </View>
              <View class="flex-1">
                <Field
                  label="Top P"
                  testID="generation-top-p"
                  value={topP()}
                  onChange={(value) => topP.set(value)}
                />
              </View>
              <View class="flex-1">
                <Field
                  label="Max Tokens"
                  testID="generation-max-tokens"
                  value={maxTokens()}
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
                  onChange={(value) => frequencyPenalty.set(value)}
                />
              </View>
              <View class="flex-1">
                <Field
                  label="Presence Penalty"
                  testID="generation-presence-penalty"
                  value={presencePenalty()}
                  onChange={(value) => presencePenalty.set(value)}
                />
              </View>
            </View>

          </SectionCard>
    </PageScaffold>
    {profileDialog() ? (
      <AppDialog
        open={profileDialog() !== ""}
        testID="settings-profile-dialog"
        accessibilityLabel={
          profileDialog() === "new"
            ? "新建连接配置"
            : profileDialog() === "rename"
              ? "重命名连接配置"
              : "删除连接配置"
        }
        width={compact() ? "100%" : 380}
        panelClass="gap-3"
        onCancel={() => profileDialog.set("")}
      >
        <Text class="text-base font-semibold text-card-foreground">
          {profileDialog() === "new"
            ? "新建连接配置"
            : profileDialog() === "rename"
              ? "重命名连接配置"
              : "删除连接配置"}
        </Text>
        {profileDialog() === "delete" ? (
          <Text class="text-xs text-muted-foreground">
            确定删除连接配置「{activeProfile()?.name ?? ""}」吗？
          </Text>
        ) : (
          <Field
            label="配置名称"
            testID="settings-profile-name-input"
            value={profileNameDraft()}
            placeholder="例如：本地 Ollama"
            onChange={(value) => profileNameDraft.set(value)}
          />
        )}
        <View class="flex-row justify-end gap-2">
          <ActionButton
            testID={
              profileDialog() === "delete"
                ? "settings-profile-delete-confirm"
                : "settings-profile-save-confirm"
            }
            label={
              profileDialog() === "delete"
                ? "确认删除"
                : profileDialog() === "new"
                  ? "创建"
                  : "保存"
            }
            tone={profileDialog() === "delete" ? "destructive" : "primary"}
            disabled={profileBusy()}
            onPress={() => void submitProfileDialog()}
          />
          <ActionButton
            testID="settings-profile-cancel"
            label="取消"
            tone="outline"
            onPress={() => profileDialog.set("")}
          />
        </View>
      </AppDialog>
    ) : null}
    </View>
  );
}
