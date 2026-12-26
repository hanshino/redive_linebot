import crypto from "node:crypto";
import * as UserModel from "../../model/user/User";
import type { SettledReward } from "../../model/worldboss/WorldBossSeasonReward";
import * as broadcastQueue from "../../util/broadcastQueue";
import { canonicalPositiveInteger } from "../../util/decimalInteger";
import { errorInfo } from "../../util/errorInfo";
import { DefaultLogger } from "../../util/logger";
import { redis } from "../../util/redis";
import { redisKeys } from "../../util/redisKeys";
import * as AchievementEngineService from "../achievement/AchievementEngineService";
import * as EquipmentService from "../inventory/EquipmentService";
import * as MinigameService from "../job/MinigameService";
import * as RPGCharacterService from "../job/RPGCharacterService";
import * as BattleService from "./WorldBossBattleService";
import type { AttackResult } from "./WorldBossBattleService";
import * as SeasonService from "./WorldBossSeasonService";
import { ATTACK_COOLDOWN_SECONDS, PER_HIT_EXP } from "./worldBossConfig";

type AttackType = "standard" | "skill";
const ATTACK_TYPES: ReadonlySet<unknown> = new Set<AttackType>(["standard", "skill"]);
// The standard attack has no per-job skill definition to draw a cost from, so it is a
// flat constant shared by every job. Callers read it through getLoadout(), so nothing
// outside this file needs to hardcode "10" again.
const STANDARD_ATTACK_BASE_COST = 10;
// LINE group ids start with C. Multi-person rooms (R) are deliberately out of
// scope: the world boss board is a group feature, so a room id is not a valid
// announcement destination.
const GROUP_ID = /^C[0-9a-f]{32}$/;
const FALLBACK_DISPLAY_NAME = "未知玩家";
// A player who never picked a job attacks as a level 1 adventurer.
const DEFAULT_PROGRESS: Progress = Object.freeze({ level: 1, job_key: "adventurer" });

// Compare-and-delete. A plain DEL would let a late release wipe the reservation of
// the *next* attack this user already made, handing them a free extra hit.
const RELEASE_COOLDOWN_LUA =
  'if redis.call("GET", KEYS[1]) == ARGV[1] then return redis.call("DEL", KEYS[1]) else return 0 end';

// Errors the battle transaction raises before it writes anything at all, so the
// attempt provably consumed no attack and must not consume the cooldown either.
const NO_ATTACK_CODES: ReadonlySet<unknown> = new Set([
  "ROUND_STALE",
  "ROUND_CLEARED",
  "DAILY_LIMIT_EXCEEDED",
]);

interface Progress {
  level: number | null;
  job_key: string;
}

interface Bonuses {
  atk_percent?: unknown;
  cost_reduction?: unknown;
  exp_bonus?: unknown;
}

interface Fighter {
  progress: Progress;
  bonuses: Bonuses | null | undefined;
}

export interface AttackCosts {
  standardCost: number;
  skillCost: number;
  skillName: string;
  skillDescription: string;
}

export interface Loadout {
  jobKey: string;
  level: number;
  costs: AttackCosts;
}

/** Straight from a request: nothing in it is trusted before validateAttackArgs. */
export interface AttackRequest {
  userId: unknown;
  roundId: unknown;
  attackType: unknown;
  groupId?: unknown;
  displayName?: unknown;
}

interface ValidTarget {
  userId: string;
  canonicalRoundId: string;
  attackType: AttackType;
}

export interface AttackOutcome {
  result: AttackResult;
  announcementQueued: boolean;
  latestReward: SettledReward | null;
}

/** The part of an attack result that a clear announcement reads. */
type ClearedAttack = Pick<AttackResult, "attackedCycleNo" | "cycleAdvanced"> & {
  boss: Pick<AttackResult["boss"], "position" | "name">;
};

function isAttackType(value: unknown): value is AttackType {
  return ATTACK_TYPES.has(value);
}

