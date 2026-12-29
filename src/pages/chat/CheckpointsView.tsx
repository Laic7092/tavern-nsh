import { Scroll, Text, View } from "nsh";
import { Input } from "nsh/base";
import { ActionButton } from "../../components/ui";
import { sending } from "../../store";
import { useChat } from "./context";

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
              maxWidth: 720,
              paddingLeft: 16,
              paddingRight: 16,
              paddingTop: 16,
              paddingBottom: 24,
            }}
          >
            <View class="flex-row items-start justify-between gap-2">
              <View class="flex-1 gap-0.5">
                <Text class="text-base font-semibold text-card-foreground">
                  聊天检查点
                </Text>
                <Text class="text-xs text-muted-foreground">
                  {chat.checkpoints.checkpointPosition() >= 0
                    ? `快照到第 ${chat.checkpoints.checkpointPosition() + 1} 条消息`
                    : "快照当前全部消息与元数据"}
                </Text>
              </View>
              <ActionButton
                testID="close-checkpoints"
                label="关闭"
                tone="ghost"
                onPress={chat.checkpoints.closeCheckpointsDialog}
              />
            </View>
            <View class="gap-2 rounded-xl border border-border bg-background p-2.5">
              <Input
                testID="checkpoint-name-input"
                accessibilityLabel="检查点名称"
                value={chat.checkpoints.checkpointName()}
                placeholder="检查点名称"
                onChange={(event: { value: string }) =>
                  chat.checkpoints.checkpointName.set(event.value)
                }
                class="w-full rounded-xl border border-border bg-card px-3 py-2 text-sm text-foreground"
              />
              <View class="flex-row justify-end">
                <ActionButton
                  testID="save-checkpoint"
                  label={chat.checkpoints.checkpointSaving() ? "保存中…" : "保存检查点"}
                  tone="primary"
                  disabled={chat.checkpoints.checkpointSaving() || sending()}
                  onPress={() => void chat.checkpoints.saveCheckpointFromDialog()}
                />
              </View>
            </View>
            <View class="gap-2">
              <View class="gap-2">
                {chat.checkpoints.checkpoints().length === 0 ? (
                  <Text class="py-3 text-center text-xs text-muted-foreground">
                    还没有检查点
                  </Text>
                ) : null}
                <Each of={chat.checkpoints.checkpoints()} key={(item) => item.id}>
                  {(item, index) => (
                    <View
                      testID={`checkpoint-row-${index()}`}
                      class="gap-2 rounded-xl border border-border bg-background p-2.5"
                    >
                      <View class="gap-0.5">
                        <Text class="text-sm font-medium text-card-foreground">
                          {item().name}
                        </Text>
                        <Text class="text-xs text-muted-foreground">
                          {`${item().message_count} 条消息 · ${
                            item().preview || "无预览"
                          }`}
                        </Text>
                      </View>
                      {chat.checkpoints.confirmRestoreCheckpoint() === item().id ? (
                        <View class="gap-2 rounded-lg border border-destructive bg-card p-2">
                          <Text class="text-xs text-muted-foreground">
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
          </View>
        </Scroll>
      </View>
  );
}
