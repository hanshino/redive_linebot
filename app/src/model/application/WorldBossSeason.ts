import type { Selectable } from "kysely";
import { queryBuilder, type Executor, type Id } from "../queryBuilder";
import type { WorldBossSeason as WorldBossSeasonTable } from "../schema.generated";

export type Season = Selectable<WorldBossSeasonTable>;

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
