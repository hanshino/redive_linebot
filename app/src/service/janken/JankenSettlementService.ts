/**
 * 猜拳結算 core（KTD3）與它用到的規則：勝負、賭金分配、Elo、連勝與懸賞。
 *
 * 所有 Janken 寫入路徑共用同一把鎖序，逐列 await、不用 Promise.all 取鎖：
 *   ① user 兩列依 user_id ASC → ② participant（auto）→ ③ subscribe_user／user_auto_preference（auto，
 *   由 auto.authorize 在 hook 內依序鎖）→ ④ janken_pair_stats canonical orderedPair →
 *   ⑤ janken_rating 兩列 ASC → ⑥ 女神石餘額依 user_id ASC（鎖讀／扣款／payout／bounty
 *   全部在 ⑤ 之後才碰餘額）。
 * core 不開交易、不碰 Redis／LINE／bot context；呼叫端負責 transaction 與 commit 後的副作用。
 */
import config from "config";
import * as JankenAutoMatchOutbox from "../../model/janken/JankenAutoMatchOutbox";
import * as JankenAutoMatchParticipant from "../../model/janken/JankenAutoMatchParticipant";
import type { JankenAutoMatchParticipantRow } from "../../model/janken/JankenAutoMatchParticipant";
import * as JankenPairStats from "../../model/janken/JankenPairStats";
import type { JankenPairStatsRow } from "../../model/janken/JankenPairStats";
import * as JankenRating from "../../model/janken/JankenRating";
import type { JankenRatingRow } from "../../model/janken/JankenRating";
import * as JankenRecord from "../../model/janken/JankenRecord";
import type { JankenRecordChanges, JankenSource } from "../../model/janken/JankenRecord";
import * as JankenResult from "../../model/janken/JankenResult";
import * as UserModel from "../../model/user/User";
import { transaction, type Transaction } from "../../model/queryBuilder";
import { errorInfo } from "../../util/errorInfo";
import * as StoneLedgerService from "../stone/StoneLedgerService";

const FEE_RATE = config.get<number>("minigame.janken.bet.feeRate");
const BOUNTY_MIN_BET = config.get<number>("minigame.janken.streak.bountyMinBet");
const BOUNTY_CLAIM_MULTIPLIER = config.get<number>("minigame.janken.streak.bountyClaimMultiplier");
const PAIR_DAMP_THRESHOLD = config.get<number>("minigame.janken.pairDampening.matchesThreshold");
const PAIR_DAMP_BIAS_MULTIPLIER = config.get<number>(
  "minigame.janken.pairDampening.biasMultiplier"
);

export type Choice = "rock" | "paper" | "scissors";
export type Outcome = "win" | "lose" | "draw";

const RESULT_MAP: Readonly<Record<Choice, Readonly<Record<Choice, Outcome>>>> = {
  rock: { rock: "draw", paper: "lose", scissors: "win" },
  paper: { rock: "win", paper: "draw", scissors: "lose" },
  scissors: { rock: "lose", paper: "win", scissors: "draw" },
};

function toChoice(value: string): Choice {
  if (value === "rock" || value === "paper" || value === "scissors") return value;
  throw new TypeError(`[Janken] unknown choice: ${value}`);
}

/** @returns 雙方各自的結果 [p1, p2]；不認得的出拳會 throw */
export function determineWinner(p1Choice: string, p2Choice: string): [Outcome, Outcome] {
  const p1 = toChoice(p1Choice);
  const p2 = toChoice(p2Choice);
  return [RESULT_MAP[p1][p2], RESULT_MAP[p2][p1]];
}

export interface BetRefund {
  refundEach: number;
  fee: number;
}
export interface BetPayout {
  winnerGets: number;
  fee: number;
}

export function calculateBetSettlement(betAmount: number, outcome: "draw"): BetRefund;
export function calculateBetSettlement(betAmount: number, outcome: "win" | "lose"): BetPayout;
export function calculateBetSettlement(betAmount: number, outcome: Outcome): BetRefund | BetPayout {
  if (outcome === "draw") {
    return { refundEach: betAmount, fee: 0 };
  }
  const totalPot = betAmount * 2;
  const fee = Math.floor(totalPot * FEE_RATE);
  const winnerGets = totalPot - fee;
  return { winnerGets, fee };
}

export function calculateBountyIncrement(fee: number): number {
  return fee;
}

