import { Clipboard, computed, effect, List, signal, Text, token, View } from "nsh";
import { Tavern } from "tavern-nsh-native";
import { Avatar, Button, Input, TextView } from "nsh/base";
import { ListDetailLayout } from "../components/ListDetail";
import { characters, charactersError, charactersPanelStack, config, characterDetail, createCharacter, deleteCharacter, deleteGroup, duplicateCharacter, exportCharacterJson, exportCharacterPng, exportGroup, groupError, groups, groupVirtualCharacter, importCharacter, importGroup, importing, messageOf, notice, page, closeOverlay, ready, refreshGroups, selected, showCharacterDetail, startChatWith, startChatWithGreeting, startGroupChat, toggleCharacterFavorite, updateCharacter } from "../store";
import type { CharacterAsset, CharacterFields, CharacterItem, CharacterTokenStats, GroupInfo } from "../types";
import { preferences } from "../preferences";
import { CharacterAvatar } from "../components/CharacterAvatar";
import { AppIcon } from "../icons";
import { GroupEditor } from "./GroupEditor";
import { speakerModeLabel } from "../groupPresentation";
import { CharacterSpritesCard } from "../components/CharacterSpritesCard";
import { bookEditorOpen, characterBookSaveAction, closeCharacterBook, openCharacterBook } from "../characterBook";
import { CharacterBookEditor } from "./CharacterBookEditor";
import { ActionButton, AppSelect, Badge, CollapsibleCard, confirmDelete as confirmDestructiveDelete, EmptyState, Field, ItemContextMenu, MoreMenu, SectionCard, FormRow, PageScaffold, GroupCard } from "../components/ui";
import { PageFrame } from "../components/PageFrame";
import { isCompact, showListDetailRoute } from "../adaptation";
import { toastSignal } from "../toast";
import { avatarShapeClass } from "../preferences";
import { pickImport } from "../filePicker";
import { fileFilter, fileIsPng } from "../fileFormats";
import { renderMacros } from "../macros";
import { type HeaderAction } from "../headerActions";
import { isBuiltinAssistantCharacter as isRoxyCharacter } from "../roxy";
import { control, layout, surface, type, continuous } from "../styles";

function parseTags(raw: string): string[] {
  return raw
    .split(/[,，\n]/)
    .map((tag) => tag.trim())
    .filter((tag) => tag.length > 0);
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let index = 0; index < bytes.length; index += 1) {
    binary += String.fromCharCode(bytes[index]);
  }
  return btoa(binary);
}

function characterMacroText(text: string, characterName: string): string {
  return renderMacros(text, characterName, config().user_name);
}

type CharacterEntry = {
  kind: "character";
  key: string;
  name: string;
  character: CharacterItem;
};

type GroupEntry = {
  kind: "group";
  key: string;
  name: string;
  group: GroupInfo;
};

type ListEntry = CharacterEntry | GroupEntry;

function CharacterSection(props: { title: string; content: string }) {
  return (
    <GroupCard class="gap-2">
      <Text class={`${type.caption1} font-semibold text-secondary-label`}>
        {props.title}
      </Text>
      {props.content.trim() ? (
        <TextView class="text-subhead" markdown={props.content.trim()} selectable />
      ) : (
        <Text class="text-subhead text-secondary-label">暂未填写</Text>
      )}
    </GroupCard>
  );
}

function hasText(value: string | null | undefined): boolean {
  return typeof value === "string" && value.trim() !== "";
}

