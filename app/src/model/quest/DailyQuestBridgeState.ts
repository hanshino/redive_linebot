import type { Selectable } from "kysely";
import { queryBuilder, type Executor } from "../queryBuilder";
import type { DailyQuestBridgeState } from "../schema.generated";

// The table holds this one row.
const BRIDGE_ID = 1;

export async function find(
  trx?: Executor | null
): Promise<Selectable<DailyQuestBridgeState> | undefined> {
  return await queryBuilder(trx)
    .selectFrom("daily_quest_bridge_state")
    .selectAll()
    .where("id", "=", BRIDGE_ID)
    .limit(1)
    .executeTakeFirst();
}
