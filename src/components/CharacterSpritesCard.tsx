import { effect, Image, signal, Text, token, View } from "nsh";
import { Button } from "nsh/base";
import { pickImport } from "../filePicker";
import { fileFilter } from "../fileFormats";
import { characterSprites, ensureCharacterSprites, importCharacterSprite, removeCharacterSprite, spriteCharacterId, spritesBusy, spritesError, spritesNotice } from "../sprites";
import { t } from "../i18n";
import type { CharacterItem } from "../types";
import { ActionButton, Field, SectionCard, FormRow } from "./ui";
import { AppIcon } from "../icons";

import { toastSignal } from "../toast";
import { formatAttachmentSize } from "../attachments";
import { isBuiltinAssistantCharacter } from "../roxy";

export function CharacterSpritesCard(props: { character: CharacterItem }) {
  const emotion = signal("");
  const adding = signal(false);
  const readOnly = () => isBuiltinAssistantCharacter(props.character);

  toastSignal(() => spritesNotice(), () => spritesNotice.set(""), {
    testID: "sprite-notice",
  });
  toastSignal(() => spritesError(), () => spritesError.set(""), {
    tone: "error",
    testID: "sprite-error",
  });

  effect(() => {
    const character = props.character;
    const timer = setTimeout(() => void ensureCharacterSprites(character), 0);
    return () => clearTimeout(timer);
  });

  const rows = () => {
    const library = characterSprites();
    const list: {
      emotion: string;
      name: string;
      mime: string;
      size: number;
      data_url?: string | null;
    }[] = [];
    if (library.default) {
      list.push({ ...library.default, emotion: "default" });
    }
    for (const [key, asset] of Object.entries(library.emotions)) {
      list.push({
        emotion: key,
        name: asset.name,
        mime: asset.mime,
        size: asset.size,
        data_url: asset.data_url,
      });
    }
    return list;
  };

  async function addSprite() {
    if (adding() || spritesBusy()) return;
    const label = emotion().trim();
    if (!label) {
      spritesError.set("请先填写情绪标签");
      return;
    }
    try {
      adding.set(true);
      const picked = await pickImport({
        title: t("characters.spriteAdd"),
        filters: [fileFilter("character_sprite")],
      });
      if (!picked) return;
      const result = await importCharacterSprite(props.character, label, {
        name: picked.name,
        bytes: picked.bytes,
      });
      if (result) emotion.set("");
    } catch (error) {
      spritesError.set(
        `选择表情立绘失败：${
          error instanceof Error && error.message
            ? error.message
            : String(error).replace(/^Error:\s*/, "")
        }`,
      );
    } finally {
      adding.set(false);
    }
  }

  return (
    <SectionCard title={t("characters.sprites")}>
      {readOnly() ? (
        <Text
          testID="sprite-readonly-note"
          class="text-footnote text-secondary-label"
        >
          内置表情由系统维护，不可修改。
        </Text>
      ) : (
        <FormRow gap="sm" align="end">
          <View class="flex-1">
            <Field
              inline
              label={t("characters.spriteEmotion")}
              testID="sprite-emotion-input"
              value={emotion()}
              placeholder="happy / sad / angry / 开心"
              onChange={(value) => emotion.set(value)}
            />
          </View>
          <ActionButton
            testID="sprite-add"
            label={t("characters.spriteAdd")}
            tone="primary"
            size="md"
            disabled={adding() || spritesBusy()}
            onPress={() => void addSprite()}
          />
        </FormRow>
      )}

      {rows().length === 0 ? (
        <Text
          testID="sprite-empty"
          class="text-footnote text-secondary-label"
        >
          {t("characters.spriteEmpty")}
        </Text>
      ) : (
        <View class="flex-row flex-wrap gap-2">
          <Each of={rows()} key={(row) => row.emotion}>
            {(row) => (
              <View
                testID={`sprite-row-${row().emotion}`}
                class="w-24 gap-1.5"
              >
                <View class="relative">
                  {row().data_url ? (
                    <Image
                      testID={`sprite-preview-${row().emotion}`}
                      src={row().data_url ?? undefined}
                      class="overflow-hidden rounded-control"
                      style={{ width: 96, height: 96 }}
                    />
                  ) : (
                    <View
                      class="items-center justify-center rounded-control bg-fill-tertiary"
                      style={{ width: 96, height: 96 }}
                    >
                      <Text class="text-footnote text-secondary-label">?</Text>
                    </View>
                  )}
                  {!readOnly() ? (
                    <Button
                      testID={`sprite-remove-${row().emotion}`}
                      accessibilityLabel={`移除 ${row().emotion}`}
                      disabled={spritesBusy()}
                      hitSlop={8}
                      onPress={() => {
                        if (characterSprites().character !== spriteCharacterId(props.character)) {
                          return;
                        }
                        void removeCharacterSprite(props.character, row().emotion);
                      }}
                      class="items-center justify-center rounded-full bg-card/90 active:opacity-70 disabled:opacity-45"
                      style={{
                        position: "absolute",
                        top: 4,
                        right: 4,
                        width: 24,
                        height: 24,
                      }}
                    >
                      <AppIcon name="close" size={11} color={token("secondary-label")} />
                    </Button>
                  ) : null}
                </View>
                <Text
                  class="text-caption1 font-medium text-card-foreground"
                  style={{ numberOfLines: 1 }}
                >
                  {row().emotion}
                </Text>
                <Text
                  class="text-caption2 text-tertiary-label"
                  style={{ numberOfLines: 1 }}
                >
                  {row().name} · {formatAttachmentSize(row().size)}
                </Text>
              </View>
            )}
          </Each>
        </View>
      )}
    </SectionCard>
  );
}
