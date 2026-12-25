import type { Selectable } from "kysely";
import { queryBuilder, type Executor } from "../queryBuilder";
import type { PrestigeTrials } from "../schema.generated";

export type PrestigeTrialRow = Selectable<PrestigeTrials>;

/** Every trial, easiest first. */
export async function all(trx?: Executor | null): Promise<PrestigeTrialRow[]> {
  return await queryBuilder(trx)
    .selectFrom("prestige_trials")
    .selectAll()
    .orderBy("star", "asc")
    .orderBy("id", "asc")
    .execute();
}

export async function findBySlug(
  slug: string,
  trx?: Executor | null
): Promise<PrestigeTrialRow | undefined> {
  return await queryBuilder(trx)
    .selectFrom("prestige_trials")
    .selectAll()
    .where("slug", "=", slug)
    .limit(1)
    .executeTakeFirst();
}

export async function findById(
  id: number,
  trx?: Executor | null
): Promise<PrestigeTrialRow | undefined> {
  return await queryBuilder(trx)
    .selectFrom("prestige_trials")
    .selectAll()
    .where("id", "=", id)
    .limit(1)
    .executeTakeFirst();
}
