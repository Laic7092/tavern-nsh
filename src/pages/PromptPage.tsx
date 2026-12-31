import { effect, List, signal, Text, token, View } from "nsh";
import { Button, TextView } from "nsh/base";
import { Tavern } from "tavern-nsh-native";
import { activePromptPresetId, config, deletePromptPreset, loadPromptPresets, importPromptPreset, loadPromptPreviewDetail, messageOf, promptPresets, promptPresetsError, promptPresetsLoading, saveOptions, savePromptPreset, setActivePromptPreset } from "../store";
import { pickImport } from "../filePicker";
import { fileFilter, fileStem } from "../fileFormats";
import type { PromptLayer, PromptPreset, PromptPresetRecord, PromptPreviewDetail, RegexScript } from "../types";
import { ActionButton, Badge, ChoiceGroup, CollapsibleCard, confirmDelete, Field, FormActions, IconTile, ItemContextMenu, MoreMenu, PageScaffold, SectionCard, SectionHeader, SettingsGroup, SwitchControl, SwitchRow, FormRow } from "../components/ui";
import { surface, type, continuous } from "../styles";
import { LibrarySectionFrame } from "../components/LibrarySectionFrame";

import { type HeaderAction } from "../headerActions";
import { isCompact } from "../adaptation";
import { toastSignal } from "../toast";

const LAYER_LABELS: Record<string, string> = {
  system_prompt: "系统提示词",
  persona: "用户人设",
  description: "角色简介",
  personality: "角色性格",
  scenario: "场景",
  mes_example: "对话示例",
  world_info: "世界书（角色前）",
  world_info_after: "世界书（角色后）",
  dynamic_world_info: "动态世界书（兼容尾部）",
  post_history: "历史后指令",
};

const LAYER_ROLES = ["system", "user", "assistant"];

const ROLE_LABELS: Record<string, string> = {
  system: "系统",
  user: "用户",
  assistant: "助手",
};

function defaultLayers(): PromptLayer[] {
  return JSON.parse(Tavern.promptLayersFromPreset("null")) as PromptLayer[];
}

