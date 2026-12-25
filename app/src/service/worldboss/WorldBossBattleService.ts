import * as MinigameLevel from "../../model/job/MinigameLevel";
import * as MinigameLevelUnit from "../../model/job/MinigameLevelUnit";
import * as WorldBossContribution from "../../model/worldboss/WorldBossContribution";
import * as WorldBossRound from "../../model/worldboss/WorldBossRound";
import type { NewRound, RoundWithBoss } from "../../model/worldboss/WorldBossRound";
import * as WorldBossRoundEffect from "../../model/worldboss/WorldBossRoundEffect";
import type { Effect, EffectDto } from "../../model/worldboss/WorldBossRoundEffect";
import * as WorldBossScoreEvent from "../../model/worldboss/WorldBossScoreEvent";
import type { NewScoreEvent, ScoreByKind } from "../../model/worldboss/WorldBossScoreEvent";
import * as WorldBossSeason from "../../model/worldboss/WorldBossSeason";
import type { Season } from "../../model/worldboss/WorldBossSeason";
import * as WorldBossSeasonBoss from "../../model/worldboss/WorldBossSeasonBoss";
import { transaction, type Executor, type Id, type Transaction } from "../../model/queryBuilder";
import { canonicalPositiveInteger } from "../../util/decimalInteger";
import { DAILY_COST_LIMIT, HP_TIERS } from "./worldBossConfig";

const DEFAULT_PROGRESS = { level: 1, exp: 0 };
const ATTACK_TYPES: ReadonlySet<unknown> = new Set(["standard", "skill"]);
const JOB_KEYS: ReadonlySet<unknown> = new Set(["adventurer", "swordman", "mage", "thief"]);
export const ROSTER_SIZE = WorldBossSeasonBoss.ROSTER_SIZE;
const TAIPEI_OFFSET_MS = 8 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** What a caller asks for. Everything but the acting user is validated here, not assumed. */
export interface AttackInput {
  userId: string;
  roundId: unknown;
  attackType: unknown;
  rawDamage: unknown;
  jobKey: unknown;
  cost: unknown;
  exp: unknown;
}

interface ValidAttack {
  userId: string;
  roundId: string;
  rawDamage: bigint;
  jobKey: string;
  cost: number;
  exp: number;
}

export interface AttackedBoss {
  id: Id;
  position: number;
  name: string;
  image: string | null;
  description: string | null;
  hp_weight: string;
}

export interface DailyCost {
  limit: number;
  used: number;
  remaining: number;
}

export interface JobExpTransition {
  levelUp: boolean;
  newLevel: number;
  newExp: number;
  levelUpCount: number;
  nextLevelExp: number | null;
}

/** Numbers from the database or a caller; calculateJobExpTransition rejects what is not one. */
interface JobProgress {
  level?: unknown;
  exp?: unknown;
}
interface LevelThreshold {
  level?: unknown;
  max_exp?: unknown;
}

export interface Cycle {
  cycleNo: number;
  rounds: RoundWithBoss[];
}

export interface AttackResult {
  season: Season;
  attackedCycleNo: number;
  cycleNo: number;
  cycleAdvanced: boolean;
  round: RoundWithBoss | undefined;
  boss: AttackedBoss;
  rounds: RoundWithBoss[];
  cleared: boolean;
  rawDamage: string;
  effectDamage: string;
  effectiveDamage: string;
  overkillDamage: string;
  scoreGained: ScoreByKind;
  consumedEffect: EffectDto | null;
  createdEffect: EffectDto | null;
  cost: number;
  levelResult: JobExpTransition;
  seasonTotalDamage: string;
  seasonTotalScore: string;
  daily: DailyCost;
}

interface JobExpInput {
  userId: string;
  progress: JobProgress | null | undefined;
  earnedExp: number;
  levelUnits: LevelThreshold[];
  trx: Transaction;
}

