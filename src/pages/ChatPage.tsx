import { signal, Text, View } from "nsh";
import { NavPage } from "nsh/base";
import {
  chatStack,
  currentChat,
  importCharacter,
  importing,
  selected,
} from "../store";
import { ListDetailLayout } from "../components/ListDetail";
import { ActionButton, EmptyState } from "../components/ui";
import { PageFrame } from "../components/PageFrame";
import { isCompact, nativeHeaderStyle, usesSystemHeader } from "../adaptation";
import { t } from "../i18n";
import { ConversationContext } from "./ConversationContext";
import { ChatSidebar } from "./chat/ChatSidebar";
import { ChatComposer } from "./chat/ChatComposer";
import { CheckpointsView } from "./chat/CheckpointsView";
import { ChatHeader, ChatRenameDialog } from "./chat/ChatHeader";
import { ChatMessageList } from "./chat/ChatMessageList";
import { ChatContext, useChat } from "./chat/context";
import { createChatSession } from "./chat/session";
import { layout, surface, type } from "../styles";

export function ChatPage() {
  const chat = createChatSession();
  return (
    <ChatContext.Provider value={chat}>
      <ChatPageContent />
    </ChatContext.Provider>
  );
}

function ChatPageContent() {
  const chat = useChat();
  const { ui, actions, header, checkpoints } = chat;
  const composerHeight = signal(0);

  const chatView = (
    <View class="flex-1 bg-background">
      {selected() ? (
        <View class="flex-1 flex-row">
          {!isCompact() && ui.sidebarCollapsed() ? (
            <View
              testID="chat-sidebar-rail"
              class="items-center gap-1.5 border-r-[0.5px] border-separator bg-sidebar px-2 py-3"
            >
              <ActionButton
                testID="toggle-sidebar"
                label="展开侧栏"
                icon="sidebar"
                hideLabel
                tone="ghost"
                accessibilityLabel="展开侧栏"
                selected={false}
                onPress={() => ui.sidebarCollapsed.set(false)}
              />
            </View>
          ) : null}
          <View
            class="flex-1 flex-col"
            style={{ paddingBottom: "env(keyboard-inset-height)" }}
          >
            <ChatHeader />
            <View class="flex-1" style={{ position: "relative" }}>
              <ChatMessageList
                composerHeight={() => composerHeight()}
              />
              <ChatComposer
                onHeightChange={(height) => composerHeight.set(height)}
              />
            </View>
          </View>

          {!isCompact() && ui.contextOpen() ? (
            <ConversationContext
              onClose={() => ui.contextOpen.set(false)}
            />
          ) : null}
        </View>
      ) : (
        <EmptyState icon="chat" title={t("chat.emptyTitle")} class="flex-1">
          <ActionButton
            label={t("chat.importCharacter")}
            icon="import"
            tone="primary"
            size="md"
            disabled={importing()}
            onPress={importCharacter}
          />
        </EmptyState>
      )}
    </View>
  );

  const checkpointsView = <CheckpointsView />;

  return (
    <ChatContext.Provider value={chat}>
      <View class="flex-1 flex-col bg-background">
        {!isCompact() && checkpoints.checkpointsOpen() ? (
          <View class="flex-1 flex-col bg-background">
            {checkpointsView}
          </View>
        ) : (
          <ListDetailLayout
            testID="chat"
            sidebarTitle={t("shell.chat")}
            stack={chatStack}
            compactRoot="list"
            desktopRoot="chat"
            sidebarHidden={() => ui.sidebarCollapsed()}
            onSidebarVisibilityChange={(visible) =>
              ui.sidebarCollapsed.set(!visible)
            }
            list={<ChatSidebar />}
            isListRoute={(route) => route === "list"}
            detail={(route) =>
              route === "checkpoints" && currentChat() ? (
                checkpointsView
              ) : route === "context" && isCompact() ? (
                <ConversationContext
                  compactMode
                  onClose={actions.closeConversationContext}
                />
              ) : (
                chatView
              )
            }
            sidebarPage={(content) => (
              <NavPage
                testID="chat-sidebar-page"
                title={t("shell.chat")}
                headerVisible={usesSystemHeader()}
                headerStyle={nativeHeaderStyle()}
              >
                {content}
              </NavPage>
            )}
            detailPage={(route, content) => (
              <NavPage
                testID="chat-detail-page"
                title={
                  route === "checkpoints"
                    ? "聊天检查点"
                    : selected()?.name ?? "聊天"
                }
                headerRight={
                  route === "checkpoints" ? undefined : header.chatHeaderRight()
                }
                headerVisible={usesSystemHeader()}
                headerStyle={nativeHeaderStyle()}
              >
                {content}
              </NavPage>
            )}
            compactPage={(route, content) =>
              route === "list" ? (
                <PageFrame
                  testID="chat-list-page"
                  title={t("shell.chat")}
                  actions={header.chatListActions}
                >
                  {content}
                </PageFrame>
              ) : route === "context" ? (
                <PageFrame
                  testID="context-page"
                  title={t("chat.context")}
                  onBack={actions.closeConversationContext}
                  backTestID="context-back"
                  hidesBottomBarWhenPushed
                >
                  {content}
                </PageFrame>
              ) : route === "checkpoints" ? (
                <PageFrame
                  testID="checkpoints-page"
                  title="聊天检查点"
                  onBack={checkpoints.closeCheckpointsDialog}
                  backTestID="close-checkpoints"
                  hidesBottomBarWhenPushed
                >
                  {content}
                </PageFrame>
              ) : (
                <PageFrame
                  testID="chat-page"
                  title={selected()?.name ?? "聊天"}
                  onBack={() => chatStack.pop()}
                  backTestID="chat-back"
                  actions={header.chatHeaderActions}
                  hidesBottomBarWhenPushed
                >
                  {content}
                </PageFrame>
              )
            }
            inline={({ list }) => (
              <>
                {list}
                {chatView}
              </>
            )}
          />
        )}
        <ChatRenameDialog />
      </View>
    </ChatContext.Provider>
  );
}
