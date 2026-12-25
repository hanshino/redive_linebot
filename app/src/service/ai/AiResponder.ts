import { defaultConversationLog, type ConversationLog } from "./ConversationLog";
import { defaultGeminiClient, type GeminiClient } from "./GeminiClient";

/** A chat message on its way to the conversation log. */
export interface ChatMessage {
  /** The chat it was sent in: a group, room or user id. */
  groupId: string | undefined;
  speakerId: string | undefined;
  speakerName: string | null | undefined;
  text: string;
}

/** What to do about a mention: leave it to the next middleware, stay silent, or answer. */
export type MentionResult =
  { action: "next" } | { action: "silent" } | { action: "reply"; text: string };

export interface AiResponder {
  respondToMention: (message: ChatMessage) => Promise<MentionResult>;
  recordPassiveMessage: (message: ChatMessage) => Promise<{ recorded: boolean }>;
  resetConversation: (groupId: string | undefined) => Promise<void>;
}

export const EMPTY_MENTION_REPLY = "欸特我就為了這點B事?";
export const MAX_MENTION_TEXT_LENGTH = 200;
export const MAX_PASSIVE_TEXT_LENGTH = 100;

export function createAiResponder({
  conversationLog = defaultConversationLog,
  geminiClient = defaultGeminiClient,
}: { conversationLog?: ConversationLog; geminiClient?: GeminiClient } = {}): AiResponder {
  return {
    async respondToMention(message) {
      if (message.text === "") return { action: "next" };
      if (message.text.length > MAX_MENTION_TEXT_LENGTH) return { action: "next" };

      const text = message.text.trim();
      if (text.length === 0) return { action: "reply", text: EMPTY_MENTION_REPLY };

      const targetMessage = await conversationLog.recordHumanMessage(message.groupId, {
        speakerId: message.speakerId,
        speakerName: message.speakerName,
        text,
      });
      const messages = await conversationLog.getRecentMessages(message.groupId);
      const promptContext = conversationLog.buildPromptContext(messages, targetMessage);

      try {
        const replyText = await geminiClient.generateReply(promptContext);
        if (replyText === "") return { action: "silent" };

        await conversationLog.recordSelfReply(message.groupId, {
          speakerName: "布丁",
          text: replyText,
        });
        return { action: "reply", text: replyText };
      } catch {
        return { action: "silent" };
      }
    },

    async recordPassiveMessage(message) {
      if (message.text === "") return { recorded: false };
      if (message.text.length > MAX_PASSIVE_TEXT_LENGTH) return { recorded: false };

      await conversationLog.recordHumanMessage(message.groupId, {
        speakerId: message.speakerId,
        speakerName: message.speakerName,
        text: message.text,
      });
      return { recorded: true };
    },

    async resetConversation(groupId) {
      await conversationLog.reset(groupId);
    },
  };
}

export const defaultAiResponder = createAiResponder();
