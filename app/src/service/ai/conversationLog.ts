import { redis } from "../../util/redis";
import { redisKeys } from "../../util/redisKeys";

const HOUR_MS = 60 * 60 * 1000;

/** How much of a chat the AI reads. Measured: about 11 tokens a message, 0.65 a character. */
export const CONTEXT_WINDOW_MS = 3 * HOUR_MS;
export const MAX_CONTEXT_MESSAGES = 50;
export const MAX_CONTEXT_LENGTH = 3000;
export const MAX_MESSAGE_LENGTH = 200;
export const SESSION_TTL = CONTEXT_WINDOW_MS / 1000;
export const EVENT_SCHEMA = "ai.conversation_event.v1";

/** One message of a chat, as its session list in Redis keeps it. */
export interface ConversationEvent {
  schema: string;
  /** The LINE message id. */
  id: string;
  /** "self" is what the bot said; anything else is a member of the chat. */
  role: string;
  speakerId?: string | undefined;
  /** null when LINE gave the speaker no name. */
  speakerName?: string | null | undefined;
  text: string;
  timestamp?: string | undefined;
  /** The message this one replies to. */
  quotedMessageId?: string | undefined;
}

export type MessageInput = Omit<ConversationEvent, "schema" | "role">;

/** The chat a session belongs to: a group, room or user id. */
type ChatId = string | undefined;

export interface ConversationLog {
  recordHumanMessage: (chatId: ChatId, input: MessageInput) => Promise<void>;
  recordSelfReply: (chatId: ChatId, input: MessageInput) => Promise<void>;
  /** The chat's latest messages, oldest first. */
  getRecentMessages: (chatId: ChatId) => Promise<ConversationEvent[]>;
  reset: (chatId: ChatId) => Promise<unknown>;
}

/** What the log uses of the Redis client. */
interface RedisLists {
  rPush: (key: string, elements: string[]) => Promise<unknown>;
  lTrim: (key: string, start: number, stop: number) => Promise<unknown>;
  lRange: (key: string, start: number, stop: number) => Promise<string[]>;
  expire: (key: string, seconds: number) => Promise<unknown>;
  del: (key: string) => Promise<unknown>;
}

export function createConversationLog({
  redisClient = redis,
}: { redisClient?: RedisLists } = {}): ConversationLog {
  async function record(chatId: ChatId, role: string, input: MessageInput): Promise<void> {
    const event: ConversationEvent = {
      schema: EVENT_SCHEMA,
      timestamp: new Date().toISOString(),
      ...input,
      role,
      text: truncate(input.text, MAX_MESSAGE_LENGTH),
    };
    const key = redisKeys.conversation(chatId);
    await redisClient.rPush(key, [JSON.stringify(event)]);
    // One more than the context: the message being answered is in the list too.
    await redisClient.lTrim(key, -(MAX_CONTEXT_MESSAGES + 1), -1);
    await redisClient.expire(key, SESSION_TTL);
  }

  return {
    recordHumanMessage: (chatId, input) => record(chatId, "human", input),
    recordSelfReply: (chatId, input) => record(chatId, "self", input),

    async getRecentMessages(chatId) {
      const rawMessages = await redisClient.lRange(redisKeys.conversation(chatId), 0, -1);
      return rawMessages.map(parseEvent).filter(event => event !== null);
    },

    reset: chatId => redisClient.del(redisKeys.conversation(chatId)),
  };
}

/**
 * What was said before the message `targetId`, oldest first, within the limits above. When the
 * limits leave something out, it is the oldest.
 */
export function selectContext(
  events: readonly ConversationEvent[],
  targetId: string,
  now: number
): ConversationEvent[] {
  const targetIndex = events.findIndex(({ id }) => id === targetId);
  const before = targetIndex === -1 ? events : events.slice(0, targetIndex);

  const selected: ConversationEvent[] = [];
  let length = 0;
  for (const event of before.slice(-MAX_CONTEXT_MESSAGES).reverse()) {
    const sentAt = Date.parse(event.timestamp ?? "");
    length += event.text.length;
    if (now - sentAt > CONTEXT_WINDOW_MS || length > MAX_CONTEXT_LENGTH) break;
    selected.push(event);
  }
  return selected.reverse();
}

/** `text` in at most `max` characters, an ellipsis standing for what was cut. */
export function truncate(text: string, max: number): string {
  const characters = Array.from(text);
  return characters.length <= max ? text : `${characters.slice(0, max - 1).join("")}…`;
}

function isOptionalText(value: unknown): boolean {
  return value === undefined || value === null || typeof value === "string";
}

function isConversationEvent(value: unknown): value is ConversationEvent {
  if (typeof value !== "object" || value === null) return false;
  const fields: Partial<Record<keyof ConversationEvent, unknown>> = value;
  return (
    fields.schema === EVENT_SCHEMA &&
    typeof fields.id === "string" &&
    typeof fields.role === "string" &&
    typeof fields.text === "string" &&
    isOptionalText(fields.speakerId) &&
    isOptionalText(fields.speakerName) &&
    isOptionalText(fields.timestamp) &&
    isOptionalText(fields.quotedMessageId)
  );
}

/** A stored entry as an event, or null when it is not one. */
export function parseEvent(raw: string): ConversationEvent | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    return isConversationEvent(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export const defaultConversationLog = createConversationLog();
