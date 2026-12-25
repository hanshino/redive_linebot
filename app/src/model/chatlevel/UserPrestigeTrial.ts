import { sql, type Insertable, type RawBuilder, type Selectable, type Updateable } from "kysely";
import { queryBuilder, type Executor } from "../queryBuilder";
import type { PrestigeTrials, UserPrestigeTrials } from "../schema.generated";

export type UserPrestigeTrialRow = Selectable<UserPrestigeTrials>;
export type NewUserPrestigeTrial = Pick<
  Insertable<UserPrestigeTrials>,
  "user_id" | "trial_id" | "started_at" | "ended_at" | "status" | "final_exp_progress"
>;
export type UserPrestigeTrialChanges = Pick<
  Updateable<UserPrestigeTrials>,
  "ended_at" | "status" | "final_exp_progress"
>;

export type PassedTrialReward = Pick<Selectable<PrestigeTrials>, "star" | "reward_meta">;

export type OverdueTrial = Pick<UserPrestigeTrialRow, "id" | "user_id">;
/** An overdue trial with the EXP its player had earned towards it. */
export type OverdueCurrentTrial = OverdueTrial & { progress: number };

export async function findActiveByUserId(
  userId: string,
  trx?: Executor | null
): Promise<UserPrestigeTrialRow | undefined> {
  return await queryBuilder(trx)
    .selectFrom("user_prestige_trials")
    .selectAll()
    .where("user_id", "=", userId)
    .where("status", "=", "active")
    .limit(1)
    .executeTakeFirst();
}

/** The trials the player passed, earliest pass first. */
export async function listPassedByUserId(
  userId: string,
  trx?: Executor | null
): Promise<UserPrestigeTrialRow[]> {
  return await queryBuilder(trx)
    .selectFrom("user_prestige_trials")
    .selectAll()
    .where("user_id", "=", userId)
    .where("status", "=", "passed")
    .orderBy("ended_at", "asc")
    .execute();
}

export async function listByUserId(
  userId: string,
  trx?: Executor | null
): Promise<UserPrestigeTrialRow[]> {
  return await queryBuilder(trx)
    .selectFrom("user_prestige_trials")
    .selectAll()
    .where("user_id", "=", userId)
    .orderBy("started_at", "asc")
    .execute();
}

/** What each trial the player passed rewards. */
export async function listPassedRewards(
  userId: string,
  trx?: Executor | null
): Promise<PassedTrialReward[]> {
  return await queryBuilder(trx)
    .selectFrom("user_prestige_trials as upt")
    .innerJoin("prestige_trials as pt", "pt.id", "upt.trial_id")
    .select(["pt.star", "pt.reward_meta"])
    .where("upt.user_id", "=", userId)
    .where("upt.status", "=", "passed")
    .execute();
}

function daysAgo(days: number): RawBuilder<Date> {
  return sql<Date>`NOW() - INTERVAL ${days} DAY`;
}

/** Trials active for more than `days` that are still their player's current one. */
export async function listOverdueCurrent(
  days: number,
  trx?: Executor | null
): Promise<OverdueCurrentTrial[]> {
  return await queryBuilder(trx)
    .selectFrom("user_prestige_trials as upt")
    .innerJoin("chat_user_data as cud", join =>
      join
        .onRef("cud.user_id", "=", "upt.user_id")
        .onRef("cud.active_trial_id", "=", "upt.trial_id")
    )
    .select(["upt.id", "upt.user_id", "cud.active_trial_exp_progress as progress"])
    .where("upt.status", "=", "active")
    .where("upt.started_at", "<", daysAgo(days))
    .execute();
}

/** Every trial active for more than `days`. */
export async function listOverdue(days: number, trx?: Executor | null): Promise<OverdueTrial[]> {
  return await queryBuilder(trx)
    .selectFrom("user_prestige_trials")
    .select(["id", "user_id"])
    .where("status", "=", "active")
    .where("started_at", "<", daysAgo(days))
    .execute();
}

export async function create(trial: NewUserPrestigeTrial, trx?: Executor | null): Promise<void> {
  await queryBuilder(trx).insertInto("user_prestige_trials").values(trial).execute();
}

export async function update(
  id: number,
  changes: UserPrestigeTrialChanges,
  trx?: Executor | null
): Promise<void> {
  await queryBuilder(trx)
    .updateTable("user_prestige_trials")
    .set(changes)
    .where("id", "=", id)
    .execute();
}
