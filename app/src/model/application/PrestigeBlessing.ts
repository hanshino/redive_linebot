import type { Selectable } from "kysely";
import { queryBuilder, type Executor } from "../queryBuilder";
import type { PrestigeBlessings } from "../schema.generated";

export type PrestigeBlessingRow = Selectable<PrestigeBlessings>;

/** Every blessing. */
export async function all(trx?: Executor | null): Promise<PrestigeBlessingRow[]> {
  return await queryBuilder(trx)
    .selectFrom("prestige_blessings")
    .selectAll()
    .orderBy("id", "asc")
    .execute();
}

export async function findBySlug(
  slug: string,
  trx?: Executor | null
): Promise<PrestigeBlessingRow | undefined> {
  return await queryBuilder(trx)
    .selectFrom("prestige_blessings")
    .selectAll()
    .where("slug", "=", slug)
    .limit(1)
    .executeTakeFirst();
}

export async function findById(
  id: number,
  trx?: Executor | null
): Promise<PrestigeBlessingRow | undefined> {
  return await queryBuilder(trx)
    .selectFrom("prestige_blessings")
    .selectAll()
    .where("id", "=", id)
    .limit(1)
    .executeTakeFirst();
}
