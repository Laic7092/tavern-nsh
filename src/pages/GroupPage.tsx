import { signal, Text, View } from "nsh";
import {
  characters,
  characterId,
  deleteGroup,
  groupError,
  groups,
  notice,
  page,
  refreshGroups,
  saveGroup,
  startGroupChat,
} from "../store";
import type { CharacterItem, GroupInfo } from "../types";
import { ActionButton, AppDialog, ChoiceGroup, Field, PageScaffold, SectionCard } from "../components/ui";
import { LibrarySectionFrame } from "../components/LibrarySectionFrame";
import { toastSignal } from "../toast";

const MODE_LABELS: Record<string, string> = {
  manual: "手动指定",
  round_robin: "轮流发言",
  random: "自动选择",
};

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
  const speakerMode = signal("manual");
  const activeSpeaker = signal("");
  const memberIds = signal<string[]>([]);
  const mutedIds = signal<string[]>([]);
  const deleting = signal<GroupInfo | null>(null);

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
  }

  function beginEdit(group: GroupInfo) {
    editingId.set(group.id);
    name.set(group.name);
    greeting.set(group.greeting);
    speakerMode.set(group.speaker_mode || "manual");
    activeSpeaker.set(group.active_speaker ?? "");
    memberIds.set(group.members.map((member) => member.character));
    mutedIds.set(
      group.members.filter((member) => member.muted).map((member) => member.character),
    );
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

  async function confirmDelete() {
    const target = deleting();
    if (!target) return;
    deleting.set(null);
    await deleteGroup(target.id);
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
              <ActionButton
                testID="group-new"
                label="新建群聊"
                tone="primary"
                onPress={beginCreate}
              />
            }
          >
            {groups().length === 0 ? (
              <Text class="text-xs text-muted-foreground">
                还没有群聊，点击「新建群聊」添加多个角色一起对话。
              </Text>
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
                        {MODE_LABELS[group().speaker_mode] ?? group().speaker_mode}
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
                      <ActionButton
                        testID={`group-edit-${group().id}`}
                        label="编辑"
                        accessibilityLabel={`编辑群聊 ${group().name}`}
                        tone="outline"
                        onPress={() => beginEdit(group())}
                      />
                      <ActionButton
                        testID={`group-delete-${group().id}`}
                        label="删除"
                        accessibilityLabel={`删除群聊 ${group().name}`}
                        tone="ghost"
                        onPress={() => deleting.set(group())}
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
              placeholder="例如：图书馆夜谈"
              onChange={(value) => name.set(value)}
            />
            <Field
              label="群聊开场白"
              testID="group-greeting"
              value={greeting()}
              placeholder="留空则使用首位成员的开场白"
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
                  { value: "manual", label: "手动指定", testID: "group-mode-manual" },
                  {
                    value: "round_robin",
                    label: "轮流发言",
                    testID: "group-mode-round_robin",
                  },
                  { value: "random", label: "自动选择", testID: "group-mode-random" },
                ]}
                value={speakerMode()}
                onChange={(value) => speakerMode.set(String(value))}
              />
            </View>

            <View class="gap-2">
              <Text class="text-xs font-medium text-muted-foreground">
                群聊成员（按顺序）
              </Text>
              {memberIds().length === 0 ? (
                <Text class="text-xs text-muted-foreground">
                  从下方角色列表添加成员
                </Text>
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
                      <ActionButton
                        testID={`group-member-mute-${id()}`}
                        label={mutedIds().includes(id()) ? "取消静音" : "静音"}
                        accessibilityLabel={`${mutedIds().includes(id()) ? "取消静音" : "静音"}成员 ${characterById(id())?.name ?? id()}`}
                        tone="outline"
                        onPress={() => toggleMuted(id())}
                      />
                      <ActionButton
                        testID={`group-member-remove-${id()}`}
                        label="移除"
                        tone="ghost"
                        onPress={() => toggleMember(id())}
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
                <Text class="text-xs text-muted-foreground">还没有可用角色</Text>
              ) : availableCharacters().length === 0 ? (
                <Text class="text-xs text-muted-foreground">
                  所有角色都已加入群聊
                </Text>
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

      {deleting() ? (
        <AppDialog
          open={deleting() !== null}
          testID="group-delete-dialog"
          accessibilityLabel="删除群聊"
          size="sm"
          panelClass="gap-3"
          onCancel={() => deleting.set(null)}
        >
          <Text class="text-base font-semibold text-card-foreground">
            删除群聊
          </Text>
          <Text class="text-xs text-muted-foreground">
            将删除群聊「{deleting()?.name}」及其聊天记录，无法恢复。
          </Text>
          <View class="flex-row justify-end gap-2">
            <ActionButton
              testID="confirm-delete-group"
              label="确认删除"
              tone="destructive"
              onPress={() => void confirmDelete()}
            />
            <ActionButton
              testID="cancel-delete-group"
              label="取消"
              tone="outline"
              onPress={() => deleting.set(null)}
            />
          </View>
        </AppDialog>
      ) : null}
    </PageScaffold>
    </LibrarySectionFrame>
  );
}
