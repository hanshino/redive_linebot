// `year_recap`: one precomputed year-in-review per user and year, written by bin/YearRecapBuild.
import { sql, type Insertable, type Selectable } from "kysely";
import { queryBuilder, type Executor } from "../queryBuilder";
import type { YearRecap as YearRecapTable } from "../schema.generated";

export type YearRecapRow = Selectable<YearRecapTable>;
export type NewYearRecap = Pick<Insertable<YearRecapTable>, "user_id" | "year" | "payload">;

/** The user's most recent recap. */
export async function findLatestByUser(
  userId: string,
  trx?: Executor | null
): Promise<Pick<YearRecapRow, "year" | "payload"> | undefined> {
  return await queryBuilder(trx)
    .selectFrom("year_recap")
    .select(["year", "payload"])
    .where("user_id", "=", userId)
    .orderBy("year", "desc")
    .limit(1)
    .executeTakeFirst();
}

export async function upsertMany(
  rows: readonly NewYearRecap[],
  trx?: Executor | null
): Promise<void> {
  if (rows.length === 0) return;
  await queryBuilder(trx)
    .insertInto("year_recap")
    .values(rows)
    .onDuplicateKeyUpdate({
      payload: sql<string>`VALUES(payload)`,
      updated_at: sql<Date>`CURRENT_TIMESTAMP`,
    })
    .execute();
}
