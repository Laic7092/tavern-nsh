import { computed, signal, Text, token, View } from "nsh";
import { Button, Carousel, CarouselContent, CarouselItem } from "nsh/base";
import { CharacterAvatar } from "./CharacterAvatar";
import { AppIcon } from "../icons";
import { isBuiltinAssistantManualBook } from "../roxy";
import {
  chatTargets,
  config,
  createCustomChat,
  loadPromptPresets,
  loadWorldBooks,
  promptPresets,
  selected,
  worldBooks,
} from "../store";
import { AppSelect, IconTile, type TileTone } from "./ui";
import { surface, type } from "../styles";

/** 首页「新聊天」：角色选择 + 人设 / 预设 / 世界书 + 开始按钮。 */
export function NewChatComposer() {
  const characterAvatar = signal(selected()?.avatar ?? "");
  const personaId = signal("");
  const promptPresetId = signal("");
  const worldBookId = signal("");
  const creating = signal(false);

  void loadPromptPresets();
  void loadWorldBooks();

  const targets = computed(() => chatTargets());
  const selectableBooks = computed(() =>
    worldBooks().filter((book) => !isBuiltinAssistantManualBook(book.file_id)),
  );
  const activeAvatar = computed(() => {
    const list = targets();
    if (list.some((character) => character.avatar === characterAvatar())) {
      return characterAvatar();
    }
    return selected()?.avatar ?? list[0]?.avatar ?? "";
  });
  const activeCharacter = computed(
    () =>
      targets().find((character) => character.avatar === activeAvatar()) ??
      null,
  );
  const globalWorldLabel = computed(() => {
    const books = worldBooks();
    const names = config().active_world_books.map(
      (id) => books.find((book) => book.file_id === id)?.name ?? id,
    );
    return names.length > 0 ? names.join("、") : "无";
  });
  const personaItems = computed(() => [
    { value: "", title: `全局 · ${config().user_name || "默认"}` },
    ...(config().personas ?? []).map((persona) => ({
      value: persona.id,
      title: persona.name,
    })),
  ]);
  const presetItems = computed(() => [
    {
      value: "",
      title: `全局 · ${config().prompt_preset?.name ?? "内置默认分层"}`,
    },
    ...promptPresets().map((preset) => ({
      value: preset.id,
      title: preset.name,
    })),
  ]);
  const worldItems = computed(() => [
    { value: "", title: `全局 · ${globalWorldLabel()}` },
    ...selectableBooks().map((book) => ({
      value: book.file_id,
      title: book.name || book.file_id,
    })),
  ]);
  const personaLabel = computed(
    () =>
      personaItems().find((item) => item.value === personaId())?.title ??
      personaItems()[0].title,
  );
  const presetLabel = computed(
    () =>
      presetItems().find((item) => item.value === promptPresetId())?.title ??
      presetItems()[0].title,
  );
  const worldLabel = computed(
    () =>
      worldItems().find((item) => item.value === worldBookId())?.title ??
      worldItems()[0].title,
  );

  async function submit() {
    const character = activeCharacter();
    if (!character || creating()) return;
    creating.set(true);
    try {
      await createCustomChat({
        character,
        personaId: personaId() || null,
        promptPresetId: promptPresetId() || null,
        activeWorldBooks: worldBookId() ? [worldBookId()] : null,
      });
    } finally {
      creating.set(false);
    }
  }

  function SettingRow(props: {
    testID: string;
    icon: "persona" | "prompt" | "book";
    tone: TileTone;
    label: string;
    triggerTestID: string;
    items: { value: string; title: string }[];
    value: string;
    summary: () => string;
    onChange: (value: string) => void;
  }) {
    return (
      <View
        testID={props.testID}
        class="min-h-12 flex-row items-center gap-3 px-4 py-1.5"
      >
        <IconTile icon={props.icon} tone={props.tone} />
        <Text class={`flex-1 ${type.subhead} text-card-foreground`}>
          {props.label}
        </Text>
        <View style={{ width: 172 }}>
          <AppSelect
            triggerTestID={props.triggerTestID}
            items={props.items}
            value={props.value}
            accessibilityLabel={`新聊天${props.label}`}
            pickerTitle={`选择${props.label}`}
            triggerClass="justify-end gap-1 px-1.5"
            triggerContent={
              <Text
                class={`${type.subhead} text-secondary-label`}
                style={{ numberOfLines: 1 }}
              >
                {props.summary()}
              </Text>
            }
            trigger={
              <Button
                testID={props.triggerTestID}
                class="min-h-9 w-full flex-row items-center justify-end gap-1 rounded-control bg-fill-tertiary px-1.5 active:opacity-60"
              >
                <Text
                  class={`${type.subhead} text-secondary-label`}
                  style={{ numberOfLines: 1 }}
                >
                  {props.summary()}
                </Text>
                <AppIcon
                  name="chevronDown"
                  size={14}
                  color={token("tertiary-label")}
                />
              </Button>
            }
            onChange={(event) => props.onChange(event.value ?? "")}
          />
        </View>
      </View>
    );
  }

  return (
    <View class="gap-2 pt-4">
      <Text class={`px-5 ${type.title3} text-foreground`}>新聊天</Text>

      <View
        testID="new-chat-composer"
        class={`mx-4 overflow-hidden ${surface.card}`}
      >
        <View testID="new-chat-character" class="gap-2 px-4 pb-3 pt-3.5">
          <Text class={`${type.footnote} font-medium text-secondary-label`}>
            选择角色
          </Text>
          <Carousel accessibilityLabel="选择角色" class="w-full">
            <CarouselContent class="gap-3 py-1">
              <Each of={targets()} key={(character) => character.avatar}>
                {(character) => {
                  const active = () => character().avatar === activeAvatar();
                  return (
                    <CarouselItem
                      class="w-16"
                      accessibilityLabel={`角色 ${character().name}`}
                    >
                      <Button
                        testID={`new-chat-character-${character().name}`}
                        accessibilityLabel={`角色 ${character().name}`}
                        selected={active()}
                        onPress={() => characterAvatar.set(character().avatar)}
                        class="w-16 flex-col items-center gap-1.5 active:opacity-75"
                      >
                        <View class="relative">
                          <CharacterAvatar
                            character={character()}
                            size={48}
                            class={
                              active()
                                ? "rounded-control ring-2 ring-primary"
                                : "rounded-control"
                            }
                          />
                          {active() ? (
                            <View class="absolute -bottom-0.5 -right-0.5 h-4 w-4 items-center justify-center rounded-full bg-primary">
                              <AppIcon
                                name="save"
                                size={10}
                                color={token("primary-foreground")}
                              />
                            </View>
                          ) : null}
                        </View>
                        <Text
                          class={`${type.caption1} ${
                            active()
                              ? "font-semibold text-foreground"
                              : "text-secondary-label"
                          }`}
                          style={{ numberOfLines: 1 }}
                        >
                          {character().name}
                        </Text>
                      </Button>
                    </CarouselItem>
                  );
                }}
              </Each>
            </CarouselContent>
          </Carousel>
        </View>

        <View class={surface.separator} />

        <SettingRow
          testID="new-chat-persona"
          icon="persona"
          tone="blue"
          label="人设"
          triggerTestID="new-chat-persona-trigger"
          items={personaItems()}
          value={personaId()}
          summary={() => personaLabel()}
          onChange={(value) => personaId.set(value)}
        />

        <View class={surface.insetSeparator} />

        <SettingRow
          testID="new-chat-preset"
          icon="prompt"
          tone="purple"
          label="预设"
          triggerTestID="new-chat-preset-trigger"
          items={presetItems()}
          value={promptPresetId()}
          summary={() => presetLabel()}
          onChange={(value) => promptPresetId.set(value)}
        />

        <View class={surface.insetSeparator} />

        <SettingRow
          testID="new-chat-world"
          icon="book"
          tone="orange"
          label="世界书"
          triggerTestID="new-chat-world-trigger"
          items={worldItems()}
          value={worldBookId()}
          summary={() => worldLabel()}
          onChange={(value) => worldBookId.set(value)}
        />
      </View>

      <Button
        testID="new-chat"
        disabled={!activeCharacter() || creating()}
        onPress={() => void submit()}
        class="mx-4 mt-2 min-h-12 flex-row items-center justify-center gap-2 rounded-control bg-primary active:opacity-80 disabled:opacity-40"
      >
        <AppIcon name="add" size={18} color={token("primary-foreground")} />
        <Text class={`${type.headline} text-primary-foreground`}>
          {creating() ? "创建中…" : "开始新聊天"}
        </Text>
      </Button>
    </View>
  );
}
