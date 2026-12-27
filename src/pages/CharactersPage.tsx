import { Clipboard, computed, effect, List, Scroll, signal, Text, token, View } from "nsh";
import { Button, createNavStack, Input, MenuItem, NavPage, NavStack, Select, SplitView, TextView } from "nsh/base";
import {
  characters,
  charactersError,
  config,
  characterDetail,
  createCharacter,
  deleteCharacter,
  duplicateCharacter,
  exportCharacterJson,
  exportCharacterPng,
  importCharacter,
  importCharacterFromUrl,
  importing,
  messageOf,
  notice,
  ready,
  showCharacterDetail,
  startChatWith,
  startChatWithGreeting,
  toggleCharacterFavorite,
  updateCharacter,
} from "../store";
import type { CharacterFields, CharacterItem } from "../types";
import { CharacterAvatar } from "../components/CharacterAvatar";
import { CharacterSpritesCard } from "../components/CharacterSpritesCard";
import { bookEditorOpen, closeCharacterBook, openCharacterBook } from "../characterBook";
import { CharacterBookEditor } from "./CharacterBookEditor";
import {
  ActionButton,
  Badge,
  CollapsibleCard,
  compact,
  DesktopNavHeader,
  EmptyState,
  Field,
  iosHeaderAction,
  nativeIOSHeader,
  iosSaveHeaderItems,
  MENU_ITEM_CLASS,
  medium,
  MoreMenu,
  nativeSplit,
  SectionCard,
  TagList,
} from "../components/ui";
import { toastSignal } from "../toast";
import { renderMacros } from "../macros";
import { bindLibraryHeaderActions, type HeaderAction } from "../headerActions";
import { librarySubpage } from "../uiState";

function parseTags(raw: string): string[] {
  return raw
    .split(/[,，\n]/)
    .map((tag) => tag.trim())
    .filter((tag) => tag.length > 0);
}


function characterMacroText(text: string, characterName: string): string {
  return renderMacros(text, characterName, config().user_name || "User");
}

function CharacterSection(props: { title: string; content: string }) {
  return (
    <View class="gap-2 rounded-2xl border border-border bg-card p-5">
      <Text class="text-sm font-semibold text-card-foreground">
        {props.title}
      </Text>
      {props.content.trim() ? (
        <TextView class="text-sm" markdown={props.content.trim()} selectable />
      ) : (
        <Text class="text-sm text-muted-foreground">暂未填写</Text>
      )}
    </View>
  );
}

function hasText(value: string | null | undefined): boolean {
  return typeof value === "string" && value.trim() !== "";
}

