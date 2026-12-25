// The Redis list between the bot, which records every group message (ingest.ts), and the
// XP pipeline, which settles them in batches.
import { redis } from "../../../util/redis";
import { redisKeys } from "../../../util/redisKeys";
import * as pipeline from "./pipeline";
import type { ChatEvent } from "./pipeline";

const MAX_BATCH = 1000;

/** The queued event, or null when the payload cannot be one. */
function parseEvent(raw: string): ChatEvent | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null) return null;
  if (!("userId" in parsed) || typeof parsed.userId !== "string") return null;
  if (!("groupId" in parsed) || typeof parsed.groupId !== "string") return null;
  if (!("ts" in parsed) || typeof parsed.ts !== "number") return null;
  const gap = "timeSinceLastMsg" in parsed ? parsed.timeSinceLastMsg : null;
  const count = "groupCount" in parsed ? parsed.groupCount : 0;
  return {
    userId: parsed.userId,
    groupId: parsed.groupId,
    ts: parsed.ts,
    timeSinceLastMsg: typeof gap === "number" ? gap : null,
    groupCount: typeof count === "number" ? count : 0,
  };
}

async function popEvents(max: number): Promise<ChatEvent[]> {
  const events: ChatEvent[] = [];
  for (let i = 0; i < max; i++) {
    const raw = await redis.rPop(redisKeys.chatExpQueue);
    if (raw === null) break;
    // Malformed payloads are skipped: they never re-enter the queue.
    const event = parseEvent(raw);
    if (event) events.push(event);
  }
  return events;
}

/** Takes one batch off the queue and settles it. */
export async function processQueued(): Promise<void> {
  const events = await popEvents(MAX_BATCH);
  if (events.length === 0) return;
  await pipeline.processBatch(events);
}