/** Points inside an attack where a test can wait or fail. What a hook returns is awaited. */
export interface BattleHooks {
  onAttackStarted: (event: { userId: string }) => unknown;
  afterSeasonLock: (event: { trx: Transaction; userId: string; season: Season }) => unknown;
  beforeCycleInsert: (event: {
    trx: Transaction;
    seasonId: Id;
    cycleNo: number;
    rows: NewRound[];
  }) => unknown;
  beforeExpUpdate: (event: {
    trx: Transaction;
    userId: string;
    progress: JobProgress | null | undefined;
    levelResult: JobExpTransition;
  }) => unknown;
}

export interface BattleServiceOptions {
  activeSlot?: number;
  clock?: () => Date;
  hooks?: Partial<BattleHooks>;
}

export interface BattleService {
  attack: (input: AttackInput | null | undefined) => Promise<AttackResult>;
  getRemainingDailyCost: (userId: string) => Promise<DailyCost>;
  hpForCycle: (cycleNo: number, hpWeight: number) => number;
  openCycle: (trx: Transaction, seasonId: Id, cycleNo: number) => Promise<Cycle>;
  calculateJobExpTransition: (
    progress: JobProgress | null | undefined,
    earnedExp: unknown,
    levelUnits: LevelThreshold[] | null | undefined
  ) => JobExpTransition;
  applyJobExp: (input: JobExpInput) => Promise<JobExpTransition>;
  taipeiDayRange: (now: Date) => { startUtc: Date; endUtc: Date };
}

function fail(code: string): Error & { code: string } {
  return Object.assign(new Error(code), { code });
}

function positiveNumber(value: number): boolean {
  return Number.isFinite(value) && value > 0;
}

function positiveSafeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

function unsignedBigInt(value: unknown): bigint | null {
  if (typeof value === "bigint") return value >= 0n ? value : null;
  if (typeof value === "number") {
    return Number.isSafeInteger(value) && value >= 0 ? BigInt(value) : null;
  }
  if (typeof value === "string" && /^\d+$/.test(value)) return BigInt(value);
  return null;
}

function positiveBigInt(value: unknown): bigint | null {
  try {
    return BigInt(canonicalPositiveInteger(value));
  } catch {
    return null;
  }
}

function nonNegativeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

function isJobKey(value: unknown): value is string {
  return JOB_KEYS.has(value);
}

function validateAttack(input: AttackInput | null | undefined): ValidAttack {
  if (!input || !ATTACK_TYPES.has(input.attackType)) throw fail("INVALID_ATTACK_TYPE");
  // rawDamage is the player's own uncapped output; it is BIGINT in the schema, so it is
  // validated as a canonical decimal integer rather than a JS number.
  let rawDamage: bigint;
  try {
    rawDamage = BigInt(canonicalPositiveInteger(input.rawDamage));
  } catch {
    throw fail("INVALID_RAW_DAMAGE");
  }
  const { userId, jobKey, cost, exp } = input;
  if (!isJobKey(jobKey)) throw fail("INVALID_JOB_KEY");
  if (!positiveSafeInteger(cost)) throw fail("INVALID_COST");
  if (!positiveSafeInteger(exp)) throw fail("INVALID_EXP");
  let roundId: string;
  try {
    roundId = canonicalPositiveInteger(input.roundId);
  } catch {
    throw fail("INVALID_ROUND_ID");
  }
  return { userId, roundId, rawDamage, jobKey, cost, exp };
}

export function isExpired(season: Pick<Season, "end_time">, now: Date): boolean {
  const endTime = new Date(season.end_time);
  return !Number.isFinite(endTime.getTime()) || now.getTime() >= endTime.getTime();
}

function bossOf(round: RoundWithBoss): AttackedBoss {
  return {
    id: round.world_boss_id,
    position: round.position,
    name: round.name,
    image: round.image,
    description: round.description,
    hp_weight: round.hp_weight,
  };
}