export function calculateExpectedWinRate(myElo: number, opponentElo: number): number {
  return 1 / (1 + Math.pow(10, (opponentElo - myElo) / 400));
}

export function getStreakMultiplier(streak: number): number {
  const tiers = config.get<{ minStreak: number; multiplier: number }[]>(
    "minigame.janken.elo.streakBonus"
  );
  return tiers.find(tier => streak >= tier.minStreak)?.multiplier ?? 1;
}

/**
 * Same-pair Elo dampening factor in [0, 1].
 * Pure function of prior pair history (not including the current match).
 * Returns 1 when the pair is below the threshold or play is balanced;
 * shrinks toward 0 as the same pair plays more matches with one side dominating.
 *
 * Stats fields are pre-current-match.
 */
export function calculatePairDampening({
  matches = 0,
  a_wins = 0,
  b_wins = 0,
}: Partial<Pick<JankenPairStatsRow, "matches" | "a_wins" | "b_wins">> = {}): number {
  if (matches < PAIR_DAMP_THRESHOLD) return 1;
  const decided = a_wins + b_wins;
  if (decided === 0) return 1;
  const winRate = Math.max(a_wins, b_wins) / decided;
  const winRateBias = Math.max(0, winRate * 2 - 1); // 0.5 → 0, 1.0 → 1.0
  return 1 / (1 + matches * PAIR_DAMP_BIAS_MULTIPLIER * winRateBias);
}

export function calculateEloChange(
  myElo: number,
  opponentElo: number,
  result: Outcome,
  betAmount: number,
  { streak = 0, pairDampening = 1 }: { streak?: number; pairDampening?: number } = {}
): number {
  if (result === "draw") return 0;
  let K: number;
  if (betAmount > 0) {
    K = JankenRating.getKFactor(betAmount);
  } else {
    const nonBetK = nonBetKFactor();
    if (nonBetK <= 0) return 0;
    K = nonBetK;
  }
  const expected = calculateExpectedWinRate(myElo, opponentElo);
  const actual = result === "win" ? 1 : 0;
  const raw = K * (actual - expected);
  if (raw >= 0) {
    const multiplier = result === "win" ? getStreakMultiplier(streak) : 1;
    return Math.floor(raw * multiplier * pairDampening);
  }
  const lossFactor = config.get<number>("minigame.janken.elo.lossFactor");
  return Math.ceil(raw * lossFactor * pairDampening);
}

/** 非下注場的 K；沒有設定就是 0（非下注場不動 Elo）。 */
function nonBetKFactor(): number {
  return config.get<number | undefined>("minigame.janken.elo.nonBetK") ?? 0;
}

const RETRYABLE_LOCK_CODES: ReadonlySet<unknown> = new Set([
  "ER_LOCK_DEADLOCK",
  "ER_LOCK_WAIT_TIMEOUT",
]);

export function isRetryableLockError(error: unknown): boolean {
  return RETRYABLE_LOCK_CODES.has(errorInfo(error).code);
}

export class SettlementError extends Error {
  public readonly code: string;

  public constructor(code: string, message?: string) {
    super(message === undefined || message === "" ? code : message);
    this.code = code;
  }
}

// LINE userIds are fixed-length (`U` + 32 hex chars), so byte-order ordering is canonical.
function orderedPair(uA: string, uB: string): [string, string] {
  return uA < uB ? [uA, uB] : [uB, uA];
}

/** ①：依 user_id ASC 逐列鎖 user。 */
async function lockUserRows(trx: Transaction, userIds: [string, string]): Promise<void> {
  for (const userId of orderedPair(...userIds)) {
    await UserModel.lockByPlatformId(userId, trx);
  }
}

/** 段位下注上限；0 是合法值，不能當成沒有設定而退回 beginner（計畫 Q1）。 */
function rankMaxBet(rankTier: string): number {
  const maxByRank = config.get<Record<string, number>>("minigame.janken.bet.maxAmountByRank");
  return maxByRank[rankTier] ?? maxByRank["beginner"] ?? 0;
}

type Rating = Pick<
  JankenRatingRow,
  "elo" | "rank_tier" | "streak" | "max_streak" | "bounty" | "last_won_opponent_id"
>;
type Ratings = ReadonlyMap<string, Rating>;

function defaultRating(): Rating {
  return {
    elo: config.get<number>("minigame.janken.elo.initial"),
    rank_tier: "beginner",
    streak: 0,
    max_streak: 0,
    bounty: 0,
    last_won_opponent_id: null,
  };
}

