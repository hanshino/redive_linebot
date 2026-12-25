import { sql } from "kysely";
import { queryBuilder, type Executor } from "../queryBuilder";

/**
 * Every player's lifetime chat XP: the fully banked prestige cycles, worth `expPerCycle` each,
 * plus the current cycle. `current_exp` alone restarts at 0 on every prestige.
 */
export async function listAll(
  expPerCycle: number,
  trx?: Executor | null
): Promise<{ user_id: string; lifetime_exp: number }[]> {
  return await queryBuilder(trx)
    .selectFrom("chat_user_data")
    .select([
      "user_id",
      sql<number>`prestige_count * ${expPerCycle} + current_exp`.as("lifetime_exp"),
    ])
    .execute();
}
