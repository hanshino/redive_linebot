import { sql, type Selectable } from "kysely";
import { queryBuilder, type Executor } from "../queryBuilder";
import type { UserAchievementProgress } from "../schema.generated";
import type { AchievementRow } from "./Achievement";

export type ProgressRow = Selectable<UserAchievementProgress>;

export interface ProgressUpdate {
  userId: string;
  achievementId: number;
  currentValue: number;
}

export interface AchievementInProgress extends AchievementRow {
  current_value: number;
}

export interface NearCompletion extends AchievementInProgress {
  /** ROUND() of a DECIMAL, which mysql2 returns as a string. */
  percentage: number | string | null;
}

export async function getProgress(
  userId: string,
  achievementId: number,
  trx?: Executor | null
): Promise<ProgressRow | undefined> {
  return await queryBuilder(trx)
    .selectFrom("user_achievement_progress")
    .selectAll()
    .where("user_id", "=", userId)
    .where("achievement_id", "=", achievementId)
    .limit(1)
    .executeTakeFirst();
}

/** @returns achievement_id → current_value */
export async function getProgressByIds(
  userId: string,
  achievementIds: readonly number[],
  trx?: Executor | null
): Promise<Map<number, number>> {
  if (achievementIds.length === 0) return new Map();
  const rows = await queryBuilder(trx)
    .selectFrom("user_achievement_progress")
    .select(["achievement_id", "current_value"])
    .where("user_id", "=", userId)
    .where("achievement_id", "in", achievementIds)
    .execute();
  return new Map(rows.map(row => [row.achievement_id, row.current_value]));
}

export async function upsert(
  userId: string,
  achievementId: number,
  currentValue: number,
  trx?: Executor | null
): Promise<void> {
  await upsertMany([{ userId, achievementId, currentValue }], trx);
}

/**
 * Writes the progress of one evaluate() pass in a single multi-row statement.
 * Relies on the UNIQUE(user_id, achievement_id) constraint for the upsert.
 */
export async function upsertMany(
  updates: readonly ProgressUpdate[] | undefined,
  trx?: Executor | null
): Promise<void> {
  if (updates === undefined || updates.length === 0) return;
  await queryBuilder(trx)
    .insertInto("user_achievement_progress")
    .values(updates.map(toRow))
    .onDuplicateKeyUpdate({
      current_value: sql<number>`VALUES(current_value)`,
      updated_at: sql<Date>`NOW()`,
    })
    .execute();
}

export async function increment(
  userId: string,
  achievementId: number,
  amount = 1,
  trx?: Executor | null
): Promise<void> {
  await queryBuilder(trx)
    .insertInto("user_achievement_progress")
    .values(toRow({ userId, achievementId, currentValue: amount }))
    .onDuplicateKeyUpdate({
      current_value: sql<number>`current_value + VALUES(current_value)`,
      updated_at: sql<Date>`NOW()`,
    })
    .execute();
}

function toRow({ userId, achievementId, currentValue }: ProgressUpdate) {
  return {
    user_id: userId,
    achievement_id: achievementId,
    current_value: currentValue,
    updated_at: sql<Date>`NOW()`,
  };
}

/** @returns how many rows were deleted */
async function remove(
  userId: string,
  achievementId: number,
  trx?: Executor | null
): Promise<number> {
  const result = await queryBuilder(trx)
    .deleteFrom("user_achievement_progress")
    .where("user_id", "=", userId)
    .where("achievement_id", "=", achievementId)
    .executeTakeFirstOrThrow();
  return Number(result.numDeletedRows);
}
export { remove as delete };

export async function findByUser(
  userId: string,
  trx?: Executor | null
): Promise<AchievementInProgress[]> {
  return await queryBuilder(trx)
    .selectFrom("user_achievement_progress")
    .innerJoin("achievements", "user_achievement_progress.achievement_id", "achievements.id")
    .where("user_achievement_progress.user_id", "=", userId)
    .selectAll("achievements")
    .select("user_achievement_progress.current_value")
    .execute();
}

/** The player's locked, non-hidden achievements, closest to completion first. */
export async function getNearCompletion(
  userId: string,
  limit = 2,
  trx?: Executor | null
): Promise<NearCompletion[]> {
  return await queryBuilder(trx)
    .selectFrom("user_achievement_progress")
    .innerJoin("achievements", "user_achievement_progress.achievement_id", "achievements.id")
    .leftJoin("user_achievements", join =>
      join
        .onRef("user_achievements.user_id", "=", "user_achievement_progress.user_id")
        .onRef("user_achievements.achievement_id", "=", "user_achievement_progress.achievement_id")
    )
    .where("user_achievements.id", "is", null)
    .where("user_achievement_progress.user_id", "=", userId)
    .where("achievements.type", "!=", "hidden")
    .selectAll("achievements")
    .select(eb => [
      "user_achievement_progress.current_value",
      sql<
        number | string | null
      >`ROUND(${eb.ref("user_achievement_progress.current_value")} / ${eb.ref("achievements.target_value")} * 100)`.as(
        "percentage"
      ),
    ])
    .orderBy("percentage", "desc")
    .limit(limit)
    .execute();
}