function fail(code: string): Error & { code: string } {
  return Object.assign(new Error(code), { code });
}

function nonNegativeFinite(value: unknown): number {
  return Math.max(0, Number(value) || 0);
}

function attackInput({ progress, bonuses, attackType }: Fighter & { attackType: AttackType }): {
  rawDamage: number;
  jobKey: string;
  cost: number;
  exp: number;
} {
  const character = RPGCharacterService.make(progress.job_key, { level: progress.level });
  const isSkill = attackType === "skill";
  const baseDamage = isSkill ? character.getSkillOneDamage() : character.getStandardDamage();
  const baseCost = isSkill ? character.skillOne.cost : STANDARD_ATTACK_BASE_COST;
  const atkPercent = nonNegativeFinite(bonuses?.atk_percent);
  const costReduction = nonNegativeFinite(bonuses?.cost_reduction);
  const expBonus = nonNegativeFinite(bonuses?.exp_bonus);

  return {
    rawDamage: Math.floor(baseDamage * (1 + atkPercent)),
    jobKey: progress.job_key,
    cost: Math.max(1, baseCost - costReduction),
    exp: PER_HIT_EXP + expBonus,
  };
}

/**
 * Per-user standard/skill attack costs after equipment cost_reduction, plus the
 * job's skill display name.
 */
function resolveCosts(progress: Progress, bonuses: Fighter["bonuses"]): AttackCosts {
  const character = RPGCharacterService.make(progress.job_key, { level: progress.level });
  const costReduction = nonNegativeFinite(bonuses?.cost_reduction);
  return {
    standardCost: Math.max(1, STANDARD_ATTACK_BASE_COST - costReduction),
    skillCost: Math.max(1, character.skillOne.cost - costReduction),
    skillName: character.skillOne.name,
    skillDescription: character.skillOne.description,
  };
}

/** What a player's attack is computed from: their job progress and equipment bonuses. */
async function loadFighter(userId: string): Promise<Fighter> {
  const [storedProgress, bonuses] = await Promise.all([
    MinigameService.findByUserId(userId),
    EquipmentService.getEquipmentBonuses(userId),
  ]);
  return { progress: storedProgress ?? DEFAULT_PROGRESS, bonuses };
}

/**
 * A player's loadout: the job and level they attack with and what each attack type costs
 * them (equipment cost_reduction included). Everything that shows or spends attack cost —
 * the board, the home page, the auto-attack settings and the auto-attack cron — reads it
 * here, so no caller can compute a different number than the attack itself charges.
 */
export async function getLoadout(userId: string): Promise<Loadout> {
  const { progress, bonuses } = await loadFighter(userId);
  return {
    jobKey: progress.job_key,
    level: progress.level ?? 1,
    costs: resolveCosts(progress, bonuses),
  };
}

/**
 * The authenticated session name is the only name we can trust; the user table is a
 * best-effort fallback. LINE's profile APIs are deliberately not called — an
 * announcement must never depend on an outbound request succeeding.
 */
async function resolveDisplayName(userId: string, profileDisplayName: unknown): Promise<string> {
  const trusted = typeof profileDisplayName === "string" ? profileDisplayName.trim() : "";
  if (trusted !== "") return trusted;
  const stored = await UserModel.getProfile(userId).catch(() => null);
  const storedName: unknown = stored?.displayName;
  const name = typeof storedName === "string" ? storedName.trim() : "";
  return name === "" ? FALLBACK_DISPLAY_NAME : name;
}

/**
 * A client-supplied group id is only an assertion about where the player is looking.
 * It survives only if it is exactly the group the server last saw this user speak in;
 * there is deliberately no "fall back to the last known group" path, because that
 * would let any authenticated caller broadcast into a group they never named.
 */