function calculateJobExpTransition(
  progress: JobProgress | null | undefined,
  earnedExp: unknown,
  levelUnits: LevelThreshold[] | null | undefined
): JobExpTransition {
  const progressLevel = Number(progress?.level);
  const progressExp = Number(progress?.exp);
  if (
    !nonNegativeInteger(progressLevel) ||
    progressLevel < 1 ||
    !nonNegativeInteger(progressExp) ||
    !nonNegativeInteger(earnedExp) ||
    !Array.isArray(levelUnits) ||
    !levelUnits.length
  ) {
    throw fail("INVALID_JOB_EXP_DATA");
  }

  const thresholds = new Map<number, number>();
  for (const row of levelUnits) {
    const level = Number(row.level);
    const maxExp = Number(row.max_exp);
    if (
      !nonNegativeInteger(level) ||
      level < 1 ||
      !nonNegativeInteger(maxExp) ||
      thresholds.has(level)
    ) {
      throw fail("INVALID_JOB_EXP_DATA");
    }
    thresholds.set(level, maxExp);
  }
  const levels = [...thresholds.keys()].sort((left, right) => left - right);
  if (
    levels[0] !== 1 ||
    levels.some((level, index) => level !== index + 1) ||
    !thresholds.has(progressLevel) ||
    (progressLevel > 1 && (thresholds.get(progressLevel) ?? 0) <= 0)
  ) {
    throw fail("INVALID_JOB_EXP_DATA");
  }
  for (const [level, threshold] of thresholds) {
    if (level > 1 && threshold <= 0) throw fail("INVALID_JOB_EXP_DATA");
  }

  let newLevel = progressLevel;
  let newExp = progressExp + earnedExp;
  let levelUpCount = 0;
  let nextLevelExp = thresholds.get(newLevel + 1) ?? null;
  while (nextLevelExp !== null && newExp >= nextLevelExp) {
    newExp -= nextLevelExp;
    newLevel += 1;
    levelUpCount += 1;
    nextLevelExp = thresholds.get(newLevel + 1) ?? null;
  }
  return {
    levelUp: levelUpCount > 0,
    newLevel,
    newExp,
    levelUpCount,
    nextLevelExp,
  };
}

