import config from "config";
import { countBy, difference, pullAt, shuffle, sum, uniq, uniqBy } from "lodash";
import moment, { type Moment } from "moment";
import type { AchievementWithCategory } from "../../model/achievement/Achievement";
import * as Inventory from "../../model/inventory/Inventory";
import * as UserModel from "../../model/user/User";
import * as GachaPool from "../../model/gacha/GachaPool";
import type { PoolCharacter } from "../../model/gacha/GachaPool";
import * as GachaBanner from "../../model/gacha/GachaBanner";
import type { GachaBannerWithCharacters } from "../../model/gacha/GachaBanner";
import * as GachaRecord from "../../model/gacha/GachaRecord";
import * as GachaRecordDetail from "../../model/gacha/GachaRecordDetail";
import { transaction, type Executor, type Transaction } from "../../model/queryBuilder";
import { errorInfo } from "../../util/errorInfo";
import * as i18n from "../../util/i18n";
import { DefaultLogger } from "../../util/logger";
import { redis } from "../../util/redis";
import { redisKeys } from "../../util/redisKeys";
import { time } from "../../util/timing";
import * as AchievementEngineService from "../achievement/AchievementEngineService";
import type { EvaluationResult } from "../achievement/AchievementEngineService";
import {
  applyBannerRateUp,
  filterPool,
  fmtRate,
  getRainbowCharater,
  makePickup,
  parseRate,
  play,
  summarizePool,
} from "./gachaDraw";
import * as SigninService from "../user/SigninService";
import * as StoneLedgerService from "../stone/StoneLedgerService";
import type { StoneKind } from "../stone/StoneLedgerService";
import * as SubscriptionService from "../subscription/SubscriptionService";
import type { ActiveSubscription } from "../subscription/SubscriptionService";

const DRAW_TIMES = 10;

export interface DrawOptions {
  /** 轉蛋池標籤（undefined 即為預設公主池） */
  tag?: string | undefined;
  /** 祈願（花費女神石提升彩率） */
  pickup?: boolean;
  /** 保證（最後一抽必彩） */
  ensure?: boolean;
  /** 歐洲（只彩池） */
  europe?: boolean;
}

type DrawFlags = Required<Pick<DrawOptions, "pickup" | "ensure" | "europe">>;

/** How many of the drawn characters have each star, keyed by the star. */
export type RareCount = Record<string, number>;

export interface DailyDrawResult {
  rewards: PoolCharacter[];
  rareCount: RareCount;
  newCharacters: PoolCharacter[];
  ownCharactersCount: number;
  repeatReward: number;
  godStoneCost: number;
  unlocks: AchievementWithCategory[];
}

export interface DrawCost {
  amount: number;
  /** null for a free draw */
  kind: StoneKind | null;
}

export interface DailyQuota {
  total: number;
  used: number;
  remaining: number;
}

export class DailyQuotaExhaustedError extends Error {
  public readonly code = "DAILY_QUOTA_EXHAUSTED";
  public readonly userId: string;

  public constructor(userId: string) {
    super("DAILY_QUOTA_EXHAUSTED");
    this.name = "DailyQuotaExhaustedError";
    this.userId = userId;
  }
}

function setting(name: string): number {
  const value = config.get<unknown>(`gacha.${name}`);
  if (typeof value !== "number") throw new TypeError(`config gacha.${name} must be a number`);
  return value;
}

/**
 * Starts the cooldown between two draws: per player and group in a group, per player elsewhere.
 * @returns false while the previous one still runs
 */
export async function startCooldown(userId: string, groupId?: string): Promise<boolean> {
  const [key, seconds] =
    groupId === undefined
      ? [redisKeys.gachaCooldown(userId), setting("user_cooldown")]
      : [redisKeys.gachaCooldown(userId, groupId), setting("group_cooldown")];
  const started = await redis.set(key, 1, {
    expiration: { type: "EX", value: seconds },
    condition: "NX",
  });
  return started !== null;
}

// Negative cache only: "this player has used today's quota". The gacha_record count read under
// the player lock inside the draw transaction is the authority; losing this key costs a query.
const quotaCacheKey = (userId: string, now: Moment = moment()): string =>
  redisKeys.gachaQuotaUsed(userId, now.format("MMDD"));

