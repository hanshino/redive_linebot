// A LINE webhook event as the bot queued it (src/middleware/statistics), reduced to what the
// worker reads.
import { fieldsOf } from "../../../util/requestBody";

export interface BotEventSource {
  type?: string | undefined;
  userId?: string | undefined;
  groupId?: string | undefined;
  roomId?: string | undefined;
}

export interface BotEvent {
  type?: string | undefined;
  timestamp?: number | undefined;
  replyToken?: string | null | undefined;
  source?: BotEventSource | undefined;
  message?: { type?: string | undefined; text?: string | undefined } | undefined;
  /** The first member a memberJoined event names. */
  joinedUserId?: string | undefined;
  /** The first member a memberLeft event names. */
  leftUserId?: string | undefined;
}

const textOf = (value: unknown): string | undefined =>
  typeof value === "string" ? value : undefined;

function firstMemberId(value: unknown): string | undefined {
  const { members } = fieldsOf(value);
  return Array.isArray(members) ? textOf(fieldsOf(members[0])["userId"]) : undefined;
}

export function toBotEvent(value: unknown): BotEvent {
  const event = fieldsOf(value);
  const source = fieldsOf(event["source"]);
  const message = fieldsOf(event["message"]);
  return {
    type: textOf(event["type"]),
    timestamp: typeof event["timestamp"] === "number" ? event["timestamp"] : undefined,
    replyToken: textOf(event["replyToken"]),
    source: {
      type: textOf(source["type"]),
      userId: textOf(source["userId"]),
      groupId: textOf(source["groupId"]),
      roomId: textOf(source["roomId"]),
    },
    message: { type: textOf(message["type"]), text: textOf(message["text"]) },
    joinedUserId: firstMemberId(event["joined"]),
    leftUserId: firstMemberId(event["left"]),
  };
}

/** The group, room or user an event came from. */
export function sourceIdOf(source: BotEventSource | undefined): string | undefined {
  switch (source?.type) {
    case "group":
      return source.groupId;
    case "room":
      return source.roomId;
    case "user":
      return source.userId;
    case undefined:
    default:
      return undefined;
  }
}

export const hasId = (id: string | undefined): id is string => id !== undefined && id !== "";