function Detail(props: {
  character: CharacterItem;
  confirmDelete: () => boolean;
  setConfirmDelete: (value: boolean) => void;
  onEdit: () => void;
  onDuplicate: () => void;
  onCopy: () => void;
  onEditBook: () => void;
  onExportPng: () => void;
  onToggleFavorite: () => void;
}) {
  return (
    <Scroll class="flex-1" keyboardDismissMode="on-drag" keyboardShouldPersistTaps="handled">
      <View
        testID="character-detail"
        class="gap-5"
        style={{
          alignSelf: "center",
          width: "100%",
          maxWidth: 860,
          paddingLeft: compact() ? 16 : 28,
          paddingRight: compact() ? 16 : 28,
          paddingTop: compact() ? 16 : 24,
          paddingBottom: 96,
        }}
      >
        <View class="gap-5 rounded-2xl border border-border bg-card p-5">
          <View class="flex-row flex-wrap items-start justify-between gap-4">
            <View
              class="flex-1 flex-row items-center gap-4"
              style={{ minWidth: 220 }}
            >
              <CharacterAvatar
                character={props.character}
                size={80}
                fallbackClass="bg-secondary text-secondary-foreground text-2xl font-semibold"
              />
              <View class="flex-1 gap-1">
                <Text
                  testID="character-detail-name"
                  class="text-2xl font-semibold text-foreground"
                >
                  {props.character.fav ? "★ " : ""}
                  {props.character.name}
                </Text>
                <Text class="text-xs text-muted-foreground">
                  {props.character.creator
                    ? `作者：${props.character.creator}`
                    : props.character.avatar}
                  {props.character.character_version
                    ? ` · v${props.character.character_version}`
                    : ""}
                </Text>
              </View>
            </View>
            <View class="flex-row flex-wrap items-center gap-2">
              <ActionButton
                testID="toggle-character-favorite"
                label={props.character.fav ? "取消收藏" : "收藏"}
                tone={props.character.fav ? "primary" : "outline"}
                onPress={props.onToggleFavorite}
              />
              <ActionButton
                testID="edit-character"
                label="编辑角色"
                tone="outline"
                onPress={props.onEdit}
              />
              <ActionButton
                testID="start-chat"
                label="开始聊天"
                tone="primary"
                size="md"
                onPress={() => void startChatWith(props.character)}
              />
            </View>
          </View>

          {props.character.tags.length > 0 ? (
            <TagList tags={props.character.tags} />
          ) : null}

          <View class="gap-3 border-t border-border pt-4">
            <Text class="text-xs font-medium text-muted-foreground">
              管理与导出
            </Text>
            <View class="flex-row flex-wrap items-center gap-2">
              <ActionButton
                testID="open-character-book"
                label="角色世界书"
                tone="outline"
                onPress={props.onEditBook}
              />
              <MoreMenu
                testID="character-more"
                accessibilityLabel="更多角色操作"
                items={[
                  { id: "duplicate", label: "复制角色", testID: "duplicate-character" },
                  { id: "copy", label: "复制 JSON", testID: "copy-character-json" },
                  { id: "png", label: "导出 PNG", testID: "export-character-png" },
                ]}
                onSelect={(id) => {
                  if (id === "duplicate") props.onDuplicate();
                  if (id === "copy") props.onCopy();
                  if (id === "png") props.onExportPng();
                }}
              />
            </View>
          </View>

          <View class="gap-2 border-t border-border pt-4">
            {props.confirmDelete() ? (
              <View class="gap-3 rounded-xl border border-destructive bg-background p-3">
                <Text class="text-xs text-muted-foreground">
                  删除后该角色及其聊天记录将无法恢复，确定继续吗？
                </Text>
                <View class="flex-row flex-wrap items-center justify-end gap-2">
                  <ActionButton
                    testID="cancel-delete-character"
                    label="取消"
                    tone="outline"
                    onPress={() => props.setConfirmDelete(false)}
                  />
                  <ActionButton
                    testID="confirm-delete-character"
                    label="确认删除"
                    tone="destructive"
                    onPress={() => {
                      props.setConfirmDelete(false);
                      void deleteCharacter(props.character);
                    }}
                  />
                </View>
              </View>
            ) : (
              <View class="flex-row items-center justify-between gap-2">
                <Text class="text-xs text-muted-foreground">删除角色</Text>
                <ActionButton
                  testID="delete-character"
                  label="删除"
                  tone="ghost"
                  onPress={() => props.setConfirmDelete(true)}
                />
              </View>
            )}
          </View>
        </View>

        <CharacterSpritesCard character={props.character} />

        <View class="gap-3">
          <Text class="text-sm font-semibold text-foreground">角色设定</Text>
          <CharacterSection
            title="简介"
            content={characterMacroText(props.character.description, props.character.name)}
          />
          {hasText(props.character.personality) ? (
            <CharacterSection
              title="性格"
              content={characterMacroText(props.character.personality, props.character.name)}
            />
          ) : null}
          {hasText(props.character.scenario) ? (
            <CharacterSection
              title="场景"
              content={characterMacroText(props.character.scenario, props.character.name)}
            />
          ) : null}
        </View>

        <View class="gap-3">
          <Text class="text-sm font-semibold text-foreground">开场与示例</Text>
          {hasText(props.character.first_mes) ? (
            <CharacterSection
              title="开场白"
              content={characterMacroText(props.character.first_mes, props.character.name)}
            />
          ) : null}
          {props.character.alternate_greetings.length > 0 ? (
            <View class="gap-3 rounded-2xl border border-border bg-card p-5">
              <View class="flex-row items-center justify-between gap-2">
                <Text class="text-sm font-semibold text-card-foreground">
                  备选开场白
                </Text>
                <Badge tone="muted">
                  <Text class="text-xs">
                    {props.character.alternate_greetings.length} 条
                  </Text>
                </Badge>
              </View>
              <Each of={props.character.alternate_greetings} key="index">
                {(greeting, index) => (
                  <View
                    testID={`alternate-greeting-${index()}`}
                    class="gap-3 rounded-xl border border-border bg-background p-4"
                  >
                    <Text class="text-xs font-medium text-muted-foreground">
                      开场白 {index() + 1}
                    </Text>
                    <TextView
                      class="text-sm"
                      markdown={characterMacroText(greeting(), props.character.name)}
                      selectable
                    />
                    <View class="flex-row justify-end">
                      <ActionButton
                        testID={`use-alternate-greeting-${index()}`}
                        label="用这句开场白聊天"
                        tone="primary"
                        onPress={() =>
                          void startChatWithGreeting(props.character, greeting())
                        }
                      />
                    </View>
                  </View>
                )}
              </Each>
            </View>
          ) : null}
          {hasText(props.character.mes_example) ? (
            <CharacterSection
              title="示例对话"
              content={characterMacroText(props.character.mes_example, props.character.name)}
            />
          ) : null}
        </View>

        <CollapsibleCard
          title="提示词与备注"
          toggleTestID="toggle-character-advanced"
        >
          <CharacterSection
            title="系统提示词"
            content={characterMacroText(props.character.system_prompt, props.character.name)}
          />
          <CharacterSection
            title="历史后指令"
            content={characterMacroText(props.character.post_history_instructions, props.character.name)}
          />
          <CharacterSection
            title="作者备注"
            content={characterMacroText(props.character.creator_notes, props.character.name)}
          />
        </CollapsibleCard>
      </View>
    </Scroll>
  );
}

