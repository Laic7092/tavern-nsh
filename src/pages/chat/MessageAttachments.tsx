import { Image, Text, View } from "nsh";
import { ActionButton } from "../../components/ui";
import { currentChat, removeMessageAttachment, selected, sending } from "../../store";
import type { ChatMessage } from "../../types";
import { formatAttachmentSize, isImageAttachment } from "../../attachments";
import { continuous } from "../../styles";

export function MessageAttachmentTray(props: {
  message: () => ChatMessage;
  index: () => number;
}) {
    const attachments = () => props.message().extra?.attachments ?? [];
    const index = () => props.index();
    return (
      <View
        testID={`message-attachments-${index()}`}
        class="flex-row flex-wrap gap-2"
      >
        <Each of={attachments()} key={(attachment) => attachment.id}>
          {(attachment, itemIndex) => (
            <View
              testID={`message-attachment-${index()}-${itemIndex()}`}
              class="gap-1.5 rounded-control bg-fill p-1.5"
              style={continuous}
            >
              {isImageAttachment(attachment()) && attachment().data_url ? (
                <Image
                  testID={`message-attachment-image-${index()}-${itemIndex()}`}
                  src={attachment().data_url!}
                  class="overflow-hidden rounded-control"
                  style={{ ...continuous, width: 128, height: 128 }}
                />
              ) : null}
              <View class="flex-row items-center gap-1.5">
                <Text
                  class="max-w-40 text-caption1 text-card-foreground"
                  style={{ numberOfLines: 1 }}
                >
                  {attachment().name}
                </Text>
                <Text class="text-caption2 text-secondary-label">
                  {formatAttachmentSize(attachment().size)}
                </Text>
                {!sending() ? (
                  <ActionButton
                    testID={`message-attachment-remove-${index()}-${itemIndex()}`}
                    label="移除"
                    icon="close"
                    hideLabel
                    tone="ghost"
                    accessibilityLabel="移除附件"
                    hitSlop={8}
                    class="h-7 w-7 rounded-full px-0"
                    onPress={() => {
                      const character = selected();
                      const chat = currentChat();
                      if (!character || !chat) return;
                      void removeMessageAttachment(
                        character,
                        chat.file_name,
                        index(),
                        attachment().id,
                      );
                    }}
                  />
                ) : null}
              </View>
            </View>
          )}
        </Each>
      </View>
    );
  }