/** 鎖讀到的 rating；沒有列（或沒有鎖讀）的玩家是初始值。 */
function ratingOf(ratings: Ratings, userId: string): Rating {
  return ratings.get(userId) ?? defaultRating();
}

/** ⑤：依 user_id ASC 逐列 FOR UPDATE 讀 rating；不存在的列不在此建立（避免非下注場多出 rating 列）。 */
async function lockRatings(trx: Transaction, userIds: [string, string]): Promise<Ratings> {
  const ratings = new Map<string, Rating>();
  for (const userId of orderedPair(...userIds)) {
    const row = await JankenRating.lockByUserId(userId, trx);
    if (row) ratings.set(userId, row);
  }
  return ratings;
}

async function ensureRatingRows(trx: Transaction, userIds: [string, string]): Promise<void> {
  for (const userId of orderedPair(...userIds)) {
    await JankenRating.findOrCreate(userId, trx);
  }
}

interface EloResult {
  p1EloChange: number;
  p2EloChange: number;
  p1NewElo: number | null;
  p2NewElo: number | null;
  /** 只有 Elo 真的變動的場次才有 */
  p1RankLabel?: string;
  p2RankLabel?: string;
}

/**
 * Elo／勝負場數／pair_stats。ratings／priorPairStats 由呼叫端在 ④⑤ 鎖好後傳入。
 */
async function applyEloInTransaction(
  trx: Transaction,
  {
    p1UserId,
    p2UserId,
    p1Result,
    betAmount,
    ratings,
    priorPairStats,
  }: {
    p1UserId: string;
    p2UserId: string;
    p1Result: Outcome;
    betAmount: number;
    ratings: Ratings;
    priorPairStats: JankenPairStatsRow | undefined;
  }
): Promise<EloResult> {
  const zero = { p1EloChange: 0, p2EloChange: 0, p1NewElo: null, p2NewElo: null };
  const [playerA, playerB] = orderedPair(p1UserId, p2UserId);

  if (p1Result === "draw") {
    if (betAmount > 0) {
      await ensureRatingRows(trx, [p1UserId, p2UserId]);
      await JankenPairStats.recordMatch(playerA, playerB, { draws: 1 }, trx);
      for (const userId of [playerA, playerB]) {
        await JankenRating.recordDraw(userId, trx);
      }
    }
    return zero;
  }

  if (betAmount <= 0 && nonBetKFactor() <= 0) {
    return zero;
  }

  await ensureRatingRows(trx, [p1UserId, p2UserId]);
  const p1Rating = ratingOf(ratings, p1UserId);
  const p2Rating = ratingOf(ratings, p2UserId);
  const pairDampening = calculatePairDampening(priorPairStats);

  const p1EloChange = calculateEloChange(p1Rating.elo, p2Rating.elo, p1Result, betAmount, {
    streak: p1Rating.streak,
    pairDampening,
  });
  const p2Result = p1Result === "win" ? "lose" : "win";
  const p2EloChange = calculateEloChange(p2Rating.elo, p1Rating.elo, p2Result, betAmount, {
    streak: p2Rating.streak,
    pairDampening,
  });

  const p1NewElo = Math.max(0, p1Rating.elo + p1EloChange);
  const p2NewElo = Math.max(0, p2Rating.elo + p2EloChange);

  const winnerIsA = (p1Result === "win" ? p1UserId : p2UserId) === playerA;
  await JankenPairStats.recordMatch(
    playerA,
    playerB,
    { aWins: winnerIsA ? 1 : 0, bWins: winnerIsA ? 0 : 1 },
    trx
  );

  for (const userId of [playerA, playerB]) {
    const isP2 = userId === p2UserId;
    const elo = isP2 ? p2NewElo : p1NewElo;
    await JankenRating.recordDecisive(
      userId,
      { elo, rankTier: JankenRating.getRankTier(elo), result: isP2 ? p2Result : p1Result },
      trx
    );
  }

  return {
    p1EloChange,
    p2EloChange,
    p1NewElo,
    p2NewElo,
    p1RankLabel: JankenRating.getRankLabel(p1NewElo),
    p2RankLabel: JankenRating.getRankLabel(p2NewElo),
  };
}

export interface StreakResult {
  winnerStreak: number;
  /** 平手或非下注場沒有 */
  winnerBounty?: number;
  loserPreviousStreak: number;
  loserBounty: number;
}

