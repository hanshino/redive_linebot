import type { Insertable, Selectable } from "kysely";
import { bound, queryBuilder, type Executor, type Id } from "../queryBuilder";
import type { RaceRunner as RaceRunnerTable } from "../schema.generated";

export type RaceRunnerRow = Selectable<RaceRunnerTable>;
export type NewRaceRunner = Omit<Insertable<RaceRunnerTable>, "id" | "created_at" | "updated_at">;
export type RunnerProgress = Pick<RaceRunnerRow, "position" | "stamina" | "status">;

export type RunnerWithCharacter = RaceRunnerRow & {
  character_name: string;
  personality: string | null;
  avatar_url: string | null;
};

/** Get all runners for a race, joined with character info */
export async function getByRace(raceId: Id, trx?: Executor | null): Promise<RunnerWithCharacter[]> {
  return await queryBuilder(trx)
    .selectFrom("race_runner")
    .innerJoin("race_character", "race_runner.character_id", "race_character.id")
    .selectAll("race_runner")
    .select([
      "race_character.name as character_name",
      "race_character.personality",
      "race_character.avatar_url",
    ])
    .where("race_runner.race_id", "=", bound<number>(raceId))
    .orderBy("race_runner.lane")
    .execute();
}

/** The runner, when it takes part in this race. */
export async function findInRace(
  id: Id,
  raceId: Id,
  trx?: Executor | null
): Promise<RaceRunnerRow | undefined> {
  return await queryBuilder(trx)
    .selectFrom("race_runner")
    .selectAll()
    .where("id", "=", bound<number>(id))
    .where("race_id", "=", bound<number>(raceId))
    .limit(1)
    .executeTakeFirst();
}

export async function createMany(
  runners: readonly NewRaceRunner[],
  trx?: Executor | null
): Promise<void> {
  await queryBuilder(trx).insertInto("race_runner").values(runners).execute();
}

export async function updateProgress(
  id: number,
  { position, stamina, status }: RunnerProgress,
  trx?: Executor | null
): Promise<void> {
  await queryBuilder(trx)
    .updateTable("race_runner")
    .set({ position, stamina, status })
    .where("id", "=", id)
    .execute();
}
