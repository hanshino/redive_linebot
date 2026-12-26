import { errorInfo } from "../../util/errorInfo";
import { DefaultLogger } from "../../util/logger";
import {
  defaultConversationLog,
  EVENT_SCHEMA,
  selectContext,
  truncate,
  type ConversationLog,
} from "./conversationLog";
import { defaultGeminiClient, type GeminiClient } from "./geminiClient";

/** A chat message on its way to the conversation log. */
export interface ChatMessage {
  /** The LINE message id. */
  id: string;
  /** The chat it was sent in: a group, room or user id. */
  chatId: string | undefined;
  speakerId: string | undefined;
  speakerName: string | null | undefined;
  text: string;
  /** The message it replies to. */
  quotedMessageId: string | undefined;
}

/** How a mention was answered: by the AI, or with a set line because of what `result` says. */
export interface MentionReply {
  result: "reply" | "empty" | "quota" | "error";
  text: string;
}

export interface AiResponder {
  respondToMention: (message: ChatMessage) => Promise<MentionReply>;
  recordMessage: (message: ChatMessage) => Promise<void>;
  recordSelfReply: (chatId: string | undefined, id: string, text: string) => Promise<void>;
  resetConversation: (chatId: string | undefined) => Promise<void>;
}

export const EMPTY_MENTION_REPLY = "欸特我就為了這點B事?";
export const QUOTA_REPLY = "我今天話講太多了，讓我休息一下，晚點再來找我";
export const ERROR_REPLY = "我剛剛恍神了，再跟我說一次";
export const MAX_TARGET_LENGTH = 1000;

const TOO_MANY_REQUESTS = 429;

function isQuotaError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "status" in error &&
    error.status === TOO_MANY_REQUESTS
  );
}

export function createAiResponder({
  conversationLog = defaultConversationLog,
  geminiClient = defaultGeminiClient,
}: { conversationLog?: ConversationLog; geminiClient?: GeminiClient } = {}): AiResponder {
  return {
    async respondToMention({ chatId, ...message }) {
      // Without words, a mention still says something when it replies to a message.
      if (message.text === "" && message.quotedMessageId === undefined) {
        return { result: "empty", text: EMPTY_MENTION_REPLY };
      }

      try {
        const events = await conversationLog.getRecentMessages(chatId);
        const text = await geminiClient.generateReply({
          targetMessage: {
            ...message,
            schema: EVENT_SCHEMA,
            role: "human",
            text: truncate(message.text, MAX_TARGET_LENGTH),
          },
          contextMessages: selectContext(events, message.id, Date.now()),
        });
        if (text !== "") return { result: "reply", text };
        DefaultLogger.warn("[ai] the model gave no text");
        return { result: "error", text: ERROR_REPLY };
      } catch (error) {
        DefaultLogger.warn(`[ai] no reply: ${String(errorInfo(error).message)}`);
        return isQuotaError(error)
          ? { result: "quota", text: QUOTA_REPLY }
          : { result: "error", text: ERROR_REPLY };
      }
    },

    async recordMessage({ chatId, ...message }) {
      if (message.text === "") return;
      await conversationLog.recordHumanMessage(chatId, message);
    },

    async recordSelfReply(chatId, id, text) {
      await conversationLog.recordSelfReply(chatId, { id, text });
    },

    async resetConversation(chatId) {
      await conversationLog.reset(chatId);
    },
  };
}

export const defaultAiResponder = createAiResponder();
