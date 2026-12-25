/**
 * 一場猜拳在結算之前與之後的事：賭金託管與逾時退還、出拳、代選、擂台排隊，以及觸發結算。
 * 結算本身（鎖序、金流、戰績）在 JankenSettlementService。
 */
import config from "config";
import * as JankenAutoFateLog from "../model/application/JankenAutoFateLog";
import * as JankenRecords from "../model/application/JankenRecords";
import * as UserAutoPreference from "../model/application/UserAutoPreference";
import * as UserModel from "../model/application/UserModel";
import { transaction } from "../model/queryBuilder";
import { errorInfo } from "../util/errorInfo";
import { DefaultLogger } from "../util/Logger";
import { redis } from "../util/redis";
import * as JankenSettlementService from "./JankenSettlementService";
import type { Choice, MatchInput, SettledMatch } from "./JankenSettlementService";
import * as StoneLedger from "./StoneLedger";
import * as SubscriptionService from "./SubscriptionService";

export {
  SettlementError,
  calculateBetSettlement,
  calculateBountyIncrement,
  calculateEloChange,
  calculateExpectedWinRate,
  calculatePairDampening,
  determineWinner,
  getStreakMultiplier,
  isRetryableLockError,
  updateStreaks,
} from "./JankenSettlementService";
// A property of its own rather than a re-export: JankenAutoMatchmakingService's tests replace it.
export const settleMatchInTransaction = JankenSettlementService.settleMatchInTransaction;

const REDIS_PREFIX = config.get<string>("redis.keys.jankenDecide");
const CHALLENGE_PREFIX = config.get<string>("redis.keys.jankenChallenge");
const MIN_BET = config.get<number>("minigame.janken.bet.minAmount");
// How long a duel stays playable: the per-player choice keys and the escrow NX locks both
// expire after this. Once it lapses the match can never be resolved, so any escrow still
// posted for it is dead money. REFUND_THRESHOLD_MS below MUST stay strictly greater than
// this, otherwise the refund cron could race a still-resolvable match and mint stones.
const MATCH_WINDOW_SECONDS = 60 * 60;

// Refund escrows that have been pending longer than this. Must be > MATCH_WINDOW_SECONDS
// so a refunded match is provably unresolvable (its choice keys are already gone).
const REFUND_THRESHOLD_MS = 2 * 60 * 60 * 1000;

const RESOLVE_LOCK_SECONDS = 60;
const CHALLENGE_TTL_SECONDS = 10 * 60;

// Sorted set of outstanding escrows, scored by the epoch-ms the stones were taken.
const PENDING_ESCROW_KEY = `${REDIS_PREFIX}:escrow:pending`;
// matchId is a uuid (hex + "-") and userId is "U" + 32 hex, so neither can ever contain
// "|" — it is a safe, collision-free separator for the packed member.
const ESCROW_MEMBER_SEP = "|";

function packEscrowMember(matchId: string, userId: string, amount: number): string {
  return [matchId, userId, amount].join(ESCROW_MEMBER_SEP);
}

function escrowLockKey(matchId: string, userId: string): string {
  return `${REDIS_PREFIX}:escrow:${matchId}:${userId}`;
}

function choiceKey(matchId: string, userId: string): string {
  return `${REDIS_PREFIX}:${matchId}:${userId}`;
}

/** What went wrong, for the end of a log line. */
function reasonOf(error: unknown): string {
  return errorInfo(error).message ?? String(error);
}

export function randomChoice(): Choice {
  const roll = Math.floor(Math.random() * 3);
  if (roll === 0) return "rock";
  return roll === 1 ? "paper" : "scissors";
}

export type BetValidation =
  { valid: true } | { valid: false; error: string; errorParams: { min: number } | { max: number } };

export function validateBet(amount: number, maxBet: number): BetValidation {
  if (amount < MIN_BET) {
    return { valid: false, error: "message.duel.bet_too_low", errorParams: { min: MIN_BET } };
  }
  if (amount > maxBet) {
    return { valid: false, error: "message.duel.bet_too_high", errorParams: { max: maxBet } };
  }
  return { valid: true };
}

