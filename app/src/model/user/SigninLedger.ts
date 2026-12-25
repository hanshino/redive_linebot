// `signin_ledger`: one row per player and day, unique on (user_id, signin_date).
import { sql, type Selectable } from "kysely";
import { dateValue, queryBuilder, type Executor } from "../queryBuilder";
import type { SigninLedger } from "../schema.generated";

export type SigninSource = Selectable<SigninLedger>["source"];

export interface SigninEntry {
  /** YYYY-MM-DD */
  signin_date: string;
  source: SigninSource;
  cost_stones: number;
}

// MySQL 的 DATE 欄位會被 driver 轉成 JS Date，再受連線時區影響。
// 直接在 SQL 端格式化成字串，整條路徑就只有一種型別，不必在 JS 端再猜時區。
const DATE_TEXT = sql<string>`DATE_FORMAT(signin_date, '%Y-%m-%d')`.as("signin_date");

/** @param source any source when left out */
export async function exists(
  { userId, date, source }: { userId: string; date: string; source?: SigninSource },
  trx?: Executor | null
): Promise<boolean> {
  let query = queryBuilder(trx)
    .selectFrom("signin_ledger")
    .select("id")
    .where("user_id", "=", userId)
    .where("signin_date", "=", dateValue(date));
  if (source !== undefined) query = query.where("source", "=", source);
  return (await query.limit(1).executeTakeFirst()) !== undefined;
}

export async function insert(
  {
    userId,
    date,
    source,
    costStones,
  }: {
    userId: string;
    date: string;
    source: SigninSource;
    costStones: number;
  },
  trx?: Executor | null
): Promise<void> {
  await queryBuilder(trx)
    .insertInto("signin_ledger")
    .values({
      user_id: userId,
      signin_date: dateValue(date),
      source,
      cost_stones: costStones,
    })
    .execute();
}

/** Every day the player signed in, newest first. */
export async function listDates(userId: string, trx?: Executor | null): Promise<string[]> {
  const rows = await queryBuilder(trx)
    .selectFrom("signin_ledger")
    .select(DATE_TEXT)
    .where("user_id", "=", userId)
    .orderBy("signin_date", "desc")
    .execute();
  return rows.map(row => row.signin_date);
}

/** Entries from `start` to `end`, both inclusive, oldest first. */
export async function listBetween(
  userId: string,
  { start, end }: { start: string; end: string },
  trx?: Executor | null
): Promise<SigninEntry[]> {
  return await queryBuilder(trx)
    .selectFrom("signin_ledger")
    .select([DATE_TEXT, "source", "cost_stones"])
    .where("user_id", "=", userId)
    .where("signin_date", ">=", dateValue(start))
    .where("signin_date", "<=", dateValue(end))
    .orderBy("signin_date", "asc")
    .execute();
}