/** @param day the day the quota was counted for */
async function rememberQuotaExhausted(userId: string, day: Moment): Promise<void> {
  const ttl = day.clone().endOf("day").diff(moment(), "seconds");
  // The count belongs to `day`; once that day is over there is nothing left to remember.
  if (ttl <= 0) return;
  // A subscription redeemed while the draw ran raises the quota: re-read it so the stale
  // number this draw started with cannot mark the player as done for the day.
  const [used, total] = await Promise.all([countDraws(userId, day), dailyQuotaTotal(userId)]);
  if (used < total) return;
  await redis.set(quotaCacheKey(userId, day), "1", { expiration: { type: "EX", value: ttl } });
}

/** Forget "quota used up" for today — call when a player's quota grows (new subscription). */
export async function clearDailyQuotaCache(userId: string): Promise<void> {
  await redis.del(quotaCacheKey(userId));
}

/** How often the player drew on `day`. */
async function countDraws(userId: string, day: Moment, trx?: Executor): Promise<number> {
  const period = {
    start: day.clone().startOf("day").toDate(),
    end: day.clone().endOf("day").toDate(),
  };
  return await GachaRecord.countBetween(userId, period, trx);
}

async function dailyQuotaTotal(userId: string): Promise<number> {
  const activeSubs = await getActiveGachaSubscriptions(userId, moment());
  return setting("daily_limit") + sumGachaTimesBonus(activeSubs);
}

export function resolveCost(
  pickup: boolean,
  ensure: boolean,
  europe: boolean,
  activeEuropeBanner: { cost: number | null } | null | undefined
): DrawCost {
  if (pickup) return { amount: setting("pick_up_cost"), kind: "gacha_pickup_cost" };
  if (ensure) return { amount: setting("ensure_cost"), kind: "gacha_ensure_cost" };
  if (europe) {
    const bannerCost = activeEuropeBanner?.cost ?? 0;
    return {
      amount: bannerCost > 0 ? bannerCost : setting("europe_cost"),
      kind: "gacha_europe_cost",
    };
  }
  return { amount: 0, kind: null };
}

function buildDailyPool(
  filteredPool: PoolCharacter[],
  rateUpBanners: readonly GachaBannerWithCharacters[],
  { pickup, ensure, europe }: DrawFlags
): PoolCharacter[] {
  let pool = filteredPool;
  for (const banner of rateUpBanners) {
    if (banner.characterIds.length > 0) {
      pool = applyBannerRateUp(pool, banner.characterIds, banner.rate_boost);
    }
  }
  if (pickup) return makePickup(pool, 200);
  if (ensure) return pool;
  if (europe) return pool.filter(data => data.star === "3");
  return pool;
}

function drawRewards(
  dailyPool: readonly PoolCharacter[],
  { userId, ensure }: { userId: string; ensure: boolean }
): { rewards: PoolCharacter[]; rareCount: RareCount } {
  let rareCount: RareCount;
  let rewards: PoolCharacter[];
  do {
    rewards = shuffle(play(dailyPool, DRAW_TIMES));
    if (ensure) {
      DefaultLogger.info(`${userId} 使用了保證抽，扣除3000顆女神石，並且將最後一抽強制轉彩！`);
      const rainbowPool = getRainbowCharater(dailyPool);
      rewards.pop();
      rewards.push(...play(rainbowPool, 1));
    }
    rareCount = countBy(rewards, "star");
  } while (rareCount["1"] === 10);
  return { rewards, rareCount };
}

function repeatRewardOf(star: string): number {
  switch (parseInt(star, 10)) {
    case 1:
      return setting("silver_repeat_reward");
    case 2:
      return setting("gold_repeat_reward");
    case 3:
      return setting("rainbow_repeat_reward");
    default:
      return 0;
  }
}

function computeRepeatReward(
  uniqRewards: readonly PoolCharacter[],
  duplicateItems: readonly number[]
): number {
  const starById = new Map(uniqRewards.map(reward => [reward.id, reward.star]));
  return sum(duplicateItems.map(id => repeatRewardOf(starById.get(id) ?? "")));
}

