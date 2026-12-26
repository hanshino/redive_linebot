import { defaultAiResponder, type ChatMessage } from "../../service/ai/aiResponder";
import { errorInfo } from "../../util/errorInfo";
import { DefaultLogger } from "../../util/logger";
import * as umami from "../../util/umami";
import { mentionText } from "./mentionText";

/** What these commands use of the bot context. */
interface BotContext {
  event: {
    isText: boolean;
    message: {
      id: string;
      text: string;
      quotedMessageId?: string;
      mention?: { mentionees: { isSelf?: boolean; index: number; length: number }[] };
    };
    source: {
      type: string;
      userId?: string;
      groupId?: string;
      roomId?: string;
      displayName?: string | null;
    };
  };
  state?: { userDatas?: Partial<Record<string, { displayName?: string | null }>> };
  replyText: (message: string) => unknown;
  onReplySent: (listener: (messageIds: string[]) => Promise<void>) => void;
}

interface Chain {
  /** The middleware to run next; returning it passes the event on. */
  next: unknown;
}

/** 標記布丁的訊息，交給 AI 回覆 */
export async function answerMention(context: BotContext): Promise<void> {
  const text = mentionText(context.event.message) ?? "";
  const reply = await defaultAiResponder.respondToMention(buildChatMessage(context, text));
  umami.trackBot(context, "ai_conversation", { result: reply.result });

  if (reply.result === "reply") {
    // LINE gives the id once it is sent. With it, the AI knows when someone replies to this.
    context.onReplySent(async ([messageId]) => {
      if (messageId === undefined) return;
      await logFailure(
        defaultAiResponder.recordSelfReply(getSourceId(context), messageId, reply.text)
      );
    });
  }
  await context.replyText(reply.text);
}

/** 記錄群組對話，讓 AI 回覆時有前文；指令也會記錄，所以要排在指令之前 */
export async function recordSession(context: BotContext, { next }: Chain): Promise<unknown> {
  // 私訊無法標記布丁，用不到前文，不記錄
  if (!context.event.isText || context.event.source.type === "user") return next;

  await logFailure(
    defaultAiResponder.recordMessage(buildChatMessage(context, context.event.message.text))
  );
  return next;
}

export async function resetSession(context: BotContext): Promise<void> {
  await defaultAiResponder.resetConversation(getSourceId(context));
  await context.replyText("已經將對話紀錄清空");
}

/** The log is only context for the AI: failing to write it must not stop a command. */
async function logFailure(recording: Promise<void>): Promise<void> {
  try {
    await recording;
  } catch (error) {
    DefaultLogger.warn(`[ai] message not recorded: ${String(errorInfo(error).message)}`);
  }
}

function buildChatMessage(context: BotContext, text: string): ChatMessage {
  const { message, source } = context.event;
  return {
    id: message.id,
    chatId: getSourceId(context),
    speakerId: source.userId,
    speakerName: getDisplayName(context),
    text,
    quotedMessageId: message.quotedMessageId,
  };
}

/** The id of the chat the event came from. */
function getSourceId({ event: { source } }: BotContext): string | undefined {
  switch (source.type) {
    case "group":
      return source.groupId;
    case "room":
      return source.roomId;
    case "user":
      return source.userId;
    default:
      return undefined;
  }
}

function getDisplayName({ event: { source }, state }: BotContext): string | null | undefined {
  const { displayName = null } = source;
  if (displayName !== null && displayName !== "") return displayName;
  return source.userId === undefined ? undefined : state?.userDatas?.[source.userId]?.displayName;
}