export type EscrowResult = { success: true } | { success: false; balance: number };

export async function escrowBet(
  userId: string,
  amount: number,
  matchId: string
): Promise<EscrowResult> {
  // KTD3：扣款前在交易內鎖 user 列（鎖序 ①）＋鎖讀 wallet（鎖序 ⑥）再重讀餘額，
  // 同一 user 的兩筆並發 escrow 不會都看到「扣款前」的餘額。
  const { success, balance } = await transaction(async trx => {
    await UserModel.lockByPlatformId(userId, trx);
    const held = await StoneLedger.lockBalance(userId, trx);
    if (held < amount) return { success: false, balance: held };
    await StoneLedger.deduct({ userId, amount, kind: "janken_bet_escrow", trx });
    return { success: true, balance: held };
  });
  if (!success) {
    return { success: false, balance };
  }
  // Track the escrow so refundStaleEscrows can return it if the match never resolves.
  // Ledger-first ordering: if we crash between the debit and the zAdd, zAdd-first would
  // let the cron refund an escrow that was never actually taken (minting stones).
  // 已知 deferred gap（計畫 KTD3）：debit 已 commit → zAdd 之前 crash，該筆 escrow 不會被 cron 退。
  try {
    await redis.zAdd(PENDING_ESCROW_KEY, {
      score: Date.now(),
      value: packEscrowMember(matchId, userId, amount),
    });
  } catch (error) {
    // Debited but untracked = permanently lost stones. Reverse immediately rather than
    // leaving it for manual reconciliation.
    DefaultLogger.error(
      `[Janken] escrow tracking failed, rolling back match_id=${matchId} ` +
        `user_id=${userId} amount=${String(amount)}: ${reasonOf(error)}`,
      error
    );
    await StoneLedger.grant({
      userId,
      amount,
      kind: "janken_bet_escrow_rollback",
    });
    return { success: false, balance };
  }
  return { success: true };
}

export async function tryEscrowOnce(
  matchId: string,
  userId: string,
  amount: number
): Promise<EscrowResult | { alreadyEscrowed: true }> {
  const escrowKey = escrowLockKey(matchId, userId);
  const locked = await redis.set(escrowKey, "1", {
    expiration: { type: "EX", value: MATCH_WINDOW_SECONDS },
    condition: "NX",
  });
  if (locked === null) {
    return { alreadyEscrowed: true };
  }
  // The lock means "this player already staked". If the debit did NOT happen, the lock is
  // a lie and must go: leaving it lets the next click take the `alreadyEscrowed` branch,
  // which callers read as "already paid" and wave through to submitChoice — a player with
  // too few stones could click twice and play a bet match for free.
  let result: EscrowResult;
  try {
    result = await escrowBet(userId, amount, matchId);
  } catch (error) {
    await redis.del(escrowKey);
    throw error;
  }
  if (!result.success) {
    await redis.del(escrowKey);
  }
  return result;
}

/**
 * Is this bet match still resolvable?
 *
 * Probes p1's escrow lock, which is written with EX = MATCH_WINDOW_SECONDS at the moment
 * p1 posts their stake — the same lifetime as the per-player choice keys. So the lock
 * being gone is equivalent to "the choice keys are gone too", i.e. the match can never
 * reach resolveMatch and its escrow has been (or will be) refunded by the cron.
 *
 * Only meaningful for bet matches; non-bet matches have no escrow lock and no money at
 * risk, so callers must not gate them on this.
 *
 * @param p1UserId the duel initiator (payload.userId)
 */
export async function isMatchAlive(matchId: string, p1UserId: string): Promise<boolean> {
  const exists = await redis.exists(escrowLockKey(matchId, p1UserId));
  return exists === 1;
}