export function CharactersPage() {
  const confirmDelete = signal(false);
  const query = signal("");
  const editing = signal(false);
  const editingIsNew = signal(false);
  const editingAvatar = signal("");
  const saving = signal(false);
  type Route =
    | { kind: "list" }
    | { kind: "detail" }
    | { kind: "edit" }
    | { kind: "book" };
  const stack = createNavStack<Route>(
    compact()
      ? [{ kind: "list" }]
      : [
          bookEditorOpen()
            ? { kind: "book" }
            : editing()
              ? { kind: "edit" }
              : { kind: "detail" },
        ],
  );
  const sidebarStack = createNavStack(["list"]);

  toastSignal(() => notice(), () => notice.set(""), { testID: "characters-notice" });

  toastSignal(() => charactersError(), () => charactersError.set(""), { tone: "error", testID: "characters-page-error" });

  function showRoute(route: Route) {
    if (!compact() && route.kind === "detail") {
      stack.setRoutes([route]);
      return;
    }
    const routes = stack.routes();
    const top = routes[routes.length - 1];
    if (top?.kind !== route.kind) stack.push(route);
    else stack.replace(route);
  }
  const name = signal("");
  const description = signal("");
  const personality = signal("");
  const scenario = signal("");
  const firstMes = signal("");
  const mesExample = signal("");
  const systemPrompt = signal("");
  const postHistory = signal("");
  const creatorNotes = signal("");
  const tags = signal("");
  const alternateGreetings = signal<string[]>([]);
  const tagFilter = signal("all");
  const sortMode = signal("name-asc");

  const allTags = computed(() => {
    const values = new Set<string>();
    for (const character of characters()) {
      for (const tag of character.tags ?? []) {
        if (tag.trim()) values.add(tag.trim());
      }
    }
    return [...values].sort((left, right) => left.localeCompare(right));
  });

  const filteredCharacters = computed(() => {
    const needle = query().trim().toLowerCase();
    const activeTag = tagFilter();
    let list = characters().filter((character) => {
      if (activeTag !== "all" && !(character.tags ?? []).includes(activeTag)) {
        return false;
      }
      if (!needle) return true;
      if (character.name.toLowerCase().includes(needle)) return true;
      if ((character.creator ?? "").toLowerCase().includes(needle)) return true;
      return (character.tags ?? []).some((tag) =>
        tag.toLowerCase().includes(needle),
      );
    });
    const mode = sortMode();
    list = [...list].sort((left, right) => {
      if (mode === "fav-first") {
        const favDelta = Number(right.fav === true) - Number(left.fav === true);
        if (favDelta !== 0) return favDelta;
        return left.name.localeCompare(right.name, "zh");
      }
      if (mode === "name-desc") return right.name.localeCompare(left.name, "zh");
      return left.name.localeCompare(right.name, "zh");
    });
    return list;
  });

  function clearEditError() {
    charactersError.set("");
  }

  function beginCreate() {
    closeCharacterBook();
    clearEditError();
    notice.set("");
    confirmDelete.set(false);
    editingIsNew.set(true);
    editingAvatar.set("");
    name.set("");
    description.set("");
    personality.set("");
    scenario.set("");
    firstMes.set("");
    mesExample.set("");
    systemPrompt.set("");
    postHistory.set("");
    creatorNotes.set("");
    tags.set("");
    alternateGreetings.set([]);
    editing.set(true);
    showRoute({ kind: "edit" });
  }

  function beginEdit(character: CharacterItem) {
    closeCharacterBook();
    clearEditError();
    notice.set("");
    confirmDelete.set(false);
    editingIsNew.set(false);
    editingAvatar.set(character.avatar);
    name.set(character.name);
    description.set(character.description);
    personality.set(character.personality);
    scenario.set(character.scenario);
    firstMes.set(character.first_mes);
    mesExample.set(character.mes_example);
    systemPrompt.set(character.system_prompt);
    postHistory.set(character.post_history_instructions);
    creatorNotes.set(character.creator_notes);
    tags.set((character.tags ?? []).join(", "));
    alternateGreetings.set([...(character.alternate_greetings ?? [])]);
    editing.set(true);
    stack.replace({ kind: "edit" });
  }

  function cancelEdit() {
    editing.set(false);
    clearEditError();
    if (!editingIsNew()) {
      stack.replace({ kind: "detail" });
      return;
    }
    if (compact()) {
      stack.popToRoot();
    } else if (stack.routes().length > 1) {
      stack.pop();
    } else {
      stack.setRoutes([{ kind: "detail" }]);
    }
  }

  async function saveEdit() {
    if (saving()) return;
    if (!name().trim()) {
      charactersError.set("角色名称不能为空");
      return;
    }
    const detail = characterDetail();
    const existing =
      !editingIsNew()
        ? detail && detail.avatar === editingAvatar()
          ? detail
          : characters().find(
              (character) => character.avatar === editingAvatar(),
            )
        : undefined;
    const fields: CharacterFields = {
      name: name().trim(),
      description: description(),
      personality: personality(),
      scenario: scenario(),
      first_mes: firstMes(),
      mes_example: mesExample(),
      system_prompt: systemPrompt(),
      post_history_instructions: postHistory(),
      creator_notes: creatorNotes(),
      tags: parseTags(tags()),
      alternate_greetings: alternateGreetings()
        .map((greeting) => greeting.trim())
        .filter((greeting) => greeting.length > 0),
      fav: existing?.fav === true,
    };
    saving.set(true);
    clearEditError();
    try {
      if (editingIsNew()) {
        const ok = await createCharacter(fields);
        if (ok) {
          editing.set(false);
          if (compact()) {
            const routes = stack.routes();
            if (routes[routes.length - 1]?.kind === "edit") {
              stack.replace({ kind: "detail" });
            } else {
              stack.push({ kind: "detail" });
            }
          } else if (stack.routes().length > 1) {
            stack.pop();
          } else {
            stack.setRoutes([{ kind: "detail" }]);
          }
        }
      } else {
        if (!existing) {
          charactersError.set("找不到要编辑的角色");
          return;
        }
        const ok = await updateCharacter(existing, fields);
        if (ok) {
          editing.set(false);
          stack.replace({ kind: "detail" });
        }
      }
    } finally {
      saving.set(false);
    }
  }

  async function copyCharacter(character: CharacterItem) {
    try {
      clearEditError();
      const raw = await exportCharacterJson(character);
      await Clipboard.writeText(raw);
      notice.set(`已复制角色 JSON：${character.name}`);
    } catch (error) {
      charactersError.set(`导出失败：${messageOf(error)}`);
    }
  }

  const headerStyle = {
    backgroundColor: token("card"),
    color: token("card-foreground"),
    tintColor: token("primary"),
  };

  effect(() => {
    if (!compact()) return;
    const routes = stack.routes();
    const top = routes[routes.length - 1];
    if (top && top.kind !== "list") return;
    const actions: HeaderAction[] = [
      {
        key: "characters-import",
        testID: "characters-import",
        label: importing() ? "导入中…" : "导入角色",
        icon: "import",
        disabled: importing(),
        onPress: importCharacter,
      },
      {
        key: "characters-more",
        testID: "characters-more",
        label: "更多角色操作",
        icon: "more",
        disabled: importing(),
        menu: [
          { id: "new", label: "新建角色", testID: "characters-new", icon: "add" },
          {
            id: "url",
            label: "从链接导入",
            testID: "characters-import-url",
            icon: "link",
          },
        ],
        onSelect: (id) => {
          if (id === "new") beginCreate();
          if (id === "url") void importCharacterFromUrl();
        },
      },
    ];
    return bindLibraryHeaderActions(actions);
  });

  const listView = (
<View
            class={
              compact()
                ? "flex-1 flex-col bg-card"
                : nativeSplit()
                  ? "flex-1 flex-col border-r border-border bg-card"
                  : "flex-col border-r border-border bg-card"
            }
            style={
              nativeSplit()
                ? undefined
                : { width: compact() ? "100%" : medium() ? 284 : 312 }
            }
          >
            <View class={compact() ? "gap-2 border-b border-border px-3 py-2.5" : "gap-3 border-b border-border px-4 py-4"}>
              {!compact() ? (
                <View class="flex-row items-center justify-end gap-3">
                  <View class="flex-row items-center gap-2">
                    <ActionButton
                      testID="characters-import"
                      label={importing() ? "导入中…" : "导入"}
                      tone="primary"
                      disabled={importing()}
                      onPress={importCharacter}
                    />
                    <MoreMenu
                      testID="characters-more"
                      accessibilityLabel="更多角色操作"
                      disabled={importing()}
                      items={[
                        { id: "new", label: "新建角色", testID: "characters-new" },
                        { id: "url", label: "从链接导入", testID: "characters-import-url" },
                      ]}
                      onSelect={(id) => {
                        if (id === "new") beginCreate();
                        if (id === "url") void importCharacterFromUrl();
                      }}
                    />
                  </View>
                </View>
              ) : null}
              <Input
                testID="characters-search"
                accessibilityLabel="搜索角色"
                value={query()}
                placeholder="搜索名称、作者、标签…"
                onChange={(event: { value: string }) => query.set(event.value)}
                class="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground"
              />
              <View class="flex-row flex-wrap items-center gap-2">
                <Select
                  testID="characters-tag-filter-select"
                  items={[
                    { value: "all", title: "全部标签" },
                    ...allTags().map((tag) => ({ value: tag, title: tag })),
                  ]}
                  value={tagFilter()}
                  accessibilityLabel="按标签筛选"
                  popupClass="min-w-40 rounded-xl border border-border bg-card p-1.5"
                  itemClass="group rounded-xl focus:bg-muted selected:bg-muted"
                  empty={
                    <Text class="px-3 py-3 text-center text-xs text-muted-foreground">
                      没有标签
                    </Text>
                  }
                  renderItem={(entry) => (
                    <View
                      testID={`characters-tag-option-${entry.value}`}
                      class="flex-row items-center gap-2 px-3 py-2"
                    >
                      <Text class="flex-1 text-sm text-card-foreground">
                        {entry.title}
                      </Text>
                    </View>
                  )}
                  trigger={
                    <ActionButton
                      testID="characters-tag-filter"
                      label={
                        tagFilter() === "all" ? "全部标签" : tagFilter()
                      }
                      tone="outline"
                      accessibilityLabel="按标签筛选"
                    />
                  }
                  onChange={(event) => {
                    if (event.value) tagFilter.set(event.value);
                  }}
                />
                <Select
                  testID="characters-sort-select"
                  items={[
                    { value: "name-asc", title: "名称 A→Z" },
                    { value: "name-desc", title: "名称 Z→A" },
                    { value: "fav-first", title: "收藏优先" },
                  ]}
                  value={sortMode()}
                  accessibilityLabel="角色排序"
                  popupClass="min-w-40 rounded-xl border border-border bg-card p-1.5"
                  itemClass="group rounded-xl focus:bg-muted selected:bg-muted"
                  renderItem={(entry) => (
                    <View
                      testID={`characters-sort-option-${entry.value}`}
                      class="flex-row items-center gap-2 px-3 py-2"
                    >
                      <Text class="flex-1 text-sm text-card-foreground">
                        {entry.title}
                      </Text>
                    </View>
                  )}
                  trigger={
                    <ActionButton
                      testID="characters-sort"
                      label={
                        sortMode() === "fav-first"
                          ? "收藏优先"
                          : sortMode() === "name-desc"
                            ? "名称 Z→A"
                            : "名称 A→Z"
                      }
                      tone="outline"
                      accessibilityLabel="角色排序"
                    />
                  }
                  onChange={(event) => {
                    if (event.value) sortMode.set(event.value);
                  }}
                />
              </View>
            </View>

            <View class="flex-1">
              <List
                testID="characters-list"
                each={filteredCharacters()}
                keyExtractor={(character) => character.avatar}
                estimatedItemSize={78}
                class="flex-1"
                contentClass="gap-1 p-2"
                header={
                  !ready() ? (
                    <Text class="px-2 py-4 text-xs text-muted-foreground">
                      正在读取角色列表…
                    </Text>
                  ) : characters().length === 0 ? (
                    <EmptyState
                      glyph="👤"
                      title="还没有角色"
                      class="py-10"
                    />
                  ) : filteredCharacters().length === 0 ? (
                    <EmptyState
                      glyph="⌕"
                      title="没有匹配的角色"
                      class="py-8"
                    />
                  ) : undefined
                }
              >
                {(character) => (
                    <View
                      testID={`character-list-row-${character().name}`}
                      role="button"
                      accessibilityLabel={`查看角色 ${character().name}`}
                      accessibilityState={{
                        selected:
                          !compact() &&
                          !editing() &&
                          characterDetail()?.avatar === character().avatar,
                      }}
                      onPress={() => {
                        closeCharacterBook();
                        confirmDelete.set(false);
                        editing.set(false);
                        clearEditError();
                        showRoute({ kind: "detail" });
                        void showCharacterDetail(character());
                      }}
                      class={`flex-row items-center gap-3 px-2 py-2.5 ${
                        !compact() &&
                        !editing() &&
                        characterDetail()?.avatar === character().avatar
                          ? "rounded-xl bg-muted"
                          : ""
                      }`}
                    >
                      <CharacterAvatar character={character()} size={40} />
                      <View class="flex-1 gap-0.5">
                        <Text
                          class="text-sm font-medium text-card-foreground"
                          style={{ numberOfLines: 1 }}
                        >
                          {character().name}
                        </Text>
                        <Text
                          class="text-xs text-muted-foreground"
                          style={{ numberOfLines: 1 }}
                        >
                          {character().creator || character().avatar}
                        </Text>
                        {hasText(character().description) ? (
                          <Text
                            class="text-xs text-muted-foreground"
                            style={{ numberOfLines: 1 }}
                          >
                            {characterMacroText(character().description, character().name)}
                          </Text>
                        ) : null}
                      </View>
                      <Button
                        testID={`character-favorite-${character().name}`}
                        accessibilityLabel={
                          character().fav ? "取消收藏" : "收藏角色"
                        }
                        onPress={() => void toggleCharacterFavorite(character())}
                        class="h-8 w-8 items-center justify-center rounded-lg active:opacity-70"
                      >
                        <Text
                          class={`text-base ${
                            character().fav ? "text-primary" : "text-muted-foreground"
                          }`}
                        >
                          {character().fav ? "★" : "☆"}
                        </Text>
                      </Button>
                      <Text class="text-xs text-muted-foreground">›</Text>
                    </View>
                )}
              </List>
            </View>
          </View>
  );

  const editView = (
<View class="flex-1 flex-col">
                <Scroll class="flex-1" keyboardDismissMode="on-drag" keyboardShouldPersistTaps="handled">
                  <View
                    testID="character-edit-form"
                    class={compact() ? "gap-3" : "gap-5"}
                    style={{
                      alignSelf: "center",
                      width: "100%",
                      maxWidth: 860,
                      paddingLeft: compact() ? 16 : 28,
                      paddingRight: compact() ? 16 : 28,
                      paddingTop: compact() ? 12 : 24,
                      paddingBottom: compact() ? 24 : 32,
                    }}
                  >


                    <SectionCard title="基础资料">
                      <View class={compact() ? "gap-4" : "flex-row gap-4"}>
                        <View class="flex-1">
                          <Field
                            label="名称"
                            testID="character-edit-name"
                            value={name()}
                            placeholder="角色名称"
                            onChange={(value) => name.set(value)}
                          />
                        </View>
                        <View class="flex-1">
                          <Field
                            label="标签"
                            testID="character-edit-tags"
                            value={tags()}
                            placeholder="用逗号分隔，例如：奇幻, 冒险"
                            onChange={(value) => tags.set(value)}
                          />
                        </View>
                      </View>
                      <Field
                        label="简介"
                        testID="character-edit-description"
                        value={description()}
                        multiline
                        minHeight={104}
                        onChange={(value) => description.set(value)}
                      />
                    </SectionCard>

                    <SectionCard title="角色设定">
                      <View class={compact() ? "gap-4" : "flex-row gap-4"}>
                        <View class="flex-1">
                          <Field
                            label="性格"
                            testID="character-edit-personality"
                            value={personality()}
                            multiline
                            onChange={(value) => personality.set(value)}
                          />
                        </View>
                        <View class="flex-1">
                          <Field
                            label="场景"
                            testID="character-edit-scenario"
                            value={scenario()}
                            multiline
                            onChange={(value) => scenario.set(value)}
                          />
                        </View>
                      </View>
                      <Field
                        label="开场白"
                        testID="character-edit-first-mes"
                        value={firstMes()}
                        multiline
                        onChange={(value) => firstMes.set(value)}
                      />
                      <Field
                        label="示例对话"
                        testID="character-edit-mes-example"
                        value={mesExample()}
                        multiline
                        placeholder="<START>&#10;{{user}}: 你好&#10;{{char}}: 你好呀"
                        onChange={(value) => mesExample.set(value)}
                      />
                      <View testID="character-alt-greetings-editor" class="gap-2">
                        <View class="flex-row items-center justify-between gap-2">
                          <Text class="text-xs font-medium text-muted-foreground">
                            备选开场白
                          </Text>
                          <ActionButton
                            testID="character-add-alt-greeting"
                            label="新增备选开场白"
                            tone="outline"
                            onPress={() =>
                              alternateGreetings.update((list) => [...list, ""])
                            }
                          />
                        </View>
                        {alternateGreetings().length === 0 ? (
                          <Text class="text-xs text-muted-foreground">
                            还没有备选开场白
                          </Text>
                        ) : null}
                        <Each of={alternateGreetings()} key="index">
                          {(greeting, index) => (
                            <View
                              testID={`character-alt-greeting-row-${index()}`}
                              class="gap-2 rounded-xl border border-border bg-background p-2.5"
                            >
                              <Field
                                label={`备选开场白 ${index() + 1}`}
                                testID={`character-edit-alt-greeting-${index()}`}
                                value={greeting()}
                                multiline
                                onChange={(value) =>
                                  alternateGreetings.update((list) =>
                                    list.map((item, current) =>
                                      current === index() ? value : item,
                                    ),
                                  )
                                }
                              />
                              <View class="flex-row justify-end">
                                <ActionButton
                                  testID={`character-remove-alt-greeting-${index()}`}
                                  label="删除这条"
                                  tone="ghost"
                                  onPress={() =>
                                    alternateGreetings.update((list) =>
                                      list.filter(
                                        (_, current) => current !== index(),
                                      ),
                                    )
                                  }
                                />
                              </View>
                            </View>
                          )}
                        </Each>
                      </View>
                    </SectionCard>

                    <SectionCard title="提示词与备注">
                      <Field
                        label="系统提示词"
                        testID="character-edit-system-prompt"
                        value={systemPrompt()}
                        multiline
                        onChange={(value) => systemPrompt.set(value)}
                      />
                      <Field
                        label="历史后指令"
                        testID="character-edit-post-history"
                        value={postHistory()}
                        multiline
                        onChange={(value) => postHistory.set(value)}
                      />
                      <Field
                        label="作者备注"
                        testID="character-edit-creator-notes"
                        value={creatorNotes()}
                        multiline
                        onChange={(value) => creatorNotes.set(value)}
                      />
                    </SectionCard>
                  </View>
                </Scroll>
                <View class="border-t border-border bg-card">
                  <View
                    class="gap-2"
                    style={{
                      alignSelf: "center",
                      width: "100%",
                      maxWidth: 860,
                      paddingLeft: compact() ? 16 : 28,
                      paddingRight: compact() ? 16 : 28,
                      paddingTop: 12,
                      paddingBottom: compact() ? 12 : 16,
                    }}
                  >
                    <View class="flex-row flex-wrap items-center justify-between gap-2">
                      <View class="flex-1" />
                      <View class="flex-row flex-wrap items-center gap-2">
                        <ActionButton
                          testID="cancel-edit-character"
                          label="取消"
                          tone="outline"
                          onPress={cancelEdit}
                          class={compact() ? "flex-1" : ""}
                        />
                        {nativeIOSHeader() ? null : (
                          <ActionButton
                            testID="save-character"
                            label={saving() ? "保存中…" : "保存角色"}
                            tone="primary"
                            size="md"
                            disabled={saving()}
                            onPress={() => void saveEdit()}
                            class={compact() ? "flex-1" : ""}
                          />
                        )}
                      </View>
                    </View>
                  </View>
                </View>
              </View>
  );

  const detailView = characterDetail() ? (
<Detail
                character={characterDetail()!}
                confirmDelete={confirmDelete}
                setConfirmDelete={(value) => confirmDelete.set(value)}
                onEdit={() => {
                  const current = characterDetail();
                  if (current) beginEdit(current);
                }}
                onDuplicate={() => {
                  const current = characterDetail();
                  if (current) void duplicateCharacter(current);
                }}
                onCopy={() => {
                  const current = characterDetail();
                  if (current) void copyCharacter(current);
                }}
                onEditBook={() => {
                  const current = characterDetail();
                  if (!current) return;
                  void openCharacterBook(current);
                  showRoute({ kind: "book" });
                }}
                onExportPng={() => {
                  const current = characterDetail();
                  if (current) void exportCharacterPng(current);
                }}
                onToggleFavorite={() => {
                  const current = characterDetail();
                  if (current) void toggleCharacterFavorite(current);
                }}
              />
  ) : (
<EmptyState
                glyph="✦"
                title="选择一个角色查看详情"
                class="flex-1"
              />
  );

  function renderContent(route: Route) {
    if (route.kind === "list") return listView;
    if (route.kind === "edit") return editView;
    if (route.kind === "book") return <CharacterBookEditor />;
    return detailView;
  }

  function routeTitle(route: Route): string {
    if (route.kind === "list") return "角色";
    if (route.kind === "edit") return editingIsNew() ? "新建角色" : "编辑角色";
    if (route.kind === "book") return "角色世界书";
    return characterDetail()?.name ?? "角色";
  }

  function desktopHeader(route: Route) {
    if (route.kind === "list") return undefined;
    return (
      <DesktopNavHeader
        title={routeTitle(route)}
        onBack={
          route.kind === "book"
            ? () => {
                closeCharacterBook();
                showRoute({ kind: "detail" });
              }
            : route.kind === "edit"
              ? cancelEdit
              : undefined
        }
        backTestID={
          route.kind === "book"
            ? "book-back"
            : route.kind === "edit"
              ? "edit-character-back"
              : undefined
        }
      />
    );
  }

  return (
    <View class="flex-1 flex-col bg-background">
      {nativeSplit() ? (
        <SplitView
          testID="characters-split"
          class="flex-1"
          sidebarWidth={{
            min: 240,
            ideal: medium() ? 284 : 312,
            max: 420,
          }}
          sidebar={
            <NavStack
              testID="characters-sidebar-stack"
              class="flex-1"
              state={sidebarStack}
            >
              {() => (
                <NavPage
                  testID="characters-sidebar-page"
                  title="角色"
                  headerVisible={false}
                  headerStyle={headerStyle}
                >
                  {listView}
                </NavPage>
              )}
            </NavStack>
          }
          detail={
            <NavStack
              testID="characters-detail-stack"
              class="flex-1"
              state={stack}
            >
              {(route) => (
                <NavPage
                  testID={`characters-detail-${route.kind}`}
                  title={routeTitle(route)}
                  header={desktopHeader(route)}
                  headerStyle={headerStyle}
                  onDismiss={() => {
                    if (route.kind === "book") closeCharacterBook();
                  }}
                >
                  {route.kind === "list" ? <View /> : renderContent(route)}
                </NavPage>
              )}
            </NavStack>
          }
        />
      ) : compact() ? (
        <NavStack
          testID="characters-nav"
          class="flex-1"
          state={stack}
          onChange={(event) => {
            const top = event.routes[event.routes.length - 1];
            librarySubpage.set(compact() && !!top && top.kind !== "list");
          }}
        >
          {(route) => (
            <NavPage
              testID={`characters-page-${route.kind}`}
              title={routeTitle(route)}
              headerVisible={route.kind !== "list"}
              hidesBottomBarWhenPushed={route.kind !== "list"}
              popOnBack={!(route.kind === "edit" && !editingIsNew())}
              onBackPress={() => {
                if (route.kind === "edit" && !editingIsNew()) cancelEdit();
              }}
              headerStyle={headerStyle}
              ios={
                nativeIOSHeader()
                  ? {
                      headerRightItems:
                        route.kind === "edit"
                          ? [
                              {
                                key: "save-character",
                                symbol: "checkmark",
                                label: saving() ? "保存中…" : "保存角色",
                                disabled: saving(),
                                onPress: () => void saveEdit(),
                              },
                            ]
                          : route.kind === "book"
                            ? iosSaveHeaderItems(iosHeaderAction())
                            : undefined,
                    }
                  : undefined
              }
              onDismiss={() => {
                if (route.kind === "book") closeCharacterBook();
              }}
            >
              {renderContent(route)}
            </NavPage>
          )}
        </NavStack>
      ) : (
        <View class="flex-1 flex-row">
          {listView}
          <View class="flex-1 bg-background">
            <NavStack
              testID="characters-detail-stack"
              class="flex-1"
              state={stack}
            >
              {(route) => (
                <NavPage
                  testID={`characters-detail-${route.kind}`}
                  title={routeTitle(route)}
                  header={desktopHeader(route)}
                  headerStyle={headerStyle}
                  onDismiss={() => {
                    if (route.kind === "book") closeCharacterBook();
                  }}
                >
                  {route.kind === "list" ? <View /> : renderContent(route)}
                </NavPage>
              )}
            </NavStack>
          </View>
        </View>
      )}
    </View>
  );
}
