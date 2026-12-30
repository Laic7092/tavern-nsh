import { effect, signal, Text, token, View } from "nsh";
import { pickImport } from "../filePicker";
import { fileFilter } from "../fileFormats";
import { t } from "../i18n";
import {
  DEFAULT_PREFERENCES,
  preferences,
  preferencesError,
  preferencesNotice,
  updatePreferences,
} from "../preferences";
import {
  mediaError,
  mediaNotice,
  mediaSettings,
  saveMediaSettings,
} from "../media";
import {
  extensionPackages,
  extensionsBusy,
  extensionsError,
  extensionsLoading,
  extensionsNotice,
  importExtensionManifest,
  loadExtensionPackages,
  removeExtensionPackage,
  setExtensionEnabled,
} from "../extensions";
import { ActionButton, ChoiceGroup, Field, FormRow, IconTile, ItemContextMenu, PageScaffold, SectionCard, SectionHeader, SwitchControl } from "../components/ui";
import { AppIcon } from "../icons";
import { surface, type } from "../styles";
import { HOTKEY_ACTIONS, resolveHotkeys } from "../hotkeys";
import type { TagFolder } from "../types";
import type { HeaderAction } from "../headerActions";
import { SettingsFrame } from "./settingsFrame";
import { syncBuiltinAssistantPresets } from "../store";
import { toastSignal } from "../toast";