/**
 * 連勝／懸賞（原 updateStreaks 的交易內本體）。ratings 為 ⑤ 鎖讀結果；`winnerTier` 是 Elo 更新後的
 * 段位（既有行為：懸賞上限用結算後的 tier），未給時退回鎖讀到的 rank_tier。
 */
async function applyStreaksInTransaction(
  trx: Transaction,
  {
    p1UserId,
    p2UserId,
    p1Result,
    betAmount,
    fee,
    ratings,
    winnerTier,
  }: {
    p1UserId: string;
    p2UserId: string;
    p1Result: Outcome;
    betAmount: number;
    fee: number;
    ratings: Ratings;
    winnerTier?: string | undefined;
  }
): Promise<StreakResult> {
  if (p1Result === "draw" || betAmount <= 0) {
    return { winnerStreak: 0, loserPreviousStreak: 0, loserBounty: 0 };
  }

  const winnerId = p1Result === "win" ? p1UserId : p2UserId;
  const loserId = p1Result === "win" ? p2UserId : p1UserId;
  await ensureRatingRows(trx, [winnerId, loserId]);
  const winnerRating = ratingOf(ratings, winnerId);
  const loserRating = ratingOf(ratings, loserId);

  // Streak only grows when the winner beats a different opponent than their previous streak win.
  // This is the core anti-self-farm gate for streak/bounty: hammering the same alt account
  // keeps the streak stuck.
  const sameOpponentAsLastStreakWin =
    winnerRating.streak > 0 && winnerRating.last_won_opponent_id === loserId;
  const newStreak = sameOpponentAsLastStreakWin ? winnerRating.streak : winnerRating.streak + 1;
  const newMaxStreak = Math.max(newStreak, winnerRating.max_streak);
  // Bounty funded from match fee — no new money created
  const bountyIncrement =
    newStreak >= 2 && betAmount >= BOUNTY_MIN_BET ? calculateBountyIncrement(fee) : 0;
  const maxBounty = JankenRating.getMaxBounty(winnerTier ?? winnerRating.rank_tier);
  const newBounty = Math.min(winnerRating.bounty + bountyIncrement, maxBounty);
  // Bounty claim capped by claimer's bet amount
  const loserBounty = Math.min(loserRating.bounty, betAmount * BOUNTY_CLAIM_MULTIPLIER);

  for (const userId of orderedPair(winnerId, loserId)) {
    await JankenRating.update(
      userId,
      userId === loserId
        ? { streak: 0, bounty: 0, last_won_opponent_id: null }
        : {
            streak: newStreak,
            max_streak: newMaxStreak,
            bounty: newBounty,
            last_won_opponent_id: loserId,
          },
      trx
    );
  }

  if (loserBounty > 0) {
    await StoneLedgerService.grant({
      userId: winnerId,
      amount: loserBounty,
      kind: "janken_bounty_claim",
      trx,
    });
  }

  return {
    winnerStreak: newStreak,
    winnerBounty: newBounty,
    loserPreviousStreak: loserRating.streak,
    loserBounty,
  };
}

/** KTD12 授權交集的結果。`betCandidate` 已是 min(雙方快照/即時 cap)。 */
export type Authorization =
  { proceed: true; betCandidate: number } | { proceed: false; reason?: string };

export interface AutoMatch {
  /** "YYYY-MM-DD"（Asia/Taipei 曆日） */
  runDate: string;
  occurredAt?: Date;
  /**
   * 在 ② 之後被呼叫，負責 ③ 的鎖與 KTD12 授權交集；core 再交集段位上限與鎖讀餘額
   * （餘額不進 min，任一不足即 0）。
   */
  authorize: (context: {
    trx: Transaction;
    participants: JankenAutoMatchParticipantRow[];
  }) => Promise<Authorization>;
}

export interface MatchInput {
  matchId: string;
  groupId?: string | null | undefined;
  p1UserId: string;
  p2UserId: string;
  p1Choice: string;
  p2Choice: string;
  /** 寫入 janken_records.source，預設 manual */
  source?: JankenSource;
}

/**
 * pre_escrowed：手動對戰，賭金已由 escrow 扣過，core 只 payout／refund、絕不二次扣款。
 * inline：自動配對，core 在 ③ 授權交集後於 ⑥ 鎖讀餘額決定金額並雙方 debit。
 */
export type SettleParams = MatchInput &
  (
    | { funding: "pre_escrowed"; betAmount?: number; auto?: null }
    | { funding: "inline"; auto: AutoMatch }
  );

