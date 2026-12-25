// The worker's side of the event queue: every webhook event the bot received is taken off it
// once a second, to track members, record XP and topics, and keep the reply tokens.
import { DefaultLogger } from "../../../util/Logger";
import { redis } from "../../../util/redis";
import { redisKeys } from "../../../util/redisKeys";
import * as replyTokenQueue from "../../../util/replyTokenQueue";
import { drainSource } from "../BroadcastDrainService";
import { handleChatExp } from "../../chatlevel/chatXp/ingest";
import { handleTopicAnalysis } from "../../topic/ingest";
import { sourceIdOf, toBotEvent, type BotEvent } from "./event";
import * as membership from "./membership";

const MAX_EVENTS = 1000;

const ROUTES: ReadonlyMap<string | undefined, (event: BotEvent) => Promise<void>> = new Map([
  ["follow", membership.handleFollow],
  ["unfollow", membership.handleUnfollow],
  ["join", membership.handleJoin],
  ["leave", membership.handleLeave],
  ["memberJoined", membership.handleMemberJoined],
  ["memberLeft", membership.handleMemberLeft],
  ["message", membership.handleMessage],
  ["unsend", membership.handleUnsend],
]);

/** Handles up to MAX_EVENTS queued events, oldest first. */
export async function processQueued(): Promise<void> {
  for (let i = 0; i < MAX_EVENTS; i++) {
    const data = await redis.rPop(redisKeys.eventQueue);
    if (data === null || data === "") break;
    const event = toBotEvent(JSON.parse(data));
    await Promise.all([handleEvent(event), handleChatExp(event), handleTopicAnalysis(event)]);
  }
}

async function handleEvent(event: BotEvent): Promise<void> {
  const action = ROUTES.get(event.type);
  if (!action) return;

  try {
    await action(event);
    await saveReplyToken(event);
    tryDrainBroadcast(event);
  } catch (e) {
    DefaultLogger.error("[EventDequeue]", e);
  }
}

/**
 * Fire-and-forget drain after we've just stored a fresh reply token — if this event comes from a
 * group/room with pending broadcast events, the drainer can immediately consume them with the
 * token we just saved. Errors are logged but never allowed to fail the main event pipeline.
 */
export function tryDrainBroadcast({ source }: BotEvent): void {
  if (source?.type !== "group" && source?.type !== "room") return;
  drainSource(sourceIdOf(source)).catch((err: unknown) => {
    DefaultLogger.error("[EventDequeue.tryDrainBroadcast]", err);
  });
}

export async function saveReplyToken(event: BotEvent): Promise<void> {
  const sourceId = sourceIdOf(event.source);
  const token = event.replyToken;

  // LINE source IDs: U=user, C=group, R=room. `D` is preserved from the
  // pre-M4 regex for backwards-compat; M4 added R so room tokens no longer
  // get silently dropped.
  if (sourceId === undefined || !/^[CUDR][0-9a-f]{32}$/.test(sourceId)) return;
  if (token === undefined || token === null || token === "") return;

  await replyTokenQueue.saveToken(sourceId, token, event.timestamp);
}
