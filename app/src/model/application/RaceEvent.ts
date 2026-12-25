import type { Selectable } from "kysely";
import { bound, queryBuilder, type Executor, type Id } from "../queryBuilder";
import type { RaceEvent as RaceEventTable } from "../schema.generated";

export type RaceEventRow = Selectable<RaceEventTable>;

export interface NewRaceEvent {
  race_id: number;
  round: number;
  event_type: string;
  /** ids of the runners it happened to */
  target_runners: readonly number[];
  description: string;
}

/** Get all events for a race, ordered by round */
export async function getByRace(raceId: Id, trx?: Executor | null): Promise<RaceEventRow[]> {
  return await queryBuilder(trx)
    .selectFrom("race_event")
    .selectAll()
    .where("race_id", "=", bound<number>(raceId))
    .orderBy("round")
    .orderBy("id")
    .execute();
}

export async function create(event: NewRaceEvent, trx?: Executor | null): Promise<void> {
  await queryBuilder(trx)
    .insertInto("race_event")
    .values({ ...event, target_runners: JSON.stringify(event.target_runners) })
    .execute();
}
