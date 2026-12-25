import { defaultAiResponder, type ChatMessage } from "../../service/ai/AiResponder";
import * as umami from "../../util/umami";

interface Mentionee {
  isSelf?: boolean;
  index: number;
  length: number;
}

/** What these commands use of the bot context. */
interface BotContext {
  event: {
    isText: boolean;
    message: { text: string; mention?: { mentionees: Mentionee[] } };
    source: {
      type: string;
      userId?: string;
      groupId?: string;
      roomId?: string;
      displayName?: string | null;
    };
  };
  state?: { userDatas?: Partial<Record<string, { displayName?: string | null }>> };
  replyText: (message: string) => Promise<unknown>;
}

interface Chain {
  /** The middleware to run next; returning it passes the event on. */
  next: unknown;
}

/** 自然言語理解 */
export async function naturalLanguageUnderstanding(
  context: BotContext,
  { next }: Chain
): Promise<unknown> {
  // 只處理文字訊息
  if (!context.event.isText) return next;

  const { text, mention } = context.event.message;
  const mentionSelf = mention?.mentionees.find(mentionee => mentionee.isSelf === true);
  if (!mentionSelf) return next;

  umami.track("ai_conversation", "/bot/application/ai_conversation", umami.getSourceData(context));

  const replaceTarget = text.slice(mentionSelf.index, mentionSelf.index + mentionSelf.length);
  const replaceText = text.replace(replaceTarget, "").trim();
  const result = await defaultAiResponder.respondToMention(
    buildConversationMessage(context, replaceText)
  );

  if (result.action === "next") return next;
  if (result.action === "reply") return await context.replyText(result.text);
  return undefined;
}

/** 只記錄對話 */
export async function recordSession(context: BotContext, { next }: Chain): Promise<unknown> {
  // 只處理文字訊息
  if (!context.event.isText) return next;

  const { text } = context.event.message;
  await defaultAiResponder.recordPassiveMessage(buildConversationMessage(context, text));
  return next;
}

export async function resetSession(context: BotContext): Promise<void> {
  await defaultAiResponder.resetConversation(getSourceId(context));
  await context.replyText("已經將對話紀錄清空");
}

function buildConversationMessage(context: BotContext, text: string): ChatMessage {
  return {
    groupId: getSourceId(context),
    speakerId: context.event.source.userId,
    speakerName: getDisplayName(context),
    text,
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
