import type { Insertable, Selectable } from "kysely";
import { dateValue, queryBuilder, type Executor } from "../queryBuilder";
import type { JankenAutoMatchParticipant as JankenAutoMatchParticipantTable } from "../schema.generated";

export type JankenAutoMatchParticipantRow = Selectable<JankenAutoMatchParticipantTable>;
type NewRow = Insertable<JankenAutoMatchParticipantTable>;

/** bye 列的 match_id / role / opponent_user_id / choice 不給，寫入 null。 */
export type NewParticipant = Pick<
  NewRow,
  | "user_id"
  | "match_id"
  | "role"
  | "opponent_user_id"
  | "choice"
  | "match_generation"
  | "bet_generation"
  | "bet_cap"
  | "status"
> & {
  /** "YYYY-MM-DD"（Asia/Taipei 曆日） */
  run_date: string;
  bet_enabled?: boolean | number;
};

export const STATUS = Object.freeze({
  BYE: "bye",
  NOT_STARTED: "not_started",
  COMPLETED: "completed",
  FAILED: "failed",
} as const);

export const ROLE = Object.freeze({ P1: "p1", P2: "p2" } as const);

/*
 * 自動配對 participant manifest（KTD2）。`(run_date, user_id)` 為 PK。
 * manifest 一旦寫入即不可變（對手、角色、出拳、快照不重抽）；只有 `status` 會單向推進：
 * not_started → completed（與結算同 commit）或 not_started → failed（status-only CAS）。
 * bye 是終態。這裡不提供任何「往回改」的方法。
 */

/** 在 claim 同一交易內批次寫入 manifest。 */
export async function insertManifest(
  participants: readonly NewParticipant[],
  trx?: Executor | null
): Promise<void> {
  if (participants.length === 0) return;
  const rows = participants.map(
    ({
      run_date,
      user_id,
      match_id,
      role,
      opponent_user_id,
      choice,
      match_generation,
      bet_enabled,
      bet_generation,
      bet_cap,
      status,
    }) => ({
      run_date: dateValue(run_date),
      user_id,
      match_id,
      role,
      opponent_user_id,
      choice,
      match_generation,
      bet_enabled: typeof bet_enabled === "boolean" ? Number(bet_enabled) : bet_enabled,
      bet_generation,
      bet_cap,
      status,
    })
  );
  await queryBuilder(trx).insertInto("janken_auto_match_participant").values(rows).execute();
}

/** @returns 兩列（p1/p2），依 user_id ASC */
export async function findByMatchId(
  matchId: string,
  trx?: Executor | null
): Promise<JankenAutoMatchParticipantRow[]> {
  return await queryBuilder(trx)
    .selectFrom("janken_auto_match_participant")
    .selectAll()
    .where("match_id", "=", matchId)
    .orderBy("user_id", "asc")
    .execute();
}

/** 執行交易內鎖住該場兩列（鎖序 ②），依 user_id ASC。 */
export async function lockByMatchId(
  matchId: string,
  trx: Executor
): Promise<JankenAutoMatchParticipantRow[]> {
  return await queryBuilder(trx)
    .selectFrom("janken_auto_match_participant")
    .selectAll()
    .where("match_id", "=", matchId)
    .orderBy("user_id", "asc")
    .forUpdate()
    .execute();
}

/** @param runDate "YYYY-MM-DD" */
export async function findByUserAndDate(
  userId: string,
  runDate: string,
  trx?: Executor | null
): Promise<JankenAutoMatchParticipantRow | undefined> {
  return await queryBuilder(trx)
    .selectFrom("janken_auto_match_participant")
    .selectAll()
    .where("user_id", "=", userId)
    .where("run_date", "=", dateValue(runDate))
    .limit(1)
    .executeTakeFirst();
}

/** The player's latest days, newest first. */
export async function findRecentByUser(
  userId: string,
  limit: number
): Promise<JankenAutoMatchParticipantRow[]> {
  return await queryBuilder()
    .selectFrom("janken_auto_match_participant")
    .selectAll()
    .where("user_id", "=", userId)
    .orderBy("run_date", "desc")
    .limit(limit)
    .execute();
}

/** 該日 status = bye 的 user_id 清單（R8 昨日輪空優先層的資料來源）。 */
export async function findByeUserIds(runDate: string, trx?: Executor | null): Promise<string[]> {
  const rows = await queryBuilder(trx)
    .selectFrom("janken_auto_match_participant")
    .select("user_id")
    .where("run_date", "=", dateValue(runDate))
    .where("status", "=", STATUS.BYE)
    .execute();
  return rows.map(row => row.user_id);
}

/**
 * 該場兩列 not_started → completed。必須與結算在同一個 trx。
 * @returns 受影響列數（正常為 2；0 代表該場已不是 not_started）
 */
export async function markCompleted(matchId: string, trx: Executor): Promise<number> {
  return await casFromNotStarted(matchId, STATUS.COMPLETED, trx);
}

/**
 * 該場兩列 not_started → failed。極短的 status-only CAS，不含金流，在該場交易 rollback 之後呼叫。
 * @returns 受影響列數
 */
export async function markFailed(matchId: string, trx?: Executor | null): Promise<number> {
  return await casFromNotStarted(matchId, STATUS.FAILED, trx);
}

async function casFromNotStarted(
  matchId: string,
  toStatus: "completed" | "failed",
  trx?: Executor | null
): Promise<number> {
  const result = await queryBuilder(trx)
    .updateTable("janken_auto_match_participant")
    .set({ status: toStatus })
    .where("match_id", "=", matchId)
    .where("status", "=", STATUS.NOT_STARTED)
    .executeTakeFirst();
  return Number(result.numUpdatedRows);
}
