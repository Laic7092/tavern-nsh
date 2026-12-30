import { List, Text, View } from "nsh";
import { Input } from "nsh/base";
import {
  ActionButton,
  EmptyState,
  GroupCard,
  SettingsGroup,
} from "../../components/ui";
import { sending } from "../../store";
import { useChat } from "./context";
import { control, type } from "../../styles";

export function CheckpointsView() {
  const chat = useChat();
  const rowWidth = { width: "100%" as const, maxWidth: 760, alignSelf: "center" as const };

  const header = () => (
    <View class="gap-4" style={rowWidth}>
      <View class="flex-row items-start justify-between gap-2 px-1">
        <Text class={`flex-1 ${type.title2}`}>聊天检查点</Text>
        <ActionButton
          testID="close-checkpoints"
          label="关闭"
          icon="close"
          hideLabel
          accessibilityLabel="关闭"
          tone="ghost"
          class="h-9 w-9 rounded-full px-0"
          onPress={chat.checkpoints.closeCheckpointsDialog}
        />
      </View>
      <SettingsGroup title="新建检查点">
        <View class="gap-3 p-4">
          <Input
            testID="checkpoint-name-input"
            accessibilityLabel="检查点名称"
            value={chat.checkpoints.checkpointName()}
            placeholder="检查点名称"
            onChange={(event: { value: string }) =>
              chat.checkpoints.checkpointName.set(event.value)
            }
            class={control.field}
          />
          <View class="flex-row justify-end">
            <ActionButton
              testID="save-checkpoint"
              label={
                chat.checkpoints.checkpointSaving() ? "保存中…" : "保存检查点"
              }
              tone="primary"
              size="md"
              disabled={chat.checkpoints.checkpointSaving() || sending()}
              onPress={() => void chat.checkpoints.saveCheckpointFromDialog()}
            />
          </View>
        </View>
      </SettingsGroup>
      <Text class="px-1 text-footnote font-semibold text-secondary-label">
        已保存的检查点
      </Text>
    </View>
  );

  return (
    <View testID="checkpoints-dialog" class="flex-1 bg-background">
      <List
        testID="checkpoints-panel"
        class="flex-1"
        each={chat.checkpoints.checkpoints()}
        keyExtractor={(item) => item.id}
        keyboardDismissMode="on-drag"
        contentStyle={{
          paddingHorizontal: 16,
          paddingTop: 20,
          paddingBottom: 32,
          gap: 12,
        }}
        header={header}
        empty={() => (
          <View style={rowWidth}>
            <EmptyState icon="clock" title="还没有检查点" />
          </View>
        )}
      >
        {(item, index) => (
          <View style={rowWidth}>
            <GroupCard testID={`checkpoint-row-${index()}`}>
              <View class="flex-row items-start gap-3">
                <View class="h-9 w-9 items-center justify-center rounded-control bg-primary-soft">
                  <Text class={`${type.caption1} font-semibold text-primary`}>
                    {index() + 1}
                  </Text>
                </View>
                <View class="flex-1 gap-0.5">
                  <Text class={`${type.headline} text-card-foreground`}>
                    {item().name}
                  </Text>
                  <Text class={`${type.footnote} text-secondary-label`}>
                    {`${item().message_count} 条消息 · ${
                      item().preview || "无预览"
                    }`}
                  </Text>
                </View>
              </View>
              {chat.checkpoints.confirmRestoreCheckpoint() === item().id ? (
                <View class="gap-2.5 rounded-control bg-destructive-soft p-3">
                  <Text class={`${type.footnote} text-card-foreground`}>
                    恢复前会自动备份当前对话。
                  </Text>
                  <View class="flex-row flex-wrap justify-end gap-2">
                    <ActionButton
                      testID={`confirm-restore-checkpoint-${index()}`}
                      label="确认恢复"
                      tone="destructive"
                      disabled={sending()}
                      onPress={() =>
                        void chat.checkpoints.restoreCheckpointFromDialog(
                          item().id,
                        )
                      }
                    />
                    <ActionButton
                      testID={`cancel-restore-checkpoint-${index()}`}
                      label="取消"
                      tone="outline"
                      onPress={() =>
                        chat.checkpoints.confirmRestoreCheckpoint.set("")
                      }
                    />
                  </View>
                </View>
              ) : (
                <View class="flex-row flex-wrap justify-end gap-2">
                  <ActionButton
                    testID={`restore-checkpoint-${index()}`}
                    label="恢复"
                    tone="outline"
                    disabled={sending()}
                    onPress={() =>
                      chat.checkpoints.confirmRestoreCheckpoint.set(item().id)
                    }
                  />
                  <ActionButton
                    testID={`delete-checkpoint-${index()}`}
                    label="删除"
                    tone="ghost"
                    disabled={sending()}
                    onPress={() =>
                      void chat.checkpoints.deleteCheckpointFromDialog(
                        item().id,
                      )
                    }
                  />
                </View>
              )}
            </GroupCard>
          </View>
        )}
      </List>
    </View>
  );
}
