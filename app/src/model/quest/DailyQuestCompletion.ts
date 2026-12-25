import { dateValue, queryBuilder, type Executor } from "../queryBuilder";

/** @param date YYYY-MM-DD */
export async function exists(
  userId: string,
  date: string,
  trx?: Executor | null
): Promise<boolean> {
  const row = await queryBuilder(trx)
    .selectFrom("daily_quest_completion")
    .select("user_id")
    .where("user_id", "=", userId)
    .where("quest_date", "=", dateValue(date))
    .limit(1)
    .executeTakeFirst();
  return row !== undefined;
}

/** @param date YYYY-MM-DD */
export async function insert(userId: string, date: string, trx?: Executor | null): Promise<void> {
  await queryBuilder(trx)
    .insertInto("daily_quest_completion")
    .values({ user_id: userId, quest_date: dateValue(date) })
    .execute();
}

/** Completions from `start` up to, not including, `end`. */
export async function count(
  userId: string,
  { start, end }: { start: string; end: string },
  trx?: Executor | null
): Promise<number> {
  const row = await queryBuilder(trx)
    .selectFrom("daily_quest_completion")
    .select(eb => eb.fn.countAll().as("count"))
    .where("user_id", "=", userId)
    .where("quest_date", ">=", dateValue(start))
    .where("quest_date", "<", dateValue(end))
    .executeTakeFirst();
  return Number(row?.count ?? 0);
}