/**
 * Refund escrows whose match is past REFUND_THRESHOLD_MS and therefore unresolvable.
 *
 * Claim-then-pay: the zRem must return 1 before any stones are credited. If another
 * worker (or resolveMatch's settlement cleanup) already took the member, we pay nothing.
 * Losing a refund is recoverable by hand from the `janken_bet_escrow` ledger rows;
 * double-paying is not.
 */
export async function refundStaleEscrows(): Promise<{
  scanned: number;
  refunded: number;
  failed: number;
}> {
  const cutoff = Date.now() - REFUND_THRESHOLD_MS;
  const members = await redis.zRangeByScore(PENDING_ESCROW_KEY, 0, cutoff);
  let refunded = 0;
  let failed = 0;

  for (const member of members) {
    try {
      const [matchId = "", userId = "", rawAmount = ""] = member.split(ESCROW_MEMBER_SEP);
      const amount = parseInt(rawAmount, 10);
      if (matchId === "" || userId === "" || !Number.isFinite(amount) || amount <= 0) {
        await redis.zRem(PENDING_ESCROW_KEY, member);
        DefaultLogger.error(`[JankenEscrowRefund] dropped malformed member=${member}`);
        failed += 1;
        continue;
      }

      // Durable settled check（KTD3）：resolveMatch 已 commit 但在 zRem 之前 crash 的場次，
      // janken_records 已有該 matchId —— 賭金已結算，只清 member、不退款。
      if (await JankenRecords.find(matchId)) {
        await redis.zRem(PENDING_ESCROW_KEY, member);
        DefaultLogger.info(`[JankenEscrowRefund] skipped settled match_id=${matchId}`);
        continue;
      }

      const claimed = await redis.zRem(PENDING_ESCROW_KEY, member);
      if (claimed !== 1) {
        // Settled or claimed elsewhere — never pay out on an unclaimed member.
        continue;
      }

      await StoneLedger.grant({ userId, amount, kind: "janken_bet_timeout_refund" });
      refunded += 1;
      DefaultLogger.info(
        `[JankenEscrowRefund] refunded match_id=${matchId} user_id=${userId} amount=${String(amount)}`
      );
    } catch (error) {
      failed += 1;
      DefaultLogger.error(
        `[JankenEscrowRefund] failed member=${member}: ${reasonOf(error)}`,
        error
      );
    }
  }

  return { scanned: members.length, refunded, failed };
}

interface Players {
  p1UserId?: string | undefined;
  p2UserId?: string | undefined;
}

export type SubmitResult = { ready: false } | { ready: true; p1Choice: string; p2Choice: string };

export type AutoFateResult =
  { eligible: false; reason: string } | ({ eligible: true; choice: Choice } & SubmitResult);

/**
 * 猜拳代選判斷：若使用者開啟 auto_janken_fate 且訂閱包含該 effect，
 * 則用隨機出拳代為送出 submitChoice，並寫一筆 janken_auto_fate_log。
 * 僅用於標準對戰（duel）流程；arena 不呼叫。
 *
 * 賭注場特別處理：只有當 pref.auto_janken_fate_with_bet === 1 且 tryEscrowOnce
 * 成功把女神石押上時才代為出拳；否則拒絕 auto-fate（避免資金洩漏：被代打的人若
 * 沒有押上賭金就進入 resolveMatch，payout 會視同雙方都押但只有 p1 的石頭被扣）。
 *
 * @param userId 要代打的使用者
 * @param role 該使用者在這場對戰的角色
 * @param options.betAmount 本場賭金；>0 時需要 with_bet 子偏好 + 成功 escrow
 */
