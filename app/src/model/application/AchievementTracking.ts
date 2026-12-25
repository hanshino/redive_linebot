// The distinct things (groups, features) a player has been counted for, per achievement, and the
// one-time migration of that set out of Redis.
import type { Insertable, Selectable } from "kysely";
import { queryBuilder, type Executor } from "../queryBuilder";
import type { AchievementTrackedMigration } from "../schema.generated";

export async function findMigration(
  userId: string,
  achievementId: number,
  trx?: Executor | null
): Promise<Selectable<AchievementTrackedMigration> | undefined> {
  return await queryBuilder(trx)
    .selectFrom("achievement_tracked_migration")
    .selectAll()
    .where("user_id", "=", userId)
    .where("achievement_id", "=", achievementId)
    .limit(1)
    .executeTakeFirst();
}

export async function insertMigration(
  row: Insertable<AchievementTrackedMigration>,
  trx?: Executor | null
): Promise<void> {
  await queryBuilder(trx).insertInto("achievement_tracked_migration").values(row).execute();
}

export async function hasItem(
  userId: string,
  achievementId: number,
  itemHash: string,
  trx?: Executor | null
): Promise<boolean> {
  const row = await queryBuilder(trx)
    .selectFrom("achievement_tracked_item")
    .selectAll()
    .where("user_id", "=", userId)
    .where("achievement_id", "=", achievementId)
    .where("item_hash", "=", itemHash)
    .limit(1)
    .executeTakeFirst();
  return row !== undefined;
}

export async function insertItems(
  userId: string,
  achievementId: number,
  itemHashes: readonly string[],
  trx?: Executor | null
): Promise<void> {
  if (itemHashes.length === 0) return;
  await queryBuilder(trx)
    .insertInto("achievement_tracked_item")
    .values(
      itemHashes.map(itemHash => ({
        user_id: userId,
        achievement_id: achievementId,
        item_hash: itemHash,
      }))
    )
    .execute();
}