async function verifiedGroupId(userId: string, groupId: unknown): Promise<string | null> {
  if (typeof groupId !== "string" || !GROUP_ID.test(groupId)) return null;
  const lastGroupId = await redis.get(redisKeys.chatLastGroup(userId));
  return lastGroupId === groupId ? groupId : null;
}

/**
 * The one wording of "a boss was cleared", for every group message that says it.
 * Public facts only: who attacked, which boss, which cycle. No quota, EXP, reward,
 * ledger or personal accumulated damage may appear in a group message.
 */
export function clearText(displayName: string, result: ClearedAttack): string {
  const { name } = result.boss;
  const position = String(result.boss.position);
  const cycle = String(result.attackedCycleNo);
  return result.cycleAdvanced
    ? `${displayName} 擊破第 ${cycle} 輪最後一隻王「${position} 號 ${name}」，本周回五王全滅！`
    : `${displayName} 擊破了第 ${cycle} 輪 ${position} 號王「${name}」！`;
}

async function announceClear({
  userId,
  groupId,
  displayName,
  result,
}: {
  userId: string;
  groupId: unknown;
  displayName: unknown;
  result: AttackResult;
}): Promise<boolean> {
  if (!result.cleared) return false;
  const destination = await verifiedGroupId(userId, groupId);
  if (destination === null) return false;

  const name = await resolveDisplayName(userId, displayName);
  return await broadcastQueue.pushEvent(destination, {
    type: "world_boss_clear",
    userId,
    text: clearText(name, result),
    payload: {
      cycleNo: result.attackedCycleNo,
      position: result.boss.position,
      cycleAdvanced: result.cycleAdvanced,
    },
  });
}

/**
 * Compare-and-delete the cooldown we own. Never throws: failing to release only costs
 * the player the rest of a 5 second window, while propagating would replace the real
 * domain error with a Redis error.
 */
async function releaseCooldown(key: string, token: string): Promise<void> {
  try {
    await redis.eval(RELEASE_COOLDOWN_LUA, { keys: [key], arguments: [token] });
  } catch (error) {
    DefaultLogger.warn("[world-boss-attack] cooldown release failed", {
      key,
      reason: errorInfo(error).message,
    });
  }
}

/**
 * The one validation of the round id and attack type, shared by both entry points: no
 * transport checks them again. Kept separate from the cooldown reservation so the cron
 * path (`autoAttack`) can reuse the exact same validation without touching Redis at all.
 */
function validateAttackArgs({ userId, roundId, attackType }: AttackRequest): ValidTarget {
  if (typeof userId !== "string" || userId === "") throw fail("INVALID_USER");
  if (!isAttackType(attackType)) throw fail("INVALID_ATTACK_TYPE");
  try {
    return { userId, canonicalRoundId: canonicalPositiveInteger(roundId), attackType };
  } catch {
    throw fail("INVALID_ROUND_ID");
  }
}

/**
 * The actual attack: damage/cost/exp computation, the BattleService transaction, and
 * every post-commit side effect (announcement, achievement, latest reward). Contains
 * no cooldown logic of its own — `onNoAttackError` is an optional hook the caller can
 * use to give back a reservation it made, so this function stays identical whether or
 * not a cooldown wraps it.
 *
 * The daily quota is deliberately NOT prechecked here: BattleService re-computes it
 * inside the row lock and is the only authority, so a precheck would be a second
 * non-authoritative copy of the rule plus an extra round trip.
 */
