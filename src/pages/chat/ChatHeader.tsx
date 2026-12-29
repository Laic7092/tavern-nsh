import { Text, View } from "nsh";
import { Input } from "nsh/base";
import { ActionButton } from "../../components/ui";
import { CharacterAvatar } from "../../components/CharacterAvatar";
import { AssistantModeSwitch } from "../../components/AssistantModeSwitch";
import {
  activeBuiltinAssistantMode,
  currentChat,
  openCharacterDetail,
  openPanelSection,
  selected,
  sending,
  config,
} from "../../store";
import { isCompact, usesSystemHeader } from "../../adaptation";
import { t } from "../../i18n";
import { chatDisplayName } from "../chatText";
import { useChat } from "./context";

export function ChatHeader() {
  const chat = useChat();
  const modelReady = () => config().base_url !== "" && config().model !== "";
  return (
    <>
                      {isCompact() || usesSystemHeader() ? (
                        chat.data.currentChatPath().length > 1 ? (
                          <View
                            testID="chat-breadcrumb"
                            class="flex-row flex-wrap items-center gap-1 border-b border-border bg-card px-2.5 py-1.5"
                          >
                            <Each
                              of={chat.data.currentChatPath()}
                              key={(node) => node.file_name}
                            >
                              {(node, index) => (
                                <View class="flex-row items-center gap-1">
                                  {index() > 0 ? (
                                    <Text class="text-xs text-muted-foreground">
                                      /
                                    </Text>
                                  ) : null}
                                  <ActionButton
                                    testID={`chat-breadcrumb-${index()}`}
                                    label={chatDisplayName(node().file_name)}
                                    tone={
                                      node().file_name === currentChat()?.file_name
                                        ? "primary"
                                        : "ghost"
                                    }
                                    class="h-6 px-1.5"
                                    onPress={() => chat.actions.pickChat(selected()!, node())}
                                  />
                                </View>
                              )}
                            </Each>
                          </View>
                        ) : null
                      ) : (
                        <View class="gap-3 border-b border-border bg-card px-4 py-3">
                          <View class="flex-row flex-wrap items-center justify-between gap-3">
                            <View
                              testID="chat-character-detail"
                              role="button"
                              accessibilityLabel={`查看角色 ${selected()!.name} 详情`}
                              onPress={() =>
                                openCharacterDetail(selected())
                              }
                              class="flex-1 flex-row items-center gap-3 rounded-xl px-1 py-1 active:opacity-75"
                              style={{ minWidth: 180 }}
                            >
                              <CharacterAvatar character={selected()!} size={36} />
                              <View class="flex-1 gap-0.5">
                                <Text
                                  class="text-base font-semibold text-foreground"
                                  style={{ numberOfLines: 1 }}
                                >
                                  {activeBuiltinAssistantMode()?.name ?? selected()!.name}
                                </Text>
                                <Text
                                  class="text-xs text-muted-foreground"
                                  style={{ numberOfLines: 1 }}
                                >
                                  {currentChat() ? chatDisplayName(currentChat()!.file_name) : "选择或创建聊天"}
                                </Text>
                              </View>
                            </View>
                            <View class="flex-row flex-wrap items-center gap-2">
                              <AssistantModeSwitch />
                              {!modelReady() ? (
                                <ActionButton
                                  testID="configure-model"
                                  label={t("chat.configureModel")}
                                  tone="primary"
                                  onPress={() => {
                                    openPanelSection("api-connections");
                                  }}
                                />
                              ) : null}
                              {selected() ? (
                                <ActionButton
                                  testID="chat-context"
                                  label={t("chat.context")}
                                  tone={chat.ui.contextOpen() ? "primary" : "ghost"}
                                  selected={chat.ui.contextOpen()}
                                  expanded={chat.ui.contextOpen()}
                                  accessibilityLabel={
                                    chat.ui.contextOpen() ? "收起本次对话" : "查看本次对话"
                                  }
                                  onPress={chat.actions.selectConversationContext}
                                />
                              ) : null}
                            </View>
                          </View>
                        {chat.data.currentChatPath().length > 1 ? (
                          <View
                            testID="chat-breadcrumb"
                            class="flex-row flex-wrap items-center gap-1"
                          >
                            <Each
                              of={chat.data.currentChatPath()}
                              key={(node) => node.file_name}
                            >
                              {(node, index) => (
                                <View class="flex-row items-center gap-1">
                                  {index() > 0 ? (
                                    <Text class="text-xs text-muted-foreground">
                                      /
                                    </Text>
                                  ) : null}
                                  <ActionButton
                                    testID={`chat-breadcrumb-${index()}`}
                                    label={chatDisplayName(node().file_name)}
                                    tone={
                                      node().file_name === currentChat()?.file_name
                                        ? "primary"
                                        : "ghost"
                                    }
                                    class="h-6 px-1.5"
                                    onPress={() => chat.actions.pickChat(selected()!, node())}
                                  />
                                </View>
                              )}
                            </Each>
                          </View>
                        ) : null}
                        </View>
                      )}
      
                      {chat.ui.renamingChat() && currentChat() ? (
                        <View
                          testID="chat-manager-dialog"
                          class="border-b border-border bg-card px-3 py-2"
                        >
                          <View
                            testID="chat-manager-panel"
                            class="gap-2"
                          >
                            <View class="flex-row items-center gap-2">
                              <View class="flex-1">
                                <Input
                                  testID="rename-chat-input"
                                  accessibilityLabel="聊天名称"
                                  value={chat.ui.renameDraft()}
                                  placeholder="聊天名称"
                                  autoFocus={!isCompact()}
                                  selectTextOnFocus
                                  onChange={(event: { value: string }) =>
                                    chat.ui.renameDraft.set(event.value)
                                  }
                                  class="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground"
                                />
                              </View>
                              <ActionButton
                                testID="save-rename-chat"
                                label="保存"
                                tone="primary"
                                disabled={sending()}
                                onPress={() => void chat.actions.saveRename()}
                              />
                              <ActionButton
                                testID="cancel-rename-chat"
                                label="取消"
                                tone="outline"
                                onPress={() => chat.ui.renamingChat.set(false)}
                              />
                            </View>
                          </View>
                        </View>
                      ) : null}
    </>
  );
}
