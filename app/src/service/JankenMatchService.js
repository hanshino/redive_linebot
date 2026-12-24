"use strict";

/**
 * 猜拳對局的生命週期：發起決鬥、出拳、擂台。
 *
 * 呼叫端（LINE controller）一個動作只呼叫一次，拿回 `status` 與結算結果去渲染。存活檢查、
 * 押注託管、出拳、結算，以及結算後的成就評估，順序都由這裡負責。結算核心仍是
 * JankenService.settleMatchInTransaction。不碰 bot context、不組 Flex、不讀 i18n。
 */
const uuid = require("uuid-random");
const JankenService = require("./JankenService");
const JankenRating = require("../model/application/JankenRating");
const AchievementEngine = require("./AchievementEngine");
const { DefaultLogger } = require("../util/Logger");

const noUnlocks = () => ({ unlocked: [] });

/**
 * 結算已落地之後：評估成就，整理成呼叫端渲染所需的一份結果。
 * 成就評估失敗不影響已結算的對局。
 */
async function conclude({ settled, p1UserId, p2UserId }) {
  const { p1Result, betAmount, betFee } = settled;
  const isDraw = p1Result === "draw";
  const winnerUserId = isDraw ? null : p1Result === "win" ? p1UserId : p2UserId;
  const loserUserId = isDraw ? null : p1Result === "win" ? p2UserId : p1UserId;

  const unlocked = [];
  if (!isDraw) {
    // p2 是被挑戰者（決鬥）或挑戰者（擂台）；有勝負的對局才算一次 janken_challenge。
    const [win, challenge] = await Promise.all([
      AchievementEngine.evaluate(winnerUserId, "janken_win", {
        streak: settled.winnerStreak,
        feature: "janken",
      }).catch(noUnlocks),
      AchievementEngine.evaluate(p2UserId, "janken_challenge", { feature: "janken" }).catch(
        noUnlocks
      ),
    ]);
    unlocked.push(
      { userId: winnerUserId, achievements: win.unlocked },
      { userId: p2UserId, achievements: challenge.unlocked }
    );
  }

  return {
    ...settled,
    status: "settled",
    p1UserId,
    p2UserId,
    winnerUserId,
    loserUserId,
    betWinAmount: betAmount > 0 ? betAmount * 2 - betFee : 0,
    unlocked,
  };
}

/**
 * 發起決鬥。有賭金時驗證金額並託管發起者的賭金；被挑戰者若開了代選就直接代為出拳。
 *
 * @param {{p1UserId: string, p2UserId: string, betAmount?: number}} params
 * @returns {Promise<
 *   {status: "started", matchId: string, betAmount: number} |
 *   {status: "invalid_bet", error: string, errorParams: Object} |
 *   {status: "insufficient_funds", balance: number}
 * >}
 */
exports.startDuel = async function ({ p1UserId, p2UserId, betAmount = 0 }) {
  // 先產生 matchId，託管的賭金才能標上所屬對局，逾時退款靠它。
  const matchId = uuid();

  if (betAmount > 0) {
    const [p1Rating, p2Rating] = await Promise.all([
      JankenRating.findOrCreate(p1UserId),
      JankenRating.findOrCreate(p2UserId),
    ]);
    const maxBet = Math.min(
      JankenRating.getMaxBet(JankenRating.getRankTier(p1Rating.elo)),
      JankenRating.getMaxBet(JankenRating.getRankTier(p2Rating.elo))
    );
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
    if (!escrow.alreadyEscrowed && !escrow.success) {
      return { status: "insufficient_funds", balance: escrow.balance };
    }
  }

  // 代選只替被挑戰者（p2）出拳：發起者是自己下指令的，p2 才是可能不在線的那一方。
  try {
    await JankenService.autoFateIfEligible(p2UserId, matchId, "p2", {
      p1UserId,
      p2UserId,
      betAmount,
    });
  } catch (err) {
    DefaultLogger.error(`[Janken] auto-fate error: ${err && err.message}`);
  }

  return { status: "started", matchId, betAmount };
};

/**
 * 決鬥中的一方出拳。雙方都出拳後即結算。
 *
 * - `ignored`：不是這場的玩家，或這場正由另一次出拳結算中。
 * - `expired`：賭金場已過可結算的時間（賭金由排程退還）。
 * - `insufficient_funds`：被挑戰者付不出賭金，這次出拳不算。
 * - `waiting`：已記下出拳，等對手。
 * - `settled`：已結算，附結算結果與解鎖的成就。
 *
 * @param {Object} params
 * @param {string} params.matchId
 * @param {string} params.p1UserId 發起者
 * @param {string} params.p2UserId 被挑戰者
 * @param {number} [params.betAmount=0]
 * @param {string} params.userId 這次出拳的人
 * @param {string} [params.choice="random"]
 * @param {?string} [params.groupId]
 * @returns {Promise<{status: "ignored"|"expired"|"waiting"} |
 *   {status: "insufficient_funds", balance: number} | Object>}
 */
exports.playDuel = async function ({
  matchId,
  p1UserId,
  p2UserId,
  betAmount = 0,
  userId,
  choice = "random",
  groupId = null,
}) {
  if (!matchId || ![p1UserId, p2UserId].includes(userId)) {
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
    if (!escrow.alreadyEscrowed && !escrow.success) {
      return { status: "insufficient_funds", balance: escrow.balance };
    }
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

  return conclude({ settled, p1UserId, p2UserId });
};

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
 *
 * @param {{groupId: string, holderUserId: string, userId: string, choice?: string}} params
 * @returns {Promise<{status: "rejected"|"queued"|"updated"|"no_challenger"|"ignored"} | Object>}
 */
exports.playArena = async function ({ groupId, holderUserId, userId, choice = "random" }) {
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
    matchId: uuid(),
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

  return conclude({ settled, p1UserId: holderUserId, p2UserId: arena.challengerUserId });
};
