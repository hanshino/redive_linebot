import { format } from "node:util";
import config from "config";
import { redis } from "../../util/redis";

const groupSessionKeyTemplate = config.get<string>("redis.keys.groupSession");
export const SESSION_TTL = 3600;
export const MAX_SESSION_MESSAGES = 20;
export const EVENT_SCHEMA = "ai.conversation_event.v1";

/** One message of a chat, as its session list in Redis keeps it. */
export interface ConversationEvent {
  schema: string;
  id: string;
  role: string;
  speakerId?: string | undefined;
  /** null when LINE gave the speaker no name. */
  speakerName?: string | null | undefined;
  text: string;
  timestamp?: string;
  source?: string;
}

export interface MessageInput {
  speakerId?: string | undefined;
  speakerName?: string | null | undefined;
  text: string;
  timestamp?: string;
  source?: string;
}

export interface ConversationContext {
  targetMessage: ConversationEvent;
  contextMessages: ConversationEvent[];
}

/** The chat a session belongs to: a group, room or user id. */
type ChatId = string | undefined;

export interface ConversationLog {
  recordHumanMessage: (groupId: ChatId, input: MessageInput) => Promise<ConversationEvent>;
  recordSelfReply: (groupId: ChatId, input: MessageInput) => Promise<ConversationEvent>;
  /** The chat's latest messages, oldest first. */
  getRecentMessages: (groupId: ChatId) => Promise<ConversationEvent[]>;
  reset: (groupId: ChatId) => Promise<unknown>;
  /** Separates the message to answer from what was said around it. */
  buildPromptContext: (
    messages: readonly ConversationEvent[],
    targetMessage: ConversationEvent
  ) => ConversationContext;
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
  return {
    async recordHumanMessage(groupId, input) {
      return await recordEvent(redisClient, groupId, createEvent({ ...input, role: "human" }));
    },

    async recordSelfReply(groupId, input) {
      return await recordEvent(redisClient, groupId, createEvent({ ...input, role: "self" }));
    },

    async getRecentMessages(groupId) {
      const rawMessages = await redisClient.lRange(sessionKey(groupId), 0, MAX_SESSION_MESSAGES);
      return rawMessages.map(parseEvent).filter(event => event !== null);
    },

    async reset(groupId) {
      return await redisClient.del(sessionKey(groupId));
    },

    buildPromptContext(messages, targetMessage) {
      const contextMessages = messages.filter(message => message.id !== targetMessage.id);
      return { targetMessage, contextMessages };
    },
  };
}

export function createEvent({
  role,
  speakerId,
  speakerName,
  text,
  timestamp = new Date().toISOString(),
  source = "line",
}: MessageInput & { role: string }): ConversationEvent {
  return {
    schema: EVENT_SCHEMA,
    id: `${String(Date.now())}-${Math.random().toString(36).slice(2, 10)}`,
    role,
    speakerId,
    speakerName,
    text,
    timestamp,
    source,
  };
}

async function recordEvent(
  redisClient: RedisLists,
  groupId: ChatId,
  event: ConversationEvent
): Promise<ConversationEvent> {
  const key = sessionKey(groupId);
  await redisClient.rPush(key, [serializeEvent(event)]);
  await redisClient.lTrim(key, -MAX_SESSION_MESSAGES, -1);
  await redisClient.expire(key, SESSION_TTL);
  return event;
}

export function serializeEvent(event: ConversationEvent): string {
  return JSON.stringify(event);
}

function isConversationEvent(value: unknown): value is ConversationEvent {
  return (
    typeof value === "object" &&
    value !== null &&
    "schema" in value &&
    value.schema === EVENT_SCHEMA &&
    "id" in value &&
    typeof value.id === "string" &&
    "role" in value &&
    typeof value.role === "string" &&
    "text" in value &&
    typeof value.text === "string" &&
    (!("speakerName" in value) ||
      value.speakerName === null ||
      typeof value.speakerName === "string")
  );
}

/** A stored entry as an event, or null when it is empty. */
export function parseEvent(raw: string): ConversationEvent | null {
  if (raw === "") return null;

  try {
    const parsed: unknown = JSON.parse(raw);
    if (isConversationEvent(parsed)) return parsed;
  } catch {
    // Legacy Redis session entries were plain transcript strings.
  }

  return {
    schema: "legacy.plain_text",
    id: `legacy-${raw}`,
    role: "human",
    speakerName: "某個群友",
    text: raw,
    source: "legacy",
  };
}

function sessionKey(groupId: ChatId): string {
  return format(groupSessionKeyTemplate, groupId);
}

export const defaultConversationLog = createConversationLog();
