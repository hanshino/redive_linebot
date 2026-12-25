import type { Selectable } from "kysely";
import { queryBuilder, type Executor } from "../queryBuilder";
import type { UserAutoPreference as UserAutoPreferenceTable } from "../schema.generated";

// The world boss columns of `user_auto_preference`. The rest of that table is still served by
// UserAutoPreference.js; fold this in when that model is converted.
export type AutoWorldBossPreference = Pick<
  Selectable<UserAutoPreferenceTable>,
  "user_id" | "auto_world_boss" | "auto_world_boss_mode"
>;

/** The rows that exist for these users; a user who never saved a preference has none. */
export async function listByUsers(
  userIds: string[],
  trx?: Executor | null
): Promise<AutoWorldBossPreference[]> {
  if (userIds.length === 0) return [];
  return await queryBuilder(trx)
    .selectFrom("user_auto_preference")
    .select(["user_id", "auto_world_boss", "auto_world_boss_mode"])
    .where("user_id", "in", userIds)
    .execute();
}
