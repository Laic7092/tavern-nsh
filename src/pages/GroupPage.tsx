import { Clipboard, signal, Text, View } from "nsh";
import {
  characters,
  characterId,
  deleteGroup,
  exportGroup,
  groupError,
  groups,
  importGroup,
  notice,
  page,
  refreshGroups,
  saveGroup,
  startGroupChat,
} from "../store";
import { pickImport } from "../filePicker";
import { fileFilter } from "../fileFormats";
import type { CharacterItem, GroupInfo, GroupSpeakerMode } from "../types";
import { speakerModeLabel } from "../groupPresentation";
import { ActionButton, ChoiceGroup, confirmDelete, Field, FormRow, MoreMenu, PageScaffold, SectionCard, SwitchControl } from "../components/ui";
import { LibrarySectionFrame } from "../components/LibrarySectionFrame";
import { toastSignal } from "../toast";

function memberName(group: GroupInfo, character: string): string {
  const member = group.members.find((item) => item.character === character);
  if (member?.name) return member.name;
  const found = characters().find((item) => characterId(item) === character);
  return found?.name ?? character;
}

function characterById(id: string): CharacterItem | undefined {
  return characters().find((character) => characterId(character) === id);
}

export function GroupPage() {
  void refreshGroups();

  const editingId = signal<string | null>(null);
  const name = signal("");
  const greeting = signal("");
  const speakerMode = signal<GroupSpeakerMode>("manual");
  const activeSpeaker = signal("");
  const memberIds = signal<string[]>([]);
  const mutedIds = signal<string[]>([]);
  const generationMode = signal(0);
  const allowSelfResponses = signal(false);
  const autoModeDelay = signal("5");
  const autoMode = signal(false);
  const joinPrefix = signal("");
  const joinSuffix = signal("");

  toastSignal(() => groupError(), () => groupError.set(""), {
    tone: "error",
    testID: "group-error",
    when: () => page() === "library",
  });

  toastSignal(() => notice(), () => notice.set(""), {
    testID: "notice-text",
    when: () => page() === "library",
  });

  function beginCreate() {
    editingId.set("");
    name.set("");
    greeting.set("");
    speakerMode.set("manual");
    activeSpeaker.set("");
    memberIds.set([]);
    mutedIds.set([]);
    generationMode.set(0);
    allowSelfResponses.set(false);
    autoModeDelay.set("5");
    autoMode.set(false);
    joinPrefix.set("");
    joinSuffix.set("");
  }

  function beginEdit(group: GroupInfo) {
    editingId.set(group.id);
    name.set(group.name);
    greeting.set(group.greeting);
    speakerMode.set(group.speaker_mode);
    activeSpeaker.set(group.active_speaker ?? "");
    memberIds.set(group.members.map((member) => member.character));
    mutedIds.set(
      group.members.filter((member) => member.muted).map((member) => member.character),
    );
    generationMode.set(group.generation_mode ?? 0);
    allowSelfResponses.set(group.allow_self_responses ?? false);
    autoModeDelay.set(String(group.auto_mode_delay ?? 5));
    autoMode.set(group.auto_mode === true);
    joinPrefix.set(group.generation_mode_join_prefix ?? "");
    joinSuffix.set(group.generation_mode_join_suffix ?? "");
  }

  function toggleMember(id: string) {
    memberIds.update((list) =>
      list.includes(id) ? list.filter((item) => item !== id) : [...list, id],
    );
    if (memberIds().includes(id)) {
      activeSpeaker.update((current) => (current === id ? "" : current));
    } else {
      mutedIds.update((list) => list.filter((item) => item !== id));
    }
  }

  function moveMember(id: string, delta: number) {
    memberIds.update((list) => {
      const index = list.indexOf(id);
      if (index < 0) return list;
      const target = index + delta;
      if (target < 0 || target >= list.length) return list;
      const next = [...list];
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item);
      return next;
    });
  }

  function toggleMuted(id: string) {
    mutedIds.update((list) =>
      list.includes(id) ? list.filter((item) => item !== id) : [...list, id],
    );
    if (mutedIds().includes(id)) {
      activeSpeaker.update((current) => (current === id ? "" : current));
    }
  }

  async function saveForm() {
    const ids = memberIds();
    const currentEditing = editingId();
    const existing = currentEditing
      ? groups().find((group) => group.id === currentEditing)
      : undefined;
    const payload: Partial<GroupInfo> = {
      id: currentEditing || undefined,
      name: name().trim(),
      greeting: greeting(),
      speaker_mode: speakerMode(),
      active_speaker: activeSpeaker() || null,
      generation_mode: generationMode(),
      disabled_members: ids.filter((id) => mutedIds().includes(id)),
      allow_self_responses: allowSelfResponses(),
      auto_mode_delay: Math.max(
        1,
        Number.parseInt(autoModeDelay() || "5", 10) || 5,
      ),
      auto_mode: autoMode(),
      generation_mode_join_prefix: joinPrefix(),
      generation_mode_join_suffix: joinSuffix(),
      chat_id: existing?.chat_id ?? "",
      chats: [...(existing?.chats ?? [])],
      avatar_url: existing?.avatar_url ?? "",
      fav: existing?.fav ?? false,
      activation_strategy: existing?.activation_strategy ?? 2,
      members: ids.map((id) => ({
        character: id,
        name:
          existing?.members.find((member) => member.character === id)?.name ??
          characterById(id)?.name ??
          id,
        muted: mutedIds().includes(id),
      })),
    };
    if (!payload.name) {
      groupError.set("群聊名称不能为空");
      return;
    }
    if (ids.length === 0) {
      groupError.set("群聊至少需要一个成员");
      return;
    }
    const saved = await saveGroup(payload);
    if (saved) {
      editingId.set(null);
    }
  }

  async function removeGroup(group: GroupInfo) {
    const ok = await confirmDelete({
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
      groupError.set(`导出群聊失败：${error instanceof Error ? error.message : String(error)}`);
    }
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
        groupError.set(
          `导入群聊失败：${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }
  }

  const availableCharacters = () =>
    characters().filter((character) => !memberIds().includes(characterId(character)));

  return (
    <LibrarySectionFrame testID="groups" title="群聊">
      <PageScaffold testID="groups-panel" maxWidth={860}>
      {editingId() === null ? (
        <View class="gap-4">
          <SectionCard
            title="群聊列表"
            action={
              <View class="flex-row flex-wrap items-center gap-2">
                <ActionButton
                  testID="group-import"
                  label="导入"
                  tone="outline"
                  onPress={() => void importGroupFile()}
                />
                <ActionButton
                  testID="group-new"
                  label="新建群聊"
                  tone="primary"
                  onPress={beginCreate}
                />
              </View>
            }
          >
            {groups().length === 0 ? (
              <Text class="text-xs text-muted-foreground">还没有群聊</Text>
            ) : (
              <Each of={groups()} key={(group) => group.id}>
                {(group) => (
                  <View
                    testID={`group-row-${group().id}`}
                    class="gap-2 rounded-xl border border-border bg-background p-3"
                  >
                    <View class="flex-row flex-wrap items-center gap-2">
                      <Text class="flex-1 text-sm font-semibold text-card-foreground">
                        {group().name}
                      </Text>
                      <Text class="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                        {speakerModeLabel(group().speaker_mode)}
                      </Text>
                    </View>
                    <Text
                      class="text-xs text-muted-foreground"
                      style={{ numberOfLines: 2 }}
                    >
                      成员：
                      {group()
                        .members.map(
                          (member) =>
                            `${member.name || member.character}${member.muted ? "（静音）" : ""}`,
                        )
                        .join("、")}
                      {group().active_speaker
                        ? ` · 当前发言：${memberName(group(), group().active_speaker ?? "")}`
                        : ""}
                    </Text>
                    <View class="flex-row flex-wrap items-center gap-2">
                      <ActionButton
                        testID={`group-start-${group().id}`}
                        label="开始群聊"
                        accessibilityLabel={`开始群聊 ${group().name}`}
                        tone="primary"
                        onPress={() => void startGroupChat(group())}
                      />
                      <MoreMenu
                        testID={`group-more-${group().id}`}
                        accessibilityLabel={`更多群聊操作 ${group().name}`}
                        items={[
                          {
                            id: "edit",
                            label: "编辑群聊",
                            testID: `group-edit-${group().id}`,
                          },
                          {
                            id: "export",
                            label: "导出 JSON",
                            testID: `group-export-${group().id}`,
                          },
                          {
                            id: "delete",
                            label: "删除群聊",
                            testID: `group-delete-${group().id}`,
                            destructive: true,
                          },
                        ]}
                        onSelect={(id) => {
                          if (id === "edit") beginEdit(group());
                          if (id === "export") void exportGroupClipboard(group());
                          if (id === "delete") void removeGroup(group());
                        }}
                      />
                    </View>
                  </View>
                )}
              </Each>
            )}
          </SectionCard>
        </View>
      ) : (
        <View class="gap-4">
          <SectionCard title={editingId() ? "编辑群聊" : "新建群聊"}>
            <Field
              label="群聊名称"
              testID="group-name"
              value={name()}
              placeholder="群聊名称"
              onChange={(value) => name.set(value)}
            />
            <Field
              label="群聊开场白"
              testID="group-greeting"
              value={greeting()}
              placeholder="群聊开场白"
              multiline
              minHeight={88}
              onChange={(value) => greeting.set(value)}
            />

            <View class="gap-2">
              <Text class="text-xs font-medium text-muted-foreground">
                发言模式
              </Text>
              <ChoiceGroup
                accessibilityLabel="群聊发言模式"
                items={[
                  {
                    value: "natural",
                    label: "自然触发",
                    testID: "group-mode-natural",
                  },
                  { value: "manual", label: "手动指定", testID: "group-mode-manual" },
                  {
                    value: "round_robin",
                    label: "轮流发言",
                    testID: "group-mode-round_robin",
                  },
                  { value: "random", label: "自动选择", testID: "group-mode-random" },
                ]}
                value={speakerMode()}
                onChange={(value) => speakerMode.set(value as GroupSpeakerMode)}
              />
            </View>

            <View class="gap-2 rounded-xl border border-border bg-background p-3">
              <Text class="text-xs font-medium text-muted-foreground">
                提示词拼接（Generation Mode）
              </Text>
              <ChoiceGroup
                accessibilityLabel="群聊提示词拼接模式"
                items={[
                  {
                    value: 0,
                    label: "仅当前角色卡 (SWAP)",
                    testID: "group-generation-mode-0",
                  },
                  {
                    value: 1,
                    label: "合并启用成员 (APPEND)",
                    testID: "group-generation-mode-1",
                  },
                  {
                    value: 2,
                    label: "合并全部成员 (APPEND_DISABLED)",
                    testID: "group-generation-mode-2",
                  },
                ]}
                value={generationMode()}
                onChange={(value) => generationMode.set(value as number)}
              />
              <SwitchControl
                testID="group-allow-self"
                checked={allowSelfResponses()}
                label="允许连续自我回复"
                onChange={(checked) => allowSelfResponses.set(checked)}
              />
              <SwitchControl
                testID="group-auto-mode"
                checked={autoMode()}
                label="自动模式（回复后按间隔继续下一位）"
                onChange={(checked) => autoMode.set(checked)}
              />
              <FormRow gap="md">
                <View class="flex-1">
                  <Field
                    label="自动模式间隔（秒）"
                    testID="group-auto-delay"
                    value={autoModeDelay()}
                    onChange={(value) => autoModeDelay.set(value)}
                  />
                </View>
                <View class="flex-1">
                  <Field
                    label="拼接前缀（支持 <FIELDNAME>）"
                    testID="group-join-prefix"
                    value={joinPrefix()}
                    onChange={(value) => joinPrefix.set(value)}
                  />
                </View>
                <View class="flex-1">
                  <Field
                    label="拼接后缀（支持 <FIELDNAME>）"
                    testID="group-join-suffix"
                    value={joinSuffix()}
                    onChange={(value) => joinSuffix.set(value)}
                  />
                </View>
              </FormRow>
            </View>

            <View class="gap-2">
              <Text class="text-xs font-medium text-muted-foreground">
                群聊成员（按顺序）
              </Text>
              {memberIds().length === 0 ? (
                <Text class="text-xs text-muted-foreground">还没有成员</Text>
              ) : (
                <Each of={memberIds()} key={(id) => id}>
                  {(id, index) => (
                    <View
                      testID={`group-member-${id()}`}
                      class="flex-row flex-wrap items-center gap-2 rounded-xl border border-border bg-background px-3 py-2"
                    >
                      <Text class="flex-1 text-sm text-card-foreground">
                        {index() + 1}.{" "}
                        {characterById(id())?.name ??
                          groups()
                            .find((group) => group.id === editingId())
                            ?.members.find((member) => member.character === id())
                            ?.name ??
                          id()}
                        {mutedIds().includes(id()) ? "（静音）" : ""}
                      </Text>
                      <ActionButton
                        testID={`group-member-up-${id()}`}
                        label="上移"
                        tone="ghost"
                        disabled={index() === 0}
                        onPress={() => moveMember(id(), -1)}
                      />
                      <ActionButton
                        testID={`group-member-down-${id()}`}
                        label="下移"
                        tone="ghost"
                        disabled={index() === memberIds().length - 1}
                        onPress={() => moveMember(id(), 1)}
                      />
                      <MoreMenu
                        testID={`group-member-more-${id()}`}
                        accessibilityLabel={`更多成员操作 ${characterById(id())?.name ?? id()}`}
                        items={[
                          {
                            id: "mute",
                            label: mutedIds().includes(id()) ? "取消静音" : "静音",
                            testID: `group-member-mute-${id()}`,
                          },
                          {
                            id: "remove",
                            label: "移除成员",
                            testID: `group-member-remove-${id()}`,
                            destructive: true,
                          },
                        ]}
                        onSelect={(action) => {
                          if (action === "mute") toggleMuted(id());
                          if (action === "remove") toggleMember(id());
                        }}
                      />
                    </View>
                  )}
                </Each>
              )}
            </View>

            <View class="gap-2">
              <Text class="text-xs font-medium text-muted-foreground">
                添加成员
              </Text>
              {characters().length === 0 ? (
                <Text class="text-xs text-muted-foreground">还没有角色</Text>
              ) : availableCharacters().length === 0 ? (
                <Text class="text-xs text-muted-foreground">没有可添加的角色</Text>
              ) : (
                <Each of={availableCharacters()} key={(character) => character.avatar}>
                  {(character) => (
                    <View class="flex-row items-center gap-2 rounded-xl border border-border bg-background px-3 py-2">
                      <Text class="flex-1 text-sm text-card-foreground">
                        {character().name}
                      </Text>
                      <ActionButton
                        testID={`group-member-add-${characterId(character())}`}
                        label="添加"
                        accessibilityLabel={`添加成员 ${character().name}`}
                        tone="outline"
                        onPress={() => toggleMember(characterId(character()))}
                      />
                    </View>
                  )}
                </Each>
              )}
            </View>

            <View class="gap-2">
              <Text class="text-xs font-medium text-muted-foreground">
                手动模式下的发言者
              </Text>
              <ChoiceGroup
                accessibilityLabel="群聊当前发言者"
                items={[
                  { value: "", label: "自动/首位", testID: "group-active-auto" },
                  ...memberIds().map((id) => ({
                    value: id,
                    label: characterById(id)?.name ?? id,
                    testID: `group-active-${id}`,
                    key: id,
                  })),
                ]}
                value={activeSpeaker()}
                onChange={(value) => activeSpeaker.set(String(value ?? ""))}
              />
            </View>

            <View class="flex-row flex-wrap items-center gap-2">
              <ActionButton
                testID="save-group"
                label="保存群聊"
                tone="primary"
                onPress={() => void saveForm()}
              />
              <ActionButton
                testID="cancel-group"
                label="取消"
                tone="outline"
                onPress={() => editingId.set(null)}
              />
            </View>
          </SectionCard>
        </View>
      )}

    </PageScaffold>
    </LibrarySectionFrame>
  );
}
