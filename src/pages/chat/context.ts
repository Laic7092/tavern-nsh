import { context } from "nsh";
import type { ChatSession } from "./session";

export const ChatContext = context<ChatSession | null>(null);

export function useChat(): ChatSession {
  const session = ChatContext();
  if (!session) throw new Error("ChatContext is missing");
  return session;
}
