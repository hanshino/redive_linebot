import { sql, type Selectable } from "kysely";
import { dateValue, queryBuilder, type Executor } from "../queryBuilder";
import type { ChatExpDaily as ChatExpDailyTable } from "../schema.generated";

export type ChatExpDailyRow = Selectable<ChatExpDailyTable>;

export interface DailyExpIncrement {
  userId: string;
  /** YYYY-MM-DD (UTC+8) */
  date: string;
  /** 增量 (add to raw_exp) */
  rawExp: number;
  /** 增量 (add to effective_exp) */
  effectiveExp: number;
  /** 增量 (add to alchemy_exp) */
  alchemyExp?: number;
  /** 增量 (add to msg_count) */
  msgCount: number;
  /** 增量 (add to protected_msg_count) */
  protectedCount?: number;
  honeymoonActive: boolean;
  trialId: number | null;
}

/** A day's totals; the weather columns are null when no weather was recorded that day. */
export type DailyExpWithWeather = Pick<
  ChatExpDailyRow,
  | "date"
  | "raw_exp"
  | "effective_exp"
  | "alchemy_exp"
  | "msg_count"
  | "protected_msg_count"
  | "honeymoon_active"
  | "trial_id"
> & {
  weather_key: string | null;
  weather_name: string | null;
  weather_category: string | null;
  weather_effects: unknown;
};

/** @param date YYYY-MM-DD */
export async function findByUserDate(
  userId: string,
  date: string,
  trx?: Executor | null
): Promise<ChatExpDailyRow | undefined> {
  return await queryBuilder(trx)
    .selectFrom("chat_exp_daily")
    .selectAll()
    .where("user_id", "=", userId)
    .where("date", "=", dateValue(date))
    .limit(1)
    .executeTakeFirst();
}

/**
 * 以 (user_id, date) 為鍵 upsert，raw_exp / effective_exp / alchemy_exp / msg_count 為累加型欄位。
 */
export async function upsertByUserDate(
  {
    userId,
    date,
    rawExp,
    effectiveExp,
    alchemyExp = 0,
    msgCount,
    protectedCount = 0,
    honeymoonActive,
    trialId,
  }: DailyExpIncrement,
  trx?: Executor | null
): Promise<void> {
  await queryBuilder(trx)
    .insertInto("chat_exp_daily")
    .values({
      user_id: userId,
      date: dateValue(date),
      raw_exp: rawExp,
      effective_exp: effectiveExp,
      alchemy_exp: alchemyExp,
      msg_count: msgCount,
      protected_msg_count: protectedCount,
      honeymoon_active: honeymoonActive ? 1 : 0,
      trial_id: trialId,
    })
    .onDuplicateKeyUpdate({
      raw_exp: sql<number>`raw_exp + VALUES(raw_exp)`,
      effective_exp: sql<number>`effective_exp + VALUES(effective_exp)`,
      alchemy_exp: sql<number>`alchemy_exp + VALUES(alchemy_exp)`,
      msg_count: sql<number>`msg_count + VALUES(msg_count)`,
      protected_msg_count: sql<number>`protected_msg_count + VALUES(protected_msg_count)`,
      honeymoon_active: sql<number>`VALUES(honeymoon_active)`,
      trial_id: sql<number | null>`VALUES(trial_id)`,
    })
    .execute();
}

/**
 * The player's days from `from` to `to` (YYYY-MM-DD, both inclusive), oldest first, each with
 * that day's weather when there was one.
 */
export async function listWithWeather(
  userId: string,
  { from, to }: { from: string; to: string },
  trx?: Executor | null
): Promise<DailyExpWithWeather[]> {
  return await queryBuilder(trx)
    .selectFrom("chat_exp_daily")
    .leftJoin("chat_daily_weather", "chat_exp_daily.date", "chat_daily_weather.date")
    .where("chat_exp_daily.user_id", "=", userId)
    .where("chat_exp_daily.date", ">=", dateValue(from))
    .where("chat_exp_daily.date", "<=", dateValue(to))
    .orderBy("chat_exp_daily.date", "asc")
    .select([
      "chat_exp_daily.date as date",
      "chat_exp_daily.raw_exp as raw_exp",
      "chat_exp_daily.effective_exp as effective_exp",
      "chat_exp_daily.alchemy_exp as alchemy_exp",
      "chat_exp_daily.msg_count as msg_count",
      "chat_exp_daily.protected_msg_count as protected_msg_count",
      "chat_exp_daily.honeymoon_active as honeymoon_active",
      "chat_exp_daily.trial_id as trial_id",
      "chat_daily_weather.weather_key as weather_key",
      "chat_daily_weather.name as weather_name",
      "chat_daily_weather.category as weather_category",
      "chat_daily_weather.effects as weather_effects",
    ])
    .execute();
}
