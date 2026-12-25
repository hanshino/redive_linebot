import { randomUUID } from "node:crypto";
import { errorInfo } from "./errorInfo";
import { redis } from "./redis";

/** What a caller queues. `flex` wins over `text`; the other fields are kept for debugging. */
export interface BroadcastEvent {
  type?: string;
  userId?: string | undefined;
  text?: string;
  flex?: { altText: string; contents: object };
  payload?: unknown;
  createdAt?: number;
}

export type BroadcastMessage =
  { type: "text"; text: string } | { type: "flex"; altText: string; contents: object };

export interface DrainResult {
  drained: number;
  reason?: "lock_failed" | "locked" | "no_token" | "reply_failed" | "lock_lost";
}

interface ErrorLogger {
  error: (message: string, meta: unknown) => void;
}

export interface DrainDeps {
  lineClient: { reply: (token: string, messages: BroadcastMessage[]) => Promise<unknown> };
  replyTokenQueue: { pullFreshToken: (groupId: string) => Promise<string | null> };
  logger?: ErrorLogger | undefined;
}

type GroupId = string | null | undefined;

export const BROADCAST_QUEUE_KEY = (groupId: string): string => `BROADCAST_QUEUE_${groupId}`;
export const DRAIN_LOCK_KEY = (groupId: string): string => `BROADCAST_DRAIN_LOCK_${groupId}`;
export const TTL_SECONDS = 86400;
// LINE `reply` accepts up to 5 messages per call.
export const MAX_BATCH = 5;
// Long enough to cover one LINE reply round-trip, short enough that a crashed
// drainer only stalls this group until the next sweep.
export const LOCK_TTL_SECONDS = 10;

// Compare-and-delete. A plain DEL is unsafe: if our critical section outran the
// TTL, the key we would delete belongs to the successor that legitimately took
// over, and deleting it lets a third drainer in while the successor is mid-send.
const RELEASE_LOCK_LUA =
  'if redis.call("GET", KEYS[1]) == ARGV[1] then return redis.call("DEL", KEYS[1]) else return 0 end';

// Verify-and-extend in one round trip. A bare GET compare would still leave a
// gap: the TTL could lapse between the check and the lTrim. Re-arming the TTL in
// the same atomic script is the smaller correct option — one eval instead of a
// GET plus a race — and it hands the lTrim a full fresh window.
const RENEW_LOCK_LUA =
  'if redis.call("GET", KEYS[1]) == ARGV[1] then return redis.call("PEXPIRE", KEYS[1], ARGV[2]) else return 0 end';

/**
 * Push a broadcast event onto the group's queue. The drainer consumes these.
 * If groupId is falsy the event is silently dropped — reply-token delivery
 * requires a concrete source.
 *
 * @returns true if pushed, false if dropped
 */
export async function pushEvent(groupId: GroupId, event: BroadcastEvent): Promise<boolean> {
  if (groupId === undefined || groupId === null || groupId === "") return false;
  const payload = { createdAt: Date.now(), ...event };
  const key = BROADCAST_QUEUE_KEY(groupId);
  await redis.lPush(key, JSON.stringify(payload));
  await redis.expire(key, TTL_SECONDS);
  return true;
}

/** The LINE message for a queued event, which was read back from JSON and can be anything. */
export function formatMessage(event: unknown): BroadcastMessage {
  if (typeof event === "object" && event !== null) {
    if ("flex" in event && typeof event.flex === "object" && event.flex !== null) {
      const { flex } = event;
      const altText = "altText" in flex ? flex.altText : undefined;
      const contents = "contents" in flex ? flex.contents : undefined;
      if (
        typeof altText === "string" &&
        altText !== "" &&
        typeof contents === "object" &&
        contents !== null
      ) {
        return { type: "flex", altText, contents };
      }
    }
    if ("text" in event && typeof event.text === "string" && event.text !== "") {
      return { type: "text", text: event.text };
    }
  }
  return { type: "text", text: "[空事件]" };
}

function parseOrNull(raw: string): unknown {
  try {
    const parsed: unknown = JSON.parse(raw);
    return parsed;
  } catch {
    return null;
  }
}

function logError(logger: ErrorLogger | undefined, message: string, meta: object): void {
  logger?.error(`[broadcastQueue.drain] ${message}`, meta);
}

/**
 * Re-assert ownership and re-arm the TTL atomically.
 * @returns true if the lock is still ours
 */
