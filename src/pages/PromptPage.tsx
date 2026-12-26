import { Clipboard, effect, signal, Text, token, View } from "nsh";
import { MenuItem, TextView } from "nsh/base";
import {
  activePromptPresetId,
  config,
  deletePromptPreset,
  loadPromptPresets,
  importPromptPreset,
  loadPromptPreviewDetail,
  messageOf,
  promptDefaults,
  promptPresets,
  promptPresetsError,
  promptPresetsLoading,
  saveOptions,
  savePromptPreset,
  setActivePromptPreset,
} from "../store";
import { pickFile, pickRemoteFile, type PickedLocalFile } from "../filePicker";
import type {
  PromptLayer,
  PromptPreset,
  PromptPresetRecord,
  PromptPreviewDetail,
  RegexScript,
} from "../types";
import {
  ActionButton,
  Badge,
  bindIOSHeaderAction,
  ChoiceGroup,
  CollapsibleCard,
  compact,
  Field,
  MENU_ITEM_CLASS,
  MoreMenu,
  nativeIOSHeader,
  PageScaffold,
  SectionCard,
  SwitchControl,
} from "../components/ui";
import { bindLibraryHeaderActions, type HeaderAction } from "../headerActions";
import { toastSignal } from "../toast";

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
  const presetRegexScripts = signal<RegexScript[]>(
    (initial.prompt_preset?.regex_scripts ?? []).map((script) => ({ ...script })),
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

  const cfg = initial;
  const modulesOpen = signal(false);
  const authorNoteEnabled = signal(cfg.author_note?.enabled === true);
  const authorNoteContent = signal(cfg.author_note?.content ?? "");
  const authorNoteRole = signal(cfg.author_note?.role ?? "system");
  const authorNoteDepth = signal(String(cfg.author_note?.depth ?? 4));
  const contextTemplateEnabled = signal(cfg.context_template?.enabled === true);
  const contextTemplateMaxMessages = signal(
    cfg.context_template?.max_messages === null ||
      cfg.context_template?.max_messages === undefined
      ? ""
      : String(cfg.context_template.max_messages),
  );
  const contextTemplateWindow = signal(
    cfg.context_template?.context_window === null ||
      cfg.context_template?.context_window === undefined
      ? ""
      : String(cfg.context_template.context_window),
  );
  const instructEnabled = signal(cfg.instruct_mode?.enabled === true);
  const instructSystemSequence = signal(
    cfg.instruct_mode?.system_sequence ?? "### {{name}}:\n{{content}}\n",
  );
  const instructUserSequence = signal(
    cfg.instruct_mode?.user_sequence ?? "### {{name}}:\n{{content}}\n",
  );
  const instructAssistantSequence = signal(
    cfg.instruct_mode?.assistant_sequence ?? "### {{name}}:\n{{content}}\n",
  );
  const instructSystemSuffix = signal(cfg.instruct_mode?.system_suffix ?? "");
  const instructUserSuffix = signal(cfg.instruct_mode?.user_suffix ?? "");
  const instructAssistantSuffix = signal(
    cfg.instruct_mode?.assistant_suffix ?? "",
  );
  const instructSystemName = signal(cfg.instruct_mode?.system_name ?? "System");
  const instructUserName = signal(cfg.instruct_mode?.user_name ?? "User");
  const instructAssistantName = signal(
    cfg.instruct_mode?.assistant_name ?? "Assistant",
  );
  const instructStopSequence = signal(cfg.instruct_mode?.stop_sequence ?? "");
  const utilityContinue = signal(cfg.utility_prompts?.continue_prompt ?? "");
  const utilityImpersonate = signal(cfg.utility_prompts?.impersonate_prompt ?? "");
  const utilityNudge = signal(cfg.utility_prompts?.nudge_prompt ?? "");
  const utilitySummarize = signal(cfg.utility_prompts?.summarize_prompt ?? "");
  const stopStringsText = signal((cfg.stop_strings ?? []).join("\n"));
  const summaryEnabled = signal(cfg.summary?.enabled !== false);
  const summaryDepth = signal(String(cfg.summary?.depth ?? 4));
  const modulesSaving = signal(false);

  function optionalInt(raw: string): number | null {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    const value = Number(trimmed);
    return Number.isFinite(value) && value >= 0
      ? Math.trunc(value)
      : null;
  }

  function depthInt(raw: string, fallback: number): number {
    const value = optionalInt(raw);
    return value === null ? fallback : Math.min(value, 1000);
  }

  function modulesSnapshot(): string {
    return JSON.stringify({
      author_note: {
        enabled: authorNoteEnabled(),
        content: authorNoteContent(),
        role: authorNoteRole(),
        depth: depthInt(authorNoteDepth(), 4),
      },
      context_template: {
        enabled: contextTemplateEnabled(),
        max_messages: optionalInt(contextTemplateMaxMessages()),
        context_window: optionalInt(contextTemplateWindow()),
      },
      instruct_mode: {
        enabled: instructEnabled(),
        system_sequence: instructSystemSequence(),
        user_sequence: instructUserSequence(),
        assistant_sequence: instructAssistantSequence(),
        system_suffix: instructSystemSuffix(),
        user_suffix: instructUserSuffix(),
        assistant_suffix: instructAssistantSuffix(),
        system_name: instructSystemName(),
        user_name: instructUserName(),
        assistant_name: instructAssistantName(),
        stop_sequence: instructStopSequence(),
      },
      utility_prompts: {
        continue_prompt: utilityContinue(),
        impersonate_prompt: utilityImpersonate(),
        nudge_prompt: utilityNudge(),
        summarize_prompt: utilitySummarize(),
      },
      stop_strings: stopStringsText()
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line.length > 0),
      summary: {
        enabled: summaryEnabled(),
        depth: depthInt(summaryDepth(), 4),
      },
    });
  }

  const savedModulesSnapshot = signal(modulesSnapshot());
  let modulesSaveTimer: ReturnType<typeof setTimeout> | undefined;

  async function saveModules(force = false): Promise<void> {
    const snapshot = modulesSnapshot();
    if (!force && snapshot === savedModulesSnapshot()) return;
    if (modulesSaving()) {
      if (modulesSaveTimer) clearTimeout(modulesSaveTimer);
      modulesSaveTimer = setTimeout(() => {
        modulesSaveTimer = undefined;
        void saveModules();
      }, 200);
      return;
    }
    modulesSaving.set(true);
    error.set("");
    try {
      const data = JSON.parse(snapshot) as {
        author_note: Record<string, unknown>;
        context_template: Record<string, unknown>;
        instruct_mode: Record<string, unknown>;
        utility_prompts: Record<string, unknown>;
        stop_strings: string[];
        summary: Record<string, unknown>;
      };
      await saveOptions(data);
      savedModulesSnapshot.set(snapshot);
      pageNotice.set("提示词模块设置已保存");
    } catch (caught) {
      error.set(`保存模块设置失败：${messageOf(caught)}`);
    } finally {
      modulesSaving.set(false);
    }
  }

  function queueModulesSave() {
    if (modulesSaveTimer) clearTimeout(modulesSaveTimer);
    modulesSaveTimer = setTimeout(() => {
      modulesSaveTimer = undefined;
      void saveModules();
    }, 600);
  }

  effect(() => {
    const snapshot = modulesSnapshot();
    if (snapshot === savedModulesSnapshot()) return;
    queueModulesSave();
    return () => {
      if (modulesSaveTimer) {
        clearTimeout(modulesSaveTimer);
        modulesSaveTimer = undefined;
      }
      void saveModules();
    };
  });

  void loadPromptPresets();

  toastSignal(() => error(), () => error.set(""), { tone: "error", testID: "prompt-error" });

  toastSignal(() => pageNotice(), () => pageNotice.set(""), { testID: "prompt-notice" });

  toastSignal(() => previewError(), () => previewError.set(""), { tone: "error", testID: "prompt-preview-error" });

  toastSignal(() => promptPresetsError(), () => promptPresetsError.set(""), { tone: "error", testID: "prompt-preset-library-error" });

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
    presetRegexScripts.set(
      (preset?.regex_scripts ?? []).map((script) => ({ ...script })),
    );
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
    presetRegexScripts.set([]);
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
        regex_scripts: (preset.regex_scripts ?? []).map((script) => ({
          ...script,
        })),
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
        regex_scripts: presetRegexScripts().map((script) => ({ ...script })),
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
    presetRegexScripts.set([]);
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

  effect(() => {
    if (!nativeIOSHeader() || !layersOpen()) return;
    return bindIOSHeaderAction({
      key: "save-prompt-preset",
      label: presetSaving() ? "保存中…" : "保存预设",
      disabled: presetSaving(),
      onPress: () => void savePreset(),
    });
  });

  effect(() => {
    if (!props.embedded || !compact()) return;
    const actions: HeaderAction[] = [
      {
        key: "prompt-new-preset",
        testID: "prompt-new-preset",
        label: "新建预设",
        icon: "add",
        disabled: presetSaving() || presetImporting(),
        onPress: beginNewPreset,
      },
      {
        key: "prompt-more",
        testID: "prompt-more",
        label: "更多预设操作",
        icon: "more",
        disabled: presetImporting() || presetSaving(),
        menu: [
          {
            id: "jailbreak",
            label: "内置破限",
            testID: "builtin-jailbreak-preset",
            icon: "builtin",
          },
          {
            id: "import",
            label: "导入预设文件",
            testID: "import-prompt-preset",
            icon: "import",
          },
          {
            id: "url",
            label: "从链接导入",
            testID: "import-prompt-preset-url",
            icon: "link",
          },
        ],
        onSelect: (id) => {
          if (id === "jailbreak") void loadBuiltinJailbreak();
          if (id === "import") void importPreset();
          if (id === "url") void importPresetFromUrl();
        },
      },
    ];
    return bindLibraryHeaderActions(actions);
  });

  return (
    <PageScaffold
      title="提示词预设"
      testID="prompt-panel"
      maxWidth={920}
      hideHeader={props.embedded}
    >

      <SectionCard
        title="预设库"
        action={
          props.embedded && compact() ? undefined : (
            <View class="flex-row flex-wrap items-center gap-2">
              <ActionButton
                testID="prompt-new-preset"
                label="新建预设"
                tone="primary"
                disabled={presetSaving() || presetImporting()}
                onPress={beginNewPreset}
              />
              <MoreMenu
                testID="prompt-more"
                accessibilityLabel="更多预设操作"
                disabled={presetImporting() || presetSaving()}
                items={[
                  { id: "jailbreak", label: "内置破限", testID: "builtin-jailbreak-preset" },
                  { id: "import", label: "导入预设文件", testID: "import-prompt-preset" },
                  { id: "url", label: "从链接导入", testID: "import-prompt-preset-url" },
                ]}
                onSelect={(id) => {
                  if (id === "jailbreak") void loadBuiltinJailbreak();
                  if (id === "import") void importPreset();
                  if (id === "url") void importPresetFromUrl();
                }}
              />
            </View>
          )
        }
      >
        <View testID="prompt-preset-panel" class="gap-2.5">
          <Text
            testID="prompt-preset-summary"
            class="px-1 text-xs text-muted-foreground"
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

          <View
            testID="prompt-preset-default-row"
            class={`flex-row items-center gap-3 rounded-xl border px-3 py-2.5 ${
              !activePromptPresetId()
                ? "border-primary bg-muted"
                : "border-border bg-background"
            }`}
          >
            <Text class="flex-1 text-sm font-medium text-card-foreground">
              内置默认
            </Text>
            {activePromptPresetId() ? (
              <ActionButton
                testID="prompt-preset-use-default"
                label="切回默认"
                tone="outline"
                disabled={presetSaving()}
                onPress={() =>
                  void activateDefaultPreset("已切换到内置默认分层")
                }
              />
            ) : null}
          </View>

          {promptPresetsLoading() && promptPresets().length === 0 ? (
            <Text class="px-1 py-2 text-xs text-muted-foreground">
              正在读取预设列表…
            </Text>
          ) : null}

          {!promptPresetsLoading() && promptPresets().length === 0 ? (
            <View class="rounded-xl border border-dashed border-border bg-background px-4 py-5">
              <Text class="text-center text-xs text-muted-foreground">
                还没有自定义预设，可从右上角导入或新建。
              </Text>
            </View>
          ) : null}

          <Each of={promptPresets()} key={(preset) => preset.id}>
            {(preset) => (
              <View
                testID={`prompt-preset-row-${preset().name}`}
                class={`gap-2.5 rounded-xl border px-3 py-2.5 ${
                  selectedPresetId() === preset().id
                    ? "border-primary bg-muted"
                    : "border-border bg-background"
                }`}
              >
                <View class="flex-row items-center gap-2">
                  <View
                    testID={`prompt-preset-select-${preset().name}`}
                    role="button"
                    accessibilityLabel={`编辑预设 ${preset().name}`}
                    accessibilityState={{
                      selected: selectedPresetId() === preset().id,
                    }}
                    onPress={() => selectPreset(preset())}
                    class="flex-1 gap-0.5 active:opacity-80"
                  >
                    <Text class="text-sm font-medium text-card-foreground">
                      {preset().name}
                    </Text>
                    <Text class="text-xs text-muted-foreground">
                      {presetLayerCount(preset())} 层
                      {presetDisabledCount(preset()) > 0
                        ? ` · 禁用 ${presetDisabledCount(preset())} 层`
                        : ""}
                      {preset().post_history_instructions
                        ? " · 含历史后指令"
                        : ""}
                    </Text>
                  </View>
                  {activePromptPresetId() !== preset().id ? (
                    <ActionButton
                      testID={`prompt-preset-use-${preset().name}`}
                      label="启用"
                      tone="outline"
                      disabled={presetSaving() || presetImporting()}
                      onPress={() => void activatePreset(preset())}
                    />
                  ) : null}
                  <MoreMenu
                    testID={`prompt-preset-more-${preset().name}`}
                    accessibilityLabel={`更多预设操作 ${preset().name}`}
                    disabled={presetSaving() || presetImporting()}
                    items={[
                      { id: "duplicate", label: "复制", testID: `prompt-preset-duplicate-${preset().name}` },
                      { id: "delete", label: "删除", testID: `prompt-preset-delete-${preset().name}`, destructive: true },
                    ]}
                    onSelect={(id) => {
                      if (id === "duplicate") void duplicatePreset(preset());
                      if (id === "delete") confirmDeletePresetId.set(preset().id);
                    }}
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
      </SectionCard>

      <CollapsibleCard
        title="编辑预设"
        toggleTestID="toggle-prompt-layers"
        openSignal={layersOpen}
      >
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
            label="新增固定层"
            tone="outline"
            onPress={() => addLayer("prefix")}
          />
          <ActionButton
            testID="prompt-add-tail-layer"
            label="新增尾部层"
            tone="outline"
            onPress={() => addLayer("tail")}
          />
        </View>
        <View class="gap-2">
          <Text class="text-xs font-medium text-muted-foreground">
            发送顺序
          </Text>
          <Each of={presetLayers()} key={(layer) => layer.id}>
            {(layer, index) => (
              <View
                testID={`prompt-layer-${index()}`}
                class="gap-2.5 rounded-xl border border-border bg-background px-3 py-2.5"
              >
                <View class="flex-row items-center justify-between gap-2">
                  <View class="flex-1 gap-0.5" style={{ minWidth: 160 }}>
                    <Text class="text-sm font-medium text-card-foreground">
                      {index() + 1}. {layerLabel(layer())}
                    </Text>
                    <Text class="text-xs text-muted-foreground">
                      {sectionLabel(layer().section)} · {roleLabel(layer().role)}
                      {layer().enabled ? "" : " · 已停用"}
                    </Text>
                  </View>
                  <View class="flex-row items-center gap-2">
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
                      label="自定义内容"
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
          label="历史后指令"
          testID="prompt-post-history"
          value={postHistory()}
          placeholder="留空使用角色卡设置"
          multiline
          minHeight={72}
          onChange={(value) => postHistory.set(value)}
        />
        <View class="flex-row flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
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
            {nativeIOSHeader() ? null : (
              <ActionButton
                testID="save-prompt-preset"
                label={presetSaving() ? "保存中…" : "保存预设"}
                tone="primary"
                disabled={presetSaving()}
                onPress={() => void savePreset()}
              />
            )}
          </View>
        </View>
      </CollapsibleCard>

      <CollapsibleCard
        title="预览"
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
        {preview() ? (
          <View testID="prompt-preview-panel" class="gap-3">
            <View
              testID="prompt-preview-summary"
              class="gap-2 rounded-xl border border-border bg-background p-3.5"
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
                世界书：常驻{" "}
                {preview()!.world_info.static_entries.length} · 动态{" "}
                {preview()!.world_info.dynamic_entries.length} · 未激活{" "}
                {preview()!.world_info.inactive_entries.length}
                {preview()!.world_info_settings.budget_chars !== null
                  ? ` · 预算 ${preview()!.world_info_settings.budget_chars} 字符`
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
                  class="gap-2 rounded-xl border border-border bg-background p-3.5"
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
        ) : null}
      </CollapsibleCard>

      <CollapsibleCard
        title="核心提示词模块"
        toggleTestID="toggle-prompt-modules"
        openSignal={modulesOpen}
      >
        <View testID="prompt-modules-panel" class="gap-4">
          <View class="gap-2 rounded-xl border border-border bg-background p-3">
            <SwitchControl
              testID="prompt-author-note-enabled"
              checked={authorNoteEnabled()}
              label="Author's Note"
              onChange={(checked) => authorNoteEnabled.set(checked)}
            />
            <Field
              label="Author's Note 内容"
              testID="prompt-author-note-content"
              value={authorNoteContent()}
              placeholder="随对话深度注入的作者注记，支持 {{char}} / {{user}}"
              multiline
              minHeight={72}
              onChange={(value) => authorNoteContent.set(value)}
            />
            <View class="flex-row flex-wrap items-center gap-2">
              <ChoiceGroup
                accessibilityLabel="Author's Note 角色"
                items={LAYER_ROLES.map((role) => ({
                  value: role,
                  label: `角色 ${roleLabel(role)}`,
                  testID: `prompt-author-note-role-${role}`,
                }))}
                value={authorNoteRole()}
                onChange={(value) => authorNoteRole.set(value as string)}
              />
              <View style={{ width: 110 }}>
                <Field
                  label="注入深度 depth"
                  testID="prompt-author-note-depth"
                  value={authorNoteDepth()}
                  onChange={(value) => authorNoteDepth.set(value)}
                />
              </View>
            </View>
          </View>

          <View class="gap-2 rounded-xl border border-border bg-background p-3">
            <SwitchControl
              testID="prompt-context-template-enabled"
              checked={contextTemplateEnabled()}
              label="上下文模板 Context Template"
              onChange={(checked) => contextTemplateEnabled.set(checked)}
            />
            <View class={compact() ? "gap-3" : "flex-row gap-3"}>
              <View class="flex-1">
                <Field
                  label="最大历史消息数（留空不限）"
                  testID="prompt-context-template-max-messages"
                  value={contextTemplateMaxMessages()}
                  placeholder="例如 20"
                  onChange={(value) => contextTemplateMaxMessages.set(value)}
                />
              </View>
              <View class="flex-1">
                <Field
                  label="上下文窗口覆盖（留空用全局）"
                  testID="prompt-context-template-window"
                  value={contextTemplateWindow()}
                  placeholder="例如 8192"
                  onChange={(value) => contextTemplateWindow.set(value)}
                />
              </View>
            </View>
          </View>

          <View class="gap-2 rounded-xl border border-border bg-background p-3">
            <SwitchControl
              testID="prompt-instruct-enabled"
              checked={instructEnabled()}
              label="Instruct Mode"
              onChange={(checked) => instructEnabled.set(checked)}
            />
            <Text class="text-xs text-muted-foreground">
              序列支持 {"{{name}}"} 与 {"{{content}}"}；用于支持的模型与预览。
            </Text>
            <View class={compact() ? "gap-3" : "flex-row gap-3"}>
              <View class="flex-1">
                <Field
                  label="系统序列"
                  testID="prompt-instruct-system-sequence"
                  value={instructSystemSequence()}
                  multiline
                  onChange={(value) => instructSystemSequence.set(value)}
                />
              </View>
              <View class="flex-1">
                <Field
                  label="用户序列"
                  testID="prompt-instruct-user-sequence"
                  value={instructUserSequence()}
                  multiline
                  onChange={(value) => instructUserSequence.set(value)}
                />
              </View>
              <View class="flex-1">
                <Field
                  label="助手序列"
                  testID="prompt-instruct-assistant-sequence"
                  value={instructAssistantSequence()}
                  multiline
                  onChange={(value) => instructAssistantSequence.set(value)}
                />
              </View>
            </View>
            <View class={compact() ? "gap-3" : "flex-row gap-3"}>
              <View class="flex-1">
                <Field
                  label="系统名称"
                  testID="prompt-instruct-system-name"
                  value={instructSystemName()}
                  onChange={(value) => instructSystemName.set(value)}
                />
              </View>
              <View class="flex-1">
                <Field
                  label="用户名称"
                  testID="prompt-instruct-user-name"
                  value={instructUserName()}
                  onChange={(value) => instructUserName.set(value)}
                />
              </View>
              <View class="flex-1">
                <Field
                  label="助手名称"
                  testID="prompt-instruct-assistant-name"
                  value={instructAssistantName()}
                  onChange={(value) => instructAssistantName.set(value)}
                />
              </View>
            </View>
            <View class={compact() ? "gap-3" : "flex-row gap-3"}>
              <View class="flex-1">
                <Field
                  label="系统后缀"
                  testID="prompt-instruct-system-suffix"
                  value={instructSystemSuffix()}
                  onChange={(value) => instructSystemSuffix.set(value)}
                />
              </View>
              <View class="flex-1">
                <Field
                  label="用户后缀"
                  testID="prompt-instruct-user-suffix"
                  value={instructUserSuffix()}
                  onChange={(value) => instructUserSuffix.set(value)}
                />
              </View>
              <View class="flex-1">
                <Field
                  label="助手后缀"
                  testID="prompt-instruct-assistant-suffix"
                  value={instructAssistantSuffix()}
                  onChange={(value) => instructAssistantSuffix.set(value)}
                />
              </View>
            </View>
            <Field
              label="Instruct 停止序列"
              testID="prompt-instruct-stop"
              value={instructStopSequence()}
              placeholder="例如 </s>"
              onChange={(value) => instructStopSequence.set(value)}
            />
          </View>

          <View class="gap-2 rounded-xl border border-border bg-background p-3">
            <Text class="text-xs font-medium text-muted-foreground">
              Utility Prompts
            </Text>
            <Field
              label="续写指令"
              testID="prompt-utility-continue"
              value={utilityContinue()}
              multiline
              onChange={(value) => utilityContinue.set(value)}
            />
            <Field
              label="代写指令"
              testID="prompt-utility-impersonate"
              value={utilityImpersonate()}
              multiline
              onChange={(value) => utilityImpersonate.set(value)}
            />
            <Field
              label="旁白推进指令"
              testID="prompt-utility-nudge"
              value={utilityNudge()}
              multiline
              onChange={(value) => utilityNudge.set(value)}
            />
            <Field
              label="聊天摘要指令"
              testID="prompt-utility-summarize"
              value={utilitySummarize()}
              multiline
              onChange={(value) => utilitySummarize.set(value)}
            />
          </View>

          <View class="gap-2 rounded-xl border border-border bg-background p-3">
            <Field
              label="自定义停止词（每行一个）"
              testID="prompt-stop-strings"
              value={stopStringsText()}
              placeholder="遇到停止词时结束生成并从输出中移除"
              multiline
              minHeight={72}
              onChange={(value) => stopStringsText.set(value)}
            />
            <SwitchControl
              testID="prompt-summary-enabled"
              checked={summaryEnabled()}
              label="聊天摘要注入"
              onChange={(checked) => summaryEnabled.set(checked)}
            />
            <View style={{ width: 140 }}>
              <Field
                label="摘要注入深度 depth"
                testID="prompt-summary-depth"
                value={summaryDepth()}
                onChange={(value) => summaryDepth.set(value)}
              />
            </View>
          </View>

          <View class="flex-row flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
            <Text class="text-xs text-muted-foreground">
              修改后自动保存到全局配置
            </Text>
            <ActionButton
              testID="save-prompt-modules"
              label={modulesSaving() ? "保存中…" : "保存模块设置"}
              tone="primary"
              disabled={modulesSaving()}
              onPress={() => void saveModules(true)}
            />
          </View>
        </View>
      </CollapsibleCard>
    </PageScaffold>
  );
}
