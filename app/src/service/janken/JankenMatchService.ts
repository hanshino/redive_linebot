/**
 * 猜拳對局的生命週期：發起決鬥、出拳、擂台。
 *
 * 呼叫端（LINE controller）一個動作只呼叫一次，拿回 `status` 與結算結果去渲染。存活檢查、
 * 押注託管、出拳、結算，以及結算後的成就評估，順序都由這裡負責。結算核心仍是
 * JankenService.settleMatchInTransaction。不碰 bot context、不組 Flex、不讀 i18n。
 */
import { randomUUID } from "node:crypto";
import * as JankenRating from "../../model/janken/JankenRating";
import type { JankenRatingRow } from "../../model/janken/JankenRating";
import { errorInfo } from "../../util/errorInfo";
import { DefaultLogger } from "../../util/logger";
import * as AchievementEngineService from "../achievement/AchievementEngineService";
import type { EvaluationResult } from "../achievement/AchievementEngineService";
import * as JankenService from "./JankenService";
import type { BetValidation, EscrowResult } from "./JankenService";
import type { SettledMatch } from "./JankenSettlementService";

const noUnlocks = (): EvaluationResult => ({ unlocked: [] });

export interface Unlocks {
  userId: string;
  achievements: EvaluationResult["unlocked"];
}

export interface SettledOutcome extends SettledMatch {
  status: "settled";
  p1UserId: string;
  p2UserId: string;
  /** 平手為 null */
  winnerUserId: string | null;
  loserUserId: string | null;
  /** 贏家實拿的賭金；非下注場為 0 */
  betWinAmount: number;
  unlocked: Unlocks[];
}

/**
 * 結算已落地之後：評估成就，整理成呼叫端渲染所需的一份結果。
 * 成就評估失敗不影響已結算的對局。
 */
async function conclude({
  settled,
  p1UserId,
  p2UserId,
}: {
  settled: SettledMatch;
  p1UserId: string;
  p2UserId: string;
}): Promise<SettledOutcome> {
  const { p1Result, betAmount, betFee } = settled;
  const outcome = {
    ...settled,
    status: "settled",
    p1UserId,
    p2UserId,
    betWinAmount: betAmount > 0 ? betAmount * 2 - betFee : 0,
  } as const;
  if (p1Result === "draw") {
    return { ...outcome, winnerUserId: null, loserUserId: null, unlocked: [] };
  }

  const winnerUserId = p1Result === "win" ? p1UserId : p2UserId;
  const loserUserId = p1Result === "win" ? p2UserId : p1UserId;
  // p2 是被挑戰者（決鬥）或挑戰者（擂台）；有勝負的對局才算一次 janken_challenge。
  const [win, challenge] = await Promise.all([
    AchievementEngineService.evaluate(winnerUserId, "janken_win", {
      streak: settled.winnerStreak,
      feature: "janken",
    }).catch(noUnlocks),
    AchievementEngineService.evaluate(p2UserId, "janken_challenge", { feature: "janken" }).catch(
      noUnlocks
    ),
  ]);
  return {
    ...outcome,
    winnerUserId,
    loserUserId,
    unlocked: [
      { userId: winnerUserId, achievements: win.unlocked },
      { userId: p2UserId, achievements: challenge.unlocked },
    ],
  };
}

function maxBetOf(rating: JankenRatingRow | undefined): number {
  if (!rating) throw new Error("[Janken] rating row missing");
  return JankenRating.getMaxBet(JankenRating.getRankTier(rating.elo));
}

/** 這次託管沒有成立：不是已託管過，而且餘額不足。 */
function isRefused(
  escrow: EscrowResult | { alreadyEscrowed: true }
): escrow is Extract<EscrowResult, { success: false }> {
  return "success" in escrow && !escrow.success;
}

type InvalidBet = Extract<BetValidation, { valid: false }>;

export type StartedDuel =
  | { status: "started"; matchId: string; betAmount: number }
  | { status: "invalid_bet"; error: string; errorParams: InvalidBet["errorParams"] }
  | { status: "insufficient_funds"; balance: number };

/**
 * 發起決鬥。有賭金時驗證金額並託管發起者的賭金；被挑戰者若開了代選就直接代為出拳。
 */
export async function startDuel({
  p1UserId,
  p2UserId,
  betAmount = 0,
}: {
  p1UserId: string;
  p2UserId: string;
  betAmount?: number;
}): Promise<StartedDuel> {
  // 先產生 matchId，託管的賭金才能標上所屬對局，逾時退款靠它。
  const matchId = randomUUID();

  if (betAmount > 0) {
    const [p1Rating, p2Rating] = await Promise.all([
      JankenRating.findOrCreate(p1UserId),
      JankenRating.findOrCreate(p2UserId),
    ]);
    const maxBet = Math.min(maxBetOf(p1Rating), maxBetOf(p2Rating));
    const validation = JankenService.validateBet(betAmount, maxBet);
    if (!validation.valid) {
      return {
        status: "invalid_bet",
        error: validation.error,
        errorParams: validation.errorParams,
      };
    }

    // 必須走 tryEscrowOnce：它寫下的 escrow lock 就是之後出拳時的存活探針。
    const escrow = await JankenService.tryEscrowOnce(matchId, p1UserId, betAmount);
    if (isRefused(escrow)) return { status: "insufficient_funds", balance: escrow.balance };
  }

  // 代選只替被挑戰者（p2）出拳：發起者是自己下指令的，p2 才是可能不在線的那一方。
  try {
    await JankenService.autoFateIfEligible(p2UserId, matchId, "p2", {
      p1UserId,
      p2UserId,
      betAmount,
    });
  } catch (error) {
    DefaultLogger.error(`[Janken] auto-fate error: ${String(errorInfo(error).message)}`);
  }

  return { status: "started", matchId, betAmount };
}

