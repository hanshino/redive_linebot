import type { Insertable, Selectable } from "kysely";
import { queryBuilder, type Executor, type Id } from "../queryBuilder";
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
