import { computed, effect, token, Scroll, signal, Text, untracked, View } from "nsh";
import { Button, Input, NavStack } from "nsh/base";
import { Tavern } from "tavern-nsh-native";
import {
  activateConnectionProfile,
  config,
  contextualSettings,
  deleteConnectionProfile,
  listProviderModels,
  loadProviderCatalog,
  messageOf,
  notice,
  renameConnectionProfile,
  saveConnectionProfile,
  openSettings,
  page,
  saveModelSettings,
  settingsError,
  settingsSection,
  settingsStack,
  testProviderConnection,
  type SettingsSection,
} from "../store";
import { t } from "../i18n";
import type {
  ConnectionProfile,
  CustomHeaderEntry,
  ProviderCatalogEntry,
  ProviderProbeRequest,
  ProviderSettingsCatalog,
} from "../types";
import { AppIcon, type IconName } from "../icons";
import { ActionButton, AppDialog, AppSelect, Badge, CollapsibleCard, confirmDelete, Field, ChoiceGroup, MoreMenu, PageScaffold, SaveBar, SectionCard, FormRow } from "../components/ui";
import { PageActionButton } from "../components/PageFrame";
import { SettingsFrame } from "./settingsFrame";
import type { HeaderAction } from "../headerActions";
import { AppearanceSettingsPage, ExtensionsSettingsPage, MediaSettingsPage } from "./EcosystemPages";
import { BackupPage } from "./BackupPage";
import { isCompact, usesNativeIOSHeader } from "../adaptation";
import { dismissToastByTestID, toastSignal } from "../toast";

const PROVIDER_SETTINGS = JSON.parse(
  Tavern.providerSettingsCatalog(),
) as ProviderSettingsCatalog;

const EMPTY_PROVIDER: ProviderCatalogEntry = {
  id: PROVIDER_SETTINGS.default_provider,
  name: "自定义接口",
  api_format: PROVIDER_SETTINGS.default_api_format,
  base_url: "",
  default_model: "",
  models: [],
};

const LOCAL_PROVIDER_IDS = new Set(PROVIDER_SETTINGS.local_provider_ids);
const CUSTOM_ENDPOINT_PROVIDER_IDS = new Set(
  PROVIDER_SETTINGS.custom_endpoint_provider_ids,
);

const API_FORMAT_LABELS: Record<string, string> = {
  openai_compat: "OpenAI Chat Completions",
  openai_responses: "OpenAI Responses",
  claude_messages: "Claude Messages",
  gemini_generate_content: "Gemini generateContent",
  gemini_interactions: "Gemini Interactions",
  text_completion: "文本补全 (Legacy)",
};

const API_FORMATS = PROVIDER_SETTINGS.api_formats.map((id) => ({
  id,
  label: API_FORMAT_LABELS[id] ?? id,
}));

const CACHE_TTL_LABELS: Record<string, string> = {
  off: "关闭缓存",
  "5m": "5 分钟缓存",
  "1h": "1 小时缓存",
};

const CACHE_TTLS = PROVIDER_SETTINGS.cache_ttls.map((id) => ({
  id,
  label: CACHE_TTL_LABELS[id] ?? id,
}));

const REASONING_EFFORTS = [
  { id: "", label: "自动" },
  ...PROVIDER_SETTINGS.reasoning_efforts.map((id) => ({ id, label: id })),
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
  icon: IconName;
  title: string;
  detail: string;
  badge?: string;
  disabled?: boolean;
  selected?: boolean;
  hideDetail?: boolean;
  chevron?: boolean;
  onPress?: () => void;
}) {
  return (
    <Button
      testID={props.testID}
      accessibilityLabel={props.title}
      accessibilityState={{ selected: props.selected === true }}
      disabled={props.disabled}
      onPress={props.onPress}
      class={`w-full flex-row items-center gap-3 px-4 py-3.5 active:opacity-80 disabled:opacity-45 ${
        props.selected ? "bg-muted" : "bg-card"
      }`}
    >
      <View
        class={`h-9 w-9 items-center justify-center rounded-xl ${
          props.selected ? "bg-primary" : "bg-muted"
        }`}
      >
        <AppIcon
          name={props.icon}
          size={18}
          color={token(props.selected ? "primary-foreground" : "foreground")}
        />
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
        {props.hideDetail ? null : (
          <Text
            class="text-xs text-muted-foreground"
            style={{ numberOfLines: 2 }}
          >
            {props.detail}
          </Text>
        )}
      </View>
      {props.disabled || props.chevron === false ? null : (
        <Text class="text-base text-muted-foreground">›</Text>
      )}
    </Button>
  );
}