export type DuelOutcome =
  | { status: "ignored" | "expired" | "waiting" }
  | { status: "insufficient_funds"; balance: number }
  | SettledOutcome;

/**
 * 決鬥中的一方出拳。雙方都出拳後即結算。
 *
 * - `ignored`：不是這場的玩家，或這場正由另一次出拳結算中。
 * - `expired`：賭金場已過可結算的時間（賭金由排程退還）。
 * - `insufficient_funds`：被挑戰者付不出賭金，這次出拳不算。
 * - `waiting`：已記下出拳，等對手。
 * - `settled`：已結算，附結算結果與解鎖的成就。
 *
 * @param params.matchId 來自按鈕的 postback，可能沒有
 * @param params.p1UserId 發起者
 * @param params.p2UserId 被挑戰者
 * @param params.userId 這次出拳的人
 */
export async function playDuel({
  matchId,
  p1UserId,
  p2UserId,
  betAmount = 0,
  userId,
  choice = "random",
  groupId = null,
}: {
  matchId?: string | null | undefined;
  p1UserId: string;
  p2UserId: string;
  betAmount?: number;
  userId: string;
  choice?: string;
  groupId?: string | null;
}): Promise<DuelOutcome> {
  if (
    matchId === undefined ||
    matchId === null ||
    matchId === "" ||
    ![p1UserId, p2UserId].includes(userId)
  ) {
    return { status: "ignored" };
  }

  // LINE 的 postback 按鈕不會過期，但賭金場過了可結算時間後賭金會被退還；
  // 少了這道檢查，晚到的點擊會再扣一次 p2，或讓已退款的對局結算、憑空付出獎金。
  // 無賭金的對局沒有託管也沒有金流風險，不受此限。
  if (betAmount > 0 && !(await JankenService.isMatchAlive(matchId, p1UserId))) {
    return { status: "expired" };
  }

  // 被挑戰者第一次出拳時託管賭金；已託管過（alreadyEscrowed）就直接往下。
  if (betAmount > 0 && userId === p2UserId) {
    const escrow = await JankenService.tryEscrowOnce(matchId, userId, betAmount);
    if (isRefused(escrow)) return { status: "insufficient_funds", balance: escrow.balance };
  }

  const submitted = await JankenService.submitChoice(matchId, userId, choice, {
    p1UserId,
    p2UserId,
  });
  if (!submitted.ready) {
    return { status: "waiting" };
  }

  DefaultLogger.info(`[Janken] Match ${matchId} ready. Resolving...`);
  const settled = await JankenService.resolveMatch({
    matchId,
    groupId,
    p1UserId,
    p2UserId,
    p1Choice: submitted.p1Choice,
    p2Choice: submitted.p2Choice,
    betAmount,
  });
  if (!settled) {
    return { status: "ignored" };
  }

  return await conclude({ settled, p1UserId, p2UserId });
}

export type ArenaOutcome =
  { status: "rejected" | "queued" | "updated" | "no_challenger" | "ignored" } | SettledOutcome;

/**
 * 擂台上的一次出拳。擂主以外的人是挑戰者：排進擂台等擂主出拳；擂主出拳即與排隊中的
 * 挑戰者結算。
 *
 * - `rejected`：已有別的挑戰者在排隊。
 * - `queued`：成為這個擂台的挑戰者。
 * - `updated`：同一位挑戰者改了出拳。
 * - `no_challenger`：擂主出拳時還沒有挑戰者。
 * - `ignored`：這場正由另一次出拳結算中。
 * - `settled`：已結算（p1 為擂主、p2 為挑戰者）。
 */
export async function playArena({
  groupId,
  holderUserId,
  userId,
  choice = "random",
}: {
  groupId: string;
  holderUserId: string;
  userId: string;
  choice?: string;
}): Promise<ArenaOutcome> {
  if (userId !== holderUserId) {
    const queued = await JankenService.submitArenaChallenge(groupId, holderUserId, userId, choice);
    if (!queued.accepted) return { status: "rejected" };
    return { status: queued.updated ? "updated" : "queued" };
  }

  const arena = await JankenService.resolveArena(groupId, holderUserId, choice);
  if (!arena) {
    return { status: "no_challenger" };
  }

  const settled = await JankenService.resolveMatch({
    matchId: randomUUID(),
    groupId,
    p1UserId: holderUserId,
    p2UserId: arena.challengerUserId,
    p1Choice: arena.holderChoice,
    p2Choice: arena.challengerChoice,
    betAmount: 0,
    source: "arena",
  });
  if (!settled) {
    return { status: "ignored" };
  }

  return await conclude({ settled, p1UserId: holderUserId, p2UserId: arena.challengerUserId });
}
