import type { Insertable, Selectable } from "kysely";
import { queryBuilder, type Executor, type Id } from "../queryBuilder";
import type { WorldBoss as WorldBossTable } from "../schema.generated";

export type Boss = Selectable<WorldBossTable>;
export type BossAttributes = Pick<
  Insertable<WorldBossTable>,
  "name" | "image" | "description" | "hp_weight"
>;

export async function list(trx?: Executor | null): Promise<Boss[]> {
  return await queryBuilder(trx)
    .selectFrom("world_boss")
    .selectAll()
    .orderBy("id", "asc")
    .execute();
}

/** @returns the new boss id */
export async function create(attributes: BossAttributes, trx?: Executor | null): Promise<number> {
  const result = await queryBuilder(trx)
    .insertInto("world_boss")
    .values(attributes)
    .executeTakeFirstOrThrow();
  return Number(result.insertId);
}

/** @returns the number of rows matched */
export async function update(
  id: Id,
  attributes: BossAttributes,
  trx?: Executor | null
): Promise<number> {
  const result = await queryBuilder(trx)
    .updateTable("world_boss")
    .set(attributes)
    .where("id", "=", id)
    .executeTakeFirstOrThrow();
  return Number(result.numUpdatedRows);
}

/** @returns the number of rows deleted */
export async function remove(id: Id, trx?: Executor | null): Promise<number> {
  const result = await queryBuilder(trx)
    .deleteFrom("world_boss")
    .where("id", "=", id)
    .executeTakeFirstOrThrow();
  return Number(result.numDeletedRows);
}
