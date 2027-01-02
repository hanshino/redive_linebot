import { sql, type Selectable } from "kysely";
import { dateValue, queryBuilder, type Executor, type Id } from "../queryBuilder";
import type { RaidDay as RaidDayTable } from "../schema.generated";

type Row = Selectable<RaidDayTable>;

export interface RaidDayRow extends Pick<
  Row,
  "event_id" | "boss_id" | "weakness" | "move" | "slot"
> {
  /** YYYY-MM-DD */
  date: string;
  best_damage: number;
  trial_unit_ids: number[];
}

export type StoredPuzzle = Pick<Row, "weakness" | "move" | "slot">;

const dateText = sql<string>`DATE_FORMAT(date, '%Y-%m-%d')`;

function unitIdsOf(value: unknown): number[] {
  if (!Array.isArray(value) || !value.every(id => typeof id === "number")) {
    throw new TypeError("raid_day.trial_unit_ids must be a list of unit ids");
  }
  return value;
}

export async function insert(trx: Executor, day: RaidDayRow): Promise<void> {
  await queryBuilder(trx)
    .insertInto("raid_day")
    .values({
      ...day,
      date: dateValue(day.date),
      trial_unit_ids: JSON.stringify(day.trial_unit_ids),
    })
    .execute();
}

export async function find(date: string, trx?: Executor | null): Promise<RaidDayRow | undefined> {
  const row = await queryBuilder(trx)
    .selectFrom("raid_day")
    .select([
      "event_id",
      "boss_id",
      "weakness",
      "move",
      "slot",
      "best_damage",
      "trial_unit_ids",
      dateText.as("date"),
    ])
    .where("date", "=", dateValue(date))
    .executeTakeFirst();
  return (
    row && {
      ...row,
      best_damage: Number(row.best_damage),
      trial_unit_ids: unitIdsOf(row.trial_unit_ids),
    }
  );
}

/** Whether any day from `from` to `to`, both included, is taken. */
export async function existsBetween(
  from: string,
  to: string,
  trx?: Executor | null
): Promise<boolean> {
  const row = await queryBuilder(trx)
    .selectFrom("raid_day")
    .select("event_id")
    .where("date", ">=", dateValue(from))
    .where("date", "<=", dateValue(to))
    .limit(1)
    .executeTakeFirst();
  return row !== undefined;
}

/** Every puzzle ever set, in the order they were dealt. */
export async function listPuzzles(trx?: Executor | null): Promise<StoredPuzzle[]> {
  return await queryBuilder(trx)
    .selectFrom("raid_day")
    .select(["weakness", "move", "slot"])
    .orderBy("event_id", "asc")
    .orderBy("date", "asc")
    .execute();
}

export async function removeByEvent(trx: Executor, eventId: Id): Promise<void> {
  await queryBuilder(trx).deleteFrom("raid_day").where("event_id", "=", eventId).execute();
}