export function createBattleService({
  activeSlot = 1,
  clock = () => new Date(),
  hooks = {},
}: BattleServiceOptions = {}): BattleService {
  const onAttackStarted = hooks.onAttackStarted ?? (() => undefined);
  const afterSeasonLock = hooks.afterSeasonLock ?? (() => undefined);
  const beforeCycleInsert = hooks.beforeCycleInsert ?? (() => undefined);
  const beforeExpUpdate = hooks.beforeExpUpdate ?? (() => undefined);

  function taipeiDayRange(now: Date): { startUtc: Date; endUtc: Date } {
    if (!(now instanceof Date) || !Number.isFinite(now.getTime())) throw fail("INVALID_DATE");
    const taipei = new Date(now.getTime() + TAIPEI_OFFSET_MS);
    const taipeiMidnightAsUtc = Date.UTC(
      taipei.getUTCFullYear(),
      taipei.getUTCMonth(),
      taipei.getUTCDate()
    );
    const startUtc = new Date(taipeiMidnightAsUtc - TAIPEI_OFFSET_MS);
    return { startUtc, endUtc: new Date(startUtc.getTime() + DAY_MS) };
  }

  function hpForCycle(cycleNo: number, hpWeight: number): number {
    if (!Number.isInteger(cycleNo) || cycleNo < 1 || !positiveNumber(hpWeight)) {
      throw fail("INVALID_MAX_HP");
    }
    const tier = [...HP_TIERS]
      .sort((left, right) => right.from_round - left.from_round)
      .find(candidate => cycleNo >= candidate.from_round);
    if (!tier) throw fail("INVALID_MAX_HP");
    const tierHp = tier.base_hp + (cycleNo - tier.from_round) * tier.per_round;
    const maxHp = Math.round(tierHp * hpWeight);
    if (!Number.isSafeInteger(maxHp) || maxHp <= 0) throw fail("INVALID_MAX_HP");
    return maxHp;
  }

  /**
   * Creates all ROSTER_SIZE encounters of one cycle in a single insert so a cycle can
   * never be half-open. UNIQUE(season_boss_id, cycle_no) is a pure invariant backstop:
   * every attack holds the season row lock first, which globally serialises cycle
   * creation, so a violation means the data is corrupt and must roll the transaction
   * back — it is deliberately not treated as a recoverable race.
   */
  async function openCycle(trx: Transaction, seasonId: Id, cycleNo: number): Promise<Cycle> {
    const roster = await WorldBossSeasonBoss.listBySeasonForUpdate(seasonId, trx);
    if (roster.length !== ROSTER_SIZE) throw fail("INVALID_SEASON_ROSTER");

    const rows = roster.map(entry => {
      const maxHp = hpForCycle(cycleNo, Number(entry.hp_weight));
      return {
        season_boss_id: entry.id,
        cycle_no: cycleNo,
        max_hp: maxHp,
        current_hp: maxHp,
        cleared_at: null,
      };
    });
    await beforeCycleInsert({ trx, seasonId, cycleNo, rows });
    await WorldBossRound.insertCycle(trx, rows);
    // Locking current read, not the transaction snapshot: the caller returns these rows.
    const rounds = await WorldBossRound.listCycleForUpdate(seasonId, cycleNo, trx);
    if (rounds.length !== ROSTER_SIZE) throw fail("INVALID_SEASON_ROSTER");
    return { cycleNo, rounds };
  }

  async function applyJobExp({
    userId,
    progress,
    earnedExp,
    levelUnits,
    trx,
  }: JobExpInput): Promise<JobExpTransition> {
    const levelResult = calculateJobExpTransition(progress, earnedExp, levelUnits);
    await beforeExpUpdate({ trx, userId, progress, levelResult });
    await MinigameLevel.updateByUserId(
      userId,
      { level: levelResult.newLevel, exp: levelResult.newExp },
      trx
    );
    return levelResult;
  }

  async function dailyFor(userId: string, now: Date, trx?: Executor): Promise<DailyCost> {
    const { startUtc, endUtc } = taipeiDayRange(now);
    const used = await WorldBossContribution.sumCostInRange(userId, startUtc, endUtc, trx);
    return {
      limit: DAILY_COST_LIMIT,
      used,
      remaining: Math.max(0, DAILY_COST_LIMIT - used),
    };
  }

  async function getRemainingDailyCost(userId: string): Promise<DailyCost> {
    return await dailyFor(userId, clock());
  }

  /**
   * Builds the score ledger for one attack. Three layers, three rules:
   *  - direct  : always, to the attacker, worth the UNCAPPED raw damage. Overkill is
   *              discarded from HP but never from score, otherwise the last hit on a
   *              boss would be worth less than the same hit one second earlier.
   *  - assist  : to whoever left the effect, worth the effect's value.
   *  - relay   : only for a banner, to the attacker. A seal already paid the attacker
   *              in HP damage, so paying a relay on top would double-count it.
   */
  function scoreRowsFor({
    season,
    round,
    contributionId,
    userId,
    rawDamage,
    effect,
    now,
  }: {
    season: Season;
    round: RoundWithBoss;
    contributionId: number;
    userId: string;
    rawDamage: bigint;
    effect: Effect | undefined;
    now: Date;
  }): NewScoreEvent[] {
    const base = {
      season_id: season.id,
      round_id: round.id,
      contribution_id: contributionId,
      created_at: now,
      updated_at: now,
    };
    const rows: NewScoreEvent[] = [
      {
        ...base,
        effect_id: null,
        beneficiary_user_id: userId,
        kind: WorldBossScoreEvent.KINDS.DIRECT,
        points: rawDamage.toString(),
      },
    ];
    if (!effect) return rows;

    const points = canonicalPositiveInteger(effect.value);
    rows.push({
      ...base,
      effect_id: effect.id,
      beneficiary_user_id: effect.source_user_id,
      kind: WorldBossScoreEvent.KINDS.ASSIST,
      points,
    });
    if (effect.effect_type === WorldBossRoundEffect.TYPES.BANNER) {
      rows.push({
        ...base,
        effect_id: effect.id,
        beneficiary_user_id: userId,
        kind: WorldBossScoreEvent.KINDS.RELAY,
        points,
      });
    }
    return rows;
  }

  async function attack(input: AttackInput | null | undefined): Promise<AttackResult> {
    const { userId, roundId, rawDamage, jobKey, cost, exp } = validateAttack(input);
    await onAttackStarted({ userId });
    return await transaction(async trx => {
      // The season row is the single global serializer for every attack; every later
      // lock (roster, rounds, user, effects) is only ever taken while holding it, so no
      // attack pair can deadlock on ordering.
      const season = await WorldBossSeason.findActiveForUpdate(activeSlot, trx);
      if (!season) throw fail("NO_ACTIVE_SEASON");
      const now = clock();
      taipeiDayRange(now);
      if (season.status !== "active" || isExpired(season, now)) throw fail("SEASON_ENDED");
      await afterSeasonLock({ trx, userId, season });

      const currentCycleNo = await WorldBossRound.currentCycleNo(season.id, trx);
      if (currentCycleNo === 0) throw fail("NO_ACTIVE_ROUND");

      // Target validation happens before any write — including the implicit progress-row
      // creation — so a stale/cleared/foreign target leaves the transaction side-effect free.
      const round = await WorldBossRound.findByIdForUpdate(roundId, season.id, trx);
      if (!round) throw fail("ROUND_NOT_FOUND");
      if (round.cycle_no !== currentCycleNo) throw fail("ROUND_STALE");
      const maxHp = positiveBigInt(round.max_hp);
      const currentHp = unsignedBigInt(round.current_hp);
      if (maxHp === null || currentHp === null || currentHp > maxHp) throw fail("INVALID_MAX_HP");
      if (currentHp === 0n || round.cleared_at) throw fail("ROUND_CLEARED");

      const progress = await MinigameLevel.lockUserAndProgress(userId, DEFAULT_PROGRESS, trx);
      const beforeDaily = await dailyFor(userId, now, trx);
      if (beforeDaily.used + cost > DAILY_COST_LIMIT) throw fail("DAILY_LIMIT_EXCEEDED");

      // Consume before creating, or an adventurer/mage would detonate the effect it just
      // left in this very hit. The "not my own effect" filter lives in SQL — see the model.
      const effect = await WorldBossRoundEffect.findConsumableForUpdate(trx, {
        roundId: round.id,
        userId,
      });
      // A banner is pure score: it pays an assist and a relay but removes no HP. A seal is
      // stored damage: it detonates into the HP pool and therefore into the overkill cap.
      const effectDamage =
        effect?.effect_type === WorldBossRoundEffect.TYPES.SEAL
          ? BigInt(canonicalPositiveInteger(effect.value))
          : 0n;

      // Overkill removes no HP, but it is still credited as score — only the HP ledger caps.
      const requestedDamage = rawDamage + effectDamage;
      const effectiveDamage = requestedDamage > currentHp ? currentHp : requestedDamage;
      const remainingHp = currentHp - effectiveDamage;
      const cleared = remainingHp === 0n;
      await WorldBossRound.updateHp(trx, round.id, {
        currentHp: remainingHp.toString(),
        clearedAt: cleared ? now : null,
      });

      const contributionId = await WorldBossContribution.insert(trx, {
        season_id: season.id,
        round_id: round.id,
        user_id: userId,
        raw_damage: rawDamage.toString(),
        effect_damage: effectDamage.toString(),
        job_key: jobKey,
        damage: effectiveDamage.toString(),
        cost,
        created_at: now,
        updated_at: now,
      });

      if (effect) {
        await WorldBossRoundEffect.consume(trx, {
          effectId: effect.id,
          contributionId,
          now,
        });
      }
      const scoreRows = scoreRowsFor({
        season,
        round,
        contributionId,
        userId,
        rawDamage,
        effect,
        now,
      });
      await WorldBossScoreEvent.insertMany(trx, scoreRows);

      // A dead boss can never be attacked again, so an effect left on this hit could never
      // be consumed — do not create data that is unreachable by construction.
      const plan = cleared ? null : WorldBossRoundEffect.planFor(jobKey, rawDamage.toString());
      let createdEffect: EffectDto | null = null;
      if (plan) {
        const createdId = await WorldBossRoundEffect.insert(trx, {
          season_id: season.id,
          round_id: round.id,
          source_contribution_id: contributionId,
          source_user_id: userId,
          effect_type: plan.effect_type,
          value: plan.value.toString(),
          consumed_by_contribution_id: null,
          created_at: now,
          updated_at: now,
        });
        createdEffect = WorldBossRoundEffect.toDto({
          id: createdId,
          effect_type: plan.effect_type,
          value: plan.value.toString(),
          source_user_id: userId,
        });
      }

      const cycleRounds = await WorldBossRound.listCycleForUpdate(season.id, currentCycleNo, trx);
      const allCleared =
        cycleRounds.length === ROSTER_SIZE &&
        cycleRounds.every(row => unsignedBigInt(row.current_hp) === 0n);

      let cycleNo = currentCycleNo;
      let rounds = cycleRounds;
      if (allCleared) {
        const opened = await openCycle(trx, season.id, currentCycleNo + 1);
        cycleNo = opened.cycleNo;
        rounds = opened.rounds;
      }

      const levelUnits = await MinigameLevelUnit.listThresholds(trx);
      const levelResult = await applyJobExp({ userId, progress, earnedExp: exp, levelUnits, trx });
      const seasonTotalDamage = await WorldBossContribution.sumSeasonDamage(season.id, userId, trx);
      const seasonTotalScore = await WorldBossScoreEvent.sumSeasonScore(season.id, userId, trx);
      const daily = await dailyFor(userId, now, trx);
      const attackedRound = cycleRounds.find(row => String(row.id) === String(round.id));

      return {
        season,
        attackedCycleNo: currentCycleNo,
        cycleNo,
        cycleAdvanced: allCleared,
        round: attackedRound,
        boss: bossOf(round),
        rounds,
        cleared,
        rawDamage: rawDamage.toString(),
        effectDamage: effectDamage.toString(),
        // The HP actually removed — same semantics as the contribution.damage column.
        effectiveDamage: effectiveDamage.toString(),
        overkillDamage: (requestedDamage - effectiveDamage).toString(),
        // The whole ledger this attack wrote, not just the attacker's slice: `direct` and
        // `relay` go to the attacker, `assist` goes to consumedEffect.sourceUserId. Filtering
        // to the attacker would make `assist` a permanently-zero field, since a player can
        // never consume their own effect.
        scoreGained: WorldBossScoreEvent.breakdown(scoreRows),
        consumedEffect: effect ? WorldBossRoundEffect.toDto(effect) : null,
        createdEffect,
        cost,
        levelResult,
        seasonTotalDamage,
        seasonTotalScore,
        daily,
      };
    });
  }

  return {
    attack,
    getRemainingDailyCost,
    hpForCycle,
    openCycle,
    calculateJobExpTransition,
    applyJobExp,
    taipeiDayRange,
  };
}

export const { attack, getRemainingDailyCost, hpForCycle, openCycle, applyJobExp, taipeiDayRange } =
  createBattleService();
export { calculateJobExpTransition };