export interface SettledMatch extends EloResult, StreakResult {
  p1Result: Outcome;
  p2Result: Outcome;
  p1Choice: string;
  p2Choice: string;
  /** 實際結算的賭金（inline 為 core 決定的下注額） */
  betAmount: number;
  betFee: number;
}

const FUNDING_MODES: ReadonlySet<string> = new Set(["pre_escrowed", "inline"]);

// The callers still in .js are not type-checked, so what decides who pays is checked here.
function assertFunding(funding: string, auto: { authorize?: unknown } | null | undefined): void {
  if (!FUNDING_MODES.has(funding)) {
    throw new Error(`[Janken] unknown funding mode: ${funding}`);
  }
  if (funding === "inline" && typeof auto?.authorize !== "function") {
    throw new Error("[Janken] inline funding requires auto.authorize");
  }
}

function positiveStake(amount: number | undefined): number {
  return amount !== undefined && Number.isSafeInteger(amount) && amount > 0 ? amount : 0;
}

/** ②③：鎖 participant 兩列後做授權交集。@returns 雙方都同意的下注額上限，0 為不下注 */
async function authorizeAutoMatch(
  trx: Transaction,
  matchId: string,
  auto: AutoMatch
): Promise<number> {
  const participants = await JankenAutoMatchParticipant.lockByMatchId(matchId, trx);
  const pending =
    participants.length === 2 &&
    participants.every(p => p.status === JankenAutoMatchParticipant.STATUS.NOT_STARTED);
  if (!pending) throw new SettlementError("MATCH_NOT_PENDING");
  const authorized = await auto.authorize({ trx, participants });
  if (!authorized.proceed) {
    throw new SettlementError("AUTHORIZATION_REVOKED", authorized.reason);
  }
  return positiveStake(authorized.betCandidate);
}

/** ⑥ inline：段位上限交集 → 鎖讀餘額（不進 min）→ 雙方 debit。@returns 實際扣款的賭金 */
async function debitAutoBet(
  trx: Transaction,
  players: [string, string],
  betCandidate: number,
  ratings: Ratings
): Promise<number> {
  if (betCandidate <= 0) return 0;
  const candidate = Math.min(
    betCandidate,
    ...players.map(userId => rankMaxBet(JankenRating.getRankTier(ratingOf(ratings, userId).elo)))
  );
  if (positiveStake(candidate) === 0) return 0;

  const balances: number[] = [];
  for (const userId of players) {
    balances.push(await StoneLedgerService.lockBalance(userId, trx));
  }
  if (balances.some(balance => balance < candidate)) return 0;

  for (const userId of players) {
    await StoneLedgerService.deduct({ userId, amount: candidate, kind: "janken_auto_bet", trx });
  }
  return candidate;
}

/**
 * 單一共用結算 core。呼叫端開交易並傳入 `trx`；本函式內任何 throw 都要讓呼叫端 rollback。
 */
