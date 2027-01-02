import type { Insertable, Selectable } from "kysely";
import { dateValue, queryBuilder, type Executor, type Id } from "../queryBuilder";
import type { RaidBoss as RaidBossTable } from "../schema.generated";

export type RaidBossRow = Selectable<RaidBossTable>;
export type NewRaidBoss = Pick<
  Insertable<RaidBossTable>,
  "event_id" | "position" | "world_boss_id" | "base_hp"
>;

/** @returns the new boss id */
export async function insert(trx: Executor, row: NewRaidBoss): Promise<number> {
  const result = await queryBuilder(trx)
    .insertInto("raid_boss")
    .values(row)
    .executeTakeFirstOrThrow();
  return Number(result.insertId);
}

export async function find(id: Id, trx?: Executor | null): Promise<RaidBossRow | undefined> {
  return await queryBuilder(trx)
    .selectFrom("raid_boss")
    .selectAll()
    .where("id", "=", id)
    .executeTakeFirst();
}

/** Adds the damage and keeps the row locked, so of two strikes only one can be the last. */
export async function addDamage(trx: Executor, id: Id, damage: number): Promise<RaidBossRow> {
  await queryBuilder(trx)
    .updateTable("raid_boss")
    .set(eb => ({ damage_taken: eb("damage_taken", "+", damage) }))
    .where("id", "=", id)
    .execute();
  return await queryBuilder(trx)
    .selectFrom("raid_boss")
    .selectAll()
    .where("id", "=", id)
    .forUpdate()
    .executeTakeFirstOrThrow();
}

export async function markDefeated(trx: Executor, id: Id, defeatedAt: Date): Promise<void> {
  await queryBuilder(trx)
    .updateTable("raid_boss")
    .set({ defeated_at: defeatedAt })
    .where("id", "=", id)
    .execute();
}

/** How many of the event's bosses before `position` are defeated. */
export async function countDefeatedBefore(
  eventId: Id,
  position: number,
  trx?: Executor | null
): Promise<number> {
  const row = await queryBuilder(trx)
    .selectFrom("raid_boss")
    .select(eb => eb.fn.countAll<number>().as("n"))
    .where("event_id", "=", eventId)
    .where("position", "<", position)
    .where("defeated_at", "is not", null)
    .executeTakeFirstOrThrow();
  return row.n;
}

/** Bosses not settled yet whose last day is before `date`, oldest first. */
export async function listSettleable(date: string, trx?: Executor | null): Promise<RaidBossRow[]> {
  return await queryBuilder(trx)
    .selectFrom("raid_boss")
    .selectAll()
    .where("settled_at", "is", null)
    .where(eb =>
      eb.not(
        eb.exists(
          eb
            .selectFrom("raid_day")
            .select("raid_day.boss_id")
            .whereRef("raid_day.boss_id", "=", "raid_boss.id")
            .where("raid_day.date", ">=", dateValue(date))
        )
      )
    )
    .orderBy("id", "asc")
    .execute();
}

export async function findForUpdate(id: Id, trx: Executor): Promise<RaidBossRow | undefined> {
  return await queryBuilder(trx)
    .selectFrom("raid_boss")
    .selectAll()
    .where("id", "=", id)
    .forUpdate()
    .executeTakeFirst();
}

export async function markSettled(trx: Executor, id: Id, settledAt: Date): Promise<void> {
  await queryBuilder(trx)
    .updateTable("raid_boss")
    .set({ settled_at: settledAt })
    .where("id", "=", id)
    .execute();
}

/** The catalog bosses that have been a final boss, the one longest ago first. */
export async function listFinalsByLastUse(trx?: Executor | null): Promise<Id[]> {
  const rows = await queryBuilder(trx)
    .selectFrom("raid_boss as b")
    .innerJoin("raid_event as e", "e.id", "b.event_id")
    .select(["b.world_boss_id"])
    .where("b.world_boss_id", "is not", null)
    .groupBy("b.world_boss_id")
    .orderBy(eb => eb.fn.max("e.start_date"), "asc")
    .execute();
  return rows.flatMap(row => (row.world_boss_id === null ? [] : [row.world_boss_id]));
}

export async function removeByEvent(trx: Executor, eventId: Id): Promise<void> {
  await queryBuilder(trx).deleteFrom("raid_boss").where("event_id", "=", eventId).execute();
}
