import type { Selectable } from "kysely";
import { queryBuilder, type Executor } from "../queryBuilder";
import type { UserAchievements } from "../schema.generated";
import type { AchievementRow } from "./Achievement";

export interface UnlockedAchievement extends AchievementRow {
  unlocked_at: Date;
}

export interface UnlockedAchievementWithCategory extends UnlockedAchievement {
  category_key: string;
  category_name: string;
}

export async function findByUser(
  userId: string,
  trx?: Executor | null
): Promise<UnlockedAchievementWithCategory[]> {
  return await queryBuilder(trx)
    .selectFrom("user_achievements")
    .innerJoin("achievements", "user_achievements.achievement_id", "achievements.id")
    .innerJoin("achievement_categories", "achievements.category_id", "achievement_categories.id")
    .where("user_achievements.user_id", "=", userId)
    .selectAll("achievements")
    .select([
      "user_achievements.unlocked_at",
      "achievement_categories.key as category_key",
      "achievement_categories.name as category_name",
    ])
    .orderBy("user_achievements.unlocked_at", "desc")
    .execute();
}

export async function isUnlocked(
  userId: string,
  achievementId: number,
  trx?: Executor | null
): Promise<boolean> {
  const row = await queryBuilder(trx)
    .selectFrom("user_achievements")
    .select("id")
    .where("user_id", "=", userId)
    .where("achievement_id", "=", achievementId)
    .limit(1)
    .executeTakeFirst();
  return row !== undefined;
}

/**
 * Idempotent unlock. Two concurrent evaluate() passes can both reach here, but INSERT IGNORE only
 * lets one through, and only that one may pay the reward.
 *
 * @returns whether this call is the one that inserted the row
 */
export async function unlock(
  userId: string,
  achievementId: number,
  trx?: Executor | null
): Promise<boolean> {
  const result = await queryBuilder(trx)
    .insertInto("user_achievements")
    .ignore()
    .values({ user_id: userId, achievement_id: achievementId })
    .executeTakeFirst();
  return (result.numInsertedOrUpdatedRows ?? 0n) > 0n;
}

export async function getUnlockedIds(
  userId: string,
  achievementIds: readonly number[],
  trx?: Executor | null
): Promise<Set<number>> {
  if (achievementIds.length === 0) return new Set();
  const rows = await queryBuilder(trx)
    .selectFrom("user_achievements")
    .select("achievement_id")
    .where("user_id", "=", userId)
    .where("achievement_id", "in", achievementIds)
    .execute();
  return new Set(rows.map(row => row.achievement_id));
}

/** Every player's unlocks of the given achievements. */
export async function listUnlocksOf(
  achievementIds: readonly number[],
  trx?: Executor | null
): Promise<Pick<Selectable<UserAchievements>, "user_id" | "achievement_id">[]> {
  if (achievementIds.length === 0) return [];
  return await queryBuilder(trx)
    .selectFrom("user_achievements")
    .select(["user_id", "achievement_id"])
    .where("achievement_id", "in", achievementIds)
    .execute();
}

export async function countByUser(userId: string, trx?: Executor | null): Promise<number> {
  const result = await queryBuilder(trx)
    .selectFrom("user_achievements")
    .select(eb => eb.fn.count<number>("id").as("count"))
    .where("user_id", "=", userId)
    .executeTakeFirstOrThrow();
  return result.count;
}

export async function getRecentByUser(
  userId: string,
  limit = 3,
  trx?: Executor | null
): Promise<UnlockedAchievement[]> {
  return await queryBuilder(trx)
    .selectFrom("user_achievements")
    .innerJoin("achievements", "user_achievements.achievement_id", "achievements.id")
    .where("user_achievements.user_id", "=", userId)
    .selectAll("achievements")
    .select("user_achievements.unlocked_at")
    .orderBy("user_achievements.unlocked_at", "desc")
    .limit(limit)
    .execute();
}

export async function getUnlockRank(
  { limit = 10 }: { limit?: number } = {},
  trx?: Executor | null
): Promise<{ user_id: string; cnt: number }[]> {
  return await queryBuilder(trx)
    .selectFrom("user_achievements")
    .select(eb => ["user_id", eb.fn.count<number>("id").as("cnt")])
    .groupBy("user_id")
    .orderBy("cnt", "desc")
    .limit(limit)
    .execute();
}

/** Takes the given achievements away from every player. @returns how many unlocks were deleted */
export async function deleteUnlocksOf(
  achievementIds: readonly number[],
  trx?: Executor | null
): Promise<number> {
  if (achievementIds.length === 0) return 0;
  const result = await queryBuilder(trx)
    .deleteFrom("user_achievements")
    .where("achievement_id", "in", achievementIds)
    .executeTakeFirstOrThrow();
  return Number(result.numDeletedRows);
}

/** How many players unlocked more than `count` achievements. */
export async function countUsersWithMoreThan(
  count: number,
  trx?: Executor | null
): Promise<number> {
  const row = await queryBuilder(trx)
    .selectFrom(eb =>
      eb
        .selectFrom("user_achievements")
        .select("user_id")
        .groupBy("user_id")
        .having(having => having(having.fn.count("id"), ">", count))
        .as("t")
    )
    .select(eb => eb.fn.countAll<number>().as("n"))
    .executeTakeFirstOrThrow();
  return row.n;
}
