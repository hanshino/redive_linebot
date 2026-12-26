import { clamp, random } from "lodash";
import * as Race from "../../model/race/Race";
import type { RaceRow } from "../../model/race/Race";
import * as RaceBet from "../../model/race/RaceBet";
import * as RaceCharacter from "../../model/race/RaceCharacter";
import * as RaceEvent from "../../model/race/RaceEvent";
import type { RaceEventRow } from "../../model/race/RaceEvent";
import * as RaceRunner from "../../model/race/RaceRunner";
import type { RunnerProgress, RunnerWithCharacter } from "../../model/race/RaceRunner";
import { transaction, type Id } from "../../model/queryBuilder";
import * as AchievementEngineService from "../achievement/AchievementEngineService";
import type { EvaluationResult } from "../achievement/AchievementEngineService";
import { raceConfig } from "./raceConfig";
import * as StoneLedgerService from "../stone/StoneLedgerService";

type EventType = "trip" | "swap" | "boost" | "global_slow" | "trip_wire";

export interface TriggeredEvent {
  type: EventType;
  /** runner ids: who it happened to, then the other one */
  targets: number[];
  description: string;
}

interface RunnerUpdate extends RunnerProgress {
  id: number;
  lane: number;
}

export type RoundResult =
  | { finished: true; winnerId: number; round: number; events: TriggeredEvent[] }
  | { finished: false; round: number; events: TriggeredEvent[] };

export type PlaceBetResult =
  | { success: true; isAllIn: 0 | 1; unlocked: EvaluationResult["unlocked"] }
  | { success: false; error: string };

export type SettleResult =
  | { refunded: true; total: number }
  | { refunded: false; prizePool: number; fee: number; winners: number };

export interface RunnerOdds {
  runnerId: number;
  pool: string | null;
  odds: string;
}

export interface RaceDetails {
  runners: RunnerWithCharacter[];
  events: RaceEventRow[];
  odds: RunnerOdds[];
}

export interface PoolSummary {
  totalPool: number;
  prizePool: number;
  winnerPool: number;
  feeRate: number;
  multiplier: string | null;
}

export interface Settlement {
  settlement: PoolSummary;
  betStats: { totalBets: number; totalBettors: number; winnerBets: number };
}

/**
 * Create a new race: pick random characters, set betting period
 * @returns raceId or null if race already active
 */
export async function createRace(): Promise<number | null> {
  const active = await Race.getActive();
  if (active) return null;

  const characters = await RaceCharacter.getRandomCharacters(raceConfig.runnerCount);
  if (characters.length < raceConfig.runnerCount) return null;

  const bettingEnd = new Date(Date.now() + raceConfig.bettingDurationMinutes * 60 * 1000);

  return await transaction(async trx => {
    const raceId = await Race.create(
      { status: "betting", round: 0, terrain: null, betting_end_at: bettingEnd },
      trx
    );

    await RaceRunner.createMany(
      characters.map((character, i) => ({
        race_id: raceId,
        character_id: character.id,
        lane: i + 1,
        position: 0,
        stamina: raceConfig.stamina.initial,
        status: "normal",
      })),
      trx
    );

    return raceId;
  });
}

/**
 * Transition race from betting → running
 */
export async function startRace(raceId: number): Promise<void> {
  await Race.start(raceId);
}

/**
 * Place a bet for a user: validates the race and amount, pays through the 帳本, records the bet
 * and evaluates achievements. Returns data only; callers render it.
 */
export async function placeBet(
  userId: string,
  raceId: Id,
  runnerId: Id,
  amount: number
): Promise<PlaceBetResult> {
  const activeRace = await Race.find(raceId);
  if (activeRace?.status !== "betting") {
    return { success: false, error: "目前沒有開放下注的比賽" };
  }

  // Check if betting period has expired (cron may not have transitioned yet)
  if (activeRace.betting_end_at && activeRace.betting_end_at <= new Date()) {
    return { success: false, error: "下注時間已截止，比賽即將開始" };
  }

  const { minAmount, maxAmount } = raceConfig.bet;
  if (!Number.isSafeInteger(amount) || amount < minAmount || amount > maxAmount) {
    return {
      success: false,
      error: `下注金額需在 ${String(minAmount)} ~ ${String(maxAmount)} 之間`,
    };
  }

  // Verify runner exists in this race
  const runner = await RaceRunner.findInRace(runnerId, raceId);
  if (!runner) {
    return { success: false, error: "找不到指定的參賽角色" };
  }

  // The 帳本 locks and checks the 餘額; the bet row commits or rolls back with the deduction.
  let isAllIn: 0 | 1;
  try {
    isAllIn = await transaction(async trx => {
      const { balanceBefore } = await StoneLedgerService.deduct({
        userId,
        amount,
        kind: "race_bet",
        trx,
      });
      await RaceBet.create({ race_id: raceId, user_id: userId, runner_id: runnerId, amount }, trx);
      return balanceBefore === amount ? 1 : 0;
    });
  } catch (e) {
    if (e instanceof StoneLedgerService.InsufficientStoneError) {
      return { success: false, error: `女神石不足，目前餘額: ${String(e.balance)}` };
    }
    throw e;
  }

  // Evaluated here, after commit, so every entry point (chat command, HTTP) unlocks the same way.
  const { unlocked } = await AchievementEngineService.evaluate(userId, "race_bet_placed", {
    isAllIn,
  }).catch((): EvaluationResult => ({ unlocked: [] }));

  return { success: true, isAllIn, unlocked };
}