export async function autoFateIfEligible(
  userId: string,
  matchId: string,
  role: "p1" | "p2",
  { p1UserId, p2UserId, betAmount = 0 }: Players & { betAmount?: number } = {}
): Promise<AutoFateResult> {
  const pref = await UserAutoPreference.findByUserId(userId);
  if (pref?.auto_janken_fate !== 1) return { eligible: false, reason: "opt_out" };

  const entitled = await SubscriptionService.hasEffect(userId, "auto_janken_fate");
  if (!entitled) return { eligible: false, reason: "no_entitlement" };

  if (betAmount > 0) {
    if (pref.auto_janken_fate_with_bet !== 1) {
      return { eligible: false, reason: "bet_auto_fate_not_opted_in" };
    }
    const escrow = await tryEscrowOnce(matchId, userId, betAmount);
    // alreadyEscrowed: bet already posted by another path — safe to proceed with auto-fate.
    if ("success" in escrow && !escrow.success) {
      DefaultLogger.info(
        `janken.auto_fate.skipped_insufficient_funds match_id=${matchId} user_id=${userId} bet=${String(betAmount)}`
      );
      return { eligible: false, reason: "insufficient_funds_for_bet" };
    }
  }

  const choice = randomChoice();
  await JankenAutoFateLog.create({ match_id: matchId, user_id: userId, role, choice });
  DefaultLogger.info(
    `janken.auto_fate.submit match_id=${matchId} user_id=${userId} role=${role} choice=${choice} bet=${String(betAmount)}`
  );
  const result = await submitChoice(matchId, userId, choice, { p1UserId, p2UserId });
  return { eligible: true, choice, ...result };
}

/** @param requested 出拳；"random" 由系統代抽 */
export async function submitChoice(
  matchId: string,
  userId: string,
  requested: string,
  { p1UserId = "", p2UserId = "" }: Players = {}
): Promise<SubmitResult> {
  const choice = requested === "random" ? randomChoice() : requested;

  await redis.set(choiceKey(matchId, userId), choice, {
    expiration: { type: "EX", value: MATCH_WINDOW_SECONDS },
  });

  DefaultLogger.info(`[Janken] ${userId} chose ${choice} for match ${matchId}`);

  if (p1UserId === "" || p2UserId === "") {
    return { ready: false };
  }

  const [p1Choice, p2Choice] = await Promise.all([
    redis.get(choiceKey(matchId, p1UserId)),
    redis.get(choiceKey(matchId, p2UserId)),
  ]);

  if (p1Choice === null || p1Choice === "" || p2Choice === null || p2Choice === "") {
    return { ready: false };
  }

  return { ready: true, p1Choice, p2Choice };
}

/** @returns null 表示這場正由另一次呼叫結算中 */
export async function resolveMatch({
  matchId,
  groupId,
  p1UserId,
  p2UserId,
  p1Choice,
  p2Choice,
  betAmount = 0,
  source = "manual",
}: MatchInput & { betAmount?: number }): Promise<SettledMatch | null> {
  const resolveKey = `${REDIS_PREFIX}:resolve:${matchId}`;
  const locked = await redis.set(resolveKey, "1", {
    expiration: { type: "EX", value: RESOLVE_LOCK_SECONDS },
    condition: "NX",
  });
  if (locked === null) {
    DefaultLogger.info(`[Janken] Match ${matchId} already being resolved, skipping`);
    return null;
  }

  // 手動對戰（duel／arena）：賭金已由 escrow 扣過 → pre_escrowed。整場結算在同一交易內；
  // 交易本身失敗（含 rollback）仍要讓錯誤往外拋，呼叫端才知道這場沒有結算成功。
  const result = await transaction(trx =>
    JankenSettlementService.settleMatchInTransaction(trx, {
      matchId,
      groupId,
      p1UserId,
      p2UserId,
      p1Choice,
      p2Choice,
      funding: "pre_escrowed",
      betAmount,
      source,
    })
  );

  // commit 之後的 Redis 清理只是「清理」，不是結算本身；
  // `result` 已經是資金與戰績都落地的事實。任何一類副作用失敗都不能：
  //   (a) 讓另一類清理被跳過（例如 escrow zRem 失敗，choice key 清理仍要嘗試）
  //   (b) 讓呼叫端拿不到已經結算好的 `result`（controller 靠它觸發成就通知；漏掉的話玩家贏了
  //       這場但成就永遠不會補上，即使之後重跑也查不到「這場其實已經結算過」）。
  // 因此兩類效果各自獨立 catch＋log，只影響自己那組 key，不互相牽連；
  // 不論任何一類是否失敗，函式最終都回傳同一個已 commit 的 `result`。
  const postCommitEffects: Promise<unknown>[] = [];

  if (betAmount > 0) {
    // Settled — drop both escrows from the pending set so the refund cron can't pay again.
    // Safe to do after payout: MATCH_WINDOW_SECONDS (1h) < REFUND_THRESHOLD_MS (2h), so a
    // match that is still resolvable can never be inside the cron's scan window.
    postCommitEffects.push(
      Promise.all([
        redis.zRem(PENDING_ESCROW_KEY, packEscrowMember(matchId, p1UserId, betAmount)),
        redis.zRem(PENDING_ESCROW_KEY, packEscrowMember(matchId, p2UserId, betAmount)),
      ]).catch((error: unknown) => {
        DefaultLogger.error(
          `[Janken] post-commit escrow zRem failed match_id=${matchId}: ${reasonOf(error)}`,
          error
        );
      })
    );
  }

  postCommitEffects.push(
    Promise.all([
      redis.del(choiceKey(matchId, p1UserId)),
      redis.del(choiceKey(matchId, p2UserId)),
    ]).catch((error: unknown) => {
      DefaultLogger.error(
        `[Janken] post-commit choice key del failed match_id=${matchId}: ${reasonOf(error)}`,
        error
      );
    })
  );

  await Promise.all(postCommitEffects);

  return result;
}