/** Every reward beyond the first of each new character: these pay a repeat reward. */
function duplicatesOf(rewardIds: readonly number[], newItemIds: readonly number[]): number[] {
  const duplicateItems = [...rewardIds];
  pullAt(
    duplicateItems,
    newItemIds.map(id => duplicateItems.indexOf(id))
  );
  return duplicateItems;
}

interface DebugContext {
  mode: string;
  bannerIdSet: ReadonlySet<number>;
}

function describePool(summary: ReturnType<typeof summarizePool>): string {
  const rate = (n: number): string => String(fmtRate(n));
  return (
    `{"entries":${String(summary.entries)},"total":${rate(summary.total)},` +
    `"star1":${rate(summary.byStar[1])},"star2":${rate(summary.byStar[2])},"star3":${rate(summary.byStar[3])}}`
  );
}

/** GACHA_DEBUG_LOG=1: what the draw is about to be made from. */
function logDrawSetup({
  userId,
  tag,
  mode,
  cost,
  rateUpBanners,
  filteredPool,
  dailyPool,
}: {
  userId: string;
  tag: string | undefined;
  mode: string;
  cost: number;
  rateUpBanners: readonly GachaBannerWithCharacters[];
  filteredPool: readonly PoolCharacter[];
  dailyPool: readonly PoolCharacter[];
}): DebugContext {
  const bannerIdSet = new Set(rateUpBanners.flatMap(b => b.characterIds));
  const postPool = summarizePool(dailyPool);
  const bannerMeta = rateUpBanners.map(b => ({
    id: b.id,
    name: b.name,
    rate_boost: b.rate_boost,
    characters: b.characterIds.length,
  }));
  // 在 sum-of-rate 權重池下，per-pull 命中機率 = rate / total，
  // 因此 10 抽期望命中次數（不是百分比）= 10 × rate / total。
  const expectedRainbowPer10 =
    postPool.total > 0 ? fmtRate((postPool.byStar[3] / postPool.total) * DRAW_TIMES) : 0;
  DefaultLogger.info(
    `[gacha-draw] user=${userId} tag=${tag === undefined || tag === "" ? "default" : tag} mode=${mode} cost=${String(cost)} ` +
      `banners=${String(rateUpBanners.length)} bannerCharacters=${String(bannerIdSet.size)} ` +
      `bannerMeta=${JSON.stringify(bannerMeta)} ` +
      `pre=${describePool(summarizePool(filteredPool))} ` +
      `post=${describePool(postPool)} ` +
      `expectedRainbowPer10=${String(expectedRainbowPer10)}`
  );

  if (rateUpBanners.length > 0 && postPool.total > 0) {
    const preMap = new Map(filteredPool.map(d => [d.id, d]));
    const postMap = new Map(dailyPool.map(d => [d.id, d]));
    const bannerDetails = rateUpBanners.map(b => ({
      id: b.id,
      name: b.name,
      rate_boost: b.rate_boost,
      characters: b.characterIds.map(cid => {
        const postRate = parseRate(postMap.get(cid));
        return {
          id: cid,
          preRate: fmtRate(parseRate(preMap.get(cid))),
          postRate: fmtRate(postRate),
          shareOfPool: fmtRate((postRate / postPool.total) * 100),
          expectedPer10: fmtRate((postRate / postPool.total) * DRAW_TIMES),
        };
      }),
    }));
    DefaultLogger.info(
      `[gacha-banner] user=${userId} mode=${mode} details=${JSON.stringify(bannerDetails)}`
    );
  }

  return { mode, bannerIdSet };
}

function logDrawResult(
  userId: string,
  { mode, bannerIdSet }: DebugContext,
  { rewards, rareCount }: { rewards: readonly PoolCharacter[]; rareCount: RareCount }
): void {
  const bannerHits = rewards.filter(r => bannerIdSet.has(r.id)).length;
  const count = (star: string): string => String(rareCount[star] ?? 0);
  DefaultLogger.info(
    `[gacha-result] user=${userId} mode=${mode} ` +
      `silver=${count("1")} gold=${count("2")} rainbow=${count("3")} ` +
      `bannerHits=${String(bannerHits)}`
  );
}

