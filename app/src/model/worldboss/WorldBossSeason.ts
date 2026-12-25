import type { Insertable, Selectable, Updateable } from "kysely";
import { queryBuilder, type Executor, type Id } from "../queryBuilder";
import type { WorldBossSeason as WorldBossSeasonTable } from "../schema.generated";

export type Season = Selectable<WorldBossSeasonTable>;
export type SeasonChanges = Updateable<WorldBossSeasonTable>;

export async function findActive(
  activeSlot = 1,
  trx?: Executor | null
): Promise<Season | undefined> {
  return await queryBuilder(trx)
    .selectFrom("world_boss_season")
    .selectAll()
    .where("status", "=", "active")
    .where("active_slot", "=", activeSlot)
    .executeTakeFirst();
}

export async function findActiveForUpdate(
  activeSlot = 1,
  trx?: Executor | null
): Promise<Season | undefined> {
  return await queryBuilder(trx)
    .selectFrom("world_boss_season")
    .selectAll()
    .where("status", "=", "active")
    .where("active_slot", "=", activeSlot)
    .forUpdate()
    .executeTakeFirst();
}

export async function findForUpdate(id: Id, trx?: Executor | null): Promise<Season | undefined> {
  return await queryBuilder(trx)
    .selectFrom("world_boss_season")
    .selectAll()
    .where("id", "=", id)
    .forUpdate()
    .executeTakeFirst();
}

export async function findSettleable(
  now: Date,
  activeSlot = 1,
  trx?: Executor | null
): Promise<Season[]> {
  return await queryBuilder(trx)
    .selectFrom("world_boss_season")
    .selectAll()
    .where("status", "=", "active")
    .where("active_slot", "=", activeSlot)
    .where("end_time", "<=", now)
    .orderBy("end_time", "asc")
    .orderBy("id", "asc")
    .execute();
}

/** Every season, newest first. */
export async function list(trx?: Executor | null): Promise<Season[]> {
  return await queryBuilder(trx)
    .selectFrom("world_boss_season")
    .selectAll()
    .orderBy("created_at", "desc")
    .orderBy("id", "desc")
    .execute();
}

/** @returns the new season id */
export async function insert(
  trx: Executor,
  row: Insertable<WorldBossSeasonTable>
): Promise<number> {
  const result = await queryBuilder(trx)
    .insertInto("world_boss_season")
    .values(row)
    .executeTakeFirstOrThrow();
  return Number(result.insertId);
}

export async function update(trx: Executor, id: Id, changes: SeasonChanges): Promise<void> {
  await queryBuilder(trx)
    .updateTable("world_boss_season")
    .set(changes)
    .where("id", "=", id)
    .execute();
}

export async function remove(trx: Executor, id: Id): Promise<void> {
  await queryBuilder(trx).deleteFrom("world_boss_season").where("id", "=", id).execute();
}
