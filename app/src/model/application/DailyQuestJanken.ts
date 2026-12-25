// The janken half of the daily quest: which matches count for a day, and who played one.
import { sql } from "kysely";
import { dateValue, queryBuilder, type Executor } from "../queryBuilder";

/** From `start` up to, not including, `end`. */
export interface TimeRange {
  start: Date;
  end: Date;
}

/** Where the previous page ended, in (created_at, id) order. */
export interface ResultCursor {
  createdAt: Date;
  id: number;
}

export interface CandidateResult {
  id: number;
  user_id: string;
  created_at: Date;
}

/** Whether the player finished a match they entered themselves in `range`. */
export async function hasManualResult(
  userId: string,
  range: TimeRange,
  trx?: Executor | null
): Promise<boolean> {
  const row = await queryBuilder(trx)
    .selectFrom("janken_result as result")
    .innerJoin("janken_records as record", "record.id", "result.record_id")
    .select("result.id")
    .where("result.user_id", "=", userId)
    .where("record.source", "in", ["manual", "arena"])
    .where("result.created_at", ">=", range.start)
    .where("result.created_at", "<", range.end)
    .limit(1)
    .executeTakeFirst();
  return row !== undefined;
}

/**
 * Whether the player completed an auto match of that run date. janken_result.created_at 是 commit
 * 時刻；auto 跨午夜時必須回到 immutable manifest 的 run_date，不能把翌日 commit 時刻冒充事件歸屬日。
 * @param date YYYY-MM-DD
 */
export async function hasAutoResult(
  userId: string,
  date: string,
  trx?: Executor | null
): Promise<boolean> {
  const row = await queryBuilder(trx)
    .selectFrom("janken_result as result")
    .innerJoin("janken_records as record", "record.id", "result.record_id")
    .innerJoin("janken_auto_match_participant as participant", join =>
      join
        .onRef("participant.match_id", "=", "result.record_id")
        .onRef("participant.user_id", "=", "result.user_id")
    )
    .select("result.id")
    .where("result.user_id", "=", userId)
    .where("record.source", "=", "auto")
    .where("participant.run_date", "=", dateValue(date))
    .where("participant.status", "=", "completed")
    .limit(1)
    .executeTakeFirst();
  return row !== undefined;
}

/** A page of results after `cursor` by players who signed in on `date` and have not completed it. */
function pendingResults(date: string, cursor: ResultCursor, limit: number, trx?: Executor | null) {
  return queryBuilder(trx)
    .selectFrom("janken_result as result")
    .innerJoin("janken_records as record", "record.id", "result.record_id")
    .innerJoin("signin_ledger as signin", "signin.user_id", "result.user_id")
    .select(["result.id", "result.user_id", "result.created_at"])
    .where("signin.signin_date", "=", dateValue(date))
    .where("signin.source", "=", "normal")
    .where(eb =>
      eb.or([
        eb("result.created_at", ">", cursor.createdAt),
        eb.and([eb("result.created_at", "=", cursor.createdAt), eb("result.id", ">", cursor.id)]),
      ])
    )
    .where(eb =>
      eb.not(
        eb.exists(
          eb
            .selectFrom("daily_quest_completion as completion")
            .select(sql<number>`1`.as("one"))
            .whereRef("completion.user_id", "=", "result.user_id")
            .where("completion.quest_date", "=", dateValue(date))
        )
      )
    )
    .orderBy("result.created_at", "asc")
    .orderBy("result.id", "asc")
    .limit(limit);
}

/** Candidates through a match they entered themselves in `range`. */
export async function listManualCandidates(
  {
    date,
    range,
    cursor,
    limit,
  }: {
    date: string;
    range: TimeRange;
    cursor: ResultCursor;
    limit: number;
  },
  trx?: Executor | null
): Promise<CandidateResult[]> {
  return await pendingResults(date, cursor, limit, trx)
    .where("record.source", "in", ["manual", "arena"])
    .where("result.created_at", ">=", range.start)
    .where("result.created_at", "<", range.end)
    .execute();
}

/** Candidates through a completed auto match of that run date. */
export async function listAutoCandidates(
  { date, cursor, limit }: { date: string; cursor: ResultCursor; limit: number },
  trx?: Executor | null
): Promise<CandidateResult[]> {
  return await pendingResults(date, cursor, limit, trx)
    .innerJoin("janken_auto_match_participant as participant", join =>
      join
        .onRef("participant.match_id", "=", "result.record_id")
        .onRef("participant.user_id", "=", "result.user_id")
    )
    .where("record.source", "=", "auto")
    .where("participant.run_date", "=", dateValue(date))
    .where("participant.status", "=", "completed")
    .execute();
}
