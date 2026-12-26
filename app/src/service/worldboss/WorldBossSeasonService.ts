import * as Title from "../../model/achievement/Title";
import * as UserModel from "../../model/user/User";
import * as UserTitle from "../../model/achievement/UserTitle";
import * as WorldBossContribution from "../../model/worldboss/WorldBossContribution";
import type { SeasonDamageStats } from "../../model/worldboss/WorldBossContribution";
import * as WorldBossRound from "../../model/worldboss/WorldBossRound";
import type { RoundWithBoss } from "../../model/worldboss/WorldBossRound";
import * as WorldBossRoundEffect from "../../model/worldboss/WorldBossRoundEffect";
import type { PendingCounts } from "../../model/worldboss/WorldBossRoundEffect";
import * as WorldBossScoreEvent from "../../model/worldboss/WorldBossScoreEvent";
import type { RankingRow, ScoreByKind } from "../../model/worldboss/WorldBossScoreEvent";
import * as WorldBossSeason from "../../model/worldboss/WorldBossSeason";
import type { Season, SeasonChanges } from "../../model/worldboss/WorldBossSeason";
import * as WorldBossSeasonBoss from "../../model/worldboss/WorldBossSeasonBoss";
import type { RosterEntry } from "../../model/worldboss/WorldBossSeasonBoss";
import * as WorldBossSeasonReward from "../../model/worldboss/WorldBossSeasonReward";
import type { SeasonReward, SettledReward } from "../../model/worldboss/WorldBossSeasonReward";
import { transaction, type Id, type Transaction } from "../../model/queryBuilder";
import { canonicalPositiveInteger, canonicalUnsignedInteger } from "../../util/decimalInteger";
import { errorInfo } from "../../util/errorInfo";
import { optionalText } from "../../util/optionalText";
import * as StoneLedgerService from "../stone/StoneLedgerService";
import { createBattleService, type Cycle } from "./WorldBossBattleService";
import { SEASON_REWARDS } from "./worldBossConfig";

const MAX_OPEN_ATTEMPTS = 2;
const ROSTER_SIZE = WorldBossSeasonBoss.ROSTER_SIZE;
const SEASON_ACTIVE_UNIQUE = /uq_wbs_active_slot/;
const SEASON_REWARD_UNIQUE = /uq_wbsr_season_user/;

/** What an admin sends. Every field is validated here, not assumed. */
export interface SeasonInput {
  name?: unknown;
  announcement?: unknown;
  end_time?: unknown;
  boss_ids?: unknown;
}

type SeasonPatch = Pick<SeasonChanges, "name" | "announcement" | "end_time">;

export interface OpenedSeason extends Cycle {
  seasonId: Id;
  roster: RosterEntry[];
}

export interface BattleStatus {
  season: Season;
  cycleNo: number;
  rounds: (RoundWithBoss & { pending_effects: PendingCounts })[];
  ended: boolean;
}

export interface UserSeasonStats {
  seasonId: string;
  totalScore: string;
  score: ScoreByKind;
  damage: SeasonDamageStats;
}

export interface RewardTier {
  minRank: number;
  maxRank: number;
  stone: number;
  titleName: string | null;
}

export interface SettlementResult {
  seasonId: string;
  contributors: number;
  rewarded: number;
  zeroTier: number;
}

type RankedContributor = RankingRow & { total_damage: string };

interface Reward {
  stone: number;
  title_key: string | null;
}

/** Points inside a season change where a test can wait or fail. What a hook returns is awaited. */
export interface SeasonHooks {
  beforeOpenMutation: (event: { attempt: number; trx: Transaction; season: Season }) => unknown;
  beforePayment: (event: {
    trx: Transaction;
    season: Season;
    userId: string;
    ranking: number;
    ledger: SeasonReward;
  }) => unknown;
}

export interface SeasonServiceOptions {
  activeSlot?: number;
  clock?: () => Date;
  hooks?: Partial<SeasonHooks>;
}

