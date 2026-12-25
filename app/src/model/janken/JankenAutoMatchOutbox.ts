import { sql, type Insertable, type RawBuilder, type Selectable, type SqlBool } from "kysely";
import { dateValue, queryBuilder, type Executor, type Id } from "../queryBuilder";
import type { JankenAutoMatchOutbox as JankenAutoMatchOutboxTable } from "../schema.generated";

export type OutboxRow = Selectable<JankenAutoMatchOutboxTable>;

export const EVENT_NAMES = Object.freeze(["janken_win", "janken_challenge"] as const);
export type OutboxEventName = (typeof EVENT_NAMES)[number];

export type NewOutboxEvent = Pick<
  Insertable<JankenAutoMatchOutboxTable>,
  "match_id" | "role" | "user_id" | "occurred_at"
> & {
  event_name: OutboxEventName;
  /** 該場所屬 Asia/Taipei 曆日，"YYYY-MM-DD" */
  run_date: string;
  /** 物件會 JSON.stringify；字串視為已序列化 */
  payload?: Readonly<Record<string, unknown>> | string | null;
};

class UnsupportedOutboxEventError extends Error {
  public readonly code = "INVALID_JANKEN_AUTO_MATCH_OUTBOX_EVENT";

  public constructor() {
    super("Unsupported janken auto-match outbox event");
  }
}

function isEventName(name: string): boolean {
  return EVENT_NAMES.some(known => known === name);
}

/**
 * 自動配對成就事件 outbox（KTD4）。unique (match_id, role, event_name)。
 * 與結算同一交易內批次寫入事件；consumer 是 JankenAutoMatchOutboxService。
 */
export async function insertEvents(
  events: readonly NewOutboxEvent[],
  trx?: Executor | null
): Promise<void> {
  const rows = events.map(event => {
    if (!isEventName(event.event_name)) throw new UnsupportedOutboxEventError();
    const { match_id, role, event_name, run_date, user_id, payload, occurred_at } = event;
    return {
      match_id,
      role,
      event_name,
      run_date: dateValue(run_date),
      user_id,
      occurred_at,
      ...(payload === undefined
        ? {}
        : {
            payload:
              payload === null || typeof payload === "string" ? payload : JSON.stringify(payload),
          }),
    };
  });
  if (rows.length === 0) return;
  await queryBuilder(trx).insertInto("janken_auto_match_outbox").values(rows).execute();
}

/** 沒失敗過，或 last_error 裡的 retry_at_ms 已到。 */
function retryDue(nowMs: number): RawBuilder<SqlBool> {
  return sql<SqlBool>`(last_error is null
    or last_error NOT LIKE '%"retry_at_ms":%'
    or CAST(SUBSTRING_INDEX(SUBSTRING_INDEX(last_error, '"retry_at_ms":', -1), '}', 1) AS UNSIGNED) <= ${nowMs})`;
}

/** 下一列可處理的 pending（id 最小），不上鎖。 */
export async function findNextPending(
  nowMs: number,
  excludedIds: readonly Id[],
  trx?: Executor | null
): Promise<OutboxRow | undefined> {
  let query = queryBuilder(trx)
    .selectFrom("janken_auto_match_outbox")
    .selectAll()
    .where("processed_at", "is", null)
    .where(retryDue(nowMs));
  if (excludedIds.length > 0) query = query.where("id", "not in", excludedIds);
  return await query.orderBy("id", "asc").limit(1).executeTakeFirst();
}

/** 鎖住仍可處理的這一列；已被別的 worker 鎖住（SKIP LOCKED）或處理完則回 undefined。 */
export async function lockPending(
  id: Id,
  nowMs: number,
  trx: Executor
): Promise<OutboxRow | undefined> {
  return await queryBuilder(trx)
    .selectFrom("janken_auto_match_outbox")
    .selectAll()
    .where("id", "=", id)
    .where("processed_at", "is", null)
    .where(retryDue(nowMs))
    .limit(1)
    .forUpdate()
    .skipLocked()
    .executeTakeFirst();
}

/** 鎖住這一列，不論是否已處理；被鎖住時等待。 */
export async function lockById(id: Id, trx: Executor): Promise<OutboxRow | undefined> {
  return await queryBuilder(trx)
    .selectFrom("janken_auto_match_outbox")
    .selectAll()
    .where("id", "=", id)
    .limit(1)
    .forUpdate()
    .executeTakeFirst();
}

/** @returns 受影響列數（0 代表已被標記過） */
export async function markProcessed(id: Id, processedAt: Date, trx: Executor): Promise<number> {
  const result = await queryBuilder(trx)
    .updateTable("janken_auto_match_outbox")
    .set({ processed_at: processedAt, last_error: null })
    .where("id", "=", id)
    .where("processed_at", "is", null)
    .executeTakeFirst();
  return Number(result.numUpdatedRows);
}

export async function recordFailure(
  id: Id,
  { attempts, lastError }: { attempts: number; lastError: string },
  trx: Executor
): Promise<void> {
  await queryBuilder(trx)
    .updateTable("janken_auto_match_outbox")
    .set({ attempts, last_error: lastError })
    .where("id", "=", id)
    .where("processed_at", "is", null)
    .execute();
}
