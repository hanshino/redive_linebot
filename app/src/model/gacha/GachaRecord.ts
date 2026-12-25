// `gacha_record`: one row per 每日一抽.
import type { Insertable, Selectable } from "kysely";
import { queryBuilder, type Executor } from "../queryBuilder";
import type { GachaRecord as GachaRecordTable } from "../schema.generated";

export type GachaRecordRow = Selectable<GachaRecordTable>;
export type NewGachaRecord = Pick<
  Insertable<GachaRecordTable>,
  "user_id" | "silver" | "gold" | "rainbow" | "has_new"
>;

/** A period, both ends inclusive. */
export interface Period {
  start: Date;
  end: Date;
}

export async function countBetween(
  userId: string,
  { start, end }: Period,
  trx?: Executor | null
): Promise<number> {
  const row = await queryBuilder(trx)
    .selectFrom("gacha_record")
    .select(eb => eb.fn.countAll<number | string>().as("count"))
    .where("user_id", "=", userId)
    .where("created_at", ">=", start)
    .where("created_at", "<=", end)
    .executeTakeFirst();
  return Number(row?.count ?? 0);
}

/** The player's latest draw that gave a rainbow character. */
export async function findLatestRainbow(
  userId: string,
  trx?: Executor | null
): Promise<GachaRecordRow | undefined> {
  return await queryBuilder(trx)
    .selectFrom("gacha_record")
    .selectAll()
    .where("user_id", "=", userId)
    .where("rainbow", ">", 0)
    .orderBy("created_at", "desc")
    .limit(1)
    .executeTakeFirst();
}

/** The player's latest draw that gave a character they did not own. */
export async function findLatestWithNew(
  userId: string,
  trx?: Executor | null
): Promise<GachaRecordRow | undefined> {
  return await queryBuilder(trx)
    .selectFrom("gacha_record")
    .selectAll()
    .where("user_id", "=", userId)
    .where("has_new", "=", 1)
    .orderBy("created_at", "desc")
    .limit(1)
    .executeTakeFirst();
}

/** @returns the new record's id, 0 when the database reports none */
export async function insert(record: NewGachaRecord, trx?: Executor | null): Promise<number> {
  const result = await queryBuilder(trx)
    .insertInto("gacha_record")
    .values(record)
    .executeTakeFirstOrThrow();
  return Number(result.insertId ?? 0);
}
