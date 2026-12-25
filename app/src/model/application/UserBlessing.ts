import type { Insertable, Selectable } from "kysely";
import { queryBuilder, type Executor } from "../queryBuilder";
import type { UserBlessings } from "../schema.generated";

export type UserBlessingRow = Selectable<UserBlessings>;
export type NewUserBlessing = Omit<Insertable<UserBlessings>, "id">;

/** The player's blessings, in the order they were acquired. */
export async function listByUserId(
  userId: string,
  trx?: Executor | null
): Promise<UserBlessingRow[]> {
  return await queryBuilder(trx)
    .selectFrom("user_blessings")
    .selectAll()
    .where("user_id", "=", userId)
    .orderBy("acquired_at_prestige", "asc")
    .execute();
}

/** The same blessings, ids only. */
export async function listBlessingIdsByUserId(
  userId: string,
  trx?: Executor | null
): Promise<number[]> {
  const rows = await queryBuilder(trx)
    .selectFrom("user_blessings")
    .select("blessing_id")
    .where("user_id", "=", userId)
    .orderBy("acquired_at_prestige", "asc")
    .execute();
  return rows.map(row => row.blessing_id);
}

export async function create(blessing: NewUserBlessing, trx?: Executor | null): Promise<void> {
  await queryBuilder(trx).insertInto("user_blessings").values(blessing).execute();
}
