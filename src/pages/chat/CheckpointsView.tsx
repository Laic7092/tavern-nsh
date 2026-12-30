import { Scroll, Text, View } from "nsh";
import { Input } from "nsh/base";
import { ActionButton, EmptyState } from "../../components/ui";
import { sending } from "../../store";
import { useChat } from "./context";
import { control, layout, surface, type } from "../../styles";

export function CheckpointsView() {
  const chat = useChat();
  return (
    <View testID="checkpoints-dialog" class="flex-1 bg-background">
      <Scroll class="flex-1" keyboardDismissMode="on-drag" keyboardShouldPersistTaps="handled">
        <View
          testID="checkpoints-panel"
          class="gap-4"
          style={{
            alignSelf: "center",
            width: "100%",
            maxWidth: 760,
            paddingLeft: 16,
            paddingRight: 16,
            paddingTop: 20,
            paddingBottom: 32,
          }}
        >
          <View class="flex-row items-start justify-between gap-2 px-1">
            <View class="flex-1 gap-1">
              <Text class={type.title2}>聊天检查点</Text>
              <Text class={`${type.footnote} text-secondary-label`}>
                {chat.checkpoints.checkpointPosition() >= 0
                  ? `快照到第 ${chat.checkpoints.checkpointPosition() + 1} 条消息`
                  : "快照当前全部消息与元数据"}
              </Text>
            </View>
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
          <View class={`${surface.cardPadded} gap-3`}>
            <Text class={`${type.subhead} font-semibold text-card-foreground`}>
              新建检查点
            </Text>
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
                label={chat.checkpoints.checkpointSaving() ? "保存中…" : "保存检查点"}
                tone="primary"
                size="md"
                disabled={chat.checkpoints.checkpointSaving() || sending()}
                onPress={() => void chat.checkpoints.saveCheckpointFromDialog()}
              />
            </View>
          </View>
          <View class="gap-2.5">
            <Text class={`px-1 ${type.section}`}>已保存的检查点</Text>
            {chat.checkpoints.checkpoints().length === 0 ? (
              <EmptyState icon="clock" title="还没有检查点">
                <Text class={`${type.footnote} text-secondary-label`}>
                  保存检查点后可在任意时间恢复对话快照
                </Text>
              </EmptyState>
            ) : null}
            <Each of={chat.checkpoints.checkpoints()} key={(item) => item.id}>
              {(item, index) => (
                <View
                  testID={`checkpoint-row-${index()}`}
                  class={`${surface.cardPadded} gap-3`}
                >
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
                        恢复会覆盖当前消息；恢复前会自动保存一份「恢复前自动备份」。
                      </Text>
                      <View class="flex-row flex-wrap justify-end gap-2">
                        <ActionButton
                          testID={`confirm-restore-checkpoint-${index()}`}
                          label="确认恢复"
                          tone="destructive"
                          disabled={sending()}
                          onPress={() =>
                            void chat.checkpoints.restoreCheckpointFromDialog(item().id)
                          }
                        />
                        <ActionButton
                          testID={`cancel-restore-checkpoint-${index()}`}
                          label="取消"
                          tone="outline"
                          onPress={() => chat.checkpoints.confirmRestoreCheckpoint.set("")}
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
                          void chat.checkpoints.deleteCheckpointFromDialog(item().id)
                        }
                      />
                    </View>
                  )}
                </View>
              )}
            </Each>
          </View>
        </View>
      </Scroll>
    </View>
  );
}
