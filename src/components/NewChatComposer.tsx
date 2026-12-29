import { computed, Scroll, signal, Text, View } from "nsh";
import { ActionButton, AppSelect } from "./ui";
import { CharacterAvatar } from "./CharacterAvatar";
import { isBuiltinAssistantManualBook } from "../roxy";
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

  async function submit() {
    const character = activeCharacter();
    if (!character || creating() || sending()) return;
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

      <View testID="new-chat-world" class="flex-row items-center gap-2 border-t border-border px-3 py-2">
        <Text class="flex-1 text-sm text-card-foreground">世界书</Text>
        <View style={{ width: 152 }}>
          <AppSelect
            testID="new-chat-world-select"
            triggerTestID="new-chat-world-trigger"
            items={[
              {
                value: "",
                title: `全局 · ${globalWorldLabel()}`,
              },
              ...selectableBooks().map((book) => ({
                value: book.file_id,
                title: book.name || book.file_id,
              })),
            ]}
            value={worldBookId()}
            accessibilityLabel="新聊天世界书"
            onChange={(event) => worldBookId.set(event.value ?? "")}
          />
        </View>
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