/**
 * Advance one round: move all runners, trigger events, check finish
 */
export async function advanceRound(raceId: number): Promise<RoundResult | null> {
  const currentRace = await Race.find(raceId);
  if (currentRace?.status !== "running") return null;

  const runners = await RaceRunner.getByRace(raceId);
  const newRound = currentRace.round + 1;
  const globalEvent =
    Math.random() < raceConfig.event.triggerChance ? pickRandomEvent(runners) : null;
  const events = globalEvent ? [globalEvent] : [];

  const updates = runners.map((runner): RunnerUpdate => {
    let move = calcMovement(runner.stamina);

    if (globalEvent?.type === "global_slow") {
      move = Math.min(move, 1);
    }

    if (runner.status === "stunned") {
      move = 0;
    }

    if (runner.status === "slowed") {
      move = Math.max(0, move - 1);
    }

    const { minCost, maxCost, recovery } = raceConfig.stamina;
    return {
      id: runner.id,
      lane: runner.lane,
      position: Math.min(runner.position + move, raceConfig.trackLength),
      stamina: clamp(runner.stamina - random(minCost, maxCost) + recovery, 0, 100),
      status: "normal",
    };
  });

  if (globalEvent) applyEventEffect(globalEvent, updates);

  // Write to DB in transaction
  return await transaction(async (trx): Promise<RoundResult> => {
    await Promise.all(updates.map(update => RaceRunner.updateProgress(update.id, update, trx)));

    for (const event of events) {
      await RaceEvent.create(
        {
          race_id: raceId,
          round: newRound,
          event_type: event.type,
          target_runners: event.targets,
          description: event.description,
        },
        trx
      );
    }

    await Race.setRound(raceId, newRound, trx);

    // Check for winner — tiebreak: stamina (desc) → lane (asc)
    const [winner] = updates
      .filter(u => u.position >= raceConfig.trackLength)
      .sort((a, b) => b.stamina - a.stamina || a.lane - b.lane);
    if (winner) {
      await Race.finish(raceId, winner.id, trx);
      return { finished: true, winnerId: winner.id, round: newRound, events };
    }

    return { finished: false, round: newRound, events };
  });
}

/**
 * Settle bets after race finishes (parimutuel)
 * @returns undefined when there is nothing to settle
 */
export async function settleBets(raceId: number): Promise<SettleResult | undefined> {
  const currentRace = await Race.find(raceId);
  if (currentRace?.status !== "finished" || currentRace.winner_runner_id === null) return undefined;
  const winnerId = currentRace.winner_runner_id;

  // Idempotency: skip if any bet already has payout set
  const alreadySettled = await RaceBet.findSettled(raceId);
  if (alreadySettled) return undefined;

  const totalPool = await RaceBet.getTotalPool(raceId);
  if (totalPool === 0) return undefined;

  const winnerBets = await RaceBet.getBetsByRunner(raceId, winnerId);

  // No one bet on winner → refund all
  if (winnerBets.length === 0) {
    const allBets = await RaceBet.listByRace(raceId);
    await transaction(async trx => {
      for (const bet of StoneLedgerService.inLockOrder(allBets)) {
        await RaceBet.setPayout(bet.id, bet.amount, trx);
        await StoneLedgerService.grant({
          userId: bet.user_id,
          amount: bet.amount,
          kind: "race_refund",
          trx,
        });
      }
    });
    return { refunded: true, total: totalPool };
  }

  // Parimutuel settlement
  const fee = Math.floor(totalPool * raceConfig.bet.feeRate);
  const prizePool = totalPool - fee;
  const winnerTotal = winnerBets.reduce((sum, bet) => sum + bet.amount, 0);
  const payoutOf = (amount: number): number => Math.floor(prizePool * (amount / winnerTotal));

  await transaction(async trx => {
    for (const bet of StoneLedgerService.inLockOrder(winnerBets)) {
      const payout = payoutOf(bet.amount);
      await RaceBet.setPayout(bet.id, payout, trx);
      // A tiny stake against a large pool can floor to 0: the bet is settled, nothing is granted.
      if (payout > 0) {
        await StoneLedgerService.grant({
          userId: bet.user_id,
          amount: payout,
          kind: "race_payout",
          trx,
        });
      }
    }

    // Mark losing bets as payout 0
    await RaceBet.settleLosers(raceId, winnerId, trx);
  });

  await Promise.all(
    winnerBets.map(async bet => {
      const odds = bet.amount > 0 ? payoutOf(bet.amount) / bet.amount : 0;
      await AchievementEngineService.evaluate(bet.user_id, "race_bet_won", { odds }).catch(
        () => undefined
      );
    })
  );

  return { refunded: false, prizePool, fee, winners: winnerBets.length };
}

