import type { Insertable } from "kysely";
import { dateValue, queryBuilder, type Executor } from "../queryBuilder";
import type { RaidEvent as RaidEventTable } from "../schema.generated";

export type NewRaidEvent = Pick<Insertable<RaidEventTable>, "name" | "announcement"> & {
  /** YYYY-MM-DD */
  startDate: string;
};

/** @returns the new event id */
export async function insert(trx: Executor, { startDate, ...row }: NewRaidEvent): Promise<number> {
  const result = await queryBuilder(trx)
    .insertInto("raid_event")
    .values({ ...row, start_date: dateValue(startDate) })
    .executeTakeFirstOrThrow();
  return Number(result.insertId);
}