/** 模擬轉蛋：只抽不入帳，活動 banner 的機率加成也不套用。 */
export function simulateDraw(
  pool: readonly PoolCharacter[],
  {
    userId,
    tag,
    rateUpBanners,
  }: {
    userId: string;
    tag: string | undefined;
    rateUpBanners: readonly GachaBannerWithCharacters[];
  }
): { rewards: PoolCharacter[]; rareCount: RareCount } {
  const rewards = shuffle(play(pool, DRAW_TIMES));
  const rareCount: RareCount = countBy(rewards, "star");
  if (process.env["GACHA_DEBUG_LOG"] === "1") {
    const summary = summarizePool(pool);
    const bannerIdSet = new Set(rateUpBanners.flatMap(b => b.characterIds));
    const bannerHits = rewards.filter(r => bannerIdSet.has(r.id)).length;
    const expectedRainbowPer10 =
      summary.total > 0 ? fmtRate((summary.byStar[3] / summary.total) * DRAW_TIMES) : 0;
    const count = (star: string): string => String(rareCount[star] ?? 0);
    DefaultLogger.info(
      `[gacha-normal] user=${userId} tag=${tag === undefined || tag === "" ? "default" : tag} ` +
        `banners=${String(rateUpBanners.length)} bannerCharacters=${String(bannerIdSet.size)} ` +
        `note=banner-rate-up-not-applied ` +
        `pool=${describePool(summary)} ` +
        `silver=${count("1")} gold=${count("2")} rainbow=${count("3")} ` +
        `bannerHits=${String(bannerHits)} expectedRainbowPer10=${String(expectedRainbowPer10)}`
    );
  }
  return { rewards, rareCount };
}

interface RecordedDraw {
  usedBefore: number;
  ownCharactersCount: number;
  newCharacters: PoolCharacter[];
  repeatReward: number;
  signin: { created: boolean; date: string };
}

/** 抽卡交易：鎖玩家、數額度、扣款、入帳、寫紀錄、簽到。任一步失敗整筆回滾。 */
async function recordDraw(
  trx: Transaction,
  {
    userId,
    day,
    quotaTotal,
    cost,
    rewards,
    rareCount,
  }: {
    userId: string;
    day: Moment;
    quotaTotal: number;
    cost: DrawCost;
    rewards: readonly PoolCharacter[];
    rareCount: RareCount;
  }
): Promise<RecordedDraw> {
  // The player's `user` row is the mutex for their daily draws (free draws touch no 餘額).
  // No row means nothing to lock, so refuse instead of drawing unserialised.
  if (!(await UserModel.lockByPlatformId(userId, trx))) {
    throw new Error(`GachaService.runDailyDraw: no user row for ${userId}`);
  }
  const usedBefore = await countDraws(userId, day, trx);
  if (usedBefore >= quotaTotal) throw new DailyQuotaExhaustedError(userId);

  // What counts as "new" depends on what the player owns now, under the lock: two draws of one
  // player must not both treat the same character as new.
  const ownItemIds = await time("rd.inventory", () => Inventory.listItemIds(userId, trx));
  const uniqRewards = uniqBy(rewards, "id");
  const rewardIds = rewards.map(r => r.id);
  const newItemIds = difference(uniq(rewardIds), ownItemIds);
  const newIdSet = new Set(newItemIds);
  const newCharacters = uniqRewards.filter(r => newIdSet.has(r.id));
  const repeatReward = computeRepeatReward(uniqRewards, duplicatesOf(rewardIds, newItemIds));

  if (cost.amount > 0 && cost.kind !== null) {
    // Throws InsufficientStoneError and rolls the whole draw back when the player cannot pay.
    await StoneLedgerService.deduct({ userId, amount: cost.amount, kind: cost.kind, trx });
  }

  await Inventory.createMany(
    newCharacters.map(character => ({
      userId,
      itemId: character.id,
      star: parseInt(character.star, 10),
      note: i18n.__("message.gacha.new_character_note"),
    })),
    trx
  );

  if (repeatReward > 0) {
    await StoneLedgerService.grant({
      userId,
      amount: repeatReward,
      kind: "gacha_repeat_reward",
      trx,
    });
  }

  const gachaRecordId = await GachaRecord.insert(
    {
      user_id: userId,
      silver: rareCount["1"] ?? 0,
      gold: rareCount["2"] ?? 0,
      rainbow: rareCount["3"] ?? 0,
      has_new: newCharacters.length > 0 ? 1 : 0,
    },
    trx
  );

  if (gachaRecordId !== 0) {
    await GachaRecordDetail.insertMany(
      rewards.map(r => ({
        gacha_record_id: gachaRecordId,
        user_id: userId,
        character_id: r.id,
        star: parseInt(r.star, 10),
        is_new: newIdSet.has(r.id) ? 1 : 0,
      })),
      trx
    );
  }

  // 簽到與轉蛋紀錄同進同退：交易回滾時不會留下「有簽到、沒轉蛋」的孤兒列。
  const signin = await SigninService.recordNormal(userId, { trx });
  return {
    usedBefore,
    ownCharactersCount: ownItemIds.length,
    newCharacters,
    repeatReward,
    signin,
  };
}