interface ArenaChallenge {
  challengerUserId: string;
  choice: string;
}

/** The challenge waiting at an arena, as submitArenaChallenge stored it. */
function parseChallenge(content: string): ArenaChallenge | null {
  const parsed: unknown = JSON.parse(content);
  if (
    typeof parsed === "object" &&
    parsed !== null &&
    "challengerUserId" in parsed &&
    typeof parsed.challengerUserId === "string" &&
    "choice" in parsed &&
    typeof parsed.choice === "string"
  ) {
    return { challengerUserId: parsed.challengerUserId, choice: parsed.choice };
  }
  return null;
}

/** @param requested 出拳；"random" 由系統代抽 */
export async function submitArenaChallenge(
  groupId: string,
  holderUserId: string,
  challengerUserId: string,
  requested: string
): Promise<{ accepted: false } | { accepted: true; updated: boolean }> {
  const choice = requested === "random" ? randomChoice() : requested;
  const redisKey = `${CHALLENGE_PREFIX}:${groupId}:${holderUserId}`;
  const challenge = JSON.stringify({ challengerUserId, choice });

  const queued = await redis.set(redisKey, challenge, {
    expiration: { type: "EX", value: CHALLENGE_TTL_SECONDS },
    condition: "NX",
  });

  if (queued === null) {
    const existing = await redis.get(redisKey);
    if (existing !== null && parseChallenge(existing)?.challengerUserId === challengerUserId) {
      // A plain SET drops the expiry, and the challenge would then hold the arena forever.
      await redis.set(redisKey, challenge, {
        expiration: { type: "EX", value: CHALLENGE_TTL_SECONDS },
      });
      return { accepted: true, updated: true };
    }
    return { accepted: false };
  }

  return { accepted: true, updated: false };
}

/**
 * 擂主出拳，取走排隊中的挑戰。
 * @param requested 擂主的出拳；"random" 由系統代抽
 * @returns null 表示沒有挑戰者
 */
export async function resolveArena(
  groupId: string,
  holderUserId: string,
  requested: string
): Promise<{ challengerUserId: string; challengerChoice: string; holderChoice: string } | null> {
  const holderChoice = requested === "random" ? randomChoice() : requested;

  const redisKey = `${CHALLENGE_PREFIX}:${groupId}:${holderUserId}`;
  const content = await redis.get(redisKey);

  if (content === null) {
    return null;
  }

  const challenge = parseChallenge(content);
  await redis.del(redisKey);
  if (!challenge) return null;

  return {
    challengerUserId: challenge.challengerUserId,
    challengerChoice: challenge.choice,
    holderChoice,
  };
}