export async function settleMatchInTransaction(
  trx: Transaction,
  params: SettleParams
): Promise<SettledMatch> {
  const {
    matchId,
    groupId = null,
    p1UserId,
    p2UserId,
    p1Choice,
    p2Choice,
    source = "manual",
  } = params;
  assertFunding(params.funding, params.auto);

  const [p1Result, p2Result] = determineWinner(p1Choice, p2Choice);
  const isDraw = p1Result === "draw";
  const winnerId = p1Result === "win" ? p1UserId : p2UserId;

  // ① user 列 ASC
  await lockUserRows(trx, [p1UserId, p2UserId]);

  // ②③ 自動配對：participant 兩列 → authorize（subscribe_user／preference）
  const stake =
    params.funding === "inline"
      ? await authorizeAutoMatch(trx, matchId, params.auto)
      : positiveStake(params.betAmount);

  // ④⑤：只有可能動到 rating／pair_stats 時才鎖（條件同 updateStreaks 的觸發條件）
  const needsRating = stake > 0 || (!isDraw && nonBetKFactor() > 0);
  const players = orderedPair(p1UserId, p2UserId);
  let priorPairStats: JankenPairStatsRow | undefined;
  let ratings: Ratings = new Map();
  if (needsRating) {
    priorPairStats = await JankenPairStats.lockPair(...players, trx);
    ratings = await lockRatings(trx, players);
  }

  const betAmount =
    params.funding === "inline" ? await debitAutoBet(trx, players, stake, ratings) : stake;

  // payout／refund（pre_escrowed 的賭金已在 escrow 扣過，這裡只加不扣）
  let betFee = 0;
  if (betAmount > 0) {
    if (isDraw) {
      for (const userId of players) {
        await StoneLedgerService.grant({
          userId,
          amount: betAmount,
          kind: "janken_bet_refund",
          trx,
        });
      }
    } else {
      const { winnerGets, fee } = calculateBetSettlement(betAmount, "win");
      betFee = fee;
      await StoneLedgerService.grant({
        userId: winnerId,
        amount: winnerGets,
        kind: "janken_bet_win",
        trx,
      });
    }
  }

  await JankenRecord.create(
    {
      id: matchId,
      user_id: p1UserId,
      target_user_id: p2UserId,
      group_id: groupId,
      bet_amount: betAmount,
      bet_fee: betFee,
      p1_choice: p1Choice,
      p2_choice: p2Choice,
      source,
    },
    trx
  );

  await JankenResult.insert(
    [
      { record_id: matchId, user_id: p1UserId, result: JankenResult.resultMap[p1Result] },
      { record_id: matchId, user_id: p2UserId, result: JankenResult.resultMap[p2Result] },
    ],
    trx
  );

  const eloResult = await applyEloInTransaction(trx, {
    p1UserId,
    p2UserId,
    p1Result,
    betAmount,
    ratings,
    priorPairStats,
  });
  const winnerNewElo = p1Result === "win" ? eloResult.p1NewElo : eloResult.p2NewElo;
  const streakResult = await applyStreaksInTransaction(trx, {
    p1UserId,
    p2UserId,
    p1Result,
    betAmount,
    fee: betFee,
    ratings,
    winnerTier: winnerNewElo === null ? undefined : JankenRating.getRankTier(winnerNewElo),
  });

  // Persist match details for frontend leaderboard
  const matchDetails: JankenRecordChanges = {};
  if (!isDraw) {
    matchDetails.elo_change = p1Result === "win" ? eloResult.p1EloChange : eloResult.p2EloChange;
  }
  if (streakResult.loserPreviousStreak > 0) {
    matchDetails.streak_broken = streakResult.loserPreviousStreak;
  }
  if (streakResult.loserBounty > 0) {
    matchDetails.bounty_won = streakResult.loserBounty;
  }
  if (Object.keys(matchDetails).length > 0) {
    await JankenRecord.update(matchId, matchDetails, trx);
  }

  // 自動配對：participant completed 與結算同 commit；成就事件只進 outbox（KTD4），不呼叫成就引擎
  if (params.funding === "inline") {
    const affected = await JankenAutoMatchParticipant.markCompleted(matchId, trx);
    if (affected !== 2) throw new SettlementError("PARTICIPANT_CAS_FAILED");
    if (!isDraw) {
      const { runDate, occurredAt = new Date() } = params.auto;
      await JankenAutoMatchOutbox.insertEvents(
        [
          {
            match_id: matchId,
            role: p1Result === "win" ? "p1" : "p2",
            event_name: "janken_win",
            run_date: runDate,
            user_id: winnerId,
            occurred_at: occurredAt,
            payload: { result: "win", streak: streakResult.winnerStreak, feature: "janken" },
          },
          {
            match_id: matchId,
            role: "p2",
            event_name: "janken_challenge",
            run_date: runDate,
            user_id: p2UserId,
            occurred_at: occurredAt,
            payload: { feature: "janken" },
          },
        ],
        trx
      );
    }
  }

  return {
    p1Result,
    p2Result,
    p1Choice,
    p2Choice,
    betAmount,
    betFee,
    ...eloResult,
    ...streakResult,
  };
}

/**
 * 舊 API（只剩測試與相容用途在呼叫）：自己開交易，依鎖序 ⑤ 後套用連勝邏輯。
 */
export async function updateStreaks(
  p1UserId: string,
  p2UserId: string,
  p1Result: Outcome,
  { betAmount = 0, fee = 0 }: { betAmount?: number; fee?: number } = {}
): Promise<StreakResult> {
  if (p1Result === "draw" || betAmount <= 0) {
    return { winnerStreak: 0, loserPreviousStreak: 0, loserBounty: 0 };
  }
  return await transaction(async trx => {
    const ratings = await lockRatings(trx, [p1UserId, p2UserId]);
    return await applyStreaksInTransaction(trx, {
      p1UserId,
      p2UserId,
      p1Result,
      betAmount,
      fee,
      ratings,
    });
  });
}
