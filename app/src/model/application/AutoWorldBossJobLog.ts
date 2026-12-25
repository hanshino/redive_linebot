import { sql } from "kysely";
import { queryBuilder, type Executor } from "../queryBuilder";

export interface AutoAttackRun {
  userId: string;
  /** YYYY-MM-DD, the worker's local date. */
  runDate: string;
  hits: number;
  skillHits: number;
  costSpent: number;
}

/** Add a run to the player's row for that date, creating it on the first run of the day. */
export async function addRun(
  { userId, runDate, hits, skillHits, costSpent }: AutoAttackRun,
  trx?: Executor | null
): Promise<void> {
  await queryBuilder(trx)
    .insertInto("auto_world_boss_job_log")
    .values({
      user_id: userId,
      // Bound as the date text: a Date would be sent with its time of day, in the connection's zone.
      run_date: sql<Date>`${runDate}`,
      hits,
      skill_hits: skillHits,
      cost_spent: costSpent,
    })
    .onDuplicateKeyUpdate({
      hits: sql<number>`hits + VALUES(hits)`,
      skill_hits: sql<number>`skill_hits + VALUES(skill_hits)`,
      cost_spent: sql<number>`cost_spent + VALUES(cost_spent)`,
    })
    .execute();
}