async function performAttack({
  userId,
  canonicalRoundId,
  attackType,
  groupId,
  displayName,
  onNoAttackError,
}: ValidTarget & {
  groupId: unknown;
  displayName: unknown;
  onNoAttackError?: () => Promise<void>;
}): Promise<AttackOutcome> {
  const { progress, bonuses } = await loadFighter(userId);
  const { rawDamage, jobKey, cost, exp } = attackInput({ progress, bonuses, attackType });

  let result: AttackResult;
  try {
    result = await BattleService.attack({
      userId,
      attackType,
      roundId: canonicalRoundId,
      rawDamage,
      jobKey,
      cost,
      exp,
    });
  } catch (error) {
    if (onNoAttackError && NO_ATTACK_CODES.has(errorInfo(error).code)) {
      await onNoAttackError();
    }
    throw error;
  }

  // Everything below runs after the attack transaction committed. None of it may throw
  // a persisted attack away, so each side effect degrades instead of propagating.
  let announcementQueued = false;
  try {
    announcementQueued = await announceClear({ userId, groupId, displayName, result });
  } catch (error) {
    DefaultLogger.warn("[world-boss-attack] clear announcement failed", {
      userId,
      roundId: canonicalRoundId,
      reason: errorInfo(error).message,
    });
  }

  // LIFF has no LINE context, so unlocks are recorded but never announced here.
  await AchievementEngineService.evaluate(userId, "boss_attack", { feature: "world_boss" }).catch(
    () => undefined
  );
  const latestReward = await SeasonService.getLatestSettledResult(userId).catch(() => null);

  return { result, announcementQueued, latestReward: latestReward ?? null };
}

/**
 * The single application seam for a player-initiated world boss attack (HTTP `/api`
 * only — see `app/src/controller/worldboss/WorldBossController.ts` and
 * `app/src/handler/worldboss/WorldBossPublicHandler.ts`, both of which only ever call this function).
 * Identity, damage, cost, exp, cooldown and the announcement decision live here so no
 * transport can drift from another.
 */
export async function attack(request: AttackRequest): Promise<AttackOutcome> {
  const target = validateAttackArgs(request);

  // ponytail: chose option (b) — reserve first, release on provably-no-attack errors.
  // Option (a), reserving after target validation, cannot work: target validation only
  // exists inside BattleService's transaction, so moving the reservation past it would
  // leave the transaction itself unguarded and let a tap burst open concurrent
  // transactions — trading a UX annoyance for a load hole. The reservation therefore
  // stays an atomic NX in front of all work, and the two rejections a player can hit by
  // tapping a stale card (plus the quota rejection) give it back with an ownership-token
  // compare-and-delete. ROUND_NOT_FOUND / SEASON_ENDED / NO_ACTIVE_SEASON keep the
  // cooldown on purpose: those come from a client sending ids it was never shown.
  const cooldownKey = redisKeys.worldBossCooldown(target.userId);
  const cooldownToken = crypto.randomUUID();
  const cooldownReserved = await redis.set(cooldownKey, cooldownToken, {
    expiration: { type: "EX", value: ATTACK_COOLDOWN_SECONDS },
    condition: "NX",
  });
  if (cooldownReserved === null) throw fail("ATTACK_COOLDOWN");

  return await performAttack({
    ...target,
    groupId: request.groupId,
    displayName: request.displayName,
    onNoAttackError: () => releaseCooldown(cooldownKey, cooldownToken),
  });
}

/**
 * The cron-only counterpart of `attack()`. Used exclusively by
 * `WorldBossAutoAttackService` (the 23:30 Asia/Taipei cron) to spend a subscriber's
 * remaining daily quota without the player-facing 5 second Redis cooldown — a scripted
 * loop attacking many times per user in one run is the intended behaviour here, not a
 * client tapping too fast. No HTTP/postback input reaches this function: every caller
 * in `app/src/controller/**` and `app/src/handler/**` uses `attack()` above instead.
 *
 * Never announces into a group (the caller never passes `groupId`) and identical
 * validation/BattleService/achievement/reward semantics to `attack()`.
 */
export async function autoAttack(
  request: Pick<AttackRequest, "userId" | "roundId" | "attackType">
): Promise<AttackOutcome> {
  return await performAttack({
    ...validateAttackArgs(request),
    groupId: null,
    displayName: null,
  });
}

export const _internal = {
  attackInput,
  resolveCosts,
  nonNegativeFinite,
  resolveDisplayName,
  verifiedGroupId,
  clearText,
};
