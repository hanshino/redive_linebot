import { sql, type Selectable, type Updateable } from "kysely";
import { queryBuilder, type Executor } from "../queryBuilder";
import type { ChatUserData as ChatUserDataTable } from "../schema.generated";

export const TABLE = "chat_user_data";

export type ChatUserDataRow = Selectable<ChatUserDataTable>;
export type ChatUserDataChanges = Omit<Updateable<ChatUserDataTable>, "user_id">;

/** The player's row. Inside a transaction the row is locked (FOR UPDATE). */
export async function findByUserId(
  userId: string,
  trx?: Executor | null
): Promise<ChatUserDataRow | undefined> {
  const query = queryBuilder(trx)
    .selectFrom(TABLE)
    .selectAll()
    .where("user_id", "=", userId)
    .limit(1);
  return await (trx ? query.forUpdate() : query).executeTakeFirst();
}

/** 建立或更新一列；PK = user_id。 */
export async function upsert(
  userId: string,
  changes: ChatUserDataChanges,
  trx?: Executor | null
): Promise<void> {
  const existing = await findByUserId(userId, trx);
  if (existing) {
    await queryBuilder(trx).updateTable(TABLE).set(changes).where("user_id", "=", userId).execute();
    return;
  }
  await queryBuilder(trx)
    .insertInto(TABLE)
    .values({ user_id: userId, ...changes })
    .execute();
}

/**
 * The players furthest in the chat level game, across all groups.
 *
 * Ties on prestige_count and current_exp go to whoever reached the final level first:
 * final_max_level_reached_at ASC puts the legacy (NULL) cohort ahead of every timestamped finisher
 * (MySQL sorts NULL first). The two CASE clauses only order that cohort: an explicit
 * final_max_level_legacy_order (1 = earliest, adopted from historical evidence, never inferred)
 * goes ahead of legacy rows without one. user_id is the final stable fallback.
 */
export async function listTopRanked(
  limit: number,
  trx?: Executor | null
): Promise<
  Pick<ChatUserDataRow, "user_id" | "current_level" | "current_exp" | "prestige_count">[]
> {
  const reachedAt = sql.ref("final_max_level_reached_at");
  const legacyOrder = sql.ref("final_max_level_legacy_order");
  return await queryBuilder(trx)
    .selectFrom(TABLE)
    .select(["user_id", "current_level", "current_exp", "prestige_count"])
    .where("current_exp", ">", 0)
    .orderBy("prestige_count", "desc")
    .orderBy("current_exp", "desc")
    .orderBy("final_max_level_reached_at", "asc")
    .orderBy(sql`case when ${reachedAt} is null then (${legacyOrder} is null) end`, "asc")
    .orderBy(sql`case when ${reachedAt} is null then ${legacyOrder} end`, "asc")
    .orderBy("user_id", "asc")
    .limit(limit)
    .execute();
}

/** How many players with chat exp have more prestige, or the same prestige and more exp. */
export async function countAheadOf(
  { prestige_count, current_exp }: Pick<ChatUserDataRow, "prestige_count" | "current_exp">,
  trx?: Executor | null
): Promise<number> {
  const row = await queryBuilder(trx)
    .selectFrom(TABLE)
    .select(eb => eb.fn.countAll<number>().as("n"))
    .where("current_exp", ">", 0)
    .where(eb =>
      eb.or([
        eb("prestige_count", ">", prestige_count),
        eb.and([eb("prestige_count", "=", prestige_count), eb("current_exp", ">", current_exp)]),
      ])
    )
    .executeTakeFirstOrThrow();
  return row.n;
}
