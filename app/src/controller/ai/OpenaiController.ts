import { defaultAiResponder, type ChatMessage } from "../../service/ai/aiResponder";
import { claimPrivacyNotice, PRIVACY_NOTICE } from "../../service/ai/privacyNotice";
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
  const reply = await defaultAiResponder.respond(buildChatMessage(context, text));
  umami.trackBot(context, "ai_conversation", { result: reply.result });

  if (reply.result === "silent") return;
  if (reply.result === "reply") recordOnceSent(context, reply.text);
  await context.replyText(reply.text);
}

/** 私訊裡不是指令的文字，拿來跟布丁閒聊；布丁不說話時回傳 false */
export async function chatPrivately(context: BotContext): Promise<boolean> {
  const message = buildChatMessage(context, context.event.message.text);
  const reply = await defaultAiResponder.respond(message);
  umami.trackBot(context, "ai_conversation", { result: reply.result });

  if (reply.result === "silent") return false;
  if (reply.result === "reply") recordOnceSent(context, reply.text, message);
  await context.replyText(reply.text);

  const { userId } = context.event.source;
  if (reply.result === "reply" && userId !== undefined && (await claimPrivacyNotice(userId))) {
    await context.replyText(PRIVACY_NOTICE);
  }
  return true;
}

/**
 * LINE gives the id of a reply once it is sent. With it, the AI knows when someone replies to it.
 * `asked` is the message it answers, when that is not in the log yet.
 */
function recordOnceSent(context: BotContext, text: string, asked?: ChatMessage): void {
  context.onReplySent(async ([messageId]) => {
    if (asked) await logFailure(defaultAiResponder.recordMessage(asked));
    if (messageId === undefined) return;
    await logFailure(defaultAiResponder.recordSelfReply(getSourceId(context), messageId, text));
  });
}

/** 記錄群組對話，讓 AI 回覆時有前文；指令也會記錄，所以要排在指令之前 */
export async function recordSession(context: BotContext, { next }: Chain): Promise<unknown> {
  // 私訊只記錄閒聊（chatPrivately），指令和兌換碼不記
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
    isPrivate: source.type === "user",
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
