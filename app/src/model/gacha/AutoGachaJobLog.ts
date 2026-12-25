// `auto_gacha_job_log`: one row per player and night, unique on (user_id, run_date).
import { sql, type Selectable } from "kysely";
import { dateValue, queryBuilder, type Executor } from "../queryBuilder";
import type { AutoGachaJobLog as AutoGachaJobLogTable } from "../schema.generated";

export interface AutoGachaRun {
  userId: string;
  /** YYYY-MM-DD, the worker's local date. */
  runDate: string;
  status: Selectable<AutoGachaJobLogTable>["status"];
  pullsMade: number;
  error: string | null;
  durationMs: number | null;
  /** Stored as JSON. */
  rewardSummary: object | null;
}

/** Writes the player's row for that date, replacing the one an earlier run left. */
export async function upsert(run: AutoGachaRun, trx?: Executor | null): Promise<void> {
  await queryBuilder(trx)
    .insertInto("auto_gacha_job_log")
    .values({
      user_id: run.userId,
      run_date: dateValue(run.runDate),
      status: run.status,
      pulls_made: run.pullsMade,
      error: run.error,
      duration_ms: run.durationMs,
      reward_summary: run.rewardSummary === null ? null : JSON.stringify(run.rewardSummary),
    })
    .onDuplicateKeyUpdate({
      status: sql`VALUES(status)`,
      pulls_made: sql`VALUES(pulls_made)`,
      error: sql`VALUES(error)`,
      duration_ms: sql`VALUES(duration_ms)`,
      reward_summary: sql`VALUES(reward_summary)`,
    })
    .execute();
}

/** The player's latest nightly runs, newest first. */
export async function listRecentByUser(
  userId: string,
  limit: number,
  trx?: Executor | null
): Promise<
  Pick<
    Selectable<AutoGachaJobLogTable>,
    "run_date" | "status" | "pulls_made" | "reward_summary" | "error" | "duration_ms" | "created_at"
  >[]
> {
  return await queryBuilder(trx)
    .selectFrom("auto_gacha_job_log")
    .select([
      "run_date",
      "status",
      "pulls_made",
      "reward_summary",
      "error",
      "duration_ms",
      "created_at",
    ])
    .where("user_id", "=", userId)
    .orderBy("created_at", "desc")
    .limit(limit)
    .execute();
}
