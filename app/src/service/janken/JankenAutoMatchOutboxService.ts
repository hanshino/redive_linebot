import * as AchievementUserLock from "../../model/achievement/AchievementUserLock";
import * as JankenAutoMatchOutbox from "../../model/janken/JankenAutoMatchOutbox";
import type { OutboxRow } from "../../model/janken/JankenAutoMatchOutbox";
import { transaction, type Id } from "../../model/queryBuilder";
import { toUtc8Date } from "../../util/date";
import { errorInfo } from "../../util/errorInfo";
import { DefaultLogger } from "../../util/logger";
import * as AchievementEngineService from "../achievement/AchievementEngineService";
import type { EventContext } from "../achievement/AchievementEngineService";

const EVENT_NAMES: ReadonlySet<string> = new Set(JankenAutoMatchOutbox.EVENT_NAMES);
const DEFAULT_LIMIT = 100;
const DEFAULT_BASE_BACKOFF_MS = 30 * 1000;
const MAX_BACKOFF_MS = 60 * 60 * 1000;
const MAX_SKIPPED_CANDIDATES = 1000;
const LOGGABLE_DRIVER_CODES: ReadonlySet<string> = new Set([
  "ER_DUP_ENTRY",
  "ER_LOCK_DEADLOCK",
  "ER_LOCK_WAIT_TIMEOUT",
  "ECONNRESET",
  "PROTOCOL_CONNECTION_LOST",
]);
/** Errors processNext threw after writing the row's backoff: drain counts them and moves on. */
const recordedFailures = new WeakSet<Error>();

export interface ProcessedEvent {
  status: "processed";
  id: Id;
  matchId: string;
  eventName: string;
}

export interface DrainResult {
  processed: number;
  failed: number;
}

function safeErrorCode(error: unknown): string {
  const { code, message = "" } = errorInfo(error);
  if (message.includes("definition revision mismatch")) {
    return "ACHIEVEMENT_TRACKING_REVISION_MISMATCH";
  }
  if (message.includes("tracked Redis payload malformed")) {
    return "ACHIEVEMENT_TRACKED_PAYLOAD_MALFORMED";
  }
  if (typeof code === "string" && LOGGABLE_DRIVER_CODES.has(code)) return code;
  return "ACHIEVEMENT_EVALUATION_FAILED";
}

function parsePayload(payload: unknown): { streak?: unknown; feature?: unknown } {
  if (payload === null || payload === undefined) return {};
  let parsed: unknown = payload;
  if (typeof payload === "string") {
    try {
      parsed = JSON.parse(payload);
    } catch (error) {
      throw new Error("janken auto-match outbox payload malformed", { cause: error });
    }
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error("janken auto-match outbox payload malformed");
  }
  return parsed;
}

function eventContext(row: OutboxRow): EventContext {
  const payload = parsePayload(row.payload);
  return {
    // `date` follows AchievementEngineService's existing dated-context convention (SigninService).
    date: toUtc8Date(row.run_date),
    occurredAt: new Date(row.occurred_at),
    // AchievementEngineService 的既有猜拳 strategy 只讀這兩個 payload 欄位；不透傳任意 JSON。
    ...(row.event_name === "janken_win" && payload.streak !== undefined
      ? { streak: payload.streak }
      : {}),
    ...(payload.feature === undefined ? {} : { feature: payload.feature }),
  };
}

async function ensureUserLockOutsideTransaction(userId: string): Promise<void> {
  if (!(await AchievementUserLock.exists(userId)))
    await AchievementEngineService.ensureUserLock(userId);
}

function backoffMs(attempts: number, baseBackoffMs: number): number {
  return Math.min(baseBackoffMs * 2 ** Math.min(Math.max(attempts - 1, 0), 10), MAX_BACKOFF_MS);
}

async function recordFailure(
  candidateId: Id,
  error: unknown,
  now: Date,
  baseBackoffMs: number
): Promise<void> {
  await transaction(async trx => {
    const row = await JankenAutoMatchOutbox.lockById(candidateId, trx);
    if (!row || row.processed_at) return;
    const attempts = row.attempts + 1;
    const lastError = JSON.stringify({
      code: safeErrorCode(error),
      retry_at_ms: now.getTime() + backoffMs(attempts, baseBackoffMs),
    });
    await JankenAutoMatchOutbox.recordFailure(candidateId, { attempts, lastError }, trx);
  });
}