export interface SeasonService {
  listSeasons: () => Promise<(Season & { roster: RosterEntry[] })[]>;
  createSeason: (input: SeasonInput | null | undefined) => Promise<number>;
  updateSeason: (id: Id, input: SeasonInput | null | undefined) => Promise<Id>;
  deleteSeason: (id: Id) => Promise<Id>;
  openSeason: (id: Id) => Promise<OpenedSeason>;
  getBattleStatus: () => Promise<BattleStatus | null>;
  getSeasonRoster: (seasonId: Id) => Promise<RosterEntry[]>;
  getRanking: (
    seasonId: Id,
    limit: number
  ) => Promise<(RankingRow & { display_name: string | null })[]>;
  getUserTotalDamage: (seasonId: Id, userId: string) => Promise<string>;
  getUserSeasonStats: (seasonId: Id, userId: string) => Promise<UserSeasonStats>;
  getUserRank: (seasonId: Id, totalScore: string | null | undefined) => Promise<number | null>;
  getRewardTiers: () => Promise<RewardTier[]>;
  getLatestSettledResult: (userId: string) => Promise<SettledReward | undefined>;
  settleSeason: (id: Id) => Promise<SettlementResult>;
  settleExpiredSeasons: () => Promise<SettlementResult[]>;
}

function fail(code: string): Error & { code: string } {
  return Object.assign(new Error(code), { code });
}

function dateValue(value: unknown): Date | null {
  if (value === "") return null;
  if (!(value instanceof Date) && typeof value !== "string" && typeof value !== "number") {
    return null;
  }
  const parsed = new Date(value);
  return Number.isFinite(parsed.getTime()) ? parsed : null;
}

function normalizeName(value: unknown): string {
  if (typeof value !== "string") throw fail("INVALID_NAME");
  const name = value.trim();
  if (!name || name.length > 64) throw fail("INVALID_NAME");
  return name;
}

/**
 * A season roster is exactly ROSTER_SIZE distinct bosses; array order fixes positions 1..N.
 */
function normalizeBossIds(value: unknown): string[] {
  if (!Array.isArray(value) || value.length !== ROSTER_SIZE) throw fail("INVALID_ROSTER_SIZE");
  const ids = value.map((candidate: unknown) => {
    try {
      return canonicalPositiveInteger(candidate);
    } catch {
      throw fail("INVALID_ROSTER_BOSS_ID");
    }
  });
  if (new Set(ids).size !== ROSTER_SIZE) throw fail("DUPLICATE_ROSTER_BOSS");
  return ids;
}

function normalizeSeasonInput(
  input: SeasonInput | null | undefined,
  now: Date
): { payload: { name: string; announcement: string | null; end_time: Date }; bossIds: string[] } {
  if (!input || typeof input !== "object") throw fail("INVALID_NAME");
  const endTime = dateValue(input.end_time);
  if (!endTime || endTime.getTime() <= now.getTime()) throw fail("INVALID_END_TIME");
  return {
    payload: {
      name: normalizeName(input.name),
      announcement: optionalText(input.announcement),
      end_time: endTime,
    },
    bossIds: normalizeBossIds(input.boss_ids),
  };
}

function normalizeSeasonPatch(
  input: SeasonInput | null | undefined,
  now: Date,
  persisted: Season
): { patch: SeasonPatch; bossIds: string[] | null } {
  const given = input ?? {};
  const patch: SeasonPatch = {};
  let bossIds: string[] | null = null;
  if (Object.hasOwn(given, "name")) patch.name = normalizeName(given.name);
  if (Object.hasOwn(given, "announcement")) {
    patch.announcement = optionalText(given.announcement);
  }
  if (Object.hasOwn(given, "end_time")) {
    const endTime = dateValue(given.end_time);
    if (!endTime || endTime.getTime() <= now.getTime()) throw fail("INVALID_END_TIME");
    patch.end_time = endTime;
  }
  if (Object.hasOwn(given, "boss_ids")) bossIds = normalizeBossIds(given.boss_ids);
  if (!Object.keys(patch).length && !bossIds) return { patch, bossIds };
  normalizeName(patch.name ?? persisted.name);
  const effectiveEndTime = dateValue(patch.end_time ?? persisted.end_time);
  if (!effectiveEndTime || effectiveEndTime.getTime() <= now.getTime()) {
    throw fail("INVALID_END_TIME");
  }
  return { patch, bossIds };
}

