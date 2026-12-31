import { Text, token, View } from "nsh";
import { Button, Dialog, Input } from "nsh/base";
import { ActionButton, FormActions } from "../../components/ui";
import { CharacterAvatar } from "../../components/CharacterAvatar";
import { AssistantModeSwitch } from "../../components/AssistantModeSwitch";
import { AppIcon } from "../../icons";
import {
  activeBuiltinAssistantMode,
  currentChat,
  openCharacterDetail,
  openPanelSection,
  selected,
  sending,
  config,
} from "../../store";
import { dialogAnimation, isCompact, usesSystemHeader } from "../../adaptation";
import { t } from "../../i18n";
import { chatDisplayName } from "../chatText";
import { useChat } from "./context";
import { chrome, control, surface, type, continuous } from "../../styles";

function Breadcrumbs(props: { compactRow?: boolean }) {
  const chat = useChat();
  return (
    <View
      testID="chat-breadcrumb"
      class={
        props.compactRow
          ? "flex-row flex-wrap items-center gap-1"
          : "flex-row flex-wrap items-center gap-0.5"
      }
    >
      <Each of={chat.data.currentChatPath()} key={(node) => node.file_name}>
        {(node, index) => (
          <View class="flex-row items-center gap-0.5">
            {index() > 0 ? (
              <AppIcon
                name="chevronRight"
                size={11}
                color={token("tertiary-label")}
              />
            ) : null}
            <ActionButton
              testID={`chat-breadcrumb-${index()}`}
              label={chatDisplayName(node().file_name)}
              tone={
                node().file_name === currentChat()?.file_name
                  ? "primary"
                  : "ghost"
              }
              class="min-h-7 px-2 py-0.5"
              hitSlop={8}
              onPress={() => chat.actions.pickChat(selected()!, node())}
            />
          </View>
        )}
      </Each>
    </View>
  );
}

export function ChatHeader() {
  const chat = useChat();
  const modelReady = () => config().base_url !== "" && config().model !== "";
  return (
    <>
      {isCompact() || usesSystemHeader() ? (
        chat.data.currentChatPath().length > 1 ? (
          <View
            class={`${surface.chrome} px-3 py-1.5`}
          >
            <Breadcrumbs compactRow />
          </View>
        ) : null
      ) : (
        <View class={`gap-2 px-5 py-3 ${surface.chrome}`}>
          <View class="flex-row flex-wrap items-center justify-between gap-3">
            <Button
              testID="chat-character-detail"
              accessibilityLabel={`查看角色 ${selected()!.name} 详情`}
              onPress={() => openCharacterDetail(selected())}
              class="min-h-11 flex-1 flex-row items-center gap-3 rounded-control px-1 py-1 active:opacity-75"
              style={{ ...continuous, minWidth: 200 }}
            >
              <CharacterAvatar
                character={selected()!}
                size={40}
                class="rounded-full"
              />
              <View class="flex-1 gap-0.5">
                <View class="flex-row items-center gap-2">
                  <Text
                    class={`${type.headline} text-foreground`}
                    style={{ numberOfLines: 1 }}
                  >
                    {activeBuiltinAssistantMode()?.name ?? selected()!.name}
                  </Text>
                  <View
                    class={`h-1.5 w-1.5 rounded-full ${
                      modelReady() ? "bg-success" : "bg-warning"
                    }`}
                  />
                  <Text class={`${type.caption1} text-tertiary-label`}>
                    {modelReady() ? config().model : "未配置模型"}
                  </Text>
                </View>
                <View class="flex-row items-center gap-1">
                  <AppIcon
                    name="chat"
                    size={12}
                    color={token("secondary-label")}
                  />
                  {currentChat() ? (
                    <Text
                      class={`${type.footnote} text-secondary-label`}
                      style={{ numberOfLines: 1 }}
                    >
                      {chatDisplayName(currentChat()!.file_name)}
                    </Text>
                  ) : null}
                </View>
              </View>
            </Button>
            <View class="flex-row flex-wrap items-center gap-2">
              <AssistantModeSwitch />
              {!modelReady() ? (
                <ActionButton
                  testID="configure-model"
                  label={t("chat.configureModel")}
                  icon="settings"
                  tone="primary"
                  size="md"
                  onPress={() => {
                    openPanelSection("api-connections");
                  }}
                />
              ) : null}
              {selected() ? (
                <ActionButton
                  testID="chat-context"
                  label={t("chat.context")}
                  icon="sidebar"
                  tone={chat.ui.contextOpen() ? "primary" : "outline"}
                  size="md"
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
          {chat.data.currentChatPath().length > 1 ? <Breadcrumbs /> : null}
        </View>
      )}


    </>
  );
}

/** Rename dialog lives at the ChatPage root so it also works on the compact list route. */
export function ChatRenameDialog() {
  const chat = useChat();
  return (
          <Dialog
            testID="chat-manager-dialog"
            open={chat.ui.renamingChat() && !!currentChat()}
            presentation={isCompact() ? "pageSheet" : undefined}
            animation={dialogAnimation()}
            accessibilityLabel="重命名聊天"
            class={
              isCompact()
                ? "bg-background"
                : "rounded-sheet border-[0.5px] border-separator bg-background shadow-sheet"
            }
            style={
              isCompact()
                ? { width: "100%", flex: 1 }
                : { ...continuous, width: 420, maxWidth: "100%", alignSelf: "center" }
            }
            backdropClass="bg-scrim"
            onCancel={() => chat.ui.renamingChat.set(false)}
            onOpenChange={(event) => {
              if (!event.open) chat.ui.renamingChat.set(false);
            }}
          >
            <View testID="chat-manager-panel" class="gap-3 p-4">
              <Text class={`${type.headline} text-foreground`}>重命名聊天</Text>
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
                class={control.field}
                style={continuous}
              />
              <FormActions>
                <ActionButton
                  testID="save-rename-chat"
                  label="保存"
                  tone="primary"
                  fullWidth
                  disabled={sending()}
                  onPress={() => void chat.actions.saveRename()}
                />
                <ActionButton
                  testID="cancel-rename-chat"
                  label="取消"
                  tone="outline"
                  fullWidth
                  onPress={() => chat.ui.renamingChat.set(false)}
                />
              </FormActions>
            </View>
          </Dialog>
  );
}
