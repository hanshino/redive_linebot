import type { Selectable } from "kysely";
import { queryBuilder } from "../queryBuilder";
import type { Achievements } from "../schema.generated";

export type AchievementRow = Selectable<Achievements>;

export interface AchievementWithCategory extends AchievementRow {
  category_key: string;
  category_name: string;
  category_icon: string;
}

export interface AchievementStats {
  achievement_id: number;
  unlock_count: number;
  total_users: number;
  unlock_rate: number;
}

export async function all(): Promise<AchievementRow[]> {
  return await queryBuilder().selectFrom("achievements").selectAll().execute();
}

export async function find(id: number): Promise<AchievementRow | undefined> {
  return await queryBuilder()
    .selectFrom("achievements")
    .selectAll()
    .where("id", "=", id)
    .limit(1)
    .executeTakeFirst();
}

export async function findByKey(key: string): Promise<AchievementRow | undefined> {
  return await queryBuilder()
    .selectFrom("achievements")
    .selectAll()
    .where("key", "=", key)
    .limit(1)
    .executeTakeFirst();
}

/** The achievements that exist among `keys`. */
export async function listIdsByKeys(
  keys: readonly string[]
): Promise<Pick<AchievementRow, "id" | "key">[]> {
  if (keys.length === 0) return [];
  return await queryBuilder()
    .selectFrom("achievements")
    .select(["id", "key"])
    .where("key", "in", keys)
    .execute();
}

export async function allWithCategories(): Promise<AchievementWithCategory[]> {
  return await queryBuilder()
    .selectFrom("achievements")
    .innerJoin("achievement_categories", "achievements.category_id", "achievement_categories.id")
    .selectAll("achievements")
    .select([
      "achievement_categories.key as category_key",
      "achievement_categories.name as category_name",
      "achievement_categories.icon as category_icon",
    ])
    .orderBy("achievement_categories.order", "asc")
    .orderBy("achievements.order", "asc")
    .execute();
}

export async function findByType(type: AchievementRow["type"]): Promise<AchievementRow[]> {
  return await queryBuilder()
    .selectFrom("achievements")
    .selectAll()
    .where("type", "=", type)
    .execute();
}

/** How many players unlocked each achievement, out of everyone with any progress or unlock. */
export async function getStats(): Promise<AchievementStats[]> {
  const activeUsers = await queryBuilder()
    .selectFrom(eb =>
      eb
        .selectFrom("user_achievement_progress")
        .select("user_id")
        .union(eb.selectFrom("user_achievements").select("user_id"))
        .as("combined")
    )
    .select(eb => eb.fn.count<number>("user_id").distinct().as("count"))
    .executeTakeFirstOrThrow();
  const stats = await queryBuilder()
    .selectFrom("user_achievements")
    .select(eb => ["achievement_id", eb.fn.count<number>("id").as("unlock_count")])
    .groupBy("achievement_id")
    .execute();

  return stats.map(row => ({
    achievement_id: row.achievement_id,
    unlock_count: row.unlock_count,
    total_users: activeUsers.count,
    unlock_rate: activeUsers.count > 0 ? (row.unlock_count / activeUsers.count) * 100 : 0,
  }));
}