export function isEnded(season: { end_time?: unknown } | null | undefined, now: Date): boolean {
  const endTime = dateValue(season?.end_time);
  return !endTime || now.getTime() >= endTime.getTime();
}

function knownUnique(error: unknown, pattern: RegExp): boolean {
  const { code, sqlMessage, message } = errorInfo(error);
  return code === "ER_DUP_ENTRY" && pattern.test(`${sqlMessage} ${message ?? ""}`);
}

function isDeadlock(error: unknown): boolean {
  return errorInfo(error).code === "ER_LOCK_DEADLOCK";
}

function rewardFor(ranking: number): Reward {
  const tier = SEASON_REWARDS.find(
    candidate => ranking >= candidate.min_rank && ranking <= candidate.max_rank
  );
  return tier ? { stone: tier.stone, title_key: tier.title_key } : { stone: 0, title_key: null };
}

/**
 * 名次由 total_score 決定，但 ledger 兩個統計欄位都要核對：只比對其中一個，另一個被寫錯
 * 或被舊版流程寫入時會靜默通過。
 */
function ledgerMatches(ledger: SeasonReward, row: RankedContributor, reward: Reward): boolean {
  return (
    ledger.user_id === row.user_id &&
    ledger.ranking === row.ranking &&
    ledger.total_score !== null &&
    canonicalUnsignedInteger(ledger.total_score) === row.total_score &&
    canonicalUnsignedInteger(ledger.total_damage) === row.total_damage &&
    ledger.stone_amount === reward.stone &&
    (ledger.title_key === "" ? null : ledger.title_key) === reward.title_key
  );
}

export function settlementResult(
  seasonId: Id,
  contributors: number,
  rewarded: number,
  zeroTier: number
): SettlementResult {
  return { seasonId: canonicalUnsignedInteger(seasonId), contributors, rewarded, zeroTier };
}

/**
 * 結算用的完整名次：名次與 total_score 來自 score event，total_damage 另外從 contribution
 * 聚合後貼上，兩者都要寫進 ledger。
 *
 * 名單以 score event 為準。理論上每個受益者在同賽季都至少有一筆 contribution（assist 的
 * 受益者必須先出手才留得下效果），但 legacy backfill 只搬了 `damage > 0` 的列，所以打出
 * 0 傷害的 v1 玩家不在榜上 —— 他分數本來就是 0，屬於 zero tier，不影響任何獎勵。反向的
 * 缺漏則以 "0" 補齊，不讓 ledger 寫入 undefined。
 */
async function scoreRankingWithDamage(
  seasonId: Id,
  trx: Transaction
): Promise<RankedContributor[]> {
  const [ranking, damageByUser] = await Promise.all([
    WorldBossScoreEvent.seasonRankingAll(seasonId, trx),
    WorldBossContribution.seasonDamageByUser(seasonId, trx),
  ]);
  return ranking.map(row => ({ ...row, total_damage: damageByUser.get(row.user_id) ?? "0" }));
}

