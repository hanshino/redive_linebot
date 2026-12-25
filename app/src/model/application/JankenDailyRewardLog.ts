import type { Selectable } from "kysely";
import { errorInfo } from "../../util/errorInfo";
import { dateValue, queryBuilder, type Executor } from "../queryBuilder";
import type { JankenDailyRewardLog as JankenDailyRewardLogTable } from "../schema.generated";

export interface NewDailyReward {
  user_id: string;
  /** "YYYY-MM-DD", the day that was played */
  reward_date: string;
  season_id: number;
  reward_type: string;
  amount: number;
}

/** @returns false when the player already has a row for that day */
export async function tryInsert(
  { user_id, reward_date, season_id, reward_type, amount }: NewDailyReward,
  trx?: Executor | null
): Promise<boolean> {
  try {
    await queryBuilder(trx)
      .insertInto("janken_daily_reward_log")
      .values({ user_id, reward_date: dateValue(reward_date), season_id, reward_type, amount })
      .execute();
    return true;
  } catch (error) {
    if (errorInfo(error).code === "ER_DUP_ENTRY") return false;
    throw error;
  }
}

/** @param rewardDate "YYYY-MM-DD" */
export async function getByUserAndDate(
  userId: string,
  rewardDate: string,
  trx?: Executor | null
): Promise<Selectable<JankenDailyRewardLogTable> | undefined> {
  return await queryBuilder(trx)
    .selectFrom("janken_daily_reward_log")
    .selectAll()
    .where("user_id", "=", userId)
    .where("reward_date", "=", dateValue(rewardDate))
    .limit(1)
    .executeTakeFirst();
}
