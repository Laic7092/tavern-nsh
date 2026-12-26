import { Clipboard, signal, Text, token, View } from "nsh";
import { TextView } from "nsh/base";
import {
  activePromptPresetId,
  config,
  currentChat,
  deletePromptPreset,
  loadPromptPresets,
  importPromptPreset,
  loadPromptPreviewDetail,
  messageOf,
  promptDefaults,
  promptPresets,
  promptPresetsError,
  promptPresetsLoading,
  savePromptPreset,
  selected,
  setActivePromptPreset,
} from "../store";
import { pickFile, pickRemoteFile, type PickedLocalFile } from "../filePicker";
import type {
  PromptLayer,
  PromptPreset,
  PromptPresetRecord,
  PromptPreviewDetail,
} from "../types";
import {
  ActionButton,
  Badge,
  ChoiceGroup,
  CollapsibleCard,
  compact,
  Field,
  NoticeBar,
  PageScaffold,
  SectionCard,
  SwitchControl,
} from "../components/ui";

const CACHE_STAGES: { step: string; title: string; detail: string }[] = [
  {
    step: "1",
    title: "固定前缀",
    detail: "系统提示词 · 角色设定 · 用户人设 · 固定世界书，每次请求都相同",
  },
  {
    step: "2",
    title: "对话历史只追加",
    detail: "聊天消息按时间顺序追加，不改写已有内容",
  },
  {
    step: "3",
    title: "尾部动态指令",
    detail: "动态世界书与历史后指令放在最后，不污染稳定前缀",
  },
];


const LAYER_LABELS: Record<string, string> = {
  system_prompt: "系统提示词",
  persona: "用户人设",
  description: "角色简介",
  personality: "角色性格",
  scenario: "场景",
  mes_example: "对话示例",
  world_info: "静态世界书",
  dynamic_world_info: "动态世界书",
  post_history: "历史后指令",
};

const LAYER_HINTS: Record<string, string> = {
  system_prompt: "角色卡里的系统提示词（system prompt）。留空时使用角色卡内容。",
  persona: "来自「库 → 人设」的用户人设，包含用户名字与身份。",
  description: "角色卡里的角色简介。",
  personality: "角色卡里的性格描述。",
  scenario: "角色卡里的场景设定。",
  mes_example: "角色卡里的对话示例。",
  world_info: "静态世界书内容，条目在「库 → 世界书」中管理。",
  dynamic_world_info: "关键词触发的动态世界书，追加在对话尾部。",
  post_history: "最后追加的强制指令，也用于越狱或历史后指令覆盖。",
};

const LAYER_ROLES = ["system", "user", "assistant"];

const ROLE_LABELS: Record<string, string> = {
  system: "系统",
  user: "用户",
  assistant: "助手",
};

function cloneLayers(layers: PromptLayer[]): PromptLayer[] {
  return layers.map((layer) => ({ ...layer }));
}

function defaultLayers(): PromptLayer[] {
  return cloneLayers(promptDefaults()?.layers ?? []);
}

function layersFromPreset(preset: PromptPreset | null): PromptLayer[] {
  if (!preset || !Array.isArray(preset.layers)) {
    return defaultLayers();
  }
  const disabled = new Set(preset.disabled_layers ?? []);
  return preset.layers.map((layer) => ({
    id: layer.id,
    enabled: layer.enabled !== false && !disabled.has(layer.id),
    role: layer.role || "system",
    content: layer.content ?? null,
    section: layer.section === "tail" ? "tail" : "prefix",
  }));
}

function layerLabel(layer: PromptLayer): string {
  return LAYER_LABELS[layer.id] ?? layer.id;
}

function layerHint(layer: PromptLayer): string {
  return (
    LAYER_HINTS[layer.id] ??
    "自定义层：可以用 {{char}}、{{user}}、{{lastMessage}} 等宏控制内容。"
  );
}

function roleLabel(role: string): string {
  return ROLE_LABELS[role] ?? role;
}

function sectionLabel(section: string): string {
  return section === "tail" ? "尾部追加" : "固定前缀";
}

function nextCustomId(layers: PromptLayer[]): string {
  let index = 1;
  while (layers.some((layer) => layer.id === `custom_${index}`)) {
    index += 1;
  }
  return `custom_${index}`;
}