export function AppearanceSettingsPage(props: { view?: "all" | "user" | "background"; embedded?: boolean } = {}) {
  const view = () => props.view ?? "all";
  toastSignal(() => preferencesNotice(), () => preferencesNotice.set(""), {
    testID: "appearance-notice",
  });
  toastSignal(() => preferencesError(), () => preferencesError.set(""), {
    tone: "error",
    testID: "appearance-error",
  });

  function persist(patch: Parameters<typeof updatePreferences>[0]) {
    void updatePreferences(patch).then((next) => {
      if (next && "assistant_emotion_tags" in patch) {
        void syncBuiltinAssistantPresets();
      }
    });
  }

  const folderName = signal("");
  const folderTags = signal("");

  function currentFolders(): TagFolder[] {
    return preferences().tag_folders ?? [];
  }

  function saveFolders(folders: TagFolder[]) {
    persist({ tag_folders: folders });
  }

  function addFolder() {
    const name = folderName().trim();
    if (!name) return;
    const folders = currentFolders();
    const id = `folder-${Date.now()}`;
    saveFolders([
      ...folders,
      {
        id,
        name,
        tags: folderTags()
          .split(/[,，\n]/)
          .map((tag) => tag.trim())
          .filter((tag) => tag.length > 0),
      },
    ]);
    folderName.set("");
    folderTags.set("");
  }

  const accentItems = () => {
    const items = [
      { value: "default", label: t("settings.appearance.accentDefault"), testID: "appearance-accent-default" },
      { value: "ocean", label: t("settings.appearance.accentOcean"), testID: "appearance-accent-ocean" },
      { value: "forest", label: t("settings.appearance.accentForest"), testID: "appearance-accent-forest" },
      { value: "rose", label: t("settings.appearance.accentRose"), testID: "appearance-accent-rose" },
      { value: "amber", label: t("settings.appearance.accentAmber"), testID: "appearance-accent-amber" },
    ];
    if (preferences().accent_preset === "custom") {
      items.push({
        value: "custom",
        label: t("settings.appearance.accentCustom"),
        testID: "appearance-accent-custom",
      });
    }
    return items;
  };

  return (
    <SettingsFrame embedded={props.embedded} route={view() === "background" ? "backgrounds" : "user-settings"}>
    <PageScaffold testID={view() === "background" ? "background-panel" : "appearance-panel"} maxWidth={720}>
      <SectionCard title={t("settings.appearance.language")}>
        <ChoiceGroup
          accessibilityLabel={t("settings.appearance.language")}
          items={[
            { value: "zh", label: t("settings.appearance.localeZh"), testID: "appearance-locale-zh" },
            { value: "en", label: t("settings.appearance.localeEn"), testID: "appearance-locale-en" },
          ]}
          value={preferences().locale}
          onChange={(value) => persist({ locale: value as "zh" | "en" })}
        />
        <View class="gap-2">
          <Text class={`${type.footnote} font-medium text-secondary-label`}>
            {t("settings.appearance.accent")}
          </Text>
          <ChoiceGroup
            accessibilityLabel={t("settings.appearance.accent")}
            items={accentItems()}
            value={preferences().accent_preset}
            onChange={(value) =>
              persist({
                accent_preset: value as
                  | "default"
                  | "ocean"
                  | "forest"
                  | "rose"
                  | "amber"
                  | "custom",
              })
            }
          />
        </View>
      </SectionCard>

      {view() !== "user" ? (
        <>
      <SectionCard title={t("settings.appearance.width")}>
        <ChoiceGroup
          accessibilityLabel={t("settings.appearance.width")}
          items={[
            { value: "standard", label: t("settings.appearance.widthStandard"), testID: "appearance-chat-width-standard" },
            { value: "wide", label: t("settings.appearance.widthWide"), testID: "appearance-chat-width-wide" },
            { value: "full", label: t("settings.appearance.widthFull"), testID: "appearance-chat-width-full" },
          ]}
          value={preferences().chat_width}
          onChange={(value) =>
            persist({ chat_width: value as "standard" | "wide" | "full" })
          }
        />
        <SwitchControl
          testID="appearance-timestamps"
          checked={preferences().show_timestamps}
          label={t("settings.appearance.timestamps")}
          onChange={(checked) => persist({ show_timestamps: checked })}
        />
      </SectionCard>

      <SectionCard title={t("settings.appearance.avatarShape")}>
        <ChoiceGroup
          accessibilityLabel={t("settings.appearance.avatarShape")}
          items={[
            { value: "circle", label: t("settings.appearance.shapeCircle"), testID: "appearance-avatar-shape-circle" },
            { value: "rounded", label: t("settings.appearance.shapeRounded"), testID: "appearance-avatar-shape-rounded" },
            { value: "square", label: t("settings.appearance.shapeSquare"), testID: "appearance-avatar-shape-square" },
          ]}
          value={preferences().avatar_shape}
          onChange={(value) =>
            persist({ avatar_shape: value as "circle" | "rounded" | "square" })
          }
        />
        <View class="gap-2">
          <Text class={`${type.footnote} font-medium text-secondary-label`}>
            {t("settings.appearance.avatarSize")}
          </Text>
          <ChoiceGroup
            accessibilityLabel={t("settings.appearance.avatarSize")}
            items={[
              { value: "sm", label: t("settings.appearance.sizeSm"), testID: "appearance-avatar-size-sm" },
              { value: "md", label: t("settings.appearance.sizeMd"), testID: "appearance-avatar-size-md" },
              { value: "lg", label: t("settings.appearance.sizeLg"), testID: "appearance-avatar-size-lg" },
            ]}
            value={preferences().avatar_size}
            onChange={(value) =>
              persist({ avatar_size: value as "sm" | "md" | "lg" })
            }
          />
        </View>
      </SectionCard>

        </>
      ) : null}
      {view() !== "background" ? (
        <>
      <SectionCard title={t("settings.assistant.title")}>
        <SwitchControl
          testID="appearance-assistant-emotion-tags"
          checked={preferences().assistant_emotion_tags === true}
          label={t("settings.assistant.emotionTags")}
          onChange={(checked) => persist({ assistant_emotion_tags: checked })}
        />
        <Text class={`${type.footnote} text-secondary-label`}>
          {t("settings.assistant.emotionTagsHint")}
        </Text>
      </SectionCard>
      <SectionCard title={t("settings.appearance.tagFolders")}>
        <Text class={`${type.footnote} text-secondary-label`}>
          {t("settings.appearance.tagFoldersHint")}
        </Text>
        {(preferences().tag_folders ?? []).length === 0 ? (
          <Text class={`${type.footnote} text-secondary-label`}>{t("settings.appearance.tagFoldersEmpty")}</Text>
        ) : null}
        {currentFolders().map((folder, index) => (
          <View
            testID={`tag-folder-row-${index}`}
            class="gap-2 rounded-control bg-fill-tertiary p-2.5"
          >
            <Field
              label={t("settings.appearance.tagFolderName")}
              testID={`tag-folder-name-${index}`}
              value={folder.name}
              onChange={(value) =>
                saveFolders(
                  currentFolders().map((item) =>
                    item.id === folder.id ? { ...item, name: value } : item,
                  ),
                )
              }
            />
            <Field
              label={t("settings.appearance.tagFolderTags")}
              testID={`tag-folder-tags-${index}`}
              value={folder.tags.join(", ")}
              onChange={(value) =>
                saveFolders(
                  currentFolders().map((item) =>
                    item.id === folder.id
                      ? {
                          ...item,
                          tags: value
                            .split(/[,，\n]/)
                            .map((tag) => tag.trim())
                            .filter((tag) => tag.length > 0),
                        }
                      : item,
                  ),
                )
              }
            />
            <View class="flex-row justify-end">
              <ActionButton
                testID={`tag-folder-remove-${index}`}
                label={t("settings.appearance.tagFolderRemove")}
                tone="ghost"
                onPress={() =>
                  saveFolders(
                    currentFolders().filter((item) => item.id !== folder.id),
                  )
                }
              />
            </View>
          </View>
        ))}
        <View class="gap-2 rounded-control bg-fill-tertiary p-2.5">
          <Field
            label={t("settings.appearance.tagFolderNewName")}
            testID="tag-folder-new-name"
            value={folderName()}
            onChange={(value) => folderName.set(value)}
          />
          <Field
            label={t("settings.appearance.tagFolderNewTags")}
            testID="tag-folder-new-tags"
            value={folderTags()}
            onChange={(value) => folderTags.set(value)}
          />
          <View class="flex-row justify-end">
            <ActionButton
              testID="tag-folder-add"
              label={t("settings.appearance.tagFolderAdd")}
              tone="outline"
              onPress={addFolder}
            />
          </View>
        </View>
      </SectionCard>

      <SectionCard title={t("settings.appearance.hotkeys")}>
        <SwitchControl
          testID="appearance-sound-effects"
          checked={preferences().sound_effects === true}
          label={t("settings.appearance.soundEffects")}
          onChange={(checked) => persist({ sound_effects: checked })}
        />
        {HOTKEY_ACTIONS.map((action) => {
          const current =
            resolveHotkeys(preferences())[action.id] ?? action.defaultKeys;
          return (
            <View class="gap-1.5">
              <Field
                label={
                  action.id === "search"
                    ? t("settings.appearance.hotkeySearch")
                    : action.id === "manage"
                      ? t("settings.appearance.hotkeyManage")
                      : action.id === "settings"
                        ? t("settings.appearance.hotkeySettings")
                        : t("settings.appearance.hotkeyClose")
                }
                testID={`hotkey-${action.id}`}
                value={current}
                placeholder={action.defaultKeys}
                onChange={(value) => {
                  const keys = value.trim().toLowerCase();
                  const existing = (preferences().hotkeys ?? []).filter(
                    (entry) => entry.id !== action.id,
                  );
                  if (!keys) {
                    persist({ hotkeys: existing });
                    return;
                  }
                  persist({
                    hotkeys: [...existing, { id: action.id, keys }],
                  });
                }}
              />
            </View>
          );
        })}
        <Text class={`${type.footnote} text-secondary-label`}>
          {t("settings.appearance.hotkeysHint")}
        </Text>
      </SectionCard>
        </>
      ) : null}
    </PageScaffold>
    </SettingsFrame>
  );
}