/**
 * Get current odds for display
 */
export async function getOdds(raceId: Id): Promise<RunnerOdds[]> {
  const poolByRunner = await RaceBet.getPoolByRunner(raceId);
  const totalPool = poolByRunner.reduce((sum, r) => sum + Number(r.total), 0);

  return poolByRunner.map(r => ({
    runnerId: r.runner_id,
    pool: r.total,
    odds: Number(r.total) > 0 ? (totalPool / Number(r.total)).toFixed(2) : "∞",
  }));
}

/**
 * Load full race details (runners, events, odds) in parallel
 */
export async function getRaceDetails(raceId: Id): Promise<RaceDetails> {
  const [runners, events, odds] = await Promise.all([
    RaceRunner.getByRace(raceId),
    RaceEvent.getByRace(raceId),
    getOdds(raceId),
  ]);
  return { runners, events, odds };
}

/** What the winners of a race split, after the fee. */
export function summarizePool(totalPool: number, winnerPool: number): PoolSummary {
  const { feeRate } = raceConfig.bet;
  const prizePool = Math.floor(totalPool * (1 - feeRate));
  return {
    totalPool,
    prizePool,
    winnerPool,
    feeRate,
    multiplier: winnerPool > 0 ? (prizePool / winnerPool).toFixed(2) : null,
  };
}

/**
 * Pool summary of a finished race: what the winners split and how many people bet.
 * @returns empty object until finished
 */
export async function getSettlement(
  raceData: Pick<RaceRow, "id" | "status" | "winner_runner_id"> | null | undefined
): Promise<Settlement | Record<string, never>> {
  if (raceData?.status !== "finished" || raceData.winner_runner_id === null) return {};
  const { id: raceId, winner_runner_id: winnerId } = raceData;

  const [totalPool, winnerPool, betStats] = await Promise.all([
    RaceBet.getTotalPool(raceId),
    RaceBet.getRunnerPool(raceId, winnerId),
    RaceBet.getBetStats(raceId, winnerId),
  ]);

  return {
    settlement: summarizePool(totalPool, Number(winnerPool)),
    betStats: {
      totalBets: Number(betStats.totalBets),
      totalBettors: Number(betStats.totalBettors),
      winnerBets: Number(betStats.winnerBets),
    },
  };
}

// --- Helpers ---

function calcMovement(stamina: number): number {
  const { baseMin, baseMax, guaranteedMin } = raceConfig.movement;
  const move = Math.round(random(baseMin, baseMax) * (stamina / 100));
  // Guaranteed minimum: even at 0 stamina, runner can still crawl forward
  if (guaranteedMin > 0 && move < guaranteedMin) {
    return random(0, 1) === 1 ? guaranteedMin : 0;
  }
  return move;
}

interface EventRule {
  type: EventType;
  weight: number;
  template: string;
}

const TRIP: EventRule = { type: "trip", weight: 3, template: "{A} 被石頭絆倒了！" };
const EVENT_TYPES: readonly EventRule[] = [
  TRIP,
  { type: "swap", weight: 2, template: "{A} 和 {B} 突然互換了位置！" },
  { type: "boost", weight: 3, template: "{A} 撿到加速道具！" },
  { type: "global_slow", weight: 1, template: "突然下起大雨！所有角色減速！" },
  { type: "trip_wire", weight: 2, template: "{A} 對 {B} 使用了絆腳索！" },
];

function pickRandomEvent(runners: readonly RunnerWithCharacter[]): TriggeredEvent {
  const totalWeight = EVENT_TYPES.reduce((s, e) => s + e.weight, 0);
  let roll = Math.random() * totalWeight;
  let selected = TRIP;
  for (const evt of EVENT_TYPES) {
    roll -= evt.weight;
    if (roll <= 0) {
      selected = evt;
      break;
    }
  }

  const a = runners[random(0, runners.length - 1)];
  if (!a) throw new Error("The race has no runners");
  const others = runners.filter(r => r.id !== a.id);
  const b = others.length > 0 ? others[random(0, others.length - 1)] : undefined;

  return {
    type: selected.type,
    targets: b ? [a.id, b.id] : [a.id],
    description: selected.template
      .replace("{A}", a.character_name)
      .replace("{B}", b ? b.character_name : ""),
  };
}

function applyEventEffect(event: TriggeredEvent, updates: readonly RunnerUpdate[]): void {
  const target = updates.find(u => u.id === event.targets[0]);
  const other = updates.find(u => u.id === event.targets[1]);

  switch (event.type) {
    case "trip":
      if (target) target.position = Math.max(0, target.position - 1);
      break;
    case "swap":
      if (target && other) {
        [target.position, other.position] = [other.position, target.position];
      }
      break;
    case "boost":
      if (target) target.position = Math.min(target.position + 2, raceConfig.trackLength);
      break;
    case "trip_wire":
      if (other) other.status = "stunned";
      break;
    case "global_slow":
      // Already applied to every runner's move.
      break;
  }
}