const SETTINGS_CATEGORIES: {
  section: Exclude<SettingsSection, "home"> | null;
  testID: string;
  icon: IconName;
  titleKey: string;
  detailKey: string;
  badgeKey?: string;
  disabled?: boolean;
}[] = [
  {
    section: "model",
    testID: "settings-entry-model",
    icon: "settings",
    titleKey: "my.entry.model",
    detailKey: "my.entry.modelDetail",
  },
  {
    section: "appearance",
    testID: "settings-entry-appearance",
    icon: "palette",
    titleKey: "my.entry.appearance",
    detailKey: "my.entry.appearanceDetail",
  },
  {
    section: "media",
    testID: "settings-entry-media",
    icon: "image",
    titleKey: "my.entry.media",
    detailKey: "my.entry.mediaDetail",
  },
  {
    section: "extensions",
    testID: "settings-entry-extensions",
    icon: "puzzle",
    titleKey: "my.entry.extensions",
    detailKey: "my.entry.extensionsDetail",
  },
  {
    section: "data",
    testID: "settings-entry-data",
    icon: "drive",
    titleKey: "my.entry.data",
    detailKey: "my.entry.dataDetail",
  },
];

function SettingsProfileCard() {
  const userName = computed(() => config().user_name?.trim() || "User");
  return (
    <View
      testID="settings-profile-card"
      class="flex-row items-center gap-3 rounded-2xl border border-border bg-card p-4"
    >
      <View class="h-11 w-11 items-center justify-center rounded-full bg-primary/10">
        <Text class="text-base font-semibold text-primary">
          {userName().slice(0, 1).toUpperCase()}
        </Text>
      </View>
      <View class="flex-1 gap-0.5">
        <Text
          testID="settings-profile-name"
          class="text-sm font-semibold text-card-foreground"
          style={{ numberOfLines: 1 }}
        >
          {userName()}
        </Text>
        <Text class="text-xs text-muted-foreground">
          {t("my.profileDetail")}
        </Text>
      </View>
    </View>
  );
}

function SettingsCategoryList(props: {
  selected?: SettingsSection;
  hideDetail?: boolean;
  chevron?: boolean;
}) {
  return (
    <View class="overflow-hidden rounded-2xl border border-border bg-card">
      <Each of={SETTINGS_CATEGORIES} key={(item) => item.testID}>
        {(item, index) => (
          <>
            {index() > 0 ? <View class="mx-4 h-px bg-border" /> : null}
            <SettingsEntry
              testID={item().testID}
              icon={item().icon}
              title={t(item().titleKey)}
              detail={t(item().detailKey)}
              badge={item().badgeKey ? t(item().badgeKey!) : undefined}
              disabled={item().disabled}
              selected={
                props.selected !== undefined &&
                item().section !== null &&
                props.selected === item().section
              }
              hideDetail={props.hideDetail}
              chevron={props.chevron}
              onPress={
                item().disabled || item().section === null
                  ? undefined
                  : () => openSettings(item().section!)
              }
            />
          </>
        )}
      </Each>
    </View>
  );
}

function SettingsModelStatus() {
  const ready = computed(
    () => config().base_url !== "" && config().model !== "",
  );
  return (
    <Button
      testID="settings-model-status"
      accessibilityLabel="模型配置"
      onPress={() => openSettings("model")}
      class="w-full flex-row items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3.5 active:opacity-80"
    >
      <View class="h-9 w-9 items-center justify-center rounded-xl bg-muted">
        <AppIcon name="settings" size={18} color={token("foreground")} />
      </View>
      <View class="flex-1 gap-0.5">
        <Text class="text-sm font-medium text-card-foreground">
          {ready() ? config().model : "还没有配置模型"}
        </Text>
        <Text class="text-xs text-muted-foreground">
          {ready() ? "点击切换模型或调整连接" : "点击配置连接，配置完成后即可开始聊天"}
        </Text>
      </View>
      <Text class="text-base text-muted-foreground">›</Text>
    </Button>
  );
}

export function MyPage() {
  return (
    <SettingsFrame route="home">
    <PageScaffold testID="settings-panel" maxWidth={720}>
      <Text class="px-1 text-xs text-muted-foreground">
        配置模型、外观、媒体、扩展与数据；聊天在后台保持打开。
      </Text>
      <SettingsProfileCard />
      <SettingsModelStatus />
      <SettingsCategoryList />
    </PageScaffold>
    </SettingsFrame>
  );
}