export function MediaSettingsPage(props: { embedded?: boolean } = {}) {
  const initial = mediaSettings();
  const translationLanguage = signal(
    preferences().translation_target_language,
  );
  const imageBaseUrl = signal(initial.image.base_url);
  const imageModel = signal(initial.image.model);
  const imageSize = signal(initial.image.size);
  const imageKey = signal("");
  const ttsBaseUrl = signal(initial.tts.base_url);
  const ttsModel = signal(initial.tts.model);
  const ttsVoice = signal(initial.tts.voice);
  const ttsFormat = signal(initial.tts.format);
  const ttsKey = signal("");
  const sttBaseUrl = signal(initial.stt.base_url);
  const sttModel = signal(initial.stt.model);
  const sttLanguage = signal(initial.stt.language);
  const sttKey = signal("");
  const saving = signal(false);

  toastSignal(() => mediaNotice(), () => mediaNotice.set(""), {
    testID: "media-notice",
  });
  toastSignal(() => mediaError(), () => mediaError.set(""), {
    tone: "error",
    testID: "media-error",
  });
  toastSignal(() => preferencesError(), () => preferencesError.set(""), {
    tone: "error",
    testID: "media-preferences-error",
  });

  async function save() {
    if (saving()) return;
    try {
      saving.set(true);
      mediaError.set("");
      mediaNotice.set("");
      preferencesError.set("");
      const language =
        translationLanguage().trim() ||
        DEFAULT_PREFERENCES.translation_target_language;
      const savedPrefs = await updatePreferences({
        translation_target_language: language,
      });
      if (!savedPrefs) return;
      const updated = await saveMediaSettings({
        image: {
          base_url: imageBaseUrl(),
          model: imageModel(),
          size: imageSize(),
          api_key: imageKey(),
        },
        tts: {
          base_url: ttsBaseUrl(),
          model: ttsModel(),
          voice: ttsVoice(),
          format: ttsFormat(),
          api_key: ttsKey(),
        },
        stt: {
          base_url: sttBaseUrl(),
          model: sttModel(),
          language: sttLanguage(),
          api_key: sttKey(),
        },
      });
      if (!updated) return;
      imageKey.set("");
      ttsKey.set("");
      sttKey.set("");
    } finally {
      saving.set(false);
    }
  }

  function mediaSaveAction(): HeaderAction {
    return {
      key: "save-media-settings",
      testID: "save-media-settings",
      label: saving() ? "保存中…" : t("settings.media.save"),
      icon: "save",
      disabled: saving(),
      onPress: () => void save(),
    };
  }

  return (
    <SettingsFrame embedded={props.embedded} route="media" primaryAction={mediaSaveAction}>
    <PageScaffold
      testID="media-panel"
      maxWidth={860}
    >
      {props.embedded ? (
        <View class="flex-row justify-end">
          <ActionButton
            testID="save-media-settings"
            label={saving() ? "保存中…" : t("settings.media.save")}
            tone="primary"
            disabled={saving()}
            onPress={() => void save()}
          />
        </View>
      ) : null}
      <SectionCard title={t("settings.media.translation")}>
        <Field
          label={t("settings.media.targetLanguage")}
          testID="media-translation-language"
          value={translationLanguage()}
          placeholder="中文 / English / 日本語"
          onChange={(value) => translationLanguage.set(value)}
        />
      </SectionCard>

      <SectionCard title={t("settings.media.image")}>
        <Field
          label={t("settings.media.baseUrl")}
          testID="image-base-url"
          value={imageBaseUrl()}
          placeholder="https://api.openai.com/v1"
          onChange={(value) => imageBaseUrl.set(value)}
        />
        <FormRow gap="md">
          <View class="flex-1">
            <Field
              label={t("settings.media.model")}
              testID="image-model"
              value={imageModel()}
              placeholder="gpt-image-1 / dall-e-3"
              onChange={(value) => imageModel.set(value)}
            />
          </View>
          <View class="flex-1">
            <Field
              label={t("settings.media.size")}
              testID="image-size"
              value={imageSize()}
              placeholder="1024x1024"
              onChange={(value) => imageSize.set(value)}
            />
          </View>
        </FormRow>
        <Field
          label={t("settings.media.apiKey")}
          testID="image-api-key"
          value={imageKey()}
          masked
          placeholder={
            mediaSettings().image.has_key
              ? t("settings.media.keySaved")
              : t("settings.media.keyPlaceholder")
          }
          onChange={(value) => imageKey.set(value)}
        />
      </SectionCard>

      <SectionCard title={t("settings.media.tts")}>
        <Field
          label={t("settings.media.baseUrl")}
          testID="tts-base-url"
          value={ttsBaseUrl()}
          placeholder="https://api.openai.com/v1"
          onChange={(value) => ttsBaseUrl.set(value)}
        />
        <FormRow gap="md">
          <View class="flex-1">
            <Field
              label={t("settings.media.model")}
              testID="tts-model"
              value={ttsModel()}
              placeholder="tts-1 / gpt-4o-mini-tts"
              onChange={(value) => ttsModel.set(value)}
            />
          </View>
          <View class="flex-1">
            <Field
              label={t("settings.media.voice")}
              testID="tts-voice"
              value={ttsVoice()}
              placeholder="alloy / nova / shimmer"
              onChange={(value) => ttsVoice.set(value)}
            />
          </View>
          <View class="flex-1">
            <Field
              label={t("settings.media.format")}
              testID="tts-format"
              value={ttsFormat()}
              placeholder="mp3 / wav / opus"
              onChange={(value) => ttsFormat.set(value)}
            />
          </View>
        </FormRow>
        <Field
          label={t("settings.media.apiKey")}
          testID="tts-api-key"
          value={ttsKey()}
          masked
          placeholder={
            mediaSettings().tts.has_key
              ? t("settings.media.keySaved")
              : t("settings.media.keyPlaceholder")
          }
          onChange={(value) => ttsKey.set(value)}
        />
      </SectionCard>

      <SectionCard title={t("settings.media.stt")}>
        <Field
          label={t("settings.media.baseUrl")}
          testID="stt-base-url"
          value={sttBaseUrl()}
          placeholder="https://api.openai.com/v1"
          onChange={(value) => sttBaseUrl.set(value)}
        />
        <FormRow gap="md">
          <View class="flex-1">
            <Field
              label={t("settings.media.model")}
              testID="stt-model"
              value={sttModel()}
              placeholder="whisper-1"
              onChange={(value) => sttModel.set(value)}
            />
          </View>
          <View class="flex-1">
            <Field
              label={t("settings.media.language")}
              testID="stt-language"
              value={sttLanguage()}
              placeholder="zh / en / auto"
              onChange={(value) => sttLanguage.set(value)}
            />
          </View>
        </FormRow>
        <Field
          label={t("settings.media.apiKey")}
          testID="stt-api-key"
          value={sttKey()}
          masked
          placeholder={
            mediaSettings().stt.has_key
              ? t("settings.media.keySaved")
              : t("settings.media.keyPlaceholder")
          }
          onChange={(value) => sttKey.set(value)}
        />
      </SectionCard>
    </PageScaffold>
    </SettingsFrame>
  );
}