function unlockedOf(result: Partial<EvaluationResult>): AchievementWithCategory[] {
  return result.unlocked ?? [];
}

async function evaluateDraw(
  userId: string,
  context: Parameters<typeof AchievementEngineService.evaluate>[2]
): Promise<AchievementWithCategory[]> {
  try {
    return unlockedOf(await AchievementEngineService.evaluate(userId, "gacha_pull", context));
  } catch (err) {
    DefaultLogger.warn(
      `GachaService.runDailyDraw achievement.evaluate failed user=${userId}: ${String(errorInfo(err).message)}`
    );
    return [];
  }
}

function pullTypeOf({ pickup, ensure, europe }: DrawFlags): string | undefined {
  if (europe) return "europe";
  if (ensure) return "ensure";
  return pickup ? "pickup" : undefined;
}

/**
 * 每日一抽：入場（今日額度）、扣款、抽卡、入帳，一次完成。不涉及任何 bot context / reply。
 * 呼叫端只需要說「這個人用這個模式抽一次」，並處理兩種拒絕：
 *   - DailyQuotaExhaustedError：今日額度已用完，什麼都沒寫入。
 *   - StoneLedgerService.InsufficientStoneError：女神石不足，什麼都沒寫入。
 * 額度在抽卡交易內、鎖住玩家後才計數，所以 bot 指令與排程同時抽也不會超額。
 * 群組冷卻、成功後的回覆與 notifyUnlocks 仍由呼叫端負責。
 *
 * @param userId LINE User ID
 * @throws {DailyQuotaExhaustedError}
 * @throws {StoneLedgerService.InsufficientStoneError}
 */