export function ModelSettingsPage() {
  const initial = untracked(() => config());
  const provider = signal(initial.provider);
  const apiFormat = signal(initial.api_format);
  const baseUrl = signal(initial.base_url);
  const model = signal(initial.model);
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
  const cacheTtl = signal(initial.prompt_cache_ttl);
  const customHeaders = signal<CustomHeaderEntry[]>(initial.custom_headers);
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
  const profileDialog = signal<"" | "new" | "rename">("");
  const profileNameDraft = signal("");
  const profileBusy = signal(false);
  const activeProfile = computed(
    () => profiles().find((profile) => profile.id === activeProfileId()) ?? null,
  );
  const editableEndpoint = computed(() =>
    CUSTOM_ENDPOINT_PROVIDER_IDS.has(provider()),
  );

  toastSignal(() => settingsError(), () => settingsError.set(""), { tone: "error", testID: "settings-error" });

  toastSignal(() => notice(), () => notice.set(""), {
    testID: "settings-notice",
    when: () => page() === "settings",
  });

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
      ? "deepseek-chat"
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
    if (id === PROVIDER_SETTINGS.default_provider) {
      if (
        baseUrl() === "" ||
        allProviders().some(
          (item) =>
            item.id !== PROVIDER_SETTINGS.default_provider &&
            item.base_url === baseUrl(),
        )
      ) {
        baseUrl.set("");
      }
    } else {
      baseUrl.set(meta.base_url);
      apiFormat.set(meta.api_format);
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
    setIfChanged(provider, updated.provider);
    setIfChanged(apiFormat, updated.api_format);
    setIfChanged(baseUrl, updated.base_url);
    setIfChanged(model, updated.model);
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
    setIfChanged(cacheTtl, updated.prompt_cache_ttl);
    setIfChanged(customHeaders, updated.custom_headers);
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
      syncIfChanged(provider, updated.provider);
      syncIfChanged(apiFormat, updated.api_format);
      syncIfChanged(baseUrl, updated.base_url);
      syncIfChanged(model, updated.model);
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
      syncIfChanged(cacheTtl, updated.prompt_cache_ttl);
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

  function modelSaveAction(): HeaderAction {
    return {
      key: "save-settings",
      testID: "save-settings",
      label: saving() ? "保存中…" : "保存设置",
      icon: "save",
      disabled: saving(),
      onPress: () => void save(),
    };
  }

  return (
    <SettingsFrame route="model" primaryAction={modelSaveAction}>
    <View class="flex-1">
    <PageScaffold
      testID="settings-model-panel"
      maxWidth={860}
      footer={
        !usesNativeIOSHeader() ? (
          <SaveBar>
            <View class="flex-1" />
            <PageActionButton
              action={modelSaveAction}
              tone="primary"
              size="lg"
            />
          </SaveBar>
        ) : undefined
      }
    >
          <SectionCard title="连接配置">
            <View class="gap-2">
              <AppSelect
                testID="profile-select"
                triggerTestID="settings-profile-select"
                pickerTitle="选择连接配置"
                items={profiles().map((profile) => ({
                  value: profile.id,
                  title: profile.name,
                }))}
                value={activeProfileId()}
                accessibilityLabel="选择连接配置"
                placeholder="选择连接配置"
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
                <MoreMenu
                  testID="settings-profile-more"
                  accessibilityLabel="更多连接配置操作"
                  disabled={!activeProfile() || profileBusy()}
                  items={[
                    {
                      id: "rename",
                      label: "重命名",
                      testID: "settings-profile-rename",
                    },
                    {
                      id: "delete",
                      label: "删除当前配置",
                      testID: "settings-profile-delete",
                      destructive: true,
                    },
                  ]}
                  onSelect={(id) => {
                    if (id === "rename") {
                      profileNameDraft.set(activeProfile()?.name ?? "");
                      profileDialog.set("rename");
                      return;
                    }
                    if (id === "delete") {
                      const profileId = activeProfileId();
                      const name = activeProfile()?.name ?? "";
                      if (!profileId) return;
                      void confirmDelete({
                        title: "删除连接配置",
                        description: `确定删除连接配置「${name}」吗？`,
                      }).then(async (ok) => {
                        if (!ok) return;
                        try {
                          profileBusy.set(true);
                          settingsError.set("");
                          const updated = await deleteConnectionProfile(profileId);
                          syncFromConfig(updated);
                          notice.set("连接配置已删除");
                        } catch (error) {
                          settingsError.set(`删除连接配置失败：${messageOf(error)}`);
                        } finally {
                          profileBusy.set(false);
                        }
                      });
                    }
                  }}
                />
              </View>
            </View>
          </SectionCard>

          <SectionCard
            title={t("settings.model.service")}
          >
            <View class="gap-2">
              <Text class="text-xs font-medium text-muted-foreground">
                服务商
              </Text>
              <AppSelect
                testID="provider-select"
                triggerTestID="settings-provider-select"
                pickerTitle="选择服务商"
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
                empty={
                  <Text class="px-4 py-6 text-center text-sm text-muted-foreground">
                    没有匹配的服务商
                  </Text>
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
                provider() === PROVIDER_SETTINGS.default_provider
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
              <AppSelect
                testID="model-select"
                triggerTestID="settings-model-select"
                pickerTitle="选择模型"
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
                placeholder="选择模型"
                empty={
                  <Text class="px-4 py-6 text-center text-sm text-muted-foreground">
                    没有匹配的模型
                  </Text>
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
                  ? "无需 Key"
                  : config().has_key
                    ? "已保存"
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
            <FormRow gap="lg">
              <View class="flex-1">
                <Field
                  label="Top K"
                  testID="settings-top-k"
                  value={topK()}
                  placeholder="接口默认"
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
            </FormRow>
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
              <Text class="text-sm text-card-foreground">思考输出</Text>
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
                      isCompact()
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
                        isCompact() ? "w-full" : "flex-1"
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
                        isCompact() ? "w-full" : "flex-1"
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
              placeholder='{"thinking": {"type": "enabled"}}'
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
              placeholder="接口默认"
              onChange={(value) => contextWindow.set(value)}
            />
            <FormRow gap="lg">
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
            </FormRow>
            <FormRow gap="lg">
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
            </FormRow>

          </SectionCard>
    </PageScaffold>
    {profileDialog() ? (
      <AppDialog
        open={profileDialog() !== ""}
        testID="settings-profile-dialog"
        accessibilityLabel={
          profileDialog() === "new" ? "新建连接配置" : "重命名连接配置"
        }
        size="sm"
        panelClass="gap-3"
        onCancel={() => profileDialog.set("")}
      >
        <Text class="text-base font-semibold text-card-foreground">
          {profileDialog() === "new" ? "新建连接配置" : "重命名连接配置"}
        </Text>
        <Field
          label="配置名称"
          testID="settings-profile-name-input"
          value={profileNameDraft()}
          placeholder="本地 Ollama"
          onChange={(value) => profileNameDraft.set(value)}
        />
        <View class="flex-row justify-end gap-2">
          <ActionButton
            testID="settings-profile-save-confirm"
            label={profileDialog() === "new" ? "创建" : "保存"}
            tone="primary"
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
    </SettingsFrame>
  );
}

function renderSettingsSection(route: SettingsSection) {
  if (route === "home") return <MyPage />;
  if (route === "model") return <ModelSettingsPage />;
  if (route === "appearance") return <AppearanceSettingsPage />;
  if (route === "media") return <MediaSettingsPage />;
  if (route === "extensions") return <ExtensionsSettingsPage />;
  return <BackupPage />;
}

export function SettingsPage() {
  let previousCompact = isCompact();
  let initialized = false;
  effect(() => {
    const compact = isCompact();
    const contextual = contextualSettings() !== null;
    const routes = settingsStack.routes();
    const top = routes[routes.length - 1] ?? "home";
    if (contextual) {
      initialized = true;
      previousCompact = compact;
      return;
    }
    if (compact && (!initialized || !previousCompact)) {
      if (routes[0] !== "home") {
        settingsStack.setRoutes(
          top === "home" ? ["home"] : ["home", top],
        );
      }
    } else if (!compact && (!initialized || previousCompact)) {
      if (routes[0] === "home") {
        settingsStack.setRoutes([top === "home" ? "model" : top]);
      }
    }
    initialized = true;
    previousCompact = compact;
  });

  function desktopLayout() {
    return (
      <View testID="settings-desktop" class="flex-1 flex-row bg-background">
        {contextualSettings() === null ? (
          <View
            class="flex-col border-r border-border bg-card"
            style={{ width: 264 }}
          >
            <Scroll class="flex-1">
              <View testID="settings-panel" class="gap-3 p-3">
                <View class="gap-0.5 px-1">
                  <Text class="text-sm font-semibold text-card-foreground">
                    {t("settings.home.title")}
                  </Text>
                  <Text class="text-[11px] text-muted-foreground">
                    模型、外观、媒体、扩展与数据备份
                  </Text>
                </View>
                <SettingsProfileCard />
                <SettingsModelStatus />
                <SettingsCategoryList
                  selected={settingsSection()}
                  hideDetail
                  chevron={false}
                />
              </View>
            </Scroll>
          </View>
        ) : null}
        <View class="flex-1 bg-background">
          <NavStack
            testID="settings-nav"
            class="flex-1"
            state={settingsStack}
          >
            {(route) =>
              renderSettingsSection(route === "home" ? "model" : route)
            }
          </NavStack>
        </View>
      </View>
    );
  }

  function compactLayout() {
    return (
      <NavStack
        testID="settings-nav"
        class="flex-1"
        state={settingsStack}
      >
        {(route) => renderSettingsSection(route)}
      </NavStack>
    );
  }

  return <>{isCompact() ? compactLayout() : desktopLayout()}</>;
}