function layersFromPreset(preset: PromptPreset | null): PromptLayer[] {
  return JSON.parse(
    Tavern.promptLayersFromPreset(JSON.stringify(preset)),
  ) as PromptLayer[];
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
  const layersOpen = signal(false);
  const expandedIndex = signal(-1);

  const cfg = initial;
  const modulesOpen = signal(false);
  const authorNoteEnabled = signal(cfg.author_note.enabled);
  const authorNoteContent = signal(cfg.author_note.content);
  const authorNoteRole = signal(cfg.author_note.role);
  const authorNoteDepth = signal(String(cfg.author_note.depth));
  const contextTemplateEnabled = signal(cfg.context_template.enabled);
  const contextTemplateMaxMessages = signal(
    cfg.context_template.max_messages === null ||
      cfg.context_template.max_messages === undefined
      ? ""
      : String(cfg.context_template.max_messages),
  );
  const contextTemplateWindow = signal(
    cfg.context_template.context_window === null ||
      cfg.context_template.context_window === undefined
      ? ""
      : String(cfg.context_template.context_window),
  );
  const instructEnabled = signal(cfg.instruct_mode.enabled);
  const instructSystemSequence = signal(cfg.instruct_mode.system_sequence);
  const instructUserSequence = signal(cfg.instruct_mode.user_sequence);
  const instructAssistantSequence = signal(
    cfg.instruct_mode.assistant_sequence,
  );
  const instructSystemSuffix = signal(cfg.instruct_mode.system_suffix);
  const instructUserSuffix = signal(cfg.instruct_mode.user_suffix);
  const instructAssistantSuffix = signal(cfg.instruct_mode.assistant_suffix);
  const instructSystemName = signal(cfg.instruct_mode.system_name);
  const instructUserName = signal(cfg.instruct_mode.user_name);
  const instructAssistantName = signal(cfg.instruct_mode.assistant_name);
  const instructStopSequence = signal(cfg.instruct_mode.stop_sequence);
  const utilityContinue = signal(cfg.utility_prompts.continue_prompt);
  const utilityImpersonate = signal(cfg.utility_prompts.impersonate_prompt);
  const utilityNudge = signal(cfg.utility_prompts.nudge_prompt);
  const utilitySummarize = signal(cfg.utility_prompts.summarize_prompt);
  const stopStringsText = signal(cfg.stop_strings.join("\n"));
  const summaryEnabled = signal(cfg.summary.enabled);
  const summaryDepth = signal(String(cfg.summary.depth));
  const modulesSaving = signal(false);

  function modulesSnapshot(): string {
    return Tavern.normalizePromptModulesDraft(
      JSON.stringify({
        author_note: {
          enabled: authorNoteEnabled(),
          content: authorNoteContent(),
          role: authorNoteRole(),
          depth: authorNoteDepth(),
        },
        context_template: {
          enabled: contextTemplateEnabled(),
          max_messages: contextTemplateMaxMessages(),
          context_window: contextTemplateWindow(),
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
        stop_strings: stopStringsText(),
        summary: {
          enabled: summaryEnabled(),
          depth: summaryDepth(),
        },
      }),
    );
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

  function presetLayerCount(preset: PromptPresetRecord): number {
    return preset.layers?.length ?? 0;
  }

  function beginNewPreset() {
    if (presetSaving() || presetImporting()) return;
    selectedPresetId.set("");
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
      }
    } catch (caught) {
      error.set(`启用预设失败：${messageOf(caught)}`);
    } finally {
      presetSaving.set(false);
    }
  }

  async function activateDefaultPreset() {
    if (presetSaving() || presetImporting()) return;
    presetSaving.set(true);
    error.set("");
    pageNotice.set("");
    try {
      await savePromptPreset(null);
      selectedPresetId.set("");
        applyPreset(null);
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
        layers: preset.layers
          ? preset.layers.map((layer) => ({ ...layer }))
          : null,
        disabled_layers: [...(preset.disabled_layers ?? [])],
        post_history_instructions: preset.post_history_instructions ?? null,
        regex_scripts: (preset.regex_scripts ?? []).map((script) => ({
          ...script,
        })),
      };
      const saved = await savePromptPreset(copy);
      if (saved) {
        applyPresetRecord(saved);
      }
    } catch (caught) {
      error.set(`复制预设失败：${messageOf(caught)}`);
    } finally {
      presetSaving.set(false);
    }
  }

  async function deletePreset(preset: PromptPresetRecord) {
    if (presetSaving() || presetImporting()) return;
    const ok = await confirmDelete({
      title: "删除预设",
      description: `删除预设「${preset.name}」后无法恢复${
        activePromptPresetId() === preset.id ? "，当前将回退到内置默认分层" : ""
      }。`,
    });
    if (!ok) return;
    presetSaving.set(true);
    error.set("");
    pageNotice.set("");
    try {
      const library = await deletePromptPreset(preset.id);
        const active =
        library.presets.find((item) => item.id === library.active_id) ?? null;
      if (selectedPresetId() === preset.id) {
        applyPresetRecord(active);
      }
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
      }
    } catch (caught) {
      error.set(`保存预设失败：${messageOf(caught)}`);
    } finally {
      presetSaving.set(false);
    }
  }

  async function importPreset() {
    if (presetSaving() || presetImporting()) return;
    presetImporting.set(true);
    error.set("");
    pageNotice.set("");
    try {
      const picked = await pickImport({
        title: "导入提示词预设",
        filters: [fileFilter("prompt_preset")],
      });
      if (!picked) return;
      const text = new TextDecoder().decode(picked.bytes);
      const preset = await importPromptPreset(text, fileStem(picked.name));
      const saved = await savePromptPreset(preset);
      if (saved) {
        applyPresetRecord(saved);
      }
    } catch (caught) {
      error.set(`导入预设失败：${messageOf(caught)}`);
    } finally {
      presetImporting.set(false);
    }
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
    error.set("");
  }

  function resetDefaultLayers() {
    selectedPresetId.set("");
    expandedIndex.set(-1);
    presetName.set("默认预设");
    presetLayers.set(defaultLayers());
    postHistory.set("");
    presetRegexScripts.set([]);
    error.set("");
    pageNotice.set("已填入默认分层，保存预设后生效");
  }

  const roleColor = (role: string): string => {
    if (role === "system") return token("destructive");
    if (role === "user") return token("primary");
    return token("muted-foreground");
  };

  function promptListActions(): HeaderAction[] {
    return [
      {
        key: "prompt-new-preset",
        testID: "prompt-new-preset",
        label: "新建预设",
        icon: "add",
        disabled: presetSaving() || presetImporting(),
        onPress: beginNewPreset,
      },
      {
        key: "import-prompt-preset",
        testID: "import-prompt-preset",
        label: "导入预设",
        icon: "import",
        disabled: presetImporting() || presetSaving(),
        onPress: () => void importPreset(),
      },
    ];
  }

  function promptSaveAction(): HeaderAction {
    return {
      key: "save-prompt-preset",
      testID: "save-prompt-preset",
      label: presetSaving() ? "保存中…" : "保存预设",
      icon: "save",
      disabled: presetSaving(),
      onPress: () => void savePreset(),
    };
  }

  const content = (
    <PageScaffold testID="prompt-panel" maxWidth={920}>

      <View class="gap-(--space-2)">
        <SectionHeader
          title="预设库"
          action={
            props.embedded ? undefined : (
              <View class="flex-row flex-wrap items-center gap-2">
                <ActionButton
                  testID="prompt-new-preset"
                  label="新建预设"
                  icon="add"
                  tone="primary"
                  disabled={presetSaving() || presetImporting()}
                  onPress={beginNewPreset}
                />
                <ActionButton
                  testID="import-prompt-preset"
                  label="导入预设"
                  icon="import"
                  tone="outline"
                  disabled={presetImporting() || presetSaving()}
                  onPress={() => void importPreset()}
                />
              </View>
            )
          }
        />
        <SettingsGroup testID="prompt-preset-panel">
          <Text
            testID="prompt-preset-summary"
            class={`px-4 pt-3 ${type.footnote} text-secondary-label`}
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
            class={`min-h-12 flex-row items-center gap-3 px-4 py-(--space-2) active:opacity-75 ${
              !isCompact() && !activePromptPresetId() ? "bg-selection" : ""
            }`}
          >
            <Text class="flex-1 text-subhead font-medium text-card-foreground">
              内置默认
            </Text>
            {activePromptPresetId() ? (
              <ActionButton
                testID="prompt-preset-use-default"
                label="切回默认"
                tone="outline"
                disabled={presetSaving()}
                onPress={() =>
                  void activateDefaultPreset()
                }
              />
            ) : null}
          </View>
          <View class={surface.insetSeparator} />

          {promptPresetsLoading() && promptPresets().length === 0 ? (
            <Text class="px-4 py-2 text-footnote text-secondary-label">
              正在读取预设列表…
            </Text>
          ) : null}

          {!promptPresetsLoading() && promptPresets().length === 0 ? (
            <Text class="px-4 py-5 text-center text-footnote text-secondary-label">
              还没有自定义预设
            </Text>
          ) : null}

          <List
            viewport="parent"
            each={promptPresets()}
            keyExtractor={(preset) => preset.id}
            estimatedItemSize={64}
            separator={<View class={surface.insetSeparator} />}
            contentClass="pb-0"
          >
            {(preset) => (
              <ItemContextMenu
                testID={`prompt-preset-context-menu-${preset().name}`}
                actions={[
                  {
                    id: "edit",
                    label: "编辑预设",
                    testID: `prompt-preset-context-edit-${preset().name}`,
                    disabled: presetSaving() || presetImporting(),
                  },
                  ...(activePromptPresetId() !== preset().id
                    ? [
                        {
                          id: "activate",
                          label: "启用预设",
                          testID: `prompt-preset-context-activate-${preset().name}`,
                          disabled: presetSaving() || presetImporting(),
                        },
                      ]
                    : []),
                  {
                    id: "duplicate",
                    label: "复制预设",
                    testID: `prompt-preset-context-duplicate-${preset().name}`,
                    disabled: presetSaving() || presetImporting(),
                  },
                  {
                    id: "delete",
                    label: "删除预设…",
                    testID: `prompt-preset-context-delete-${preset().name}`,
                    destructive: true,
                    disabled: presetSaving() || presetImporting(),
                  },
                ]}
                onSelect={(id) => {
                  const current = preset();
                  if (id === "edit") selectPreset(current);
                  if (id === "activate") void activatePreset(current);
                  if (id === "duplicate") void duplicatePreset(current);
                  if (id === "delete") void deletePreset(current);
                }}
                trigger={
              <View
                testID={`prompt-preset-row-${preset().name}`}
                class={`min-h-12 gap-2 px-4 py-(--space-2) active:opacity-75 ${
                  !isCompact() && selectedPresetId() === preset().id ? "bg-selection" : ""
                }`}
              >
                <View class="flex-row items-center gap-2">
                  <IconTile icon="prompt" tone="purple" />
                  <Button
                    testID={`prompt-preset-select-${preset().name}`}
                    accessibilityLabel={`编辑预设 ${preset().name}`}
                    selected={!isCompact() && selectedPresetId() === preset().id}
                    onPress={() => selectPreset(preset())}
                    class="flex-1 flex-col items-start gap-0.5 active:opacity-80"
                  >
                    <Text class={`${type.headline} text-card-foreground`}>
                      {preset().name}
                    </Text>
                    <Text class={`${type.footnote} text-secondary-label`}>
                      {presetLayerCount(preset())} 层
                    </Text>
                  </Button>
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
                      if (id === "delete") void deletePreset(preset());
                    }}
                  />
                </View>
              </View>
                }
              />
            )}
          </List>
        </SettingsGroup>
      </View>

      <CollapsibleCard
        title="编辑预设"
        toggleTestID="toggle-prompt-layers"
        openSignal={layersOpen}
      >
        <Field
          inline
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
          <Text class={`${type.footnote} font-medium text-secondary-label`}>
            发送顺序
          </Text>
          <Each of={presetLayers()} key={(layer) => layer.id}>
            {(layer, index) => (
              <View
                testID={`prompt-layer-${index()}`}
                class="gap-(--space-2) rounded-control bg-fill-tertiary px-(--space-3) py-(--space-2)"
                style={continuous}
              >
                <View class="flex-row items-center justify-between gap-2">
                  <View class="flex-1 gap-0.5" style={{ minWidth: 160 }}>
                    <Text class="text-subhead font-medium text-card-foreground">
                      {index() + 1}. {layerLabel(layer())}
                    </Text>
                    <Text class={`${type.footnote} text-secondary-label`}>
                      {layer().injection_position === 1
                        ? `深度注入 ${layer().injection_depth ?? 0}`
                        : sectionLabel(layer().section)}{" "}
                      · {roleLabel(layer().role)}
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
                  <View class="gap-3 border-t-[0.5px] border-separator pt-3">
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
                      placeholder="{{description}}"
                      multiline
                      minHeight={72}
                      onChange={(value) =>
                        updateLayer(index(), { content: value })
                      }
                    />
                    <View class="flex-row flex-wrap items-center gap-2">
                      <ActionButton
                        testID={`prompt-layer-injection-${index()}`}
                        label={
                          layer().injection_position === 1
                            ? "改为相对前缀/尾部"
                            : "改为深度注入"
                        }
                        tone="outline"
                        onPress={() =>
                          updateLayer(index(), {
                            injection_position:
                              layer().injection_position === 1 ? 0 : 1,
                            injection_depth:
                              layer().injection_position === 1
                                ? null
                                : (layer().injection_depth ?? 0),
                            injection_order:
                              layer().injection_position === 1
                                ? null
                                : (layer().injection_order ?? 100),
                          })
                        }
                      />
                      {layer().injection_position === 1 ? (
                        <>
                          <View style={{ width: 130 }}>
                            <Field
                              label="注入深度"
                              testID={`prompt-layer-depth-${index()}`}
                              value={String(layer().injection_depth ?? 0)}
                              onChange={(value) =>
                                updateLayer(index(), {
                                  injection_depth: Math.max(
                                    0,
                                    Number.parseInt(value || "0", 10) || 0,
                                  ),
                                })
                              }
                            />
                          </View>
                          <View style={{ width: 130 }}>
                            <Field
                              label="注入顺序"
                              testID={`prompt-layer-order-${index()}`}
                              value={String(layer().injection_order ?? 100)}
                              onChange={(value) =>
                                updateLayer(index(), {
                                  injection_order:
                                    Number.parseInt(value || "100", 10) || 0,
                                })
                              }
                            />
                          </View>
                        </>
                      ) : null}
                    </View>
                    <Field
                      label="Outlet 名称"
                      testID={`prompt-layer-outlet-${index()}`}
                      value={layer().outlet_name ?? ""}
                      placeholder="留空不启用"
                      onChange={(value) =>
                        updateLayer(index(), {
                          outlet_name: value.trim() === "" ? null : value.trim(),
                        })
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
          placeholder="历史后指令"
          multiline
          minHeight={72}
          onChange={(value) => postHistory.set(value)}
        />
        <View class="flex-row flex-wrap items-center justify-between gap-2 border-t-[0.5px] border-separator pt-3">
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
        </View>
        {preview() ? (
          <View testID="prompt-preview-panel" class="gap-3">
            <View
              testID="prompt-preview-summary"
              class="gap-(--space-2) rounded-control bg-fill-tertiary p-(--space-4)"
              style={continuous}
            >
              <View class="flex-row flex-wrap items-center gap-2">
                <Badge tone="primary">
                  <Text class="text-footnote">
                    稳定前缀 {preview()!.prefix_len} / 总消息{" "}
                    {preview()!.messages.length}
                  </Text>
                </Badge>
                <Badge tone="secondary">
                  <Text class="text-footnote">
                    预设 {preview()!.preset_name ?? "内置默认"}
                  </Text>
                </Badge>
              </View>
              <Text
                testID="prompt-prefix-hash"
                class={`${type.footnote} text-secondary-label`}
              >
                prefix hash: {preview()!.prefix_hash}
              </Text>
            </View>
            <Each of={preview()!.messages} key="index">
              {(message, index) => (
                <View
                  testID={`prompt-preview-message-${index()}`}
                  class="gap-(--space-2) rounded-control bg-fill-tertiary p-(--space-4)"
                  style={continuous}
                >
                  <View class="flex-row flex-wrap items-center gap-2">
                    <View
                      class="h-2 w-2 rounded-full"
                      style={{ backgroundColor: roleColor(message().role) }}
                    />
                    <Text
                      class="text-footnote font-semibold"
                      style={{ color: roleColor(message().role) }}
                    >
                      {roleLabel(message().role)}
                    </Text>
                    <Text class={`${type.footnote} text-secondary-label`}>
                      #{index() + 1}
                    </Text>
                    <Badge
                      tone={
                        index() < preview()!.prefix_len ? "primary" : "outline"
                      }
                    >
                      <Text class="text-footnote">
                        {index() < preview()!.prefix_len
                          ? "固定前缀"
                          : "对话历史 / 尾部"}
                      </Text>
                    </Badge>
                  </View>
                  <TextView
                    class="text-subhead"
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
          <View class="gap-(--space-2) rounded-control bg-fill-tertiary p-(--space-3)" style={continuous}>
            <SwitchRow
              testID="prompt-author-note-enabled"
              checked={authorNoteEnabled()}
              label="Author's Note"
              onChange={(checked) => authorNoteEnabled.set(checked)}
            />
            <Field
              label="Author's Note 内容"
              testID="prompt-author-note-content"
              value={authorNoteContent()}
              placeholder="{{char}} / {{user}}"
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
                  label="注入深度"
                  testID="prompt-author-note-depth"
                  value={authorNoteDepth()}
                  onChange={(value) => authorNoteDepth.set(value)}
                />
              </View>
            </View>
          </View>

          <View class="gap-(--space-2) rounded-control bg-fill-tertiary p-(--space-3)" style={continuous}>
            <SwitchRow
              testID="prompt-context-template-enabled"
              checked={contextTemplateEnabled()}
              label="上下文模板 Context Template"
              onChange={(checked) => contextTemplateEnabled.set(checked)}
            />
            <FormRow gap="md">
              <View class="flex-1">
                <Field
                  inline
                  label="最大历史消息数"
                  testID="prompt-context-template-max-messages"
                  value={contextTemplateMaxMessages()}
                  placeholder="20"
                  onChange={(value) => contextTemplateMaxMessages.set(value)}
                />
              </View>
              <View class="flex-1">
                <Field
                  inline
                  label="上下文窗口覆盖"
                  testID="prompt-context-template-window"
                  value={contextTemplateWindow()}
                  placeholder="8192"
                  onChange={(value) => contextTemplateWindow.set(value)}
                />
              </View>
            </FormRow>
          </View>

          <View class="gap-(--space-2) rounded-control bg-fill-tertiary p-(--space-3)" style={continuous}>
            <SwitchRow
              testID="prompt-instruct-enabled"
              checked={instructEnabled()}
              label="Instruct Mode"
              onChange={(checked) => instructEnabled.set(checked)}
            />
            <FormRow gap="md">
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
            </FormRow>
            <FormRow gap="md">
              <View class="flex-1">
                <Field
                  inline
                  label="系统名称"
                  testID="prompt-instruct-system-name"
                  value={instructSystemName()}
                  onChange={(value) => instructSystemName.set(value)}
                />
              </View>
              <View class="flex-1">
                <Field
                  inline
                  label="用户名称"
                  testID="prompt-instruct-user-name"
                  value={instructUserName()}
                  onChange={(value) => instructUserName.set(value)}
                />
              </View>
              <View class="flex-1">
                <Field
                  inline
                  label="助手名称"
                  testID="prompt-instruct-assistant-name"
                  value={instructAssistantName()}
                  onChange={(value) => instructAssistantName.set(value)}
                />
              </View>
            </FormRow>
            <FormRow gap="md">
              <View class="flex-1">
                <Field
                  inline
                  label="系统后缀"
                  testID="prompt-instruct-system-suffix"
                  value={instructSystemSuffix()}
                  onChange={(value) => instructSystemSuffix.set(value)}
                />
              </View>
              <View class="flex-1">
                <Field
                  inline
                  label="用户后缀"
                  testID="prompt-instruct-user-suffix"
                  value={instructUserSuffix()}
                  onChange={(value) => instructUserSuffix.set(value)}
                />
              </View>
              <View class="flex-1">
                <Field
                  inline
                  label="助手后缀"
                  testID="prompt-instruct-assistant-suffix"
                  value={instructAssistantSuffix()}
                  onChange={(value) => instructAssistantSuffix.set(value)}
                />
              </View>
            </FormRow>
            <Field
              inline
              label="Instruct 停止序列"
              testID="prompt-instruct-stop"
              value={instructStopSequence()}
              placeholder="</s>"
              onChange={(value) => instructStopSequence.set(value)}
            />
          </View>

          <View class="gap-(--space-2) rounded-control bg-fill-tertiary p-(--space-3)" style={continuous}>
            <Text class={`${type.footnote} font-medium text-secondary-label`}>
              辅助指令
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

          <View class="gap-(--space-2) rounded-control bg-fill-tertiary p-(--space-3)" style={continuous}>
            <Field
              label="自定义停止词"
              testID="prompt-stop-strings"
              value={stopStringsText()}
              multiline
              minHeight={72}
              onChange={(value) => stopStringsText.set(value)}
            />
            <SwitchRow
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

          <FormActions class="border-t-[0.5px] border-separator pt-3">
            <ActionButton
              testID="save-prompt-modules"
              label={modulesSaving() ? "保存中…" : "保存模块设置"}
              tone="primary"
              fullWidth
              disabled={modulesSaving()}
              onPress={() => void saveModules(true)}
            />
          </FormActions>
        </View>
      </CollapsibleCard>
    </PageScaffold>
  );
  if (!props.embedded) return content;
  return (
    <LibrarySectionFrame
      testID="prompt"
      title="提示词"
      actions={promptListActions}
      primaryAction={() => (layersOpen() ? promptSaveAction() : undefined)}
    >
      {content}
    </LibrarySectionFrame>
  );
}
