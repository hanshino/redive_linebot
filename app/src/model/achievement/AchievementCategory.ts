import type { Selectable } from "kysely";
import { queryBuilder } from "../queryBuilder";
import type { AchievementCategories } from "../schema.generated";

export type AchievementCategoryRow = Selectable<AchievementCategories>;

export async function all(): Promise<AchievementCategoryRow[]> {
  return await queryBuilder()
    .selectFrom("achievement_categories")
    .selectAll()
    .orderBy("order", "asc")
    .execute();
}

export async function findByKey(key: string): Promise<AchievementCategoryRow | undefined> {
  return await queryBuilder()
    .selectFrom("achievement_categories")
    .selectAll()
    .where("key", "=", key)
    .limit(1)
    .executeTakeFirst();
}
