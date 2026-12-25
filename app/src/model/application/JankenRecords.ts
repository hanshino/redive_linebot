import type { Insertable, Selectable, Updateable } from "kysely";
import { queryBuilder, type Executor } from "../queryBuilder";
import type { JankenRecords as JankenRecordsTable } from "../schema.generated";

export type JankenRecordRow = Selectable<JankenRecordsTable>;
/** `source` 未給時由 DB 預設 manual。 */
export type NewJankenRecord = Omit<Insertable<JankenRecordsTable>, "created_at" | "updated_at">;
export type JankenRecordChanges = Omit<
  Updateable<JankenRecordsTable>,
  "id" | "created_at" | "updated_at"
>;

export const SOURCE = Object.freeze({ MANUAL: "manual", ARENA: "arena", AUTO: "auto" } as const);
export type JankenSource = JankenRecordRow["source"];

export async function find(
  id: string,
  trx?: Executor | null
): Promise<JankenRecordRow | undefined> {
  return await queryBuilder(trx)
    .selectFrom("janken_records")
    .selectAll()
    .where("id", "=", id)
    .limit(1)
    .executeTakeFirst();
}

export async function findByUserId(
  userId: string,
  trx?: Executor | null
): Promise<JankenRecordRow | undefined> {
  return await queryBuilder(trx)
    .selectFrom("janken_records")
    .selectAll()
    .where("user_id", "=", userId)
    .limit(1)
    .executeTakeFirst();
}

export type AutoMatchRecord = Pick<
  JankenRecordRow,
  | "bet_amount"
  | "bet_fee"
  | "p1_choice"
  | "p2_choice"
  | "elo_change"
  | "streak_broken"
  | "bounty_won"
  | "created_at"
>;

/** 一場自動配對的結算紀錄；手動對戰的 id 查不到。 */
export async function findAutoMatch(
  id: string,
  trx?: Executor | null
): Promise<AutoMatchRecord | undefined> {
  return await queryBuilder(trx)
    .selectFrom("janken_records")
    .select([
      "bet_amount",
      "bet_fee",
      "p1_choice",
      "p2_choice",
      "elo_change",
      "streak_broken",
      "bounty_won",
      "created_at",
    ])
    .where("id", "=", id)
    .where("source", "=", SOURCE.AUTO)
    .limit(1)
    .executeTakeFirst();
}

/** Everyone on either side of a bet match created between `start` and `end`, both included. */
export async function listBettors(
  { start, end }: { start: Date; end: Date },
  trx?: Executor | null
): Promise<string[]> {
  const db = queryBuilder(trx);
  const rows = await db
    .selectFrom("janken_records")
    .select("user_id as u")
    .distinct()
    .where("bet_amount", ">", 0)
    .where(eb => eb.between("created_at", start, end))
    .union(
      db
        .selectFrom("janken_records")
        .select("target_user_id as u")
        .distinct()
        .where("bet_amount", ">", 0)
        .where(eb => eb.between("created_at", start, end))
    )
    .execute();
  return rows.map(row => row.u);
}

export async function create(record: NewJankenRecord, trx?: Executor | null): Promise<void> {
  await queryBuilder(trx).insertInto("janken_records").values(record).execute();
}

export async function update(
  id: string,
  changes: JankenRecordChanges,
  trx?: Executor | null
): Promise<void> {
  await queryBuilder(trx).updateTable("janken_records").set(changes).where("id", "=", id).execute();
}

export type RecentMatch = Pick<
  JankenRecordRow,
  | "id"
  | "p1_choice"
  | "p2_choice"
  | "bet_amount"
  | "elo_change"
  | "streak_broken"
  | "bounty_won"
  | "created_at"
> & {
  p1_user_id: string;
  p2_user_id: string;
  p1_result: number;
  p2_result: number;
  p1_display_name: string | null;
  p2_display_name: string | null;
};

/** The latest matches played by hand, newest first; an automatic match is not listed. */
export async function getRecentMatches(limit = 20): Promise<RecentMatch[]> {
  return await queryBuilder()
    .selectFrom("janken_records")
    .innerJoin("janken_result as r1", join =>
      join
        .onRef("r1.record_id", "=", "janken_records.id")
        .onRef("r1.user_id", "=", "janken_records.user_id")
    )
    .innerJoin("janken_result as r2", join =>
      join
        .onRef("r2.record_id", "=", "janken_records.id")
        .onRef("r2.user_id", "=", "janken_records.target_user_id")
    )
    .innerJoin("user as u1", "u1.platform_id", "janken_records.user_id")
    .innerJoin("user as u2", "u2.platform_id", "janken_records.target_user_id")
    .select([
      "janken_records.id",
      "janken_records.user_id as p1_user_id",
      "janken_records.target_user_id as p2_user_id",
      "janken_records.p1_choice",
      "janken_records.p2_choice",
      "janken_records.bet_amount",
      "janken_records.elo_change",
      "janken_records.streak_broken",
      "janken_records.bounty_won",
      "janken_records.created_at",
      "r1.result as p1_result",
      "r2.result as p2_result",
      "u1.display_name as p1_display_name",
      "u2.display_name as p2_display_name",
    ])
    .where("janken_records.source", "in", [SOURCE.MANUAL, SOURCE.ARENA])
    .where("janken_records.p1_choice", "is not", null)
    .orderBy("janken_records.created_at", "desc")
    .limit(limit)
    .execute();
}