export async function runDailyDraw(
  userId: string,
  opts: DrawOptions = {}
): Promise<DailyDrawResult> {
  const { tag, pickup = false, ensure = false, europe = false } = opts;
  const flags: DrawFlags = { pickup, ensure, europe };

  // One "today" for the whole draw, so a draw that straddles midnight is counted and cached
  // against the day it started on.
  const day = moment();
  const rememberExhausted = async (): Promise<void> => {
    try {
      await rememberQuotaExhausted(userId, day);
    } catch (err) {
      DefaultLogger.warn(
        `GachaService.runDailyDraw quota cache failed: ${String(errorInfo(err).message)}`
      );
    }
  };

  const exhausted = await redis.get(quotaCacheKey(userId, day));
  if (exhausted !== null && exhausted !== "") throw new DailyQuotaExhaustedError(userId);
  const quotaTotal = await dailyQuotaTotal(userId);
  // Cheap early exit; the locked count inside the transaction below is what actually decides.
  if ((await countDraws(userId, day)) >= quotaTotal) {
    await rememberExhausted();
    throw new DailyQuotaExhaustedError(userId);
  }

  // banners and the gacha pool are independent reads — fetch them concurrently
  // to save one DB round-trip on the hot daily-draw path.
  const [allActiveBanners, gachaPool] = await Promise.all([
    time("rd.banners", () => GachaBanner.getActiveBannersWithCharacters()),
    time("rd.pool", () => GachaPool.getDatabasePool()),
  ]);
  const rateUpBanners = allActiveBanners.filter(b => b.type === "rate_up");
  const activeEuropeBanner = europe ? allActiveBanners.find(b => b.type === "europe") : null;

  const filteredPool = filterPool(gachaPool, tag);
  const dailyPool = buildDailyPool(filteredPool, rateUpBanners, flags);
  const cost = resolveCost(pickup, ensure, europe, activeEuropeBanner);
  const pullType = pullTypeOf(flags);

  const debugCtx =
    process.env["GACHA_DEBUG_LOG"] === "1"
      ? logDrawSetup({
          userId,
          tag,
          mode: pullType ?? "daily",
          cost: cost.amount,
          rateUpBanners,
          filteredPool,
          dailyPool,
        })
      : null;

  const { rewards, rareCount } = drawRewards(dailyPool, { userId, ensure });
  if (debugCtx) logDrawResult(userId, debugCtx, { rewards, rareCount });

  const recorded = await time("rd.tx", () =>
    transaction(trx => recordDraw(trx, { userId, day, quotaTotal, cost, rewards, rareCount }))
  );
  const { ownCharactersCount, newCharacters, repeatReward, signin } = recorded;

  if (recorded.usedBefore + 1 >= quotaTotal) await rememberExhausted();

  // 成就評估必須在 commit 之後 —— 交易內查 streak/total 會讀到未提交的狀態。
  // 只有真的新增了 ledger 才評估，同一天重抽不重複觸發。
  const signinUnlocks = signin.created
    ? await time("rd.signinAchievement", async () =>
        unlockedOf(
          await SigninService.evaluateAchievements(userId, { source: "normal", date: signin.date })
        )
      )
    : [];

  const unlocked = await time("rd.achievement", () =>
    evaluateDraw(userId, {
      threeStarCount: rareCount["3"] ?? 0,
      uniqueCount: ownCharactersCount + newCharacters.length,
      pullType,
      feature: "gacha",
    })
  );

  return {
    rewards,
    rareCount,
    newCharacters,
    ownCharactersCount,
    repeatReward,
    godStoneCost: cost.amount,
    unlocks: [...unlocked, ...signinUnlocks],
  };
}

/**
 * 取得某玩家「當下有效」的訂閱列（含覆蓋規則的 paused 標記，見 SubscriptionService.listActive）。
 * 每日額度（runDailyDraw 的入場判斷與 getRemainingDailyQuota 的顯示）都從這裡算。
 * @returns 每列含 paused/supersededByEndAt，見 SubscriptionService.resolveActive
 */
export async function getActiveGachaSubscriptions(
  userId: string,
  now: Date | Moment
): Promise<ActiveSubscription[]> {
  return await SubscriptionService.listActive(userId, moment(now).toDate());
}

/**
 * 加總「未被覆蓋」訂閱卡的 gacha_times effect。輸入為 getActiveGachaSubscriptions 的結果，
 * 純函式、不查詢。
 */
export function sumGachaTimesBonus(
  activeSubs: readonly Pick<ActiveSubscription, "paused" | "effects">[]
): number {
  return sum(
    activeSubs
      .filter(sub => !sub.paused)
      .map(sub => {
        const value = SubscriptionService.effectValue(sub.effects, "gacha_times");
        return typeof value === "number" ? value : 0;
      })
  );
}

/**
 * 回傳使用者今日的每日抽卡配額狀態（顯示用；真正的入場判斷在 runDailyDraw 的交易內）。
 * 基礎額度 = config.gacha.daily_limit，每張有效且未被覆蓋的訂閱卡額外加上其 gacha_times effect。
 */
export async function getRemainingDailyQuota(userId: string): Promise<DailyQuota> {
  const total = await dailyQuotaTotal(userId);
  const used = await countDraws(userId, moment());

  return { total, used, remaining: Math.max(0, total - used) };
}