function packageSummary(pkg: {
  counts: {
    quick_replies: number;
    regex_scripts: number;
    prompt_presets: number;
    world_books: number;
    has_theme: boolean;
  };
}): string {
  const parts: string[] = [];
  if (pkg.counts.quick_replies > 0)
    parts.push(`${t("settings.extensions.quickReplies")} ${pkg.counts.quick_replies}`);
  if (pkg.counts.regex_scripts > 0)
    parts.push(`${t("settings.extensions.regex")} ${pkg.counts.regex_scripts}`);
  if (pkg.counts.prompt_presets > 0)
    parts.push(`${t("settings.extensions.presets")} ${pkg.counts.prompt_presets}`);
  if (pkg.counts.world_books > 0)
    parts.push(`${t("settings.extensions.worlds")} ${pkg.counts.world_books}`);
  if (pkg.counts.has_theme) parts.push(t("settings.extensions.theme"));
  return parts.join(" · ");
}

export function ExtensionsSettingsPage(props: { embedded?: boolean } = {}) {
  const importing = signal(false);

  toastSignal(() => extensionsNotice(), () => extensionsNotice.set(""), {
    testID: "extensions-notice",
  });
  toastSignal(() => extensionsError(), () => extensionsError.set(""), {
    tone: "error",
    testID: "extensions-error",
  });

  effect(() => {
    const timer = setTimeout(() => void loadExtensionPackages(), 0);
    return () => clearTimeout(timer);
  });

  async function importPackage() {
    if (importing() || extensionsBusy()) return;
    try {
      importing.set(true);
      extensionsError.set("");
      extensionsNotice.set("");
      const picked = await pickImport({
        title: t("settings.extensions.import"),
        filters: [fileFilter("extension_package")],
      });
      if (!picked) return;
      const text = new TextDecoder().decode(picked.bytes);
      await importExtensionManifest(text);
    } catch (error) {
      extensionsError.set(
        `选择扩展包失败：${
          error instanceof Error && error.message
            ? error.message
            : String(error).replace(/^Error:\s*/, "")
        }`,
      );
    } finally {
      importing.set(false);
    }
  }

  return (
    <SettingsFrame embedded={props.embedded} route="extensions">
    <PageScaffold testID="extensions-panel" maxWidth={820}>
      <SectionHeader
        title={t("panel.tab.packages")}
        subtitle={t("settings.extensions.title")}
        action={
          <ActionButton
            testID="extensions-import"
            label={
              importing() || extensionsBusy()
                ? t("settings.extensions.importing")
                : t("settings.extensions.import")
            }
            icon="import"
            tone="primary"
            size="md"
            disabled={importing() || extensionsBusy()}
            onPress={() => void importPackage()}
          />
        }
      />

      {extensionPackages().length === 0 ? (
        <View
          testID="extensions-empty"
          class="items-center gap-2.5 rounded-card border border-separator bg-card px-4 py-10"
        >
          <IconTile icon="puzzle" tone="red" large />
          <Text class={`${type.subhead} text-secondary-label`}>
            {extensionsLoading()
              ? t("settings.extensions.importing")
              : t("settings.extensions.empty")}
          </Text>
        </View>
      ) : (
        <View class="overflow-hidden rounded-card border border-separator bg-card">
          <Each of={extensionPackages()} key={(pkg) => pkg.id}>
            {(pkg, index) => {
              const summary = () => packageSummary(pkg());
              return (
              <>
              {index() > 0 ? <View class={surface.insetSeparator} /> : null}
              <ItemContextMenu
                testID={`extension-context-menu-${pkg().id}`}
                actions={[
                  {
                    id: "toggle",
                    label: pkg().enabled ? "停用扩展" : "启用扩展",
                    testID: `extension-context-toggle-${pkg().id}`,
                    disabled: extensionsBusy(),
                  },
                  {
                    id: "remove",
                    label: t("settings.extensions.remove"),
                    testID: `extension-context-remove-${pkg().id}`,
                    destructive: true,
                    disabled: extensionsBusy(),
                  },
                ]}
                onSelect={(id) => {
                  const current = pkg();
                  if (id === "toggle") void setExtensionEnabled(current.id, !current.enabled);
                  if (id === "remove") void removeExtensionPackage(current.id);
                }}
                trigger={
              <View
                testID={`extension-package-${pkg().id}`}
                class="gap-2 px-4 py-3.5"
              >
                <View class="flex-row flex-wrap items-start justify-between gap-3">
                  <View class="flex-1 flex-row items-start gap-3" style={{ minWidth: 180 }}>
                    <IconTile icon="puzzle" tone={pkg().enabled ? "red" : "gray"} />
                    <View class="flex-1 gap-0.5">
                    <View class="flex-row flex-wrap items-center gap-2">
                      <Text class={`${type.headline} text-card-foreground`}>
                        {pkg().name}
                      </Text>
                      <Text class={`${type.caption2} text-tertiary-label`}>
                        v{pkg().version}
                      </Text>
                    </View>
                    <Text class={`${type.footnote} text-secondary-label`}>
                      {pkg().description || pkg().id}
                    </Text>
                    {summary() ? (
                      <Text class={`${type.caption1} text-tertiary-label`}>
                        {summary()}
                      </Text>
                    ) : null}
                    </View>
                  </View>
                  <View class="flex-row items-center gap-2">
                    <SwitchControl
                      testID={`extension-toggle-${pkg().id}`}
                      checked={pkg().enabled}
                      label={
                        pkg().enabled
                          ? t("settings.extensions.enabled")
                          : t("settings.extensions.disabled")
                      }
                      disabled={extensionsBusy()}
                      onChange={(checked) =>
                        void setExtensionEnabled(pkg().id, checked)
                      }
                    />
                    <ActionButton
                      testID={`extension-remove-${pkg().id}`}
                      label={t("settings.extensions.remove")}
                      tone="ghost"
                      disabled={extensionsBusy()}
                      onPress={() => void removeExtensionPackage(pkg().id)}
                    />
                  </View>
                </View>
              </View>
                }
              />
              </>
              );
            }}
          </Each>
        </View>
      )}
    </PageScaffold>
    </SettingsFrame>
  );
}
