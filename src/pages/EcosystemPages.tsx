import { effect, signal, Text, View } from "nsh";
import { pickFile } from "../filePicker";
import { t } from "../i18n";
import {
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
import { ActionButton, ChoiceGroup, Field, FormRow, PageScaffold, SectionCard, SwitchControl } from "../components/ui";
import { PageActionButton } from "../components/PageFrame";
import { usesNativeIOSHeader } from "../adaptation";
import type { HeaderAction } from "../headerActions";
import { SettingsFrame } from "./settingsFrame";
import { toastSignal } from "../toast";

export function AppearanceSettingsPage() {
  toastSignal(() => preferencesNotice(), () => preferencesNotice.set(""), {
    testID: "appearance-notice",
  });
  toastSignal(() => preferencesError(), () => preferencesError.set(""), {
    tone: "error",
    testID: "appearance-error",
  });

  function persist(patch: Parameters<typeof updatePreferences>[0]) {
    void updatePreferences(
      patch,
      preferences().locale === "en" ? "Preferences saved" : "已保存偏好设置",
    );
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
    <SettingsFrame route="appearance">
    <PageScaffold testID="appearance-panel" maxWidth={720}>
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
          <Text class="text-xs font-medium text-muted-foreground">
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
        <View class="gap-2">
          <Text class="text-xs font-medium text-muted-foreground">
            {t("settings.appearance.density")}
          </Text>
          <ChoiceGroup
            accessibilityLabel={t("settings.appearance.density")}
            items={[
              { value: "comfortable", label: t("settings.appearance.densityComfortable"), testID: "appearance-density-comfortable" },
              { value: "compact", label: t("settings.appearance.densityCompact"), testID: "appearance-density-compact" },
            ]}
            value={preferences().message_density}
            onChange={(value) =>
              persist({ message_density: value as "comfortable" | "compact" })
            }
          />
        </View>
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
          <Text class="text-xs font-medium text-muted-foreground">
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
    </PageScaffold>
    </SettingsFrame>
  );
}

export function MediaSettingsPage() {
  const initial = mediaSettings();
  const translationLanguage = signal(
    preferences().translation_target_language || "中文",
  );
  const imageBaseUrl = signal(initial.image.base_url);
  const imageModel = signal(initial.image.model);
  const imageSize = signal(initial.image.size || "1024x1024");
  const imageKey = signal("");
  const ttsBaseUrl = signal(initial.tts.base_url);
  const ttsModel = signal(initial.tts.model);
  const ttsVoice = signal(initial.tts.voice || "alloy");
  const ttsFormat = signal(initial.tts.format || "mp3");
  const ttsKey = signal("");
  const sttBaseUrl = signal(initial.stt.base_url);
  const sttModel = signal(initial.stt.model);
  const sttLanguage = signal(initial.stt.language || "zh");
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
      const language = translationLanguage().trim() || "中文";
      const savedPrefs = await updatePreferences({
        translation_target_language: language,
      });
      if (!savedPrefs) return;
      const updated = await saveMediaSettings(
        {
          image: {
            base_url: imageBaseUrl().trim(),
            model: imageModel().trim(),
            size: imageSize().trim() || "1024x1024",
            api_key: imageKey().trim(),
          },
          tts: {
            base_url: ttsBaseUrl().trim(),
            model: ttsModel().trim(),
            voice: ttsVoice().trim() || "alloy",
            format: ttsFormat().trim() || "mp3",
            api_key: ttsKey().trim(),
          },
          stt: {
            base_url: sttBaseUrl().trim(),
            model: sttModel().trim(),
            language: sttLanguage().trim() || "zh",
            api_key: sttKey().trim(),
          },
        },
        "",
      );
      if (!updated) return;
      imageKey.set("");
      ttsKey.set("");
      sttKey.set("");
      mediaNotice.set(
        preferences().locale === "en"
          ? "Media settings saved"
          : "翻译与媒体设置已保存",
      );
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
    <SettingsFrame route="media" primaryAction={mediaSaveAction}>
    <PageScaffold
      testID="media-panel"
      maxWidth={860}
      footer={
        usesNativeIOSHeader() ? undefined : (
          <View class="flex-row justify-end">
            <PageActionButton
              action={mediaSaveAction}
              tone="primary"
              size="lg"
            />
          </View>
        )
      }
    >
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

export function ExtensionsSettingsPage() {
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
      const picked = await pickFile({
        title: t("settings.extensions.import"),
        filters: [{ name: "扩展包清单", extensions: ["json"] }],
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
    <SettingsFrame route="extensions">
    <PageScaffold testID="extensions-panel" maxWidth={820}>
      <View class="flex-row flex-wrap items-center justify-between gap-3">
        <Text class="text-sm font-semibold text-card-foreground">
          {t("settings.extensions.title")}
        </Text>
        <ActionButton
          testID="extensions-import"
          label={
            importing() || extensionsBusy()
              ? t("settings.extensions.importing")
              : t("settings.extensions.import")
          }
          tone="primary"
          size="md"
          disabled={importing() || extensionsBusy()}
          onPress={() => void importPackage()}
        />
      </View>

      {extensionPackages().length === 0 ? (
        <View
          testID="extensions-empty"
          class="items-center rounded-2xl border border-border bg-card px-4 py-8"
        >
          <Text class="text-sm text-muted-foreground">
            {extensionsLoading()
              ? t("settings.extensions.importing")
              : t("settings.extensions.empty")}
          </Text>
        </View>
      ) : (
        <View class="gap-2">
          <Each of={extensionPackages()} key={(pkg) => pkg.id}>
            {(pkg) => (
              <View
                testID={`extension-package-${pkg().id}`}
                class="gap-3 rounded-2xl border border-border bg-card p-4"
              >
                <View class="flex-row flex-wrap items-start justify-between gap-3">
                  <View class="flex-1 gap-1" style={{ minWidth: 180 }}>
                    <View class="flex-row flex-wrap items-center gap-2">
                      <Text class="text-sm font-semibold text-card-foreground">
                        {pkg().name}
                      </Text>
                      <Text class="text-xs text-muted-foreground">
                        v{pkg().version}
                      </Text>
                    </View>
                    <Text class="text-xs text-muted-foreground">
                      {pkg().description || pkg().id}
                    </Text>
                    <Text class="text-xs text-muted-foreground">
                      {packageSummary(pkg())}
                    </Text>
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
            )}
          </Each>
        </View>
      )}
    </PageScaffold>
    </SettingsFrame>
  );
}