async function renewLock(
  lockKey: string,
  lockToken: string,
  logger: ErrorLogger | undefined,
  groupId: string
): Promise<boolean> {
  try {
    const renewed = await redis.eval(RENEW_LOCK_LUA, {
      keys: [lockKey],
      arguments: [lockToken, String(LOCK_TTL_SECONDS * 1000)],
    });
    return Number(renewed) === 1;
  } catch (err) {
    // Can't prove we still own it, so treat it as lost: the destructive lTrim
    // must never run on an unverified lock.
    logError(logger, "lock renew failed", { groupId, err: errorInfo(err).message });
    return false;
  }
}

/** Compare-and-delete; never throws, a stuck lock still expires by TTL. */
async function releaseLock(
  lockKey: string,
  lockToken: string,
  logger: ErrorLogger | undefined,
  groupId: string
): Promise<void> {
  try {
    await redis.eval(RELEASE_LOCK_LUA, { keys: [lockKey], arguments: [lockToken] });
  } catch (err) {
    logError(logger, "lock release failed", { groupId, err: errorInfo(err).message });
  }
}

/**
 * Drain up to MAX_BATCH oldest events from a group's queue using a fresh
 * reply token. Unparseable entries are skipped but still counted toward the
 * lTrim so they don't pile up. On reply failure the slice is left intact so
 * the next drain cycle retries.
 *
 * Concurrency: EventDequeue fires a drain per inbound group message while the
 * 30s cron sweeps the same keys, so two drains can overlap on one group. Each
 * would pull its own fresh reply token, send the same slice, and lTrim twice —
 * duplicate messages plus events discarded that were never delivered. A
 * per-group Redis NX lock serialises them; the loser does nothing.
 *
 * The queue is only read once the lock is held. Reading first would let both
 * callers capture the same slice before either could be turned away.
 *
 * The lock value is a per-call random token, and it is released — compare-and-
 * delete — in a finally, so success and failure both free the group immediately
 * instead of waiting out the TTL. The TTL is only the crash backstop now.
 *
 * The token alone does not close the whole hole: a reply that outruns
 * LOCK_TTL_SECONDS lets a successor legitimately acquire while we are still
 * holding the slice we read. So ownership is re-asserted right before lTrim,
 * the one destructive step; if the lock is no longer ours we do not trim,
 * because the successor may already have claimed that slice.
 */
export async function drain(groupId: GroupId, deps: DrainDeps): Promise<DrainResult> {
  if (groupId === undefined || groupId === null || groupId === "") return { drained: 0 };
  const { lineClient, replyTokenQueue, logger } = deps;
  const key = BROADCAST_QUEUE_KEY(groupId);
  const lockKey = DRAIN_LOCK_KEY(groupId);
  const lockToken = randomUUID();

  let lockAcquired: unknown;
  try {
    lockAcquired = await redis.set(lockKey, lockToken, {
      expiration: { type: "EX", value: LOCK_TTL_SECONDS },
      condition: "NX",
    });
  } catch (err) {
    // Fail safe: an unreachable lock must stop the drain, never fall through to
    // an unlocked one. The events stay queued for the next cycle.
    logError(logger, "lock failed", { groupId, err: errorInfo(err).message });
    return { drained: 0, reason: "lock_failed" };
  }
  if (lockAcquired === null) return { drained: 0, reason: "locked" };

  try {
    const raws = await redis.lRange(key, -MAX_BATCH, -1);
    if (raws.length === 0) return { drained: 0 };

    const token = await replyTokenQueue.pullFreshToken(groupId);
    if (token === null) return { drained: 0, reason: "no_token" };

    // lRange returned newest-to-oldest within the tail slice; reverse for
    // chronological (oldest-first) display order.
    const events = raws.map(parseOrNull).filter(Boolean).reverse();
    const messages = events.map(formatMessage);

    try {
      await lineClient.reply(token, messages);
    } catch (err) {
      logError(logger, "reply failed", { groupId, err: errorInfo(err).message });
      return { drained: 0, reason: "reply_failed" };
    }

    if (!(await renewLock(lockKey, lockToken, logger, groupId))) {
      // Lost the lock mid-flight. Trimming now could delete a slice the current
      // owner is about to deliver, or events pushed after ours. Leaving them
      // queued risks a duplicate announcement next cycle — at-least-once beats
      // silently dropping a cycle-clear.
      logError(logger, "lock lost before trim, skipping lTrim", { groupId });
      return { drained: 0, reason: "lock_lost" };
    }

    await redis.lTrim(key, 0, -(raws.length + 1));
    return { drained: raws.length };
  } finally {
    await releaseLock(lockKey, lockToken, logger, groupId);
  }
}
