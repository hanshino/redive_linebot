import { sql, type Selectable } from "kysely";
import { toUtc8Date } from "../../util/date";
import { dateValue, queryBuilder, type Executor } from "../queryBuilder";
import type { DailyQuest as DailyQuestTable } from "../schema.generated";

export type DailyQuestRow = Selectable<DailyQuestTable>;

/** Both ends are inclusive days: "YYYY-MM-DD", or a moment that is read as its UTC+8 day. */
interface DayRange {
  start?: Date | string;
  end?: Date | string;
}

export interface DailyQuestOptions {
  filter?: { questDate?: DayRange; createdAt?: DayRange };
}

// The day a quest belongs to. Rows older than the quest_date column only have created_at.
const QUEST_DAY = sql<Date>`COALESCE(quest_date, DATE(created_at))`;

const asQuestDate = (value: Date | string): string =>
  typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : toUtc8Date(value);

/** Every player's quests when `userId` is empty. */
export async function all(
  userId: string | null | undefined,
  options: DailyQuestOptions = {},
  trx?: Executor | null
): Promise<DailyQuestRow[]> {
  const { questDate, createdAt } = options.filter ?? {};
  const start = questDate?.start ?? createdAt?.start;
  const end = questDate?.end ?? createdAt?.end;

  let query = queryBuilder(trx).selectFrom("daily_quest").selectAll();
  if (userId !== null && userId !== undefined && userId !== "") {
    query = query.where("user_id", "=", userId);
  }
  if (start !== undefined) query = query.where(QUEST_DAY, ">=", dateValue(asQuestDate(start)));
  if (end !== undefined) query = query.where(QUEST_DAY, "<=", dateValue(asQuestDate(end)));
  return await query.execute();
}

/** @param date YYYY-MM-DD */
export async function existsOn(
  userId: string,
  date: string,
  trx?: Executor | null
): Promise<boolean> {
  const row = await queryBuilder(trx)
    .selectFrom("daily_quest")
    .select("id")
    .where("user_id", "=", userId)
    .where(QUEST_DAY, "=", dateValue(date))
    .limit(1)
    .executeTakeFirst();
  return row !== undefined;
}

/** @param date YYYY-MM-DD */
export async function insert(userId: string, date: string, trx?: Executor | null): Promise<void> {
  await queryBuilder(trx)
    .insertInto("daily_quest")
    .values({ user_id: userId, quest_date: dateValue(date) })
    .execute();
}

/** How many different days from `start` up to, not including, `end` have a quest. */
export async function countDays(
  userId: string,
  { start, end }: { start: string; end: string },
  trx?: Executor | null
): Promise<number> {
  const row = await queryBuilder(trx)
    .selectFrom("daily_quest")
    .select(sql<number | string>`COUNT(DISTINCT ${QUEST_DAY})`.as("count"))
    .where("user_id", "=", userId)
    .where(QUEST_DAY, ">=", dateValue(start))
    .where(QUEST_DAY, "<", dateValue(end))
    .executeTakeFirst();
  return Number(row?.count ?? 0);
}
