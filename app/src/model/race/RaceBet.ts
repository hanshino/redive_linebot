import { sql, type Selectable } from "kysely";
import { bound, queryBuilder, type Executor, type Id } from "../queryBuilder";
import type { Race, RaceBet as RaceBetTable } from "../schema.generated";

export type RaceBetRow = Selectable<RaceBetTable>;

export interface NewRaceBet {
  race_id: Id;
  user_id: string;
  runner_id: Id;
  amount: number;
}

/** A SUM: a decimal string, null when there was nothing to add. */
type Total = string | null;

/** Get total pool amount for a race */
export async function getTotalPool(raceId: number, trx?: Executor | null): Promise<number> {
  const result = await queryBuilder(trx)
    .selectFrom("race_bet")
    .select(eb => eb.fn.sum<Total>("amount").as("total"))
    .where("race_id", "=", raceId)
    .executeTakeFirstOrThrow();
  return Number(result.total) || 0;
}

export interface RunnerPool {
  runner_id: number;
  total: Total;
}

/** Get pool amount per runner */
export async function getPoolByRunner(raceId: Id, trx?: Executor | null): Promise<RunnerPool[]> {
  return await queryBuilder(trx)
    .selectFrom("race_bet")
    .select(["runner_id", eb => eb.fn.sum<Total>("amount").as("total")])
    .where("race_id", "=", bound<number>(raceId))
    .groupBy("runner_id")
    .execute();
}

/** What was bet on one runner. */
export async function getRunnerPool(
  raceId: number,
  runnerId: number,
  trx?: Executor | null
): Promise<Total> {
  const result = await queryBuilder(trx)
    .selectFrom("race_bet")
    .select(eb => eb.fn.sum<Total>("amount").as("total"))
    .where("race_id", "=", raceId)
    .where("runner_id", "=", runnerId)
    .executeTakeFirstOrThrow();
  return result.total;
}

export interface RaceRunnerPool extends RunnerPool {
  race_id: number;
}

/** The pool of every runner that was bet on, over several races. */
export async function getPoolsOfRaces(
  raceIds: readonly number[],
  trx?: Executor | null
): Promise<RaceRunnerPool[]> {
  return await queryBuilder(trx)
    .selectFrom("race_bet")
    .select(["race_id", "runner_id", eb => eb.fn.sum<Total>("amount").as("total")])
    .where("race_id", "in", raceIds)
    .groupBy(["race_id", "runner_id"])
    .execute();
}

export interface BetStats {
  totalBets: number | string;
  totalBettors: number | string;
  winnerBets: Total;
}

/** How many bets a race drew, from how many players, and how many were on `winnerId`. */
export async function getBetStats(
  raceId: number,
  winnerId: number,
  trx?: Executor | null
): Promise<BetStats> {
  return await queryBuilder(trx)
    .selectFrom("race_bet")
    .select(eb => [
      eb.fn.countAll<number | string>().as("totalBets"),
      eb.fn.count<number | string>("user_id").distinct().as("totalBettors"),
      sql<Total>`SUM(CASE WHEN runner_id = ${winnerId} THEN 1 ELSE 0 END)`.as("winnerBets"),
    ])
    .where("race_id", "=", raceId)
    .executeTakeFirstOrThrow();
}

/** Every bet of a race. */
export async function listByRace(raceId: number, trx?: Executor | null): Promise<RaceBetRow[]> {
  return await queryBuilder(trx)
    .selectFrom("race_bet")
    .selectAll()
    .where("race_id", "=", raceId)
    .execute();
}

/** Get all bets for a specific runner */
export async function getBetsByRunner(
  raceId: number,
  runnerId: number,
  trx?: Executor | null
): Promise<RaceBetRow[]> {
  return await queryBuilder(trx)
    .selectFrom("race_bet")
    .selectAll()
    .where("race_id", "=", raceId)
    .where("runner_id", "=", runnerId)
    .execute();
}

/** Get a user's bets for a race */
export async function getUserBets(
  raceId: number,
  userId: string,
  trx?: Executor | null
): Promise<RaceBetRow[]> {
  return await queryBuilder(trx)
    .selectFrom("race_bet")
    .selectAll()
    .where("race_id", "=", raceId)
    .where("user_id", "=", userId)
    .execute();
}

/** A settled bet of the race, if there is one: a race is settled whole or not at all. */
export async function findSettled(
  raceId: number,
  trx?: Executor | null
): Promise<RaceBetRow | undefined> {
  return await queryBuilder(trx)
    .selectFrom("race_bet")
    .selectAll()
    .where("race_id", "=", raceId)
    .where("payout", "is not", null)
    .limit(1)
    .executeTakeFirst();
}

type RaceRow = Selectable<Race>;

export type UserBet = Pick<
  RaceBetRow,
  "id" | "race_id" | "runner_id" | "amount" | "payout" | "created_at"
> &
  Pick<RaceRow, "winner_runner_id" | "finished_at"> & {
    character_name: string;
    avatar_url: string | null;
    lane: number;
    race_status: RaceRow["status"];
    race_round: number;
  };

/** A player's latest bets across races, with the runner and the race of each. */
export async function listLatestByUser(
  userId: string,
  limit: number,
  trx?: Executor | null
): Promise<UserBet[]> {
  return await queryBuilder(trx)
    .selectFrom("race_bet")
    .innerJoin("race_runner", "race_bet.runner_id", "race_runner.id")
    .innerJoin("race_character", "race_runner.character_id", "race_character.id")
    .innerJoin("race", "race_bet.race_id", "race.id")
    .select([
      "race_bet.id",
      "race_bet.race_id",
      "race_bet.runner_id",
      "race_bet.amount",
      "race_bet.payout",
      "race_bet.created_at",
      "race_character.name as character_name",
      "race_character.avatar_url",
      "race_runner.lane",
      "race.status as race_status",
      "race.round as race_round",
      "race.winner_runner_id",
      "race.finished_at",
    ])
    .where("race_bet.user_id", "=", userId)
    .orderBy("race_bet.created_at", "desc")
    .limit(limit)
    .execute();
}

export async function create(bet: NewRaceBet, trx?: Executor | null): Promise<void> {
  await queryBuilder(trx)
    .insertInto("race_bet")
    .values({
      race_id: bound<number>(bet.race_id),
      user_id: bet.user_id,
      runner_id: bound<number>(bet.runner_id),
      amount: bet.amount,
    })
    .execute();
}

export async function setPayout(id: number, payout: number, trx?: Executor | null): Promise<void> {
  await queryBuilder(trx).updateTable("race_bet").set({ payout }).where("id", "=", id).execute();
}

/** Settles every bet that was not on `winnerId` with a payout of 0. */
export async function settleLosers(
  raceId: number,
  winnerId: number,
  trx?: Executor | null
): Promise<void> {
  await queryBuilder(trx)
    .updateTable("race_bet")
    .set({ payout: 0 })
    .where("race_id", "=", raceId)
    .where("runner_id", "!=", winnerId)
    .execute();
}
