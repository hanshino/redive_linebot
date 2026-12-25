import { queryBuilder, type Executor } from "../queryBuilder";

export const type = {
  month_daily_ration: "month_daily_ration",
  season_daily_ration: "season_daily_ration",
  month_plus_daily_ration: "month_plus_daily_ration",
} as const;

export type JobType = (typeof type)[keyof typeof type];

export async function insert(
  log: { user_id: string; type: JobType },
  trx?: Executor | null
): Promise<void> {
  await queryBuilder(trx).insertInto("subscribe_job_log").values(log).execute();
}
