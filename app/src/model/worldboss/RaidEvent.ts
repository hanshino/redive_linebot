import { sql, type Insertable, type Selectable } from "kysely";
import { dateValue, queryBuilder, type Executor, type Id } from "../queryBuilder";
import type { RaidEvent as RaidEventTable } from "../schema.generated";

export type NewRaidEvent = Pick<Insertable<RaidEventTable>, "name" | "announcement"> & {
  /** YYYY-MM-DD */
  startDate: string;
  endDate: string;
};

export interface RaidEventRow extends Pick<
  Selectable<RaidEventTable>,
  "id" | "name" | "announcement"
> {
  /** YYYY-MM-DD */
  start_date: string;
  end_date: string;
}

const startText = sql<string>`DATE_FORMAT(start_date, '%Y-%m-%d')`;
const endText = sql<string>`DATE_FORMAT(end_date, '%Y-%m-%d')`;

/** @returns the new event id */
export async function insert(
  trx: Executor,
  { startDate, endDate, ...row }: NewRaidEvent
): Promise<number> {
  const result = await queryBuilder(trx)
    .insertInto("raid_event")
    .values({ ...row, start_date: dateValue(startDate), end_date: dateValue(endDate) })
    .executeTakeFirstOrThrow();
  return Number(result.insertId);
}

/** Every read but `existsStarting` leaves the cancelled events out. */
function select(trx?: Executor | null) {
  return queryBuilder(trx)
    .selectFrom("raid_event")
    .select(["id", "name", "announcement", startText.as("start_date"), endText.as("end_date")])
    .where("cancelled_at", "is", null);
}

export async function find(id: Id, trx?: Executor | null): Promise<RaidEventRow | undefined> {
  return await select(trx).where("id", "=", id).executeTakeFirst();
}

export async function findForUpdate(id: Id, trx: Executor): Promise<RaidEventRow | undefined> {
  return await select(trx).where("id", "=", id).forUpdate().executeTakeFirst();
}

/** The first event that starts from `from` to `to`, both included. */
export async function findStarting(
  from: string,
  to: string,
  trx?: Executor | null
): Promise<RaidEventRow | undefined> {
  return await select(trx)
    .where("start_date", ">=", dateValue(from))
    .where("start_date", "<=", dateValue(to))
    .orderBy("start_date", "asc")
    .limit(1)
    .executeTakeFirst();
}

/** Whether an event was ever set up to start from `from` to `to`, a cancelled one included. */
export async function existsStarting(
  from: string,
  to: string,
  trx?: Executor | null
): Promise<boolean> {
  const row = await queryBuilder(trx)
    .selectFrom("raid_event")
    .select("id")
    .where("start_date", ">=", dateValue(from))
    .where("start_date", "<=", dateValue(to))
    .limit(1)
    .executeTakeFirst();
  return row !== undefined;
}

/** The event that started last, on `date` or before it. */
export async function findLatestStartedBy(
  date: string,
  trx?: Executor | null
): Promise<RaidEventRow | undefined> {
  return await select(trx)
    .where("start_date", "<=", dateValue(date))
    .orderBy("start_date", "desc")
    .limit(1)
    .executeTakeFirst();
}

/** Newest first, each with the name of its final boss. */
export async function listWithFinalBoss(
  trx?: Executor | null
): Promise<(RaidEventRow & { boss_name: string; boss_image: string | null })[]> {
  return await queryBuilder(trx)
    .selectFrom("raid_event as e")
    .innerJoin("raid_boss as b", "b.event_id", "e.id")
    .innerJoin("world_boss as w", "w.id", "b.world_boss_id")
    .select([
      "e.id",
      "e.name",
      "e.announcement",
      sql<string>`DATE_FORMAT(e.start_date, '%Y-%m-%d')`.as("start_date"),
      sql<string>`DATE_FORMAT(e.end_date, '%Y-%m-%d')`.as("end_date"),
      "w.name as boss_name",
      "w.image as boss_image",
    ])
    .orderBy("e.start_date", "desc")
    .execute();
}

export async function markCancelled(trx: Executor, id: Id, cancelledAt: Date): Promise<void> {
  await queryBuilder(trx)
    .updateTable("raid_event")
    .set({ cancelled_at: cancelledAt })
    .where("id", "=", id)
    .execute();
}