export function createSeasonService({
  activeSlot = 1,
  clock = () => new Date(),
  hooks = {},
}: SeasonServiceOptions = {}): SeasonService {
  if (activeSlot !== 1) throw fail("INVALID_ACTIVE_SLOT");
  const beforeOpenMutation = hooks.beforeOpenMutation ?? (() => undefined);
  const beforePayment = hooks.beforePayment ?? (() => undefined);
  const battleService = createBattleService({ activeSlot, clock });

  function serviceNow(): Date {
    const now = clock();
    if (!(now instanceof Date) || !Number.isFinite(now.getTime())) throw fail("INVALID_DATE");
    return new Date(now.getTime());
  }

  async function listSeasons(): Promise<(Season & { roster: RosterEntry[] })[]> {
    const seasons = await WorldBossSeason.list();
    return await Promise.all(
      seasons.map(async season => ({ ...season, roster: await getSeasonRoster(season.id) }))
    );
  }

  async function createSeason(input: SeasonInput | null | undefined): Promise<number> {
    const { payload, bossIds } = normalizeSeasonInput(input, serviceNow());
    return await transaction(async trx => {
      const id = await WorldBossSeason.insert(trx, {
        ...payload,
        status: "draft",
        active_slot: null,
        start_time: null,
        settled_at: null,
      });
      await WorldBossSeasonBoss.replaceForSeason(trx, id, bossIds);
      return id;
    });
  }

  async function updateSeason(id: Id, input: SeasonInput | null | undefined): Promise<Id> {
    return await transaction(async trx => {
      const season = await WorldBossSeason.findForUpdate(id, trx);
      if (!season) throw fail("SEASON_NOT_FOUND");
      if (season.status !== "draft") throw fail("SEASON_NOT_DRAFT");
      const { patch, bossIds } = normalizeSeasonPatch(input, serviceNow(), season);
      if (Object.keys(patch).length > 0) await WorldBossSeason.update(trx, id, patch);
      if (bossIds) await WorldBossSeasonBoss.replaceForSeason(trx, id, bossIds);
      return id;
    });
  }

  async function deleteSeason(id: Id): Promise<Id> {
    return await transaction(async trx => {
      const season = await WorldBossSeason.findForUpdate(id, trx);
      if (!season) throw fail("SEASON_NOT_FOUND");
      if (season.status !== "draft") throw fail("SEASON_NOT_DRAFT");
      await WorldBossSeason.remove(trx, id);
      return id;
    });
  }

  async function openAttempt(id: Id, attempt: number): Promise<OpenedSeason> {
    return await transaction(async trx => {
      const season = await WorldBossSeason.findForUpdate(id, trx);
      if (!season) throw fail("SEASON_NOT_FOUND");
      if (season.status !== "draft") throw fail("SEASON_NOT_DRAFT");
      const now = serviceNow();
      const endTime = dateValue(season.end_time);
      if (!endTime || endTime.getTime() <= now.getTime()) throw fail("INVALID_END_TIME");
      if (await WorldBossSeason.findActive(activeSlot, trx)) {
        throw fail("ANOTHER_SEASON_ACTIVE");
      }
      // Re-snapshot so the season freezes the catalog values that were true at open time.
      const roster = await WorldBossSeasonBoss.refreshSnapshot(trx, id);
      if (roster.length !== ROSTER_SIZE) throw fail("INVALID_SEASON_ROSTER");
      await beforeOpenMutation({ attempt, trx, season });
      await WorldBossSeason.update(trx, id, {
        status: "active",
        active_slot: activeSlot,
        start_time: now,
      });
      const cycle = await battleService.openCycle(trx, id, 1);
      return { seasonId: id, roster, cycleNo: cycle.cycleNo, rounds: cycle.rounds };
    });
  }

  async function openSeason(id: Id): Promise<OpenedSeason> {
    for (let attempt = 1; ; attempt += 1) {
      try {
        return await openAttempt(id, attempt);
      } catch (error) {
        const deadlock = isDeadlock(error);
        if (deadlock && attempt < MAX_OPEN_ATTEMPTS) continue;
        const lostRace = deadlock || knownUnique(error, SEASON_ACTIVE_UNIQUE);
        if (lostRace && (await WorldBossSeason.findActive(activeSlot))) {
          throw fail("ANOTHER_SEASON_ACTIVE");
        }
        throw error;
      }
    }
  }

  async function getBattleStatus(): Promise<BattleStatus | null> {
    const season = await WorldBossSeason.findActive(activeSlot);
    if (!season) return null;
    const ended = isEnded(season, serviceNow());
    const { cycleNo, rounds } = await WorldBossRound.listCurrentCycle(season.id);
    const pendingByRound = await WorldBossRoundEffect.countPendingByRounds(
      rounds.map(round => round.id)
    );
    return {
      season,
      cycleNo,
      rounds: rounds.map(round => ({
        ...round,
        pending_effects:
          round.cleared_at || BigInt(round.current_hp) === 0n
            ? { banner: 0, seal: 0 }
            : (pendingByRound.get(String(round.id)) ?? { banner: 0, seal: 0 }),
      })),
      ended,
    };
  }

  async function getSeasonRoster(seasonId: Id): Promise<RosterEntry[]> {
    return await WorldBossSeasonBoss.listBySeason(seasonId);
  }

  async function getRanking(
    seasonId: Id,
    limit: number
  ): Promise<(RankingRow & { display_name: string | null })[]> {
    const ranking = await WorldBossScoreEvent.seasonRanking(seasonId, limit);
    const nameByUserId: ReadonlyMap<unknown, unknown> = await UserModel.getDisplayNames(
      ranking.map(row => row.user_id)
    );
    return ranking.map(row => {
      const name = nameByUserId.get(row.user_id);
      return { ...row, display_name: typeof name === "string" ? name : null };
    });
  }

  async function getUserTotalDamage(seasonId: Id, userId: string): Promise<string> {
    return await WorldBossContribution.sumSeasonDamage(seasonId, userId);
  }

  /**
   * 個人賽季統計。分數來自 score event、傷害來自 contribution —— 兩者在 v2 之後是不同的
   * 帳本，不可互相推導。v1 舊資料（raw_damage IS NULL）不計入 damage.raw / effect /
   * overkill，詳見 WorldBossContribution.seasonDamageStats。
   */
  async function getUserSeasonStats(seasonId: Id, userId: string): Promise<UserSeasonStats> {
    const [totalScore, score, damage] = await Promise.all([
      WorldBossScoreEvent.sumSeasonScore(seasonId, userId),
      WorldBossScoreEvent.seasonScoreByKind(seasonId, userId),
      WorldBossContribution.seasonDamageStats(seasonId, userId),
    ]);
    return { seasonId: canonicalUnsignedInteger(seasonId), totalScore, score, damage };
  }

  /** 自己的名次；還沒有分數就是 null（不在榜上）。 */
  async function getUserRank(
    seasonId: Id,
    totalScore: string | null | undefined
  ): Promise<number | null> {
    if (totalScore === null || totalScore === undefined || totalScore === "") return null;
    if (canonicalUnsignedInteger(totalScore) === "0") return null;
    return await WorldBossScoreEvent.seasonRankOf(seasonId, totalScore);
  }

  /** 賽季名次獎勵（設定檔），附上稱號名稱給前台顯示。 */
  async function getRewardTiers(): Promise<RewardTier[]> {
    const titles = await Title.listNamesByKeys(
      SEASON_REWARDS.map(tier => tier.title_key).filter(key => key !== null)
    );
    const nameByKey = new Map(titles.map(title => [title.key, title.name]));
    return SEASON_REWARDS.map(tier => ({
      minRank: tier.min_rank,
      maxRank: tier.max_rank,
      stone: tier.stone,
      titleName: tier.title_key === null ? null : (nameByKey.get(tier.title_key) ?? null),
    }));
  }

  async function getLatestSettledResult(userId: string): Promise<SettledReward | undefined> {
    return await WorldBossSeasonReward.findLatestSettledByUser(userId);
  }

  async function lockOrCreateLedger(
    trx: Transaction,
    seasonId: Id,
    row: RankedContributor,
    reward: Reward
  ): Promise<SeasonReward> {
    let ledger = await WorldBossSeasonReward.findForUpdate(seasonId, row.user_id, trx);
    if (ledger) {
      if (!ledgerMatches(ledger, row, reward)) throw fail("SETTLEMENT_INCOMPLETE");
      return ledger;
    }
    try {
      await WorldBossSeasonReward.insert(trx, {
        season_id: seasonId,
        user_id: row.user_id,
        ranking: row.ranking,
        total_score: row.total_score,
        total_damage: row.total_damage,
        stone_amount: reward.stone,
        title_key: reward.title_key,
        paid_at: null,
      });
    } catch (error) {
      if (!knownUnique(error, SEASON_REWARD_UNIQUE)) throw error;
    }
    ledger = await WorldBossSeasonReward.findForUpdate(seasonId, row.user_id, trx);
    if (!ledger || !ledgerMatches(ledger, row, reward)) throw fail("SETTLEMENT_INCOMPLETE");
    return ledger;
  }

  async function payLedger(
    trx: Transaction,
    season: Season,
    row: RankedContributor,
    ledger: SeasonReward,
    paidAt: Date
  ): Promise<void> {
    if (ledger.paid_at) return;
    await beforePayment({ trx, season, userId: row.user_id, ranking: row.ranking, ledger });
    if (ledger.stone_amount > 0) {
      await StoneLedgerService.grant({
        userId: row.user_id,
        amount: ledger.stone_amount,
        kind: "worldboss_season_reward",
        ref: season.id,
        trx,
      });
    }
    if (ledger.title_key !== null && ledger.title_key !== "") {
      const title = await Title.findByKey(ledger.title_key, trx);
      if (!title) throw fail("SETTLEMENT_INCOMPLETE");
      await UserTitle.grantByPlatformId(row.user_id, title.id, trx);
    }
    await WorldBossSeasonReward.markPaid(trx, ledger.id, paidAt);
  }

  async function settleSeason(id: Id): Promise<SettlementResult> {
    return await transaction(async trx => {
      const season = await WorldBossSeason.findForUpdate(id, trx);
      if (!season) throw fail("SEASON_NOT_FOUND");
      const now = serviceNow();
      if (season.status !== "active" || !isEnded(season, now)) {
        throw fail("SEASON_NOT_EXPIRED");
      }
      const ranking = await scoreRankingWithDamage(season.id, trx);
      let rewarded = 0;
      let zeroTier = 0;
      // Paid in the 帳本's lock order, not rank order: see StoneLedgerService.inLockOrder.
      for (const row of StoneLedgerService.inLockOrder(ranking)) {
        const reward = rewardFor(row.ranking);
        if (reward.stone > 0 || reward.title_key !== null) rewarded += 1;
        else zeroTier += 1;
        const ledger = await lockOrCreateLedger(trx, season.id, row, reward);
        await payLedger(trx, season, row, ledger, now);
      }
      const ledgers = await WorldBossSeasonReward.listBySeason(season.id, trx);
      const expectedByUser = new Map(
        ranking.map(row => [row.user_id, { row, reward: rewardFor(row.ranking) }])
      );
      if (
        ledgers.length !== ranking.length ||
        ledgers.some(ledger => {
          const expected = expectedByUser.get(ledger.user_id);
          return (
            !expected || !ledger.paid_at || !ledgerMatches(ledger, expected.row, expected.reward)
          );
        })
      ) {
        throw fail("SETTLEMENT_INCOMPLETE");
      }
      await WorldBossSeason.update(trx, season.id, {
        status: "settled",
        active_slot: null,
        settled_at: now,
      });
      return settlementResult(season.id, ranking.length, rewarded, zeroTier);
    });
  }

  async function settleExpiredSeasons(): Promise<SettlementResult[]> {
    const seasons = await WorldBossSeason.findSettleable(serviceNow(), activeSlot);
    const results: SettlementResult[] = [];
    for (const season of seasons) results.push(await settleSeason(season.id));
    return results;
  }

  return {
    listSeasons,
    createSeason,
    updateSeason,
    deleteSeason,
    openSeason,
    getBattleStatus,
    getSeasonRoster,
    getRanking,
    getUserTotalDamage,
    getUserSeasonStats,
    getUserRank,
    getRewardTiers,
    getLatestSettledResult,
    settleSeason,
    settleExpiredSeasons,
  };
}

export const {
  listSeasons,
  createSeason,
  updateSeason,
  deleteSeason,
  openSeason,
  getBattleStatus,
  getSeasonRoster,
  getRanking,
  getUserTotalDamage,
  getUserSeasonStats,
  getUserRank,
  getRewardTiers,
  getLatestSettledResult,
  settleSeason,
  settleExpiredSeasons,
} = createSeasonService();
