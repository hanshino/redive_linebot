import { sql, type Insertable, type Selectable } from "kysely";
import { bound, queryBuilder, type Executor, type Id } from "../queryBuilder";
import type { Race as RaceTable } from "../schema.generated";

export type RaceRow = Selectable<RaceTable>;
export type NewRace = Omit<Insertable<RaceTable>, "id" | "created_at" | "updated_at">;

export async function find(id: Id, trx?: Executor | null): Promise<RaceRow | undefined> {
  return await queryBuilder(trx)
    .selectFrom("race")
    .selectAll()
    .where("id", "=", bound<number>(id))
    .limit(1)
    .executeTakeFirst();
}

/** Get the current active race (betting or running) */
export async function getActive(trx?: Executor | null): Promise<RaceRow | undefined> {
  return await queryBuilder(trx)
    .selectFrom("race")
    .selectAll()
    .where("status", "in", ["betting", "running"])
    .limit(1)
    .executeTakeFirst();
}

/** The race that finished last. */
export async function getLastFinished(trx?: Executor | null): Promise<RaceRow | undefined> {
  return await queryBuilder(trx)
    .selectFrom("race")
    .selectAll()
    .where("status", "=", "finished")
    .orderBy("finished_at", "desc")
    .limit(1)
    .executeTakeFirst();
}

/** A race created at or after `since`, if there is one. */
export async function findCreatedSince(
  since: Date,
  trx?: Executor | null
): Promise<RaceRow | undefined> {
  return await queryBuilder(trx)
    .selectFrom("race")
    .selectAll()
    .where("created_at", ">=", since)
    .limit(1)
    .executeTakeFirst();
}

/** Get running races that need round advancement */
export async function getNeedAdvance(
  intervalMinutes = 10,
  trx?: Executor | null
): Promise<RaceRow[]> {
  return await queryBuilder(trx)
    .selectFrom("race")
    .selectAll()
    .where("status", "=", "running")
    .where("updated_at", "<=", sql<Date>`NOW() - INTERVAL ${intervalMinutes} MINUTE`)
    .execute();
}

/**
 * Finished races that still hold a bet nobody settled: the settlement after the final round
 * failed (a deadlock, a crash). Bounded to recent races so an old oddity is never paid out
 * by surprise.
 */
export async function getFinishedUnsettled(
  withinHours = 24,
  trx?: Executor | null
): Promise<RaceRow[]> {
  return await queryBuilder(trx)
    .selectFrom("race")
    .selectAll()
    .where("status", "=", "finished")
    .where("winner_runner_id", "is not", null)
    .where("finished_at", ">=", sql<Date>`NOW() - INTERVAL ${withinHours} HOUR`)
    .where(eb =>
      eb.exists(
        eb
          .selectFrom("race_bet")
          .select(sql<number>`1`.as("unsettled"))
          .whereRef("race_bet.race_id", "=", "race.id")
          .where("race_bet.payout", "is", null)
      )
    )
    .execute();
}

/** Get races where betting period has ended but status is still betting */
export async function getReadyToStart(trx?: Executor | null): Promise<RaceRow[]> {
  return await queryBuilder(trx)
    .selectFrom("race")
    .selectAll()
    .where("status", "=", "betting")
    .where("betting_end_at", "<=", sql<Date>`NOW()`)
    .execute();
}

export type FinishedRace = Pick<RaceRow, "id" | "round" | "finished_at"> & {
  winner_name: string;
  winner_avatar: string | null;
};

/** Get recent finished races with winner info */
export async function getRecentFinished(limit = 5, trx?: Executor | null): Promise<FinishedRace[]> {
  return await queryBuilder(trx)
    .selectFrom("race")
    .innerJoin("race_runner", "race.winner_runner_id", "race_runner.id")
    .innerJoin("race_character", "race_runner.character_id", "race_character.id")
    .select([
      "race.id",
      "race.round",
      "race.finished_at",
      "race_character.name as winner_name",
      "race_character.avatar_url as winner_avatar",
    ])
    .where("race.status", "=", "finished")
    .where("race.winner_runner_id", "is not", null)
    .orderBy("race.finished_at", "desc")
    .limit(limit)
    .execute();
}

/** @returns the new race's id */
export async function create(race: NewRace, trx?: Executor | null): Promise<number> {
  const result = await queryBuilder(trx).insertInto("race").values(race).executeTakeFirstOrThrow();
  return Number(result.insertId);
}

/** betting → running */
export async function start(id: number, trx?: Executor | null): Promise<void> {
  await queryBuilder(trx)
    .updateTable("race")
    .set({ status: "running", started_at: new Date() })
    .where("id", "=", id)
    .execute();
}

/** `updated_at` is what getNeedAdvance measures the time between two rounds from. */
export async function setRound(id: number, round: number, trx?: Executor | null): Promise<void> {
  await queryBuilder(trx)
    .updateTable("race")
    .set({ round, updated_at: new Date() })
    .where("id", "=", id)
    .execute();
}

/** running → finished */
export async function finish(
  id: number,
  winnerRunnerId: number,
  trx?: Executor | null
): Promise<void> {
  await queryBuilder(trx)
    .updateTable("race")
    .set({ status: "finished", winner_runner_id: winnerRunnerId, finished_at: new Date() })
    .where("id", "=", id)
    .execute();
}
