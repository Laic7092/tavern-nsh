import { effect, List, signal, Text, View } from "nsh";
import {
  characters,
  characterId,
  groupError,
  groups,
  saveGroup,
} from "../store";
import type { CharacterItem, GroupInfo, GroupSpeakerMode } from "../types";
import {
  ActionButton,
  ChoiceGroup,
  Field,
  FormRow,
  MoreMenu,
  PageScaffold,
  SectionCard,
  SwitchRow,
} from "../components/ui";
import { continuous } from "../styles";

function characterById(id: string): CharacterItem | undefined {
  return characters().find((character) => characterId(character) === id);
}

export function GroupEditor(props: {
  groupId: string | null;
  onDone: () => void;
  onCancel: () => void;
}) {
  const initialGroup = props.groupId
    ? groups().find((group) => group.id === props.groupId)
    : undefined;
  const name = signal(initialGroup?.name ?? "");
  const greeting = signal(initialGroup?.greeting ?? "");
  const speakerMode = signal<GroupSpeakerMode>(
    initialGroup?.speaker_mode ?? "manual",
  );
  const activeSpeaker = signal(initialGroup?.active_speaker ?? "");
  const memberIds = signal<string[]>(
    initialGroup?.members.map((member) => member.character) ?? [],
  );
  const mutedIds = signal<string[]>(
    initialGroup?.members
      .filter((member) => member.muted)
      .map((member) => member.character) ?? [],
  );
  const generationMode = signal(initialGroup?.generation_mode ?? 0);
  const allowSelfResponses = signal(
    initialGroup?.allow_self_responses ?? false,
  );
  const autoModeDelay = signal(String(initialGroup?.auto_mode_delay ?? 5));
  const autoMode = signal(initialGroup?.auto_mode === true);
  const joinPrefix = signal(initialGroup?.generation_mode_join_prefix ?? "");
  const joinSuffix = signal(initialGroup?.generation_mode_join_suffix ?? "");
  const groupId = () => props.groupId;

  let loadedGroupId = props.groupId;
  effect(() => {
    const nextId = props.groupId;
    if (nextId === loadedGroupId) return;
    loadedGroupId = nextId;
    const group = nextId
      ? groups().find((item) => item.id === nextId)
      : undefined;
    name.set(group?.name ?? "");
    greeting.set(group?.greeting ?? "");
    speakerMode.set(group?.speaker_mode ?? "manual");
    activeSpeaker.set(group?.active_speaker ?? "");
    memberIds.set(group?.members.map((member) => member.character) ?? []);
    mutedIds.set(
      group?.members
        .filter((member) => member.muted)
        .map((member) => member.character) ?? [],
    );
    generationMode.set(group?.generation_mode ?? 0);
    allowSelfResponses.set(group?.allow_self_responses ?? false);
    autoModeDelay.set(String(group?.auto_mode_delay ?? 5));
    autoMode.set(group?.auto_mode === true);
    joinPrefix.set(group?.generation_mode_join_prefix ?? "");
    joinSuffix.set(group?.generation_mode_join_suffix ?? "");
  });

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
    const currentEditing = groupId();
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
    if (saved) props.onDone();
  }

  const availableCharacters = () =>
    characters().filter(
      (character) => !memberIds().includes(characterId(character)),
    );

  return (
    <PageScaffold testID="groups-panel" maxWidth={860}>
      <View class="gap-4">
        <SectionCard title={groupId() ? "编辑群聊" : "新建群聊"}>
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
            <Text class="text-footnote font-medium text-secondary-label">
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
                {
                  value: "manual",
                  label: "手动指定",
                  testID: "group-mode-manual",
                },
                {
                  value: "round_robin",
                  label: "轮流发言",
                  testID: "group-mode-round_robin",
                },
                {
                  value: "random",
                  label: "自动选择",
                  testID: "group-mode-random",
                },
              ]}
              value={speakerMode()}
              onChange={(value) => speakerMode.set(value as GroupSpeakerMode)}
            />
          </View>

          <View class="gap-(--space-2) rounded-control bg-fill-tertiary p-(--space-3)" style={continuous}>
            <Text class="text-footnote font-medium text-secondary-label">
              提示词拼接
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
            <SwitchRow
              testID="group-allow-self"
              checked={allowSelfResponses()}
              label="允许连续自我回复"
              onChange={(checked) => allowSelfResponses.set(checked)}
            />
            <SwitchRow
              testID="group-auto-mode"
              checked={autoMode()}
              label="自动模式"
              onChange={(checked) => autoMode.set(checked)}
            />
            <FormRow gap="md">
              <View class="flex-1">
                <Field
                  inline
                  label="自动模式间隔（秒）"
                  testID="group-auto-delay"
                  value={autoModeDelay()}
                  onChange={(value) => autoModeDelay.set(value)}
                />
              </View>
              <View class="flex-1">
                <Field
                  label="拼接前缀"
                  testID="group-join-prefix"
                  value={joinPrefix()}
                  onChange={(value) => joinPrefix.set(value)}
                />
              </View>
              <View class="flex-1">
                <Field
                  label="拼接后缀"
                  testID="group-join-suffix"
                  value={joinSuffix()}
                  onChange={(value) => joinSuffix.set(value)}
                />
              </View>
            </FormRow>
          </View>

          <View class="gap-2">
            <Text class="text-footnote font-medium text-secondary-label">
              群聊成员（按顺序）
            </Text>
            {memberIds().length === 0 ? (
              <Text class="text-footnote text-secondary-label">还没有成员</Text>
            ) : (
              <List
                viewport="parent"
                each={memberIds()}
                keyExtractor={(id) => id}
                estimatedItemSize={48}
                contentClass="gap-2 pb-0"
              >
                {(id, index) => (
                  <View
                    testID={`group-member-${id()}`}
                    class="flex-row flex-wrap items-center gap-(--space-2) rounded-control bg-fill-tertiary px-(--space-3) py-(--space-2)"
                    style={continuous}
                  >
                    <Text class="flex-1 text-subhead text-card-foreground">
                      {index() + 1}.{" "}
                      {characterById(id())?.name ??
                        groups()
                          .find((group) => group.id === groupId())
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
              </List>
            )}
          </View>

          <View class="gap-2">
            <Text class="text-footnote font-medium text-secondary-label">
              添加成员
            </Text>
            {characters().length === 0 ? (
              <Text class="text-footnote text-secondary-label">还没有角色</Text>
            ) : availableCharacters().length === 0 ? (
              <Text class="text-footnote text-secondary-label">
                没有可添加的角色
              </Text>
            ) : (
              <List
                viewport="parent"
                each={availableCharacters()}
                keyExtractor={(character) => character.avatar}
                estimatedItemSize={48}
                contentClass="gap-2 pb-0"
              >
                {(character) => (
                  <View class="flex-row items-center gap-(--space-2) rounded-control bg-fill-tertiary px-(--space-3) py-(--space-2)" style={continuous}>
                    <Text class="flex-1 text-subhead text-card-foreground">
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
              </List>
            )}
          </View>

          <View class="gap-2">
            <Text class="text-footnote font-medium text-secondary-label">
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
              onPress={props.onCancel}
            />
          </View>
        </SectionCard>
      </View>
    </PageScaffold>
  );
}
