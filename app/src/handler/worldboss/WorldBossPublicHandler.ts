import type { Request, Response } from "express";
import * as AttackService from "../../service/worldboss/WorldBossAttackService";
import type { AttackRequest } from "../../service/worldboss/WorldBossAttackService";
import * as BattleService from "../../service/worldboss/WorldBossBattleService";
import * as EffectService from "../../service/worldboss/WorldBossEffectService";
import * as SeasonService from "../../service/worldboss/WorldBossSeasonService";
import type { BattleStatus } from "../../service/worldboss/WorldBossSeasonService";
import { ATTACK_COOLDOWN_SECONDS } from "../../service/worldboss/worldBossConfig";
import { canonicalPositiveInteger, canonicalUnsignedInteger } from "../../util/decimalInteger";
import { callerOf } from "../../util/sessionProfile";
import { fail, parseLeaderboardLimit, toApiDto } from "./worldBossApi";

// Group ids only. Rooms (R…) are not a supported announcement destination, so a
// room id is rejected at the trust boundary rather than silently ignored later.
const GROUP_ID = /^C[0-9a-f]{32}$/;

type RankingRow = Awaited<ReturnType<typeof SeasonService.getRanking>>[number];

function activeSeasonId(battle: BattleStatus | null): string | null {
  return battle ? canonicalPositiveInteger(battle.season.id) : null;
}

/** A group id is optional, but one that is given must be a group's. */
function parseGroupId(groupId: unknown): string | null {
  if (groupId === undefined || groupId === null) return null;
  if (typeof groupId !== "string" || !GROUP_ID.test(groupId)) throw fail("INVALID_GROUP_ID");
  return groupId;
}

/**
 * Ranking is scored by `total_score`; `total_damage` is deliberately not projected, so a
 * future extra column on the service row can never silently become the displayed score.
 */
function leaderboardRow(row: RankingRow): {
  user_id: string;
  display_name: string | null;
  total_score: string;
  ranking: number;
} {
  return {
    user_id: row.user_id,
    display_name: row.display_name,
    total_score: canonicalUnsignedInteger(row.total_score),
    ranking: row.ranking,
  };
}

export async function status(_req: Request, res: Response): Promise<void> {
  res.json(toApiDto(await SeasonService.getBattleStatus()));
}

export async function leaderboard(req: Request, res: Response): Promise<void> {
  const limit = parseLeaderboardLimit(req.query["limit"]);
  const battle = await SeasonService.getBattleStatus();
  const seasonId = activeSeasonId(battle);
  const [rows, tiers] = await Promise.all([
    seasonId !== null ? SeasonService.getRanking(seasonId, limit) : [],
    SeasonService.getRewardTiers(),
  ]);
  res.json(toApiDto({ seasonId, rows: rows.map(leaderboardRow), tiers }));
}

/**
 * Strictly the caller's own view: every read is keyed by `req.profile.userId`, and no
 * request input selects a subject.
 */
export async function me(req: Request, res: Response): Promise<void> {
  const { userId } = callerOf(req);
  const [battle, latestReward] = await Promise.all([
    SeasonService.getBattleStatus(),
    SeasonService.getLatestSettledResult(userId),
  ]);
  const seasonId = activeSeasonId(battle);
  let current = null;
  if (seasonId !== null) {
    const [stats, daily, effects, loadout] = await Promise.all([
      SeasonService.getUserSeasonStats(seasonId, userId),
      BattleService.getRemainingDailyCost(userId),
      EffectService.getSeasonHistory(seasonId, userId),
      AttackService.getLoadout(userId),
    ]);
    const ranking = await SeasonService.getUserRank(seasonId, stats.totalScore);
    current = {
      seasonId: stats.seasonId,
      totalScore: stats.totalScore,
      score: stats.score,
      damage: stats.damage,
      daily,
      jobKey: loadout.jobKey,
      level: loadout.level,
      ranking,
      // Same numbers the attack will charge (equipment cost_reduction included).
      costs: loadout.costs,
      cooldownSeconds: ATTACK_COOLDOWN_SECONDS,
      effects,
    };
  }
  res.json(toApiDto({ current, latestReward: latestReward ?? null }));
}

/**
 * The only attack entry point. Private response — it may carry the caller's own
 * quota, EXP and reward data because it never reaches a group.
 */
export async function attack(req: Request, res: Response): Promise<void> {
  const { userId, displayName } = callerOf(req);
  // Trust boundary: the round id, attack type and group id are the only client inputs. The
  // attack service validates the first two; the acting user is always `req.profile.userId`
  // — a body `userId` is never read.
  const body: unknown = req.body;
  const input: Partial<AttackRequest> = typeof body === "object" && body !== null ? body : {};
  const { roundId, attackType } = input;
  const groupId = parseGroupId(input.groupId);
  const { result, announcementQueued, latestReward } = await AttackService.attack({
    userId,
    roundId,
    attackType,
    groupId,
    displayName,
  });
  const [battle, consumedEffect] = await Promise.all([
    SeasonService.getBattleStatus().catch(() => null),
    EffectService.withSourceName(result.consumedEffect),
  ]);

  res.json(
    toApiDto({
      // Field-by-field on purpose: spreading the battle result would publish every
      // internal field the transaction happens to return, forever.
      attack: {
        // The attack went through, so the id is valid: answer it in canonical form.
        roundId: canonicalPositiveInteger(roundId),
        attackType,
        rawDamage: result.rawDamage,
        effectDamage: result.effectDamage,
        effectiveDamage: result.effectiveDamage,
        overkillDamage: result.overkillDamage,
        scoreGained: result.scoreGained,
        consumedEffect,
        createdEffect: result.createdEffect,
        cost: result.cost,
        cleared: result.cleared,
        cycleAdvanced: result.cycleAdvanced,
        attackedCycleNo: result.attackedCycleNo,
        cycleNo: result.cycleNo,
        round: result.round,
        boss: result.boss,
        rounds: result.rounds,
        levelResult: result.levelResult,
        seasonTotalScore: result.seasonTotalScore,
        seasonTotalDamage: result.seasonTotalDamage,
        daily: result.daily,
      },
      announcementQueued,
      latestReward,
      status: battle,
    })
  );
}
