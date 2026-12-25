import { dateValue, queryBuilder, type Executor } from "../queryBuilder";

/** @param weekStart YYYY-MM-DD */
export async function exists(
  userId: string,
  weekStart: string,
  trx?: Executor | null
): Promise<boolean> {
  const row = await queryBuilder(trx)
    .selectFrom("daily_quest_weekly_claim")
    .select("user_id")
    .where("user_id", "=", userId)
    .where("week_start", "=", dateValue(weekStart))
    .limit(1)
    .executeTakeFirst();
  return row !== undefined;
}

/** @param weekStart YYYY-MM-DD */
export async function insert(
  userId: string,
  weekStart: string,
  trx?: Executor | null
): Promise<void> {
  await queryBuilder(trx)
    .insertInto("daily_quest_weekly_claim")
    .values({ user_id: userId, week_start: dateValue(weekStart) })
    .execute();
}
