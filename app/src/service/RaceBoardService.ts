// What a player sees of the races: the current one, past ones and their own bets. Read only; the
// race itself and the money are RaceService's.
import { uniqBy } from "lodash";
import * as Race from "../model/application/Race";
import type { FinishedRace, RaceRow } from "../model/application/Race";
import * as RaceBet from "../model/application/RaceBet";
import type { RaceBetRow, UserBet } from "../model/application/RaceBet";
import * as RaceRunner from "../model/application/RaceRunner";
import type { RunnerWithCharacter } from "../model/application/RaceRunner";
import type { Id } from "../model/queryBuilder";
import { raceConfig } from "./raceConfig";
import * as RaceService from "./RaceService";
import type { PoolSummary, RaceDetails, Settlement } from "./RaceService";

const { trackLength } = raceConfig;
const { minAmount, maxAmount, feeRate } = raceConfig.bet;
const betRules = { minAmount, maxAmount, feeRate };

interface NoRace {
  race: null;
}
type RaceView = { race: RaceRow } & RaceDetails;
type SettledRaceView = RaceView & { trackLength: number } & Partial<Settlement>;
type CurrentRaceView = SettledRaceView & { betRules: typeof betRules };

/** The active race, or the last finished one while there is none. */
export async function getCurrent(): Promise<CurrentRaceView | NoRace> {
  const race = (await Race.getActive()) ?? (await Race.getLastFinished());
  if (!race) return { race: null };

  const [details, settled] = await Promise.all([
    RaceService.getRaceDetails(race.id),
    RaceService.getSettlement(race),
  ]);
  return { race, trackLength, betRules, ...details, ...settled };
}

export async function getRace(raceId: Id): Promise<SettledRaceView | null> {
  const race = await Race.find(raceId);
  if (!race) return null;

  const [details, settled] = await Promise.all([
    RaceService.getRaceDetails(raceId),
    RaceService.getSettlement(race),
  ]);
  return { race, trackLength, ...details, ...settled };
}

export async function getLastFinished(): Promise<RaceView | NoRace> {
  const race = await Race.getLastFinished();
  if (!race) return { race: null };
  return { race, ...(await RaceService.getRaceDetails(race.id)) };
}

/** The latest finished races and who won them. */
export async function getHistory(limit: number): Promise<FinishedRace[]> {
  return await Race.getRecentFinished(limit);
}

export interface Board {
  /** the active race; without one, the last finished race */
  races: ({ raceData: RaceRow } & RaceDetails)[];
  recentFinished: FinishedRace[];
}

/** What the group's race card shows. */
export async function getBoard(): Promise<Board> {
  const [active, recentFinished] = await Promise.all([Race.getActive(), Race.getRecentFinished(5)]);
  if (active) {
    const details = await RaceService.getRaceDetails(active.id);
    return { races: [{ raceData: active, ...details }], recentFinished };
  }

  const [latest] = recentFinished;
  if (!latest) return { races: [], recentFinished };
  const [raceData, details] = await Promise.all([
    Race.find(latest.id),
    RaceService.getRaceDetails(latest.id),
  ]);
  return { races: raceData ? [{ raceData, ...details }] : [], recentFinished };
}

/** The race that takes bets now, with its runners; null when none does. */
export async function getOpenRace(): Promise<{
  id: number;
  runners: RunnerWithCharacter[];
} | null> {
  const active = await Race.getActive();
  if (active?.status !== "betting") return null;
  return { id: active.id, runners: await RaceRunner.getByRace(active.id) };
}

/** The player's bets on the active race. */
export async function getCurrentBets(userId: string): Promise<RaceBetRow[]> {
  const active = await Race.getActive();
  return active ? await RaceBet.getUserBets(active.id, userId) : [];
}

/** The player's latest bets across races. */
export async function getLatestBets(userId: string, limit: number): Promise<UserBet[]> {
  return await RaceBet.listLatestByUser(userId, limit);
}

export interface BetHistory {
  bets: UserBet[];
  /** by race id; finished races only */
  settlements: Record<string, PoolSummary>;
}

/** The player's latest bets, and how the pool of each finished race was split. */
export async function getBetHistory(userId: string, limit: number): Promise<BetHistory> {
  const bets = await RaceBet.listLatestByUser(userId, limit);
  const finished = uniqBy(
    bets.filter(bet => bet.race_status === "finished"),
    "race_id"
  );
  if (finished.length === 0) return { bets, settlements: {} };

  // Single grouped query: total pool + winner pool per race
  const pools = await RaceBet.getPoolsOfRaces(finished.map(bet => bet.race_id));
  const settlements: Record<string, PoolSummary> = {};
  for (const { race_id: raceId, winner_runner_id: winnerId } of finished) {
    const racePools = pools.filter(pool => pool.race_id === raceId);
    const totalPool = racePools.reduce((sum, pool) => sum + Number(pool.total), 0);
    const winnerPool = Number(racePools.find(pool => pool.runner_id === winnerId)?.total ?? 0);
    settlements[String(raceId)] = RaceService.summarizePool(totalPool, winnerPool);
  }
  return { bets, settlements };
}