/** @returns null 表示這列已被別的 worker 鎖住或處理完 */
async function processCandidate(candidateId: Id, now: Date): Promise<ProcessedEvent | null> {
  return await transaction(async trx => {
    const row = await JankenAutoMatchOutbox.lockPending(candidateId, now.getTime(), trx);
    if (!row) return null;
    if (!EVENT_NAMES.has(row.event_name)) {
      throw new Error("unsupported janken auto-match outbox event");
    }

    await AchievementEngineService.evaluateInTransaction(
      trx,
      row.user_id,
      row.event_name,
      eventContext(row)
    );
    const marked = await JankenAutoMatchOutbox.markProcessed(row.id, now, trx);
    if (marked !== 1) throw new Error("outbox processed marker update failed");
    return {
      status: "processed",
      id: row.id,
      matchId: row.match_id,
      eventName: row.event_name,
    };
  });
}

/**
 * 處理一列 pending outbox。先在 trx 外 peek 同一 candidate 並 autocommit ensure 它的 user mutex，
 * 再於 trx 內只鎖該 candidate id；若已被其他 worker 鎖住，SKIP LOCKED 後改看下一個 id。
 * strict achievement effect 與 processed_at 共用同一 transaction。
 */
export async function processNext({
  now = new Date(),
  baseBackoffMs = DEFAULT_BASE_BACKOFF_MS,
}: {
  now?: Date;
  baseBackoffMs?: number | undefined;
} = {}): Promise<ProcessedEvent | null> {
  const drainNow = new Date(now);
  if (Number.isNaN(drainNow.getTime())) throw new Error("Invalid outbox drain time");
  if (!Number.isSafeInteger(baseBackoffMs) || baseBackoffMs < 1) {
    throw new Error("baseBackoffMs must be a positive safe integer");
  }

  const excludedIds: Id[] = [];
  // ponytail: bounded locked-row scan; a later cron tick resumes if >1000 rows are locked.
  while (excludedIds.length < MAX_SKIPPED_CANDIDATES) {
    const candidate = await JankenAutoMatchOutbox.findNextPending(drainNow.getTime(), excludedIds);
    if (!candidate) return null;

    try {
      // Must remain outside the effect transaction. Ensuring exactly the peeked user's row avoids
      // both INSERT-IGNORE lock upgrade deadlocks and ensuring A before SKIP LOCKED selects B.
      await ensureUserLockOutsideTransaction(candidate.user_id);
      const result = await processCandidate(candidate.id, drainNow);
      if (result) return result;
      excludedIds.push(candidate.id);
    } catch (error) {
      await recordFailure(candidate.id, error, drainNow, baseBackoffMs);
      DefaultLogger.warn(
        `[JankenAutoMatchOutbox] id=${String(candidate.id)} code=${safeErrorCode(error)}`
      );
      const recordedError = error instanceof Error ? error : new Error("outbox processing failed");
      recordedFailures.add(recordedError);
      throw recordedError;
    }
  }
  return null;
}

/** Drain at most `limit` rows. A failed row gets durable backoff and never blocks later rows. */
export async function drain({
  limit = DEFAULT_LIMIT,
  now = new Date(),
  baseBackoffMs,
}: { limit?: number; now?: Date; baseBackoffMs?: number } = {}): Promise<DrainResult> {
  if (!Number.isSafeInteger(limit) || limit < 1) {
    throw new Error("limit must be a positive integer");
  }
  const drainNow = new Date(now);
  if (Number.isNaN(drainNow.getTime())) throw new Error("Invalid outbox drain time");
  let processed = 0;
  let failed = 0;

  while (processed + failed < limit) {
    try {
      const result = await processNext({ now: drainNow, baseBackoffMs });
      if (!result) break;
      processed += 1;
    } catch (error) {
      if (!(error instanceof Error) || !recordedFailures.has(error)) throw error;
      failed += 1;
    }
  }
  return { processed, failed };
}