function Detail(props: {
  character: CharacterItem;
  tokenStats: CharacterTokenStats | null;
  onEdit: () => void;
  onDuplicate: () => void;
  onCopy: () => void;
  onEditBook: () => void;
  onExportPng: () => void;
  onToggleFavorite: () => void;
}) {
  return (
    <PageScaffold testID="character-detail" maxWidth={860}>
        <GroupCard
          class="gap-4"
          sharedElement={`character-card-${props.character.avatar}`}
        >
          <View class="flex-row flex-wrap items-start justify-between gap-4">
            <View
              class="flex-1 flex-row items-center gap-4"
              style={{ minWidth: 220 }}
            >
              <CharacterAvatar
                character={props.character}
                size={80}
                fallbackClass="bg-secondary text-secondary-foreground text-title1 font-semibold"
              />
              <View class="flex-1 gap-1">
                <Text
                  testID="character-detail-name"
                  class="text-title1 font-semibold text-foreground"
                >
                  {props.character.fav ? "★ " : ""}
                  {props.character.name}
                </Text>
                <Text class="text-footnote text-secondary-label">
                  {props.character.creator
                    ? `作者：${props.character.creator}`
                    : props.character.avatar}
                  {props.character.character_version
                    ? ` · v${props.character.character_version}`
                    : ""}
                </Text>
                {props.character.nickname?.trim() ? (
                  <Text
                    testID="character-detail-nickname"
                    class="text-footnote text-secondary-label"
                  >
                    昵称：{props.character.nickname}
                    {props.character.spec_version
                      ? ` · 角色卡 V${props.character.spec_version.split(".")[0]}`
                      : ""}
                  </Text>
                ) : null}
              </View>
            </View>
            <View class="flex-row flex-wrap items-center gap-2">
              {isRoxyCharacter(props.character) ? (
                <Text class="rounded-full bg-primary-soft px-2 py-1 text-footnote font-medium text-primary">
                  内置助手 · 不可修改
                </Text>
              ) : (
                <ActionButton
                  testID="toggle-character-favorite"
                  label={props.character.fav ? "取消收藏" : "收藏"}
                  tone={props.character.fav ? "primary" : "outline"}
                  size="md"
                  onPress={props.onToggleFavorite}
                />
              )}
              {!isRoxyCharacter(props.character) ? (
                <ActionButton
                  testID="edit-character"
                  label="编辑角色"
                  tone="outline"
                  size="md"
                  onPress={props.onEdit}
                />
              ) : null}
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
            <View class="flex-row flex-wrap gap-1.5">
              <Each of={props.character.tags} key="index">
                {(tag) => (
                  <View class="rounded-full bg-fill-tertiary px-(--space-2) py-1">
                    <Text class="text-footnote text-secondary-label">{tag()}</Text>
                  </View>
                )}
              </Each>
            </View>
          ) : null}

          {props.character.source && props.character.source.length > 0 ? (
            <View testID="character-detail-source" class="gap-1">
              <Text class="text-footnote font-medium text-secondary-label">来源</Text>
              <Each of={props.character.source} key="index">
                {(item) => (
                  <Text class="text-footnote text-secondary-label">
                    {item()}
                  </Text>
                )}
              </Each>
            </View>
          ) : null}

          {props.character.creator_notes_multilingual &&
          Object.keys(props.character.creator_notes_multilingual).length > 0 ? (
            <CollapsibleCard
              title={`多语言作者备注（${Object.keys(props.character.creator_notes_multilingual).length}）`}
              toggleTestID="toggle-character-multilingual"
            >
              <View testID="character-multilingual-notes" class="gap-2">
                {Object.entries(props.character.creator_notes_multilingual).map(
                  ([language, text]) => (
                    <View class="gap-1 rounded-control bg-fill-tertiary p-3" style={continuous}>
                      <Text class="text-footnote font-medium text-card-foreground">
                        {language}
                      </Text>
                      <Text class="text-footnote text-secondary-label">
                        {text}
                      </Text>
                    </View>
                  ),
                )}
              </View>
            </CollapsibleCard>
          ) : null}

          {props.tokenStats ? (
            <View
              testID="character-token-stats"
              class="gap-1 rounded-control bg-fill-tertiary p-3"
              style={continuous}
            >
              <Text class="text-footnote font-medium text-card-foreground">
                角色 Token 估算：{props.tokenStats.total_tokens}
                {config().context_window
                  ? ` / ${config().context_window}（${Math.round(
                      (props.tokenStats.total_tokens / config().context_window!) * 100,
                    )}%）`
                  : ""}
              </Text>
              <Text class="text-footnote text-secondary-label">
                {props.tokenStats.fields
                  .filter((item) => item.tokens > 0)
                  .map((item) => `${item.field} ${item.tokens}`)
                  .join(" · ")}
              </Text>
            </View>
          ) : null}

          {props.character.assets && props.character.assets.length > 0 ? (
            <CollapsibleCard
              title={`角色卡资产（${props.character.assets.length}）`}
              toggleTestID="toggle-character-assets"
            >
              <View testID="character-card-assets" class="gap-2">
                <Each
                  of={props.character.assets}
                  key={(asset) => `${asset.type}-${asset.name}-${asset.uri}`}
                >
                  {(asset, index) => (
                    <View class="gap-1 rounded-control bg-fill-tertiary p-3" style={continuous}>
                      <Text class="text-footnote font-medium text-card-foreground">
                        {asset().type} · {asset().name || `asset-${index() + 1}`} ·{" "}
                        {asset().ext || "bin"}
                      </Text>
                      <Text
                        class="text-footnote text-secondary-label"
                        style={{ numberOfLines: 2 }}
                      >
                        {asset().uri}
                      </Text>
                    </View>
                  )}
                </Each>
              </View>
            </CollapsibleCard>
          ) : null}

          <View class="gap-3 border-t-[0.5px] border-separator pt-4">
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
                  ...(!isRoxyCharacter(props.character)
                    ? [
                        {
                          id: "delete",
                          label: "删除角色",
                          testID: "delete-character",
                          destructive: true,
                        },
                      ]
                    : []),
                ]}
                onSelect={(id) => {
                  if (id === "duplicate") props.onDuplicate();
                  if (id === "copy") props.onCopy();
                  if (id === "png") props.onExportPng();
                  if (id === "delete") {
                    void confirmDestructiveDelete({
                      title: "删除角色",
                      description: `删除「${props.character.name}」及其聊天记录后无法恢复。`,
                    }).then((ok) => {
                      if (ok) void deleteCharacter(props.character);
                    });
                  }
                }}
              />
            </View>
          </View>
        </GroupCard>

        <CharacterSpritesCard character={props.character} />

        <View class="gap-3">
          <Text class={`${type.section} px-1`}>角色设定</Text>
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
          <Text class={`${type.section} px-1`}>开场与示例</Text>
          {hasText(props.character.first_mes) ? (
            <CharacterSection
              title="开场白"
              content={characterMacroText(props.character.first_mes, props.character.name)}
            />
          ) : null}
          {props.character.alternate_greetings.length > 0 ? (
            <GroupCard class="gap-3">
              <View class="flex-row items-center justify-between gap-2">
                <Text class="text-subhead font-semibold text-card-foreground">
                  备选开场白
                </Text>
                <Badge tone="muted">
                  <Text class="text-footnote">
                    {props.character.alternate_greetings.length} 条
                  </Text>
                </Badge>
              </View>
              <Each of={props.character.alternate_greetings} key="index">
                {(greeting, index) => (
                  <View
                    testID={`alternate-greeting-${index()}`}
                    class="gap-(--space-3) rounded-control bg-fill-tertiary p-(--space-4)"
                    style={continuous}
                  >
                    <Text class="text-footnote font-medium text-secondary-label">
                      开场白 {index() + 1}
                    </Text>
                    <TextView
                      class="text-subhead"
                      markdown={characterMacroText(greeting(), props.character.name)}
                      selectable
                    />
                    <ActionButton
                      testID={`use-alternate-greeting-${index()}`}
                      label="用这句开场白聊天"
                      tone="primary"
                      fullWidth
                      onPress={() =>
                        void startChatWithGreeting(props.character, greeting())
                      }
                    />
                  </View>
                )}
              </Each>
            </GroupCard>
          ) : null}
          {props.character.group_only_greetings &&
          props.character.group_only_greetings.length > 0 ? (
            <GroupCard class="gap-3">
              <Text class="text-subhead font-semibold text-card-foreground">
                群聊专用开场白
              </Text>
              <Each
                of={props.character.group_only_greetings}
                key="index"
              >
                {(greeting, index) => (
                  <View
                    testID={`group-only-greeting-${index()}`}
                    class="rounded-control bg-fill-tertiary p-3"
                    style={continuous}
                  >
                    <Text class="text-footnote font-medium text-secondary-label">
                      群聊开场白 {index() + 1}
                    </Text>
                    <TextView
                      class="text-subhead"
                      markdown={characterMacroText(
                        greeting(),
                        props.character.nickname?.trim() || props.character.name,
                      )}
                      selectable
                    />
                  </View>
                )}
              </Each>
            </GroupCard>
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
    </PageScaffold>
  );
}

const charactersListQuery = signal("");

