import { queryBuilder, type Executor } from "../queryBuilder";

/** Creates the player's mutex row if it is missing. */
export async function ensure(userId: string, trx?: Executor | null): Promise<void> {
  await queryBuilder(trx)
    .insertInto("achievement_user_lock")
    .ignore()
    .values({ user_id: userId })
    .execute();
}

export async function exists(userId: string, trx?: Executor | null): Promise<boolean> {
  const row = await queryBuilder(trx)
    .selectFrom("achievement_user_lock")
    .selectAll()
    .where("user_id", "=", userId)
    .limit(1)
    .executeTakeFirst();
  return row !== undefined;
}

/**
 * Locks the player's mutex row until the transaction ends.
 * @returns whether the row exists
 */
export async function lock(userId: string, trx: Executor): Promise<boolean> {
  const row = await queryBuilder(trx)
    .selectFrom("achievement_user_lock")
    .selectAll()
    .where("user_id", "=", userId)
    .limit(1)
    .forUpdate()
    .executeTakeFirst();
  return row !== undefined;
}