export function PromptPage(props: { embedded?: boolean } = {}) {
  const initial = config();
  const error = signal("");
  const pageNotice = signal("");
  const preview = signal<PromptPreviewDetail | null>(null);
  const previewError = signal("");
  const previewLoading = signal(false);
  const presetName = signal(initial.prompt_preset?.name || "自定义预设");
  const presetLayers = signal<PromptLayer[]>(
    layersFromPreset(initial.prompt_preset),
  );
  const postHistory = signal(
    initial.prompt_preset?.post_history_instructions ?? "",
  );
  const presetSaving = signal(false);
  const presetImporting = signal(false);
  const selectedPresetId = signal(initial.active_prompt_preset_id ?? "");
  const confirmDeletePresetId = signal("");
  const layersOpen = signal(false);
  const expandedIndex = signal(-1);

  void loadPromptPresets();

  async function refreshPreview() {
    if (previewLoading()) return;
    try {
      previewLoading.set(true);
      previewError.set("");
      const detail = await loadPromptPreviewDetail();
      preview.set(detail);
      if (!detail) {
        previewError.set("请先选择一个角色并打开聊天");
      }
    } catch (caught) {
      previewError.set(`生成预览失败：${messageOf(caught)}`);
    } finally {
      previewLoading.set(false);
    }
  }

  function updateLayer(index: number, patch: Partial<PromptLayer>) {
    presetLayers.update((layers) =>
      layers.map((layer, current) =>
        current === index ? { ...layer, ...patch } : layer,
      ),
    );
  }

  function addLayer(section: "prefix" | "tail") {
    const addedIndex = presetLayers().length;
    presetLayers.update((layers) => [
      ...layers,
      {
        id: nextCustomId(layers),
        enabled: true,
        role: "system",
        content: "",
        section,
      },
    ]);
    expandedIndex.set(addedIndex);
  }

  function moveLayer(index: number, delta: number) {
    presetLayers.update((layers) => {
      const target = index + delta;
      if (target < 0 || target >= layers.length) return layers;
      const next = [...layers];
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item);
      return next;
    });
    expandedIndex.set(-1);
  }

  function removeLayer(index: number) {
    presetLayers.update((layers) =>
      layers.filter((_, current) => current !== index),
    );
    expandedIndex.set(-1);
  }

  function applyPreset(preset: PromptPreset | null) {
    presetName.set(preset?.name || "自定义预设");
    presetLayers.set(layersFromPreset(preset));
    postHistory.set(preset?.post_history_instructions ?? "");
  }

  function applyPresetRecord(preset: PromptPresetRecord | null) {
    selectedPresetId.set(preset?.id ?? "");
    applyPreset(preset);
  }

  function presetDisabledCount(preset: PromptPresetRecord): number {
    if (preset.layers) {
      return preset.layers.filter((layer) => !layer.enabled).length;
    }
    return preset.disabled_layers?.length ?? 0;
  }

  function presetLayerCount(preset: PromptPresetRecord): number {
    return preset.layers?.length ?? 0;
  }

  function beginNewPreset() {
    if (presetSaving() || presetImporting()) return;
    selectedPresetId.set("");
    confirmDeletePresetId.set("");
    presetName.set("新预设");
    presetLayers.set(defaultLayers());
    postHistory.set("");
    expandedIndex.set(-1);
    layersOpen.set(true);
    error.set("");
    pageNotice.set("已准备新预设草稿，编辑后保存即可加入预设库");
  }

  function selectPreset(preset: PromptPresetRecord) {
    selectedPresetId.set(preset.id);
    confirmDeletePresetId.set("");
    applyPreset(preset);
    layersOpen.set(true);
    error.set("");
    pageNotice.set("");
  }

  async function activatePreset(preset: PromptPresetRecord) {
    if (presetSaving() || presetImporting()) return;
    if (activePromptPresetId() === preset.id) return;
    presetSaving.set(true);
    error.set("");
    pageNotice.set("");
    try {
      const record = await setActivePromptPreset(preset.id);
      if (record) {
        selectedPresetId.set(record.id);
        applyPreset(record);
        pageNotice.set(`已启用预设：${record.name}`);
      }
    } catch (caught) {
      error.set(`启用预设失败：${messageOf(caught)}`);
    } finally {
      presetSaving.set(false);
    }
  }

  async function activateDefaultPreset(message: string) {
    if (presetSaving() || presetImporting()) return;
    presetSaving.set(true);
    error.set("");
    pageNotice.set("");
    try {
      await savePromptPreset(null);
      selectedPresetId.set("");
      confirmDeletePresetId.set("");
      applyPreset(null);
      pageNotice.set(message);
    } catch (caught) {
      error.set(`切换内置默认预设失败：${messageOf(caught)}`);
    } finally {
      presetSaving.set(false);
    }
  }

  async function duplicatePreset(preset: PromptPresetRecord) {
    if (presetSaving() || presetImporting()) return;
    presetSaving.set(true);
    error.set("");
    pageNotice.set("");
    try {
      const copy: PromptPreset = {
        name: `${preset.name} 副本`,
        layers: preset.layers ? cloneLayers(preset.layers) : null,
        disabled_layers: [...(preset.disabled_layers ?? [])],
        post_history_instructions: preset.post_history_instructions ?? null,
      };
      const saved = await savePromptPreset(copy);
      if (saved) {
        applyPresetRecord(saved);
        pageNotice.set(`已复制预设：${saved.name}`);
      }
    } catch (caught) {
      error.set(`复制预设失败：${messageOf(caught)}`);
    } finally {
      presetSaving.set(false);
    }
  }

  async function deletePreset(preset: PromptPresetRecord) {
    if (presetSaving() || presetImporting()) return;
    presetSaving.set(true);
    error.set("");
    pageNotice.set("");
    try {
      const library = await deletePromptPreset(preset.id);
      confirmDeletePresetId.set("");
      const active =
        library.presets.find((item) => item.id === library.active_id) ?? null;
      if (selectedPresetId() === preset.id) {
        applyPresetRecord(active);
      }
      pageNotice.set(`已删除预设：${preset.name}`);
    } catch (caught) {
      error.set(`删除预设失败：${messageOf(caught)}`);
    } finally {
      presetSaving.set(false);
    }
  }

  async function savePreset() {
    if (presetSaving()) return;
    presetSaving.set(true);
    error.set("");
    pageNotice.set("");
    try {
      const layers = presetLayers().map((layer) => ({
        ...layer,
        content:
          layer.content !== null && layer.content.trim() !== ""
            ? layer.content
            : null,
      }));
      const payload: PromptPreset = {
        ...(selectedPresetId().trim() !== ""
          ? { id: selectedPresetId() }
          : {}),
        name: presetName().trim() || "自定义预设",
        layers,
        disabled_layers: layers
          .filter((layer) => !layer.enabled)
          .map((layer) => layer.id),
        post_history_instructions: postHistory().trim()
          ? postHistory()
          : null,
      };
      const saved = await savePromptPreset(payload);
      if (saved) {
        applyPresetRecord(saved);
        pageNotice.set("提示词预设已保存");
      }
    } catch (caught) {
      error.set(`保存预设失败：${messageOf(caught)}`);
    } finally {
      presetSaving.set(false);
    }
  }

  async function loadBuiltinJailbreak() {
    if (presetSaving() || presetImporting()) return;
    presetSaving.set(true);
    error.set("");
    pageNotice.set("");
    try {
      const existing = promptPresets().find(
        (preset) => preset.name === "内置破限",
      );
      const builtin = promptDefaults()?.jailbreak;
      if (!existing && !builtin) {
        throw new Error("内置预设尚未加载");
      }
      const saved = existing
        ? await setActivePromptPreset(existing.id)
        : await savePromptPreset(builtin!);
      if (saved) {
        applyPresetRecord(saved);
      }
      pageNotice.set("已启用内置破限预设");
    } catch (caught) {
      error.set(`启用内置破限失败：${messageOf(caught)}`);
    } finally {
      presetSaving.set(false);
    }
  }

  async function importPresetWith(
    pick: (options: {
      title: string;
      filters: { name: string; extensions: string[] }[];
    }) => Promise<PickedLocalFile | null>,
  ) {
    if (presetSaving() || presetImporting()) return;
    presetImporting.set(true);
    error.set("");
    pageNotice.set("");
    try {
      const picked = await pick({
        title: "导入提示词预设",
        filters: [{ name: "提示词预设", extensions: ["json"] }],
      });
      if (!picked) return;
      const text = new TextDecoder().decode(picked.bytes);
      const preset = await importPromptPreset(
        text,
        picked.name.replace(/\.json$/i, ""),
      );
      const saved = await savePromptPreset(preset);
      if (saved) {
        applyPresetRecord(saved);
      }
      pageNotice.set(
        `已导入预设：${saved?.name || preset.name}（${
          saved?.layers?.length ?? preset.layers?.length ?? 0
        } 层）`,
      );
    } catch (caught) {
      error.set(`导入预设失败：${messageOf(caught)}`);
    } finally {
      presetImporting.set(false);
    }
  }

  async function importPreset() {
    return importPresetWith(pickFile);
  }

  async function importPresetFromUrl() {
    return importPresetWith(pickRemoteFile);
  }

  function reloadPreset() {
    const selectedPreset = promptPresets().find(
      (preset) => preset.id === selectedPresetId(),
    );
    if (selectedPreset) {
      applyPreset(selectedPreset);
    } else {
      applyPreset(config().prompt_preset);
    }
    confirmDeletePresetId.set("");
    error.set("");
    pageNotice.set("已恢复已保存的提示词预设");
  }

  function resetDefaultLayers() {
    selectedPresetId.set("");
    confirmDeletePresetId.set("");
    expandedIndex.set(-1);
    presetName.set("默认预设");
    presetLayers.set(defaultLayers());
    postHistory.set("");
    error.set("");
    pageNotice.set("已填入默认分层，保存预设后生效");
  }

  async function copyPrefixHash() {
    const detail = preview();
    if (!detail) return;
    try {
      await Clipboard.writeText(detail.prefix_hash);
      pageNotice.set("已复制 prefix hash");
    } catch (caught) {
      error.set(`复制 prefix hash 失败：${messageOf(caught)}`);
    }
  }

  const roleColor = (role: string): string => {
    if (role === "system") return token("destructive");
    if (role === "user") return token("primary");
    return token("muted-foreground");
  };

  return (
    <PageScaffold
      title="提示词预设"
      description="像管理角色卡一样管理多套提示词模板：导入、复制、切换启用，并按需编辑拼接结构。"
      testID="prompt-panel"
      maxWidth={920}
      hideHeader={props.embedded}
      footer={
        error() || pageNotice() ? (
          <View class="gap-2">
            <NoticeBar testID="prompt-error" message={error()} tone="error" />
            <NoticeBar testID="prompt-notice" message={pageNotice()} />
          </View>
        ) : undefined
      }
    >
      <View
        testID="prompt-guide"
        class="gap-3 rounded-2xl border border-border bg-card p-4"
      >
        <View class="gap-1">
          <Text class="text-sm font-semibold text-card-foreground">
            提示词预设是什么？
          </Text>
          <Text class="text-xs text-muted-foreground">
            它决定角色卡、用户人设、世界书和聊天历史按什么顺序、用什么模板拼成一次请求发给模型。切换预设不会修改角色卡、聊天记录或人设。
          </Text>
        </View>
        <View class={compact() ? "gap-2" : "flex-row gap-2"}>
          <View class="flex-1 gap-0.5 rounded-xl bg-background px-3 py-2">
            <Text class="text-xs font-medium text-card-foreground">
              1. 选一个预设
            </Text>
            <Text class="text-xs text-muted-foreground">
              使用「内置默认」，或导入 SillyTavern 预设；也可以新建。
            </Text>
          </View>
          <View class="flex-1 gap-0.5 rounded-xl bg-background px-3 py-2">
            <Text class="text-xs font-medium text-card-foreground">
              2. 点击「启用」
            </Text>
            <Text class="text-xs text-muted-foreground">
              启用的预设会用于后续所有对话；切换只需一次点击。
            </Text>
          </View>
          <View class="flex-1 gap-0.5 rounded-xl bg-background px-3 py-2">
            <Text class="text-xs font-medium text-card-foreground">
              3. 需要时再编辑
            </Text>
            <Text class="text-xs text-muted-foreground">
              普通使用无需改分层；想定制顺序或模板时展开高级编辑。
            </Text>
          </View>
        </View>
      </View>

      <SectionCard
        title="预设库"
        description="点击预设可载入编辑，点击「启用」切换当前生效预设；也可以随时切回内置默认分层。"
        action={
          <View class="flex-row flex-wrap items-center gap-2">
            <ActionButton
              testID="prompt-new-preset"
              label="新建预设"
              tone="outline"
              disabled={presetSaving() || presetImporting()}
              onPress={beginNewPreset}
            />
            <ActionButton
              testID="builtin-jailbreak-preset"
              label="内置破限"
              tone="outline"
              disabled={presetImporting() || presetSaving()}
              onPress={() => void loadBuiltinJailbreak()}
            />
            <ActionButton
              testID="import-prompt-preset-url"
              label="从链接导入"
              tone="outline"
              disabled={presetImporting() || presetSaving()}
              onPress={() => void importPresetFromUrl()}
            />
            <ActionButton
              testID="import-prompt-preset"
              label={presetImporting() ? "导入中…" : "导入 SillyTavern 预设"}
              tone="outline"
              disabled={presetImporting() || presetSaving()}
              onPress={() => void importPreset()}
            />
          </View>
        }
      >
        <View testID="prompt-preset-panel" class="gap-3">
          <View class="gap-2 rounded-xl border border-border bg-background p-4">
            <View class="flex-row flex-wrap items-center gap-2">
              <Badge tone={config().prompt_preset ? "primary" : "secondary"}>
                <Text class="text-xs">
                  {config().prompt_preset ? "自定义预设" : "内置默认"}
                </Text>
              </Badge>
              <Text
                testID="prompt-preset-summary"
                class="flex-1 text-xs text-muted-foreground"
                style={{ minWidth: 200 }}
              >
                {config().prompt_preset
                  ? `当前预设：${config().prompt_preset!.name} · ${
                      config().prompt_preset!.layers?.length ??
                      presetLayers().length
                    } 层`
                  : "当前使用内置默认分层"}
                {presetLayers().some((layer) => !layer.enabled)
                  ? ` · 禁用 ${
                      presetLayers().filter((layer) => !layer.enabled).length
                    } 层`
                  : ""}
              </Text>
            </View>
            <Text class="text-xs text-muted-foreground">
              当前启用：
              {config().prompt_preset?.name ?? "内置默认分层"}
              {selectedPresetId() &&
              selectedPresetId() !== (activePromptPresetId() ?? "")
                ? " · 正在编辑其他预设，点击「启用」或保存后会切换当前预设"
                : ""}
            </Text>
          </View>

          <NoticeBar
            testID="prompt-preset-library-error"
            message={promptPresetsError()}
            tone="error"
          />

          <View class="gap-2">
            <View class="flex-row items-center justify-between gap-2 px-1">
              <Text class="text-xs font-medium text-muted-foreground">
                选择预设
              </Text>
              <Text class="text-xs text-muted-foreground">
                {promptPresets().length} 个自定义预设
              </Text>
            </View>

            <View
              testID="prompt-preset-default-row"
              class={`flex-row flex-wrap items-center gap-3 rounded-xl border px-3.5 py-3 ${
                !activePromptPresetId()
                  ? "border-primary bg-muted"
                  : "border-border bg-background"
              }`}
            >
              <View class="flex-1 gap-0.5" style={{ minWidth: 180 }}>
                <View class="flex-row flex-wrap items-center gap-2">
                  <Text class="text-sm font-medium text-card-foreground">
                    内置默认
                  </Text>
                  <Badge tone="secondary">
                    <Text class="text-xs">内置</Text>
                  </Badge>
                  {!activePromptPresetId() ? (
                    <Badge tone="primary">
                      <Text class="text-xs">使用中</Text>
                    </Badge>
                  ) : null}
                </View>
                <Text class="text-xs text-muted-foreground">
                  不启用自定义预设，使用内置默认分层
                </Text>
              </View>
              <ActionButton
                testID="prompt-preset-use-default"
                label={!activePromptPresetId() ? "使用中" : "切回默认"}
                tone={!activePromptPresetId() ? "primary" : "outline"}
                disabled={!activePromptPresetId() || presetSaving()}
                onPress={() =>
                  void activateDefaultPreset("已切换到内置默认分层")
                }
              />
            </View>

            {promptPresetsLoading() && promptPresets().length === 0 ? (
              <Text class="px-1 py-2 text-xs text-muted-foreground">
                正在读取预设列表…
              </Text>
            ) : null}

            {!promptPresetsLoading() && promptPresets().length === 0 ? (
              <View class="rounded-xl border border-dashed border-border bg-background px-4 py-5">
                <Text class="text-center text-xs text-muted-foreground">
                  还没有自定义预设。可以导入 SillyTavern 预设 JSON，或点击「新建预设」从内置默认结构开始。
                </Text>
              </View>
            ) : null}

            <Each of={promptPresets()} key={(preset) => preset.id}>
              {(preset) => (
                <View
                  testID={`prompt-preset-row-${preset().name}`}
                  class={`gap-3 rounded-xl border px-3.5 py-3 ${
                    selectedPresetId() === preset().id
                      ? "border-primary bg-muted"
                      : "border-border bg-background"
                  }`}
                >
                  <View class="flex-row items-start gap-3">
                    <View
                      testID={`prompt-preset-select-${preset().name}`}
                      role="button"
                      accessibilityLabel={`编辑预设 ${preset().name}`}
                      accessibilityState={{
                        selected: selectedPresetId() === preset().id,
                      }}
                      onPress={() => selectPreset(preset())}
                      class="flex-1 gap-1 active:opacity-80"
                    >
                      <View class="flex-row flex-wrap items-center gap-2">
                        <Text class="text-sm font-medium text-card-foreground">
                          {preset().name}
                        </Text>
                        <Badge
                          tone={
                            activePromptPresetId() === preset().id
                              ? "primary"
                              : "outline"
                          }
                        >
                          <Text class="text-xs">
                            {activePromptPresetId() === preset().id
                              ? "使用中"
                              : "未启用"}
                          </Text>
                        </Badge>
                        {presetDisabledCount(preset()) > 0 ? (
                          <Badge tone="secondary">
                            <Text class="text-xs">
                              禁用 {presetDisabledCount(preset())} 层
                            </Text>
                          </Badge>
                        ) : null}
                        {selectedPresetId() === preset().id ? (
                          <Badge tone="secondary">
                            <Text class="text-xs">编辑中</Text>
                          </Badge>
                        ) : null}
                      </View>
                      <Text class="text-xs text-muted-foreground">
                        {presetLayerCount(preset())} 层
                        {preset().post_history_instructions
                          ? " · 含历史后指令"
                          : ""}
                      </Text>
                    </View>
                  </View>
                  <View class="flex-row flex-wrap items-center gap-1.5">
                    <ActionButton
                      testID={`prompt-preset-use-${preset().name}`}
                      label={
                        activePromptPresetId() === preset().id
                          ? "使用中"
                          : "启用"
                      }
                      tone={
                        activePromptPresetId() === preset().id
                          ? "primary"
                          : "outline"
                      }
                      disabled={
                        activePromptPresetId() === preset().id ||
                        presetSaving() ||
                        presetImporting()
                      }
                      onPress={() => void activatePreset(preset())}
                    />
                    <ActionButton
                      testID={`prompt-preset-edit-${preset().name}`}
                      label="编辑"
                      tone="outline"
                      disabled={presetSaving() || presetImporting()}
                      onPress={() => selectPreset(preset())}
                    />
                    <ActionButton
                      testID={`prompt-preset-duplicate-${preset().name}`}
                      label="复制"
                      tone="outline"
                      disabled={presetSaving() || presetImporting()}
                      onPress={() => void duplicatePreset(preset())}
                    />
                    <ActionButton
                      testID={`prompt-preset-delete-${preset().name}`}
                      label="删除"
                      tone="ghost"
                      disabled={presetSaving() || presetImporting()}
                      onPress={() => confirmDeletePresetId.set(preset().id)}
                    />
                  </View>
                  {confirmDeletePresetId() === preset().id ? (
                    <View class="gap-2 rounded-xl border border-destructive bg-card p-2.5">
                      <Text class="text-xs text-muted-foreground">
                        删除预设「{preset().name}」后无法恢复
                        {activePromptPresetId() === preset().id
                          ? "，当前将回退到内置默认分层"
                          : ""}
                        。
                      </Text>
                      <View class="flex-row flex-wrap justify-end gap-2">
                        <ActionButton
                          testID={`prompt-preset-confirm-delete-${preset().name}`}
                          label="确认删除"
                          tone="destructive"
                          disabled={presetSaving() || presetImporting()}
                          onPress={() => void deletePreset(preset())}
                        />
                        <ActionButton
                          testID={`prompt-preset-cancel-delete-${preset().name}`}
                          label="取消"
                          tone="outline"
                          onPress={() => confirmDeletePresetId.set("")}
                        />
                      </View>
                    </View>
                  ) : null}
                </View>
              )}
            </Each>
          </View>
        </View>
      </SectionCard>

      <CollapsibleCard
        title="编辑预设结构"
        description="类似 SillyTavern 的 Prompt Manager：调整各段提示词的顺序、启停、角色与模板。普通使用无需展开。"
        toggleTestID="toggle-prompt-layers"
        openSignal={layersOpen}
        advanced
      >
        <View class="gap-1 rounded-xl border border-border bg-background p-3.5">
          <Text class="text-xs font-medium text-card-foreground">
            你正在编辑：{presetName() || "自定义预设"}
          </Text>
          <Text class="text-xs text-muted-foreground">
            留空的内容层会使用角色卡或内置默认；名字可在这里修改。修改完成后点击底部「保存预设」。
          </Text>
        </View>
        <Field
          label="预设名称"
          testID="prompt-preset-name"
          value={presetName()}
          placeholder="自定义预设"
          onChange={(value) => presetName.set(value)}
        />
        <View class="flex-row flex-wrap items-center gap-2">
          <ActionButton
            testID="prompt-add-prefix-layer"
            label="新增固定层（每次请求相同）"
            tone="outline"
            onPress={() => addLayer("prefix")}
          />
          <ActionButton
            testID="prompt-add-tail-layer"
            label="新增尾部层（最后追加）"
            tone="outline"
            onPress={() => addLayer("tail")}
          />
        </View>
        <View class="gap-2">
          <View class="gap-0.5">
            <Text class="text-xs font-medium text-muted-foreground">
              发送顺序（从上到下）
            </Text>
            <Text class="text-xs text-muted-foreground">
              点一行右侧的「编辑」可修改模板与角色；「停用」会让该层不参与拼接。
            </Text>
          </View>
          <Each of={presetLayers()} key={(layer) => layer.id}>
            {(layer, index) => (
              <View
                testID={`prompt-layer-${index()}`}
                class="gap-3 rounded-xl border border-border bg-background p-3.5"
              >
                <View class="flex-row flex-wrap items-start justify-between gap-2">
                  <View class="flex-1 gap-1" style={{ minWidth: 180 }}>
                    <View class="flex-row flex-wrap items-center gap-2">
                      <Text class="text-sm font-medium text-card-foreground">
                        {index() + 1}. {layerLabel(layer())}
                      </Text>
                      <Text class="text-xs text-muted-foreground">
                        {layer().id}
                      </Text>
                      <Badge
                        tone={
                          layer().section === "tail" ? "secondary" : "outline"
                        }
                      >
                        <Text class="text-xs">
                          {sectionLabel(layer().section)}
                        </Text>
                      </Badge>
                      <Badge tone="outline">
                        <Text class="text-xs">{roleLabel(layer().role)}</Text>
                      </Badge>
                      <Badge tone={layer().enabled ? "primary" : "outline"}>
                        <Text class="text-xs">
                          {layer().enabled ? "启用" : "禁用"}
                        </Text>
                      </Badge>
                    </View>
                    <Text class="text-xs text-muted-foreground">
                      {layerHint(layer())}
                    </Text>
                  </View>
                  <View class="flex-row flex-wrap items-center gap-1.5">
                    <SwitchControl
                      testID={`prompt-layer-toggle-${index()}`}
                      checked={layer().enabled}
                      label={layer().enabled ? "启用" : "停用"}
                      onChange={(checked) =>
                        updateLayer(index(), { enabled: checked })
                      }
                    />
                    <ActionButton
                      testID={`prompt-layer-expand-${index()}`}
                      label={expandedIndex() === index() ? "收起" : "编辑"}
                      tone="outline"
                      onPress={() =>
                        expandedIndex.set(
                          expandedIndex() === index() ? -1 : index(),
                        )
                      }
                    />
                  </View>
                </View>
                {expandedIndex() === index() ? (
                  <View class="gap-3 border-t border-border pt-3">
                    <View class="flex-row flex-wrap items-center gap-1.5">
                      <ChoiceGroup
                        accessibilityLabel="提示词角色"
                        items={LAYER_ROLES.map((role) => ({
                          value: role,
                          label: roleLabel(role),
                          testID: `prompt-layer-role-${index()}-${role}`,
                        }))}
                        value={layer().role}
                        onChange={(value) =>
                          updateLayer(index(), { role: value as string })
                        }
                      />
                      {!Object.prototype.hasOwnProperty.call(
                        LAYER_LABELS,
                        layer().id,
                      ) ? (
                        <ActionButton
                          testID={`prompt-layer-section-${index()}`}
                          label={
                            layer().section === "tail"
                              ? "改为固定前缀"
                              : "改为尾部追加"
                          }
                          tone="outline"
                          onPress={() =>
                            updateLayer(index(), {
                              section:
                                layer().section === "tail" ? "prefix" : "tail",
                            })
                          }
                        />
                      ) : null}
                      <ActionButton
                        testID={`prompt-layer-up-${index()}`}
                        label="上移"
                        tone="outline"
                        disabled={index() === 0}
                        onPress={() => moveLayer(index(), -1)}
                      />
                      <ActionButton
                        testID={`prompt-layer-down-${index()}`}
                        label="下移"
                        tone="outline"
                        disabled={index() === presetLayers().length - 1}
                        onPress={() => moveLayer(index(), 1)}
                      />
                      <ActionButton
                        testID={`prompt-delete-layer-${index()}`}
                        label="删除"
                        tone="ghost"
                        onPress={() => removeLayer(index())}
                      />
                    </View>
                    <Field
                      label="自定义内容（留空使用角色卡或内置默认）"
                      testID={`prompt-layer-content-${index()}`}
                      value={layer().content ?? ""}
                      placeholder="例如：{{description}}"
                      multiline
                      minHeight={72}
                      onChange={(value) =>
                        updateLayer(index(), { content: value })
                      }
                    />
                  </View>
                ) : null}
              </View>
            )}
          </Each>
        </View>
        <Field
          label="历史后指令覆盖（尾部层）"
          testID="prompt-post-history"
          value={postHistory()}
          placeholder="留空使用角色卡的历史后指令"
          hint="最后追加的强制指令，用于越狱或强调输出要求"
          multiline
          minHeight={72}
          onChange={(value) => postHistory.set(value)}
        />
        <View class="flex-row flex-wrap items-center justify-between gap-2 border-t border-border pt-4">
          <View class="flex-row flex-wrap items-center gap-2">
            <ActionButton
              testID="reload-prompt-preset"
              label="恢复已保存"
              tone="outline"
              onPress={reloadPreset}
            />
            <ActionButton
              testID="reset-prompt-preset"
              label="填入默认结构"
              tone="outline"
              onPress={resetDefaultLayers}
            />
          </View>
          <View class="flex-row flex-wrap items-center gap-2">
            <ActionButton
              testID="save-prompt-preset"
              label={presetSaving() ? "保存中…" : "保存预设"}
              tone="primary"
              disabled={presetSaving()}
              onPress={() => void savePreset()}
            />
          </View>
        </View>
      </CollapsibleCard>

      <CollapsibleCard
        title="预览实际发送内容"
        description={`查看最终发给模型的消息列表与分段${
          selected() ? ` · ${selected()!.name}` : ""
        }${currentChat() ? ` · ${currentChat()!.file_name}` : ""}`}
        toggleTestID="toggle-prompt-preview"
      >
        <View class="flex-row flex-wrap items-center gap-2">
          <ActionButton
            testID="prompt-preview-button"
            label={
              previewLoading()
                ? "生成中…"
                : preview()
                  ? "刷新预览"
                  : "生成预览"
            }
            tone="primary"
            disabled={previewLoading()}
            onPress={() => void refreshPreview()}
          />
          {preview() ? (
            <ActionButton
              testID="copy-prompt-hash"
              label="复制 prefix hash"
              tone="outline"
              onPress={() => void copyPrefixHash()}
            />
          ) : null}
        </View>
        <NoticeBar
          testID="prompt-preview-error"
          message={previewError()}
          tone="error"
        />
        {preview() ? (
          <View testID="prompt-preview-panel" class="gap-3">
            <View
              testID="prompt-preview-summary"
              class="gap-2 rounded-xl border border-border bg-background p-4"
            >
              <View class="flex-row flex-wrap items-center gap-2">
                <Badge tone="primary">
                  <Text class="text-xs">
                    稳定前缀 {preview()!.prefix_len} / 总消息{" "}
                    {preview()!.messages.length}
                  </Text>
                </Badge>
                <Badge tone="secondary">
                  <Text class="text-xs">
                    预设 {preview()!.preset_name ?? "内置默认"}
                  </Text>
                </Badge>
              </View>
              <Text
                testID="prompt-prefix-hash"
                class="text-xs text-muted-foreground"
              >
                prefix hash: {preview()!.prefix_hash}
              </Text>
              <Text class="text-xs text-muted-foreground">
                世界书模式：{preview()!.world_info.mode} · 常驻{" "}
                {preview()!.world_info.static_entries.length} · 动态{" "}
                {preview()!.world_info.dynamic_entries.length} · 未激活{" "}
                {preview()!.world_info.inactive_entries.length}
                {preview()!.world_info_settings.budget_chars !== null
                  ? ` · 世界书预算 ${preview()!.world_info_settings.budget_chars} 字符`
                  : ""}
              </Text>
              {preview()!.world_info.static_entries.length > 0 ||
              preview()!.world_info.dynamic_entries.length > 0 ||
              preview()!.world_info.inactive_entries.length > 0 ? (
                <View
                  testID="prompt-preview-world"
                  class="flex-row flex-wrap gap-1.5 pt-1"
                >
                  <Each
                    of={preview()!.world_info.static_entries}
                    key={(entry) => `s-${entry.uid}`}
                  >
                    {(entry) => (
                      <Badge tone="primary">
                        <Text class="text-xs">
                          常驻：{entry().comment || entry().uid}
                        </Text>
                      </Badge>
                    )}
                  </Each>
                  <Each
                    of={preview()!.world_info.dynamic_entries}
                    key={(entry) => `d-${entry.uid}`}
                  >
                    {(entry) => (
                      <Badge tone="secondary">
                        <Text class="text-xs">
                          动态：{entry().comment || entry().uid}
                        </Text>
                      </Badge>
                    )}
                  </Each>
                  <Each
                    of={preview()!.world_info.inactive_entries}
                    key={(entry) => `i-${entry.uid}`}
                  >
                    {(entry) => (
                      <Badge tone="outline">
                        <Text class="text-xs">
                          未激活：{entry().comment || entry().uid}（
                          {entry().reason}）
                        </Text>
                      </Badge>
                    )}
                  </Each>
                </View>
              ) : null}
            </View>
            <Each of={preview()!.messages} key="index">
              {(message, index) => (
                <View
                  testID={`prompt-preview-message-${index()}`}
                  class="gap-2 rounded-xl border border-border bg-background p-4"
                >
                  <View class="flex-row flex-wrap items-center gap-2">
                    <View
                      class="h-2 w-2 rounded-full"
                      style={{ backgroundColor: roleColor(message().role) }}
                    />
                    <Text
                      class="text-xs font-semibold"
                      style={{ color: roleColor(message().role) }}
                    >
                      {roleLabel(message().role)}
                    </Text>
                    <Text class="text-xs text-muted-foreground">
                      #{index() + 1}
                    </Text>
                    <Badge
                      tone={
                        index() < preview()!.prefix_len ? "primary" : "outline"
                      }
                    >
                      <Text class="text-xs">
                        {index() < preview()!.prefix_len
                          ? "固定前缀"
                          : "对话历史 / 尾部"}
                      </Text>
                    </Badge>
                  </View>
                  <TextView
                    class="text-sm"
                    markdown={message().content}
                    selectable
                  />
                </View>
              )}
            </Each>
          </View>
        ) : (
          <View class="rounded-xl border border-dashed border-border bg-background px-4 py-6">
            <Text class="text-center text-xs text-muted-foreground">
              点击「生成预览」查看实际发给模型的消息；修改角色、世界书或预设后可刷新。
            </Text>
          </View>
        )}
      </CollapsibleCard>

      <CollapsibleCard
        title="高级：前缀缓存与诊断"
        description="用于排查提示词缓存命中：固定前缀按顺序装配，运行时变量不进入稳定前缀。"
        toggleTestID="toggle-prompt-cache"
        advanced
      >
        <View class={compact() ? "gap-2" : "flex-row gap-3"}>
          <Each of={CACHE_STAGES} key="index">
            {(stage) => (
              <View class="flex-1 gap-2 rounded-xl border border-border bg-background p-4">
                <View class="flex-row items-center gap-2">
                  <View class="h-6 w-6 items-center justify-center rounded-full bg-primary">
                    <Text
                      class="text-xs font-semibold"
                      style={{ color: token("primary-foreground") }}
                    >
                      {stage().step}
                    </Text>
                  </View>
                  <Text class="text-sm font-semibold text-card-foreground">
                    {stage().title}
                  </Text>
                </View>
                <Text class="text-xs text-muted-foreground">
                  {stage().detail}
                </Text>
              </View>
            )}
          </Each>
        </View>
      </CollapsibleCard>
    </PageScaffold>
  );
}
