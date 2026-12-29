import { computed, Scroll, signal, Text, View } from "nsh";
import { ActionButton, AppSelect, Field } from "./ui";
import { CharacterAvatar } from "./CharacterAvatar";
import { isRoxyManualBook } from "../roxy";
import {
  chatTargets,
  config,
  createCustomChat,
  loadPromptPresets,
  loadWorldBooks,
  promptPresets,
  selected,
  sending,
  worldBooks,
} from "../store";

/**
 * 首页内联的新聊天组装区，按 iOS 分组表单组织。
 */
export function NewChatComposer() {
  const characterAvatar = signal(selected()?.avatar ?? "");
  const personaId = signal("");
  const promptPresetId = signal("");
  const worldBookIds = signal<string[]>([]);
  const firstMessage = signal("");
  const creating = signal(false);

  void loadPromptPresets();
  void loadWorldBooks();

  const targets = computed(() => chatTargets());
  const selectableBooks = computed(() =>
    worldBooks().filter((book) => !isRoxyManualBook(book.file_id)),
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

  function toggleWorldBook(id: string) {
    worldBookIds.update((list) =>
      list.includes(id) ? list.filter((item) => item !== id) : [...list, id],
    );
  }

  async function submit() {
    const character = activeCharacter();
    if (!character || creating() || sending()) return;
    creating.set(true);
    try {
      const ok = await createCustomChat({
        character,
        personaId: personaId() || null,
        promptPresetId: promptPresetId() || null,
        activeWorldBooks:
          worldBookIds().length > 0 ? worldBookIds() : null,
        firstMessage: firstMessage() || undefined,
      });
      if (ok) firstMessage.set("");
    } finally {
      creating.set(false);
    }
  }

  return (
    <View
      testID="new-chat-composer"
      class="mx-2 mt-2 overflow-hidden rounded-2xl border border-border bg-card"
    >
      <View class="px-3 py-2">
        <Text class="text-sm font-semibold text-card-foreground">新聊天</Text>
      </View>

      <View testID="new-chat-character" class="gap-2 border-t border-border px-3 py-2.5">
        <Text class="text-xs text-muted-foreground">角色</Text>
        <Scroll
          horizontal
          scrollbar={false}
          bounces={false}
          keyboardShouldPersistTaps="handled"
          contentClass="flex-row gap-2.5 py-0.5"
        >
          <Each of={targets()} key={(character) => character.avatar}>
            {(character) => {
              const active = () => character().avatar === activeAvatar();
              return (
                <View
                  testID={`new-chat-character-${character().name}`}
                  role="button"
                  accessibilityLabel={`角色 ${character().name}`}
                  accessibilityState={{ selected: active() }}
                  onPress={() => characterAvatar.set(character().avatar)}
                  class="items-center gap-1 active:opacity-75"
                >
                  <View
                    class={`rounded-xl border-2 p-0.5 ${
                      active()
                        ? "border-primary"
                        : "border-transparent"
                    }`}
                  >
                    <CharacterAvatar
                      character={character()}
                      size={40}
                      class="rounded-lg"
                    />
                  </View>
                  <Text
                    class={`max-w-16 text-[11px] ${
                      active()
                        ? "font-semibold text-primary"
                        : "text-muted-foreground"
                    }`}
                    style={{ numberOfLines: 1 }}
                  >
                    {character().name}
                  </Text>
                </View>
              );
            }}
          </Each>
        </Scroll>
      </View>

      <View testID="new-chat-persona" class="flex-row items-center gap-2 border-t border-border px-3 py-2">
        <Text class="flex-1 text-sm text-card-foreground">人设</Text>
        <View style={{ width: 152 }}>
          <AppSelect
            testID="new-chat-persona"
            triggerTestID="new-chat-persona-trigger"
            items={[
              {
                value: "",
                title: `全局 · ${config().user_name || "默认"}`,
              },
              ...(config().personas ?? []).map((persona) => ({
                value: persona.id,
                title: persona.name,
              })),
            ]}
            value={personaId()}
            accessibilityLabel="新聊天人设"
            onChange={(event) => personaId.set(event.value ?? "")}
          />
        </View>
      </View>

      <View testID="new-chat-preset" class="flex-row items-center gap-2 border-t border-border px-3 py-2">
        <Text class="flex-1 text-sm text-card-foreground">预设</Text>
        <View style={{ width: 152 }}>
          <AppSelect
            testID="new-chat-preset"
            triggerTestID="new-chat-preset-trigger"
            items={[
              {
                value: "",
                title: `全局 · ${config().prompt_preset?.name ?? "内置默认分层"}`,
              },
              ...promptPresets().map((preset) => ({
                value: preset.id,
                title: preset.name,
              })),
            ]}
            value={promptPresetId()}
            accessibilityLabel="新聊天提示词预设"
            onChange={(event) => promptPresetId.set(event.value ?? "")}
          />
        </View>
      </View>

      <View class="gap-2 border-t border-border px-3 py-2.5">
        <Text class="text-xs text-muted-foreground">世界书</Text>
        <View class="overflow-hidden rounded-xl border border-border bg-background">
          <Each of={selectableBooks()} key={(book) => book.file_id}>
            {(book, index) => {
              const active = () => worldBookIds().includes(book().file_id);
              return (
                <View
                  testID={`new-chat-world-${book().file_id}`}
                  role="button"
                  accessibilityLabel={`世界书 ${book().name}`}
                  accessibilityState={{ selected: active() }}
                  onPress={() => toggleWorldBook(book().file_id)}
                  class={`flex-row items-center gap-2 px-3 py-2.5 active:opacity-70 ${
                    index() > 0 ? "border-t border-border" : ""
                  }`}
                >
                  <Text
                    class="flex-1 text-sm text-card-foreground"
                    style={{ numberOfLines: 1 }}
                  >
                    {book().name}
                  </Text>
                  {active() ? (
                    <Text class="text-sm font-semibold text-primary">✓</Text>
                  ) : null}
                </View>
              );
            }}
          </Each>
        </View>
      </View>

      <View class="border-t border-border px-3 py-2.5">
        <Field
          label="开场白"
          hideLabel
          testID="new-chat-first-message"
          value={firstMessage()}
          placeholder="开场白（可选）"
          onChange={(value) => firstMessage.set(value)}
        />
      </View>

      <View class="border-t border-border px-3 py-2.5">
        <ActionButton
          testID="new-chat"
          label={creating() ? "创建中…" : "开始聊天"}
          tone="primary"
          size="md"
          disabled={!activeCharacter() || creating() || sending()}
          class="w-full"
          onPress={() => void submit()}
        />
      </View>
    </View>
  );
}