export function CharactersPage() {
  void refreshGroups();
  const query = charactersListQuery;
  const editing = signal(false);
  const editingIsNew = signal(false);
  const editingAvatar = signal("");
  const avatarBytes = signal<Uint8Array | null>(null);
  const avatarPreview = signal("");
  const avatarFileName = signal("");
  const avatarPicking = signal(false);
  const saving = signal(false);
  type Route = import("../store").CharacterPanelRoute;
  const stack = charactersPanelStack;

  toastSignal(() => notice(), () => notice.set(""), {
    testID: "characters-notice",
    when: () => page() === "panel",
  });

  toastSignal(() => charactersError(), () => charactersError.set(""), {
    tone: "error",
    testID: "characters-page-error",
    when: () => page() === "panel",
  });

  toastSignal(() => groupError(), () => groupError.set(""), {
    tone: "error",
    testID: "group-error",
    when: () => page() === "panel",
  });

  function showRoute(route: Route) {
    showListDetailRoute(stack, route, {
      primaryKind: route.kind === "group" ? "group" : "detail",
    });
  }

  function openNewGroup() {
    closeCharacterBook();
    editing.set(false);
    clearEditError();
    showRoute({ kind: "group", groupId: null });
  }

  function openGroup(group: GroupInfo) {
    closeCharacterBook();
    editing.set(false);
    clearEditError();
    showRoute({ kind: "group", groupId: group.id });
  }

  function closeGroupEditor() {
    if (isCompact()) {
      const routes = stack.routes();
      if (routes.length > 1) stack.pop();
      else stack.setRoutes([{ kind: "list" }]);
      return;
    }
    stack.setRoutes([{ kind: "detail" }]);
  }

  async function importGroupFile() {
    try {
      const picked = await pickImport({
        title: "导入群聊",
        filters: [fileFilter("group")],
      });
      if (!picked) return;
      const text = new TextDecoder().decode(picked.bytes);
      await importGroup(text);
    } catch (error) {
      if (!groupError()) {
        groupError.set(`导入群聊失败：${messageOf(error)}`);
      }
    }
  }

  async function removeGroup(group: GroupInfo) {
    const ok = await confirmDestructiveDelete({
      title: "删除群聊",
      description: `将删除群聊「${group.name}」及其聊天记录，无法恢复。`,
    });
    if (ok) await deleteGroup(group.id);
  }

  async function exportGroupClipboard(group: GroupInfo) {
    try {
      const json = await exportGroup(group);
      await Clipboard.writeText(json);
      notice.set(`群聊已导出到剪贴板：${group.name}`);
    } catch (error) {
      groupError.set(`导出群聊失败：${messageOf(error)}`);
    }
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
  const nickname = signal("");
  const groupOnlyGreetings = signal<string[]>([]);
  const source = signal("");
  const multilingualNotes = signal<{ language: string; text: string }[]>([]);
  const assets = signal<CharacterAsset[]>([]);
  const tokenStats = signal<CharacterTokenStats | null>(null);
  const tagFolder = signal("all");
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

  const activeFolder = computed(() => {
    const id = tagFolder();
    if (id === "all") return null;
    return (preferences().tag_folders ?? []).find((folder) => folder.id === id) ?? null;
  });

  const filteredCharacters = computed(() => {
    const needle = query().trim().toLowerCase();
    const activeTag = tagFilter();
    const folder = activeFolder();
    let list = characters().filter((character) => {
      if (activeTag !== "all" && !(character.tags ?? []).includes(activeTag)) {
        return false;
      }
      if (
        folder &&
        !(character.tags ?? []).some((tag) => folder.tags.includes(tag))
      ) {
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

  const filteredEntries = computed<ListEntry[]>(() => {
    const needle = query().trim().toLowerCase();
    const activeTag = tagFilter();
    const folder = activeFolder();
    const rows: ListEntry[] = filteredCharacters().map((character) => ({
      kind: "character",
      key: `character:${character.avatar}`,
      name: character.name,
      character,
    }));
    if (activeTag === "all" && !folder) {
      for (const group of groups()) {
        if (needle) {
          const memberNames = group.members
            .map((member) => member.name || member.character)
            .join(" ")
            .toLowerCase();
          if (
            !group.name.toLowerCase().includes(needle) &&
            !memberNames.includes(needle)
          ) {
            continue;
          }
        }
        rows.push({
          kind: "group",
          key: `group:${group.id}`,
          name: group.name,
          group,
        });
      }
    }
    const mode = sortMode();
    return [...rows].sort((left, right) => {
      const leftFav =
        left.kind === "character"
          ? left.character.fav === true
          : left.group.fav === true;
      const rightFav =
        right.kind === "character"
          ? right.character.fav === true
          : right.group.fav === true;
      if (mode === "fav-first") {
        const favDelta = Number(rightFav) - Number(leftFav);
        if (favDelta !== 0) return favDelta;
        return left.name.localeCompare(right.name, "zh");
      }
      if (mode === "name-desc") return right.name.localeCompare(left.name, "zh");
      return left.name.localeCompare(right.name, "zh");
    });
  });

  function clearEditError() {
    charactersError.set("");
  }

  const editingCharacter = computed(() => {
    const avatar = editingAvatar();
    if (!avatar) return null;
    const detail = characterDetail();
    if (detail?.avatar === avatar) return detail;
    return characters().find((character) => character.avatar === avatar) ?? null;
  });

  function resetAvatarDraft() {
    avatarBytes.set(null);
    avatarPreview.set("");
    avatarFileName.set("");
    avatarPicking.set(false);
  }

  async function chooseCharacterAvatar() {
    if (avatarPicking()) return;
    try {
      avatarPicking.set(true);
      clearEditError();
      const picked = await pickImport({
        title: "选择角色头像",
        filters: [fileFilter("character_avatar")],
      });
      if (!picked) return;
      if (!fileIsPng(picked.bytes)) {
        charactersError.set("角色头像仅支持 PNG 图片");
        return;
      }
      avatarBytes.set(picked.bytes);
      avatarPreview.set(`data:image/png;base64,${bytesToBase64(picked.bytes)}`);
      avatarFileName.set(picked.name);
    } catch (error) {
      charactersError.set(`选择头像失败：${messageOf(error)}`);
    } finally {
      avatarPicking.set(false);
    }
  }

  function beginCreate() {
    closeCharacterBook();
    clearEditError();
    notice.set("");
    editingIsNew.set(true);
    editingAvatar.set("");
    resetAvatarDraft();
    name.set("");
    description.set("");
    personality.set("");
    scenario.set("");
    firstMes.set("");
    mesExample.set("");
    systemPrompt.set("");
    postHistory.set("");
    creatorNotes.set("");
    nickname.set("");
    groupOnlyGreetings.set([]);
    source.set("");
    multilingualNotes.set([]);
    assets.set([]);
    tags.set("");
    alternateGreetings.set([]);
    editing.set(true);
    showRoute({ kind: "edit" });
  }

  function beginEdit(character: CharacterItem) {
    closeCharacterBook();
    clearEditError();
    notice.set("");
    editingIsNew.set(false);
    editingAvatar.set(character.avatar);
    resetAvatarDraft();
    name.set(character.name);
    description.set(character.description);
    personality.set(character.personality);
    scenario.set(character.scenario);
    firstMes.set(character.first_mes);
    mesExample.set(character.mes_example);
    systemPrompt.set(character.system_prompt);
    postHistory.set(character.post_history_instructions);
    creatorNotes.set(character.creator_notes);
    nickname.set(character.nickname ?? "");
    groupOnlyGreetings.set([...(character.group_only_greetings ?? [])]);
    source.set((character.source ?? []).join("\n"));
    multilingualNotes.set(
      Object.entries(character.creator_notes_multilingual ?? {}).map(
        ([language, text]) => ({ language, text }),
      ),
    );
    assets.set((character.assets ?? []).map((asset) => ({ ...asset })));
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
    if (isCompact()) {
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
      nickname: nickname().trim(),
      group_only_greetings: groupOnlyGreetings()
        .map((greeting) => greeting.trim())
        .filter((greeting) => greeting.length > 0),
      source: source()
        .split(/\r?\n/)
        .map((item) => item.trim())
        .filter((item) => item.length > 0),
      creator_notes_multilingual: Object.fromEntries(
        multilingualNotes()
          .map((item) => [item.language.trim(), item.text] as const)
          .filter(([language]) => language.length > 0),
      ),
      assets: assets()
        .map((asset) => ({
          type: asset.type.trim(),
          uri: asset.uri.trim(),
          name: asset.name.trim(),
          ext: asset.ext.trim(),
        }))
        .filter((asset) => asset.type.length > 0 || asset.uri.length > 0),
      fav: existing?.fav === true,
    };
    saving.set(true);
    clearEditError();
    try {
      if (editingIsNew()) {
        const ok = await createCharacter(fields, avatarBytes());
        if (ok) {
          editing.set(false);
          if (isCompact()) {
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
        const ok = await updateCharacter(existing, fields, avatarBytes());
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

  let tokenStatsSeq = 0;
  effect(() => {
    const current = characterDetail();
    if (!current) {
      tokenStats.set(null);
      return;
    }
    const seq = ++tokenStatsSeq;
    try {
      const raw = Tavern.characterTokenStats(JSON.stringify(current));
      if (seq !== tokenStatsSeq) return;
      tokenStats.set(JSON.parse(raw) as CharacterTokenStats);
    } catch {
      if (seq === tokenStatsSeq) tokenStats.set(null);
    }
  });

  function charactersListActions(): HeaderAction[] {
    return [
      {
        key: "characters-import",
        testID: "characters-import",
        label: importing() ? "导入中…" : "导入角色",
        icon: "import",
        disabled: importing(),
        onPress: importCharacter,
      },
      {
        key: "characters-new",
        testID: "characters-new",
        label: "新建角色",
        icon: "add",
        onPress: beginCreate,
      },
      {
        key: "groups-new",
        testID: "group-new",
        label: "新建群聊",
        icon: "add",
        onPress: openNewGroup,
      },
    ];
  }

  function characterEditSaveAction(): HeaderAction {
    return {
      key: "save-character",
      testID: "save-character",
      label: saving() ? "保存中…" : "保存角色",
      icon: "save",
      disabled: saving(),
      onPress: () => void saveEdit(),
    };
  }

  const listView = (
    <>
            <View class="gap-3 border-b-[0.5px] border-separator bg-background px-4 py-(--space-4)">
              {!isCompact() ? (
                <View class="flex-row flex-wrap items-center gap-2">
                  <ActionButton
                    testID="characters-import"
                    label={importing() ? "导入中…" : "导入角色"}
                    tone="outline"
                    disabled={importing()}
                    onPress={importCharacter}
                  />
                  <ActionButton
                    testID="group-import"
                    label="导入群聊"
                    tone="outline"
                    onPress={() => void importGroupFile()}
                  />
                  <ActionButton
                    testID="characters-new"
                    label="新建角色"
                    tone="primary"
                    onPress={beginCreate}
                  />
                  <ActionButton
                    testID="group-new"
                    label="新建群聊"
                    tone="primary"
                    onPress={openNewGroup}
                  />
                </View>
              ) : null}
              <View class={control.search} style={continuous}>
                <AppIcon name="search" size={16} color={token("secondary-label")} />
                <Input
                  testID="characters-search"
                  accessibilityLabel="搜索角色"
                  value={query()}
                  placeholder="搜索名称、作者、标签…"
                  onChange={(event: { value: string }) => query.set(event.value)}
                  class="flex-1 border-0 bg-transparent px-0 py-0 text-body text-foreground"
                />
              </View>
              <View class="flex-row flex-wrap items-center gap-2">
                {(preferences().tag_folders ?? []).length > 0 ? (
                  <AppSelect
                    testID="characters-folder-filter-select"
                    triggerTestID="characters-folder-filter"
                    pickerTitle="按标签文件夹筛选"
                    items={[
                      { value: "all", title: "全部文件夹" },
                      ...(preferences().tag_folders ?? []).map((folder) => ({
                        value: folder.id,
                        title: folder.name,
                      })),
                    ]}
                    value={tagFolder()}
                    accessibilityLabel="按标签文件夹筛选"
                    placeholder="全部文件夹"
                    onChange={(event) => {
                      if (event.value) tagFolder.set(event.value);
                    }}
                  />
                ) : null}
                <AppSelect
                  testID="characters-tag-filter-select"
                  triggerTestID="characters-tag-filter"
                  pickerTitle="按标签筛选"
                  items={[
                    { value: "all", title: "全部标签" },
                    ...allTags().map((tag) => ({ value: tag, title: tag })),
                  ]}
                  value={tagFilter()}
                  accessibilityLabel="按标签筛选"
                  placeholder="全部标签"
                  empty={
                    <Text class="px-4 py-6 text-center text-subhead text-secondary-label">
                      没有标签
                    </Text>
                  }
                  onChange={(event) => {
                    if (event.value) tagFilter.set(event.value);
                  }}
                />
                <AppSelect
                  testID="characters-sort-select"
                  triggerTestID="characters-sort"
                  pickerTitle="角色排序"
                  items={[
                    { value: "name-asc", title: "名称 A→Z" },
                    { value: "name-desc", title: "名称 Z→A" },
                    { value: "fav-first", title: "收藏优先" },
                  ]}
                  value={sortMode()}
                  accessibilityLabel="角色排序"
                  placeholder="名称 A→Z"
                  onChange={(event) => {
                    if (event.value) sortMode.set(event.value);
                  }}
                />
              </View>
            </View>

            <View class="flex-1 bg-background">
              <List
                testID="characters-list"
                each={filteredEntries()}
                keyExtractor={(entry) => entry.key}
                estimatedItemSize={78}
                class="flex-1"
                contentClass="pb-4"
                separator={<View class={surface.insetSeparator} />}
                header={
                  !ready() ? (
                    <Text class="px-2 py-4 text-footnote text-secondary-label">
                      正在读取角色列表…
                    </Text>
                  ) : characters().length === 0 && groups().length === 0 ? (
                    <EmptyState
                      icon="person"
                      title="还没有角色或群聊"
                      class="py-10"
                    />
                  ) : filteredEntries().length === 0 ? (
                    <EmptyState
                      icon="search"
                      title="没有匹配的角色"
                      class="py-8"
                    />
                  ) : undefined
                }
              >
                {(entry) => {
                  const character = () => {
                    const item = entry();
                    return item.kind === "character" ? item.character : null;
                  };
                  const group = () => {
                    const item = entry();
                    return item.kind === "group" ? item.group : null;
                  };
                  return (
                    <>
                      {character() ? (
                        <ItemContextMenu
                          testID={`character-context-menu-${character()!.name}`}
                          preview={
                            <GroupCard class="w-72 gap-(--space-2)">
                              <View class="flex-row items-center gap-3">
                                <CharacterAvatar character={character()!} size={48} />
                                <View class="flex-1 gap-0.5">
                                  <Text class="text-headline font-semibold text-card-foreground">
                                    {character()!.name}
                                  </Text>
                                  <Text class="text-caption1 text-secondary-label">
                                    {character()!.creator || character()!.avatar}
                                  </Text>
                                </View>
                              </View>
                              {hasText(character()!.description) ? (
                                <Text
                                  class="text-footnote text-secondary-label"
                                  style={{ numberOfLines: 3 }}
                                >
                                  {characterMacroText(
                                    character()!.description,
                                    character()!.name,
                                  )}
                                </Text>
                              ) : null}
                            </GroupCard>
                          }
                          actions={[
                            { id: "start", label: "开始聊天", testID: `character-context-start-${character()!.name}` },
                            {
                              id: "favorite",
                              label: character()!.fav ? "取消收藏" : "收藏角色",
                              testID: `character-context-favorite-${character()!.name}`,
                            },
                            { id: "duplicate", label: "复制角色", testID: `character-context-duplicate-${character()!.name}` },
                            { id: "copy", label: "复制 JSON", testID: `character-context-copy-${character()!.name}` },
                            { id: "png", label: "导出 PNG", testID: `character-context-png-${character()!.name}` },
                            ...(!isRoxyCharacter(character()!)
                              ? [
                                  {
                                    id: "delete",
                                    label: "删除角色…",
                                    testID: `character-context-delete-${character()!.name}`,
                                    destructive: true,
                                  },
                                ]
                              : []),
                          ]}
                          onSelect={(id) => {
                            const current = character();
                            if (!current) return;
                            if (id === "start") void startChatWith(current);
                            if (id === "favorite") void toggleCharacterFavorite(current);
                            if (id === "duplicate") void duplicateCharacter(current);
                            if (id === "copy") void copyCharacter(current);
                            if (id === "png") void exportCharacterPng(current);
                            if (id === "delete") {
                              void confirmDestructiveDelete({
                                title: "删除角色",
                                description: `删除「${current.name}」及其聊天记录后无法恢复。`,
                              }).then((ok) => {
                                if (ok) void deleteCharacter(current);
                              });
                            }
                          }}
                          trigger={
                          <View
                            sharedElement={`character-card-${character()!.avatar}`}
                            class="min-h-12 flex-row items-center gap-3 px-4 py-(--space-2)"
                          >
                            <ItemContextMenu
                              testID={`character-context-menu-${character()!.name}`}
                              actions={[
                                { id: "start", label: "开始聊天", testID: `character-context-start-${character()!.name}` },
                                {
                                  id: "favorite",
                                  label: character()!.fav ? "取消收藏" : "收藏角色",
                                  testID: `character-context-favorite-${character()!.name}`,
                                },
                                { id: "duplicate", label: "复制角色", testID: `character-context-duplicate-${character()!.name}` },
                                { id: "copy", label: "复制 JSON", testID: `character-context-copy-${character()!.name}` },
                                { id: "png", label: "导出 PNG", testID: `character-context-png-${character()!.name}` },
                                ...(!isRoxyCharacter(character()!)
                                  ? [
                                      {
                                        id: "delete",
                                        label: "删除角色…",
                                        testID: `character-context-delete-${character()!.name}`,
                                        destructive: true,
                                      },
                                    ]
                                  : []),
                              ]}
                              onSelect={(id) => {
                                const current = character();
                                if (!current) return;
                                if (id === "start") void startChatWith(current);
                                if (id === "favorite") void toggleCharacterFavorite(current);
                                if (id === "duplicate") void duplicateCharacter(current);
                                if (id === "copy") copyCharacter(current);
                                if (id === "png") exportCharacterPng(current);
                                if (id === "delete") {
                                  void confirmDestructiveDelete({
                                    title: "删除角色",
                                    description: `删除「${current.name}」及其聊天记录后无法恢复。`,
                                  }).then((ok) => {
                                    if (ok) void deleteCharacter(current);
                                  });
                                }
                              }}
                              trigger={
                                <Button
                                  testID={`character-list-row-${character()!.name}`}
                                  accessibilityLabel={`查看角色 ${character()!.name}`}
                                  selected={
                                    !isCompact() &&
                                    !editing() &&
                                    characterDetail()?.avatar ===
                                      character()!.avatar
                                  }
                                  onPress={() => {
                                    closeCharacterBook();
                                    editing.set(false);
                                    clearEditError();
                                    showRoute({ kind: "detail" });
                                    void showCharacterDetail(character()!);
                                  }}
                                  class={`min-h-12 flex-1 flex-row items-center gap-3 active:opacity-75 ${
                                    !isCompact() &&
                                    !editing() &&
                                    characterDetail()?.avatar === character()!.avatar
                                      ? "bg-selection"
                                      : ""
                                  }`}
                                >
                                  <CharacterAvatar character={character()!} size={40} />
                                  <View class="flex-1 gap-0.5">
                                    <Text
                                      class={`${type.subhead} font-semibold text-card-foreground`}
                                      style={{ numberOfLines: 1 }}
                                    >
                                      {character()!.name}
                                    </Text>
                                    <Text
                                      class="text-footnote text-secondary-label"
                                      style={{ numberOfLines: 1 }}
                                    >
                                      {character()!.creator || character()!.avatar}
                                    </Text>
                                  </View>
                                </Button>
                              }
                            />
                            <Button
                              testID={`character-favorite-${character()!.name}`}
                              accessibilityLabel={
                                character()!.fav ? "取消收藏" : "收藏角色"
                              }
                              onPress={() =>
                                void toggleCharacterFavorite(character()!)
                              }
                              class="h-10 w-10 items-center justify-center rounded-full active:opacity-70"
                            >
                              <AppIcon
                                name="star"
                                size={18}
                                color={token(
                                  character()!.fav ? "primary" : "tertiary-label",
                                )}
                              />
                            </Button>
                          </View>
                          }
                        />
                      ) : group() ? (
                        <ItemContextMenu
                          testID={`group-context-menu-${group()!.id}`}
                          actions={[
                            { id: "start", label: "开始群聊", testID: `group-context-start-${group()!.id}` },
                            { id: "edit", label: "编辑群聊", testID: `group-context-edit-${group()!.id}` },
                            { id: "export", label: "导出 JSON", testID: `group-context-export-${group()!.id}` },
                            {
                              id: "delete",
                              label: "删除群聊…",
                              testID: `group-context-delete-${group()!.id}`,
                              destructive: true,
                            },
                          ]}
                          onSelect={(id) => {
                            const current = group();
                            if (!current) return;
                            if (id === "start") void startGroupChat(current);
                            if (id === "edit") openGroup(current);
                            if (id === "export") void exportGroupClipboard(current);
                            if (id === "delete") void removeGroup(current);
                          }}
                          trigger={
                          <View
                          testID={`group-row-${group()!.id}`}
                          class="min-h-12 flex-row items-center gap-3 px-4 py-(--space-2)"
                        >
                          <Button
                            accessibilityLabel={`编辑群聊 ${group()!.name}`}
                            class="flex-1 flex-row items-center gap-3"
                            onPress={() => openGroup(group()!)}
                          >
                            <CharacterAvatar
                              character={groupVirtualCharacter(group()!)}
                              size={40}
                            />
                            <View class="flex-1 gap-0.5">
                              <View class="flex-row items-center gap-2">
                                <Text
                                  class="text-subhead font-medium text-card-foreground"
                                  style={{ numberOfLines: 1 }}
                                >
                                  {group()!.name}
                                </Text>
                                <Badge tone="muted">
                                  <Text class="text-caption2">
                                    {speakerModeLabel(group()!.speaker_mode)}
                                  </Text>
                                </Badge>
                              </View>
                              <Text
                                class="text-footnote text-secondary-label"
                                style={{ numberOfLines: 1 }}
                              >
                                成员：
                                {group()!
                                  .members.map(
                                    (member) =>
                                      `${member.name || member.character}${
                                        member.muted ? "（静音）" : ""
                                      }`,
                                  )
                                  .join("、")}
                              </Text>
                            </View>
                          </Button>
                          <ActionButton
                            testID={`group-start-${group()!.id}`}
                            label="开始群聊"
                            accessibilityLabel={`开始群聊 ${group()!.name}`}
                            tone="primary"
                            onPress={() => void startGroupChat(group()!)}
                          />
                          <MoreMenu
                            testID={`group-more-${group()!.id}`}
                            accessibilityLabel={`更多群聊操作 ${group()!.name}`}
                            items={[
                              {
                                id: "edit",
                                label: "编辑群聊",
                                testID: `group-edit-${group()!.id}`,
                              },
                              {
                                id: "export",
                                label: "导出 JSON",
                                testID: `group-export-${group()!.id}`,
                              },
                              {
                                id: "delete",
                                label: "删除群聊",
                                testID: `group-delete-${group()!.id}`,
                                destructive: true,
                              },
                            ]}
                            onSelect={(id) => {
                              const current = group();
                              if (!current) return;
                              if (id === "edit") openGroup(current);
                              if (id === "export") {
                                void exportGroupClipboard(current);
                              }
                              if (id === "delete") void removeGroup(current);
                            }}
                          />
                        </View>
                          }
                        />
                      ) : null}
                    </>
                  );
                }}
              </List>
            </View>
    </>
  );

  const editView = (
    <PageScaffold
      testID="character-edit-form"
      maxWidth={860}
      footer={
        <View class="flex-row items-center gap-2">
          <ActionButton
            testID="cancel-edit-character"
            label="取消"
            tone="outline"
            onPress={cancelEdit}
            class={isCompact() ? "flex-1" : ""}
          />
        </View>
      }
    >
      <SectionCard title="基础资料">
                      <View
                        testID="character-avatar-editor"
                        class="flex-row flex-wrap items-center gap-4 rounded-control bg-fill-tertiary p-3"
                        style={continuous}
                      >
                        {editingIsNew() ? (
                          <Avatar
                            testID="character-avatar-preview"
                            src={avatarPreview() || null}
                            name={name() || "新角色"}
                            class={`shrink-0 overflow-hidden ${avatarShapeClass()}`}
                            style={{ ...continuous, width: 72, height: 72 }}
                            imageClass="h-full w-full"
                            fallbackClass="bg-secondary text-secondary-foreground text-title1 font-semibold"
                          />
                        ) : editingCharacter() ? (
                          <CharacterAvatar
                            testID="character-avatar-preview"
                            character={editingCharacter()!}
                            overrideSrc={avatarPreview() || null}
                            size={72}
                            fallbackClass="bg-secondary text-secondary-foreground text-title1 font-semibold"
                          />
                        ) : null}
                        <View class="flex-1 gap-1.5" style={{ minWidth: 180 }}>
                          <Text class="text-footnote font-medium text-secondary-label">
                            角色头像
                          </Text>
                          {avatarFileName() ? (
                            <Text class="text-footnote text-secondary-label">
                              已选择：{avatarFileName()}
                            </Text>
                          ) : null}
                          <View class="flex-row flex-wrap items-center gap-2">
                            <ActionButton
                              testID="character-avatar-pick"
                              label={avatarPicking() ? "选择中…" : "上传头像"}
                              tone="outline"
                              disabled={avatarPicking()}
                              onPress={() => void chooseCharacterAvatar()}
                            />
                            {avatarBytes() ? (
                              <ActionButton
                                testID="character-avatar-reset"
                                label="取消更换"
                                tone="ghost"
                                onPress={() => {
                                  avatarBytes.set(null);
                                  avatarPreview.set("");
                                  avatarFileName.set("");
                                }}
                              />
                            ) : null}
                          </View>
                        </View>
                      </View>
                      <FormRow gap="lg">
                        <View class="flex-1">
                          <Field
                            inline
                            label="名称"
                            testID="character-edit-name"
                            value={name()}
                            placeholder="角色名称"
                            onChange={(value) => name.set(value)}
                          />
                        </View>
                        <View class="flex-1">
                          <Field
                            inline
                            label="标签"
                            testID="character-edit-tags"
                            value={tags()}
                            placeholder="用逗号分隔"
                            onChange={(value) => tags.set(value)}
                          />
                        </View>
                      </FormRow>
                      <Field
                        label="昵称"
                        testID="character-edit-nickname"
                        value={nickname()}
                        placeholder="可选"
                        onChange={(value) => nickname.set(value)}
                      />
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
                      <FormRow gap="lg">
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
                      </FormRow>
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
                          <Text class="text-footnote font-medium text-secondary-label">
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
                          <Text class="text-footnote text-secondary-label">
                            还没有备选开场白
                          </Text>
                        ) : null}
                        <Each of={alternateGreetings()} key="index">
                          {(greeting, index) => (
                            <View
                              testID={`character-alt-greeting-row-${index()}`}
                              class="gap-2 rounded-control bg-fill-tertiary p-(--space-3)"
                              style={continuous}
                            >
                              <View class="flex-row items-center justify-between gap-2">
                                <Text class={`${type.footnote} font-medium text-secondary-label`}>
                                  备选开场白 {index() + 1}
                                </Text>
                                <ActionButton
                                  testID={`character-remove-alt-greeting-${index()}`}
                                  label="删除这条"
                                  icon="delete"
                                  hideLabel
                                  tone="ghost"
                                  class="h-11 w-11 rounded-full px-0"
                                  onPress={() =>
                                    alternateGreetings.update((list) =>
                                      list.filter(
                                        (_, current) => current !== index(),
                                      ),
                                    )
                                  }
                                />
                              </View>
                              <Field
                                label={`备选开场白 ${index() + 1}`}
                                hideLabel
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
                            </View>
                          )}
                        </Each>
                      </View>
                      <View testID="character-group-greetings-editor" class="gap-2">
                        <View class="flex-row items-center justify-between gap-2">
                          <Text class="text-footnote font-medium text-secondary-label">
                            群聊专用开场白
                          </Text>
                          <ActionButton
                            testID="character-add-group-greeting"
                            label="新增群聊开场白"
                            tone="outline"
                            onPress={() =>
                              groupOnlyGreetings.update((list) => [...list, ""])
                            }
                          />
                        </View>
                        {groupOnlyGreetings().length === 0 ? (
                          <Text class="text-footnote text-secondary-label">
                            还没有群聊专用开场白
                          </Text>
                        ) : null}
                        <Each of={groupOnlyGreetings()} key="index">
                          {(greeting, index) => (
                            <View
                              testID={`character-group-greeting-row-${index()}`}
                              class="gap-2 rounded-control bg-fill-tertiary p-(--space-3)"
                              style={continuous}
                            >
                              <View class="flex-row items-center justify-between gap-2">
                                <Text class={`${type.footnote} font-medium text-secondary-label`}>
                                  群聊开场白 {index() + 1}
                                </Text>
                                <ActionButton
                                  testID={`character-remove-group-greeting-${index()}`}
                                  label="删除这条"
                                  icon="delete"
                                  hideLabel
                                  tone="ghost"
                                  class="h-11 w-11 rounded-full px-0"
                                  onPress={() =>
                                    groupOnlyGreetings.update((list) =>
                                      list.filter(
                                        (_, current) => current !== index(),
                                      ),
                                    )
                                  }
                                />
                              </View>
                              <Field
                                label={`群聊开场白 ${index() + 1}`}
                                hideLabel
                                testID={`character-edit-group-greeting-${index()}`}
                                value={greeting()}
                                multiline
                                onChange={(value) =>
                                  groupOnlyGreetings.update((list) =>
                                    list.map((item, current) =>
                                      current === index() ? value : item,
                                    ),
                                  )
                                }
                              />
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
                      <Field
                        label="来源"
                        testID="character-edit-source"
                        value={source()}
                        multiline
                        minHeight={60}
                        onChange={(value) => source.set(value)}
                      />
                      <View testID="character-multilingual-editor" class="gap-2">
                        <View class="flex-row items-center justify-between gap-2">
                          <Text class="text-footnote font-medium text-secondary-label">
                            多语言作者备注
                          </Text>
                          <ActionButton
                            testID="character-add-multilingual"
                            label="新增语言"
                            tone="outline"
                            onPress={() =>
                              multilingualNotes.update((list) => [
                                ...list,
                                { language: "", text: "" },
                              ])
                            }
                          />
                        </View>
                        <Each of={multilingualNotes()} key="index">
                          {(item, index) => (
                            <View class="gap-2 rounded-control bg-fill-tertiary p-(--space-3)" style={continuous}>
                              <View class="flex-row items-center justify-between gap-2">
                                <Text class={`${type.footnote} font-medium text-secondary-label`}>
                                  多语言备注 {index() + 1}
                                </Text>
                                <ActionButton
                                  testID={`character-remove-multilingual-${index()}`}
                                  label="删除"
                                  icon="delete"
                                  hideLabel
                                  tone="ghost"
                                  class="h-11 w-11 rounded-full px-0"
                                  onPress={() =>
                                    multilingualNotes.update((list) =>
                                      list.filter((_, current) => current !== index()),
                                    )
                                  }
                                />
                              </View>
                              <Field
                                inline
                                label="语言代码"
                                testID={`character-multilingual-language-${index()}`}
                                value={item().language}
                                placeholder="en / ja / zh"
                                onChange={(value) =>
                                  multilingualNotes.update((list) =>
                                    list.map((entry, current) =>
                                      current === index()
                                        ? { ...entry, language: value }
                                        : entry,
                                    ),
                                  )
                                }
                              />
                              <Field
                                label="备注内容"
                                testID={`character-multilingual-text-${index()}`}
                                value={item().text}
                                multiline
                                onChange={(value) =>
                                  multilingualNotes.update((list) =>
                                    list.map((entry, current) =>
                                      current === index()
                                        ? { ...entry, text: value }
                                        : entry,
                                    ),
                                  )
                                }
                              />
                            </View>
                          )}
                        </Each>
                      </View>
                      <View testID="character-assets-editor" class="gap-2">
                        <View class="flex-row items-center justify-between gap-2">
                          <Text class="text-footnote font-medium text-secondary-label">
                            角色卡资产
                          </Text>
                          <ActionButton
                            testID="character-add-asset"
                            label="新增资产"
                            tone="outline"
                            onPress={() =>
                              assets.update((list) => [
                                ...list,
                                { type: "", uri: "", name: "", ext: "" },
                              ])
                            }
                          />
                        </View>
                        <Each of={assets()} key="index">
                          {(asset, index) => (
                            <View class="gap-2 rounded-control bg-fill-tertiary p-(--space-3)" style={continuous}>
                              <View class="flex-row items-center justify-between gap-2">
                                <Text class={`${type.footnote} font-medium text-secondary-label`}>
                                  角色卡资产 {index() + 1}
                                </Text>
                                <ActionButton
                                  testID={`character-remove-asset-${index()}`}
                                  label="删除"
                                  icon="delete"
                                  hideLabel
                                  tone="ghost"
                                  class="h-11 w-11 rounded-full px-0"
                                  onPress={() =>
                                    assets.update((list) =>
                                      list.filter((_, current) => current !== index()),
                                    )
                                  }
                                />
                              </View>
                              <Field
                                inline
                                label="类型"
                                testID={`character-asset-type-${index()}`}
                                value={asset().type}
                                placeholder="icon / background / emotion"
                                onChange={(value) =>
                                  assets.update((list) =>
                                    list.map((item, current) =>
                                      current === index() ? { ...item, type: value } : item,
                                    ),
                                  )
                                }
                              />
                              <Field
                                inline
                                label="名称"
                                testID={`character-asset-name-${index()}`}
                                value={asset().name}
                                onChange={(value) =>
                                  assets.update((list) =>
                                    list.map((item, current) =>
                                      current === index() ? { ...item, name: value } : item,
                                    ),
                                  )
                                }
                              />
                              <Field
                                inline
                                label="扩展名"
                                testID={`character-asset-ext-${index()}`}
                                value={asset().ext}
                                placeholder="png"
                                onChange={(value) =>
                                  assets.update((list) =>
                                    list.map((item, current) =>
                                      current === index() ? { ...item, ext: value } : item,
                                    ),
                                  )
                                }
                              />
                              <Field
                                inline
                                label="URI"
                                testID={`character-asset-uri-${index()}`}
                                value={asset().uri}
                                onChange={(value) =>
                                  assets.update((list) =>
                                    list.map((item, current) =>
                                      current === index() ? { ...item, uri: value } : item,
                                    ),
                                  )
                                }
                              />
                            </View>
                          )}
                        </Each>
                      </View>
      </SectionCard>
    </PageScaffold>
  );

  function detailView() {
    return characterDetail() ? (
<Detail
                character={characterDetail()!}
                tokenStats={tokenStats()}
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
                icon="sparkles"
                title="选择一个角色查看详情"
                class="flex-1"
              />
  );
  }

  function renderContent(route: Route) {
    if (route.kind === "list") return listView;
    if (route.kind === "edit") return editView;
    if (route.kind === "book") return <CharacterBookEditor />;
    if (route.kind === "group") {
      return (
        <GroupEditor
          groupId={route.groupId}
          onDone={closeGroupEditor}
          onCancel={closeGroupEditor}
        />
      );
    }
    return detailView();
  }

  function routeTitle(route: Route): string {
    if (route.kind === "list") return "角色与群聊";
    if (route.kind === "edit") return editingIsNew() ? "新建角色" : "编辑角色";
    if (route.kind === "book") return "角色世界书";
    if (route.kind === "group") {
      return route.groupId ? "编辑群聊" : "新建群聊";
    }
    return characterDetail()?.name ?? "角色";
  }

  return (
    <View class="flex-1 flex-col bg-background">
      <ListDetailLayout<Route>
        testID="characters"
        sidebarTitle="角色与群聊"
        stack={stack}
        compactRoot={{ kind: "list" }}
        desktopRoot={{ kind: "detail" }}
        
        list={listView}
        isListRoute={(route) => route.kind === "list"}
        detail={(route) =>
          route.kind === "list" ? <View /> : renderContent(route)
        }
        detailPage={(route, content) => (
          <PageFrame
            testID={`characters-detail-${route.kind}`}
            title={routeTitle(route)}
            zoomTransition={
              route.kind === "detail" && characterDetail()
                ? `character-card-${characterDetail()!.avatar}`
                : undefined
            }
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
            primaryAction={
              route.kind === "edit"
                ? characterEditSaveAction
                : route.kind === "book" && !isRoxyCharacter(characterDetail())
                  ? characterBookSaveAction
                  : undefined
            }
            onDismiss={() => {
              if (route.kind === "book") closeCharacterBook();
            }}
          >
            {content}
          </PageFrame>
        )}
        compactPage={(route, content, isList) => {
          const isRoot = stack.routes().length <= 1;
          const back =
            isList
              ? closeOverlay
              : route.kind === "edit"
                ? cancelEdit
                : route.kind === "group"
                  ? closeGroupEditor
                  : route.kind === "book"
                    ? () => {
                        closeCharacterBook();
                        stack.pop();
                      }
                    : isRoot
                      ? closeOverlay
                      : () => stack.pop();
          return (
          <PageFrame
            testID={`characters-page-${route.kind}`}
            title={routeTitle(route)}
            zoomTransition={
              route.kind === "detail" && characterDetail()
                ? `character-card-${characterDetail()!.avatar}`
                : undefined
            }
            hidesBottomBarWhenPushed={!isList}
            rootBack={isList || isRoot}
            popOnBack={!(route.kind === "edit" && !editingIsNew())}
            onBackPress={() => {
              if (isList) closeOverlay();
              else if (route.kind === "group") closeGroupEditor();
              else if (route.kind === "edit" && !editingIsNew()) cancelEdit();
              else if (route.kind === "detail" && isRoot) closeOverlay();
            }}
            onBack={back}
            backTestID={
              isList
                ? "library-back"
                : route.kind === "edit"
                  ? "edit-character-back"
                  : route.kind === "group"
                    ? "group-editor-back"
                    : route.kind === "book"
                      ? "book-back"
                      : isRoot
                        ? "character-detail-back"
                        : undefined
            }
            actions={
              isList
                ? () => charactersListActions()
                : undefined
            }
            primaryAction={
              route.kind === "edit"
                ? characterEditSaveAction
                : route.kind === "book" && !isRoxyCharacter(characterDetail())
                  ? characterBookSaveAction
                  : undefined
            }
            onDismiss={() => {
              if (route.kind === "book") closeCharacterBook();
            }}
          >
            {content}
          </PageFrame>
          );
        }}
      />
    </View>
  );
}
