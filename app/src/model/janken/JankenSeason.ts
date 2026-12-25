import type { Selectable } from "kysely";
import { queryBuilder, type Executor } from "../queryBuilder";
import type { JankenSeasons } from "../schema.generated";

export type JankenSeasonRow = Selectable<JankenSeasons>;

export async function getActive(trx?: Executor | null): Promise<JankenSeasonRow | undefined> {
  return await queryBuilder(trx)
    .selectFrom("janken_seasons")
    .selectAll()
    .where("status", "=", "active")
    .limit(1)
    .executeTakeFirst();
}

export async function close(id: number, trx?: Executor | null): Promise<void> {
  await queryBuilder(trx)
    .updateTable("janken_seasons")
    .set({ status: "closed", ended_at: new Date() })
    .where("id", "=", id)
    .execute();
}

/** @returns the new season's id */
export async function openNew(notes?: string | null, trx?: Executor | null): Promise<number> {
  const result = await queryBuilder(trx)
    .insertInto("janken_seasons")
    .values({ started_at: new Date(), status: "active", notes: notes === "" ? null : notes })
    .executeTakeFirst();
  return Number(result.insertId);
}

export async function findById(
  id: number,
  trx?: Executor | null
): Promise<JankenSeasonRow | undefined> {
  return await queryBuilder(trx)
    .selectFrom("janken_seasons")
    .selectAll()
    .where("id", "=", id)
    .limit(1)
    .executeTakeFirst();
}

export async function list(limit = 50, trx?: Executor | null): Promise<JankenSeasonRow[]> {
  return await queryBuilder(trx)
    .selectFrom("janken_seasons")
    .selectAll()
    .orderBy("id", "desc")
    .limit(limit)
    .execute();
}
