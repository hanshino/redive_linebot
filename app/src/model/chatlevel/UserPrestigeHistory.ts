import type { Insertable, Selectable } from "kysely";
import { queryBuilder, type Executor } from "../queryBuilder";
import type { UserPrestigeHistory as UserPrestigeHistoryTable } from "../schema.generated";

export type UserPrestigeHistoryRow = Selectable<UserPrestigeHistoryTable>;
/** cycle_days is a generated column, so it is never written. */
export type NewUserPrestigeHistory = Omit<
  Insertable<UserPrestigeHistoryTable>,
  "id" | "cycle_days"
>;

/** The player's prestiges, oldest first. */
export async function listByUserId(
  userId: string,
  trx?: Executor | null
): Promise<UserPrestigeHistoryRow[]> {
  return await queryBuilder(trx)
    .selectFrom("user_prestige_history")
    .selectAll()
    .where("user_id", "=", userId)
    .orderBy("prestige_count_after", "asc")
    .execute();
}

export async function latestByUserId(
  userId: string,
  trx?: Executor | null
): Promise<UserPrestigeHistoryRow | undefined> {
  return await queryBuilder(trx)
    .selectFrom("user_prestige_history")
    .selectAll()
    .where("user_id", "=", userId)
    .orderBy("prestige_count_after", "desc")
    .limit(1)
    .executeTakeFirst();
}

export async function create(
  prestige: NewUserPrestigeHistory,
  trx?: Executor | null
): Promise<void> {
  await queryBuilder(trx).insertInto("user_prestige_history").values(prestige).execute();
}
