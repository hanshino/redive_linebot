import crypto from "crypto";
import { LV_MAX_TOTAL_EXP } from "../../../seeds/ChatExpUnitSeeder";
import * as AchievementModel from "../../model/achievement/Achievement";
import type {
  AchievementStats,
  AchievementWithCategory,
} from "../../model/achievement/Achievement";
import * as CategoryModel from "../../model/achievement/AchievementCategory";
import type { AchievementCategoryRow } from "../../model/achievement/AchievementCategory";
import * as AchievementTracking from "../../model/achievement/AchievementTracking";
import * as AchievementUserLock from "../../model/achievement/AchievementUserLock";
import * as ChatLifetimeExp from "../../model/chatlevel/ChatLifetimeExp";
import * as UserAchievementModel from "../../model/achievement/UserAchievement";
import type { UnlockedAchievement } from "../../model/achievement/UserAchievement";
import * as UserProgressModel from "../../model/achievement/UserAchievementProgress";
import type {
  NearCompletion,
  ProgressUpdate,
} from "../../model/achievement/UserAchievementProgress";
import * as UserModel from "../../model/user/User";
import { transaction, type Transaction } from "../../model/queryBuilder";
import { todayUtc8 } from "../../util/date";
import { DefaultLogger } from "../../util/logger";
import { redis } from "../../util/redis";
import { redisKeys } from "../../util/redisKeys";
import { toPublic, toPublicList, type PublicView } from "./achievementPublicView";
import * as StoneLedgerService from "../stone/StoneLedgerService";

/** What happened, as the caller of evaluate() tells it. Each strategy reads the fields it knows. */
export type EventContext = Readonly<Record<string, unknown>>;

export interface EvaluationResult {
  unlocked: AchievementWithCategory[];
}

export type UnlockByKeyResult =
  | { unlocked: true; achievement: AchievementWithCategory }
  | { unlocked: false; reason: "unknown_key" | "ineligible" | "already_unlocked" | "error" };

type AchievementView = PublicView<
  AchievementWithCategory & { isUnlocked: boolean; currentValue: number; unlockedAt: Date | null }
>;

export interface CategorySummary extends AchievementCategoryRow {
  total: number;
  unlocked: number;
  achievements: AchievementView[];
}

export interface UserSummary {
  total: number;
  unlocked: number;
  percentage: number;
  categories: CategorySummary[];
  recentUnlocks: PublicView<UnlockedAchievement>[];
  nearCompletion: PublicView<NearCompletion>[];
  profile: { displayName: string | null; pictureUrl: string | null } | null;
}

/** A definition's `condition` JSON. The rows are written by hand, so no field is taken on trust. */
type Condition = Readonly<Record<string, unknown>>;

type Strategy = (
  currentValue: number,
  achievement: AchievementWithCategory,
  context: EventContext
) => number;

// --- In-memory cache for achievement definitions (24 rows, rarely changes) ---
let achievementCache: AchievementWithCategory[] | null = null;
let cacheExpiry = 0;
const CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes

async function getCache(): Promise<AchievementWithCategory[]> {
  if (achievementCache && Date.now() < cacheExpiry) return achievementCache;
  const definitions = await AchievementModel.allWithCategories();
  _setCache(definitions);
  return definitions;
}

// For testing: allow injecting cache directly
export function _setCache(data: AchievementWithCategory[] | null): void {
  achievementCache = data;
  cacheExpiry = Date.now() + CACHE_TTL_MS;
}

function isRecord(value: unknown): value is Condition {
  return typeof value === "object" && value !== null;
}

function conditionOf(achievement: { condition: unknown }): Condition {
  return isRecord(achievement.condition) ? achievement.condition : {};
}

function listOf(value: unknown): readonly unknown[] {
  return Array.isArray(value) ? value : [];
}

/** Whether hand-written JSON or a caller gave a value at all: absent, empty, 0 and false do not count. */
function isSet(value: unknown): boolean {
  return Boolean(value);
}

/**
 * `value >= minimum` as numbers. A numeric string counts, and so does a flag (`isAllIn: true`
 * reaches 1); a missing value never reaches anything.
 */
function reaches(value: unknown, minimum: unknown): boolean {
  return numeric(value) >= numeric(minimum);
}

function numeric(value: unknown): number {
  const comparable =
    typeof value === "number" || typeof value === "string" || typeof value === "boolean";
  return comparable ? Number(value) : NaN;
}

// Shared by evaluate() and getUserSummary() so ineligible rows are filtered
// from both the unlock path and the collection-rate denominator.
function isEligible(
  userId: string,
  achievement: { condition: unknown },
  asOfDate?: string
): boolean {
  const { availableFrom, eligibility } = conditionOf(achievement);

  // `availableFrom` (YYYY-MM-DD, Asia/Taipei) hides a not-yet-released row from
  // both the unlock path and the completion-rate denominator — otherwise a
  // future achievement would drag everyone's percentage down before it exists.
  // There is deliberately no `availableUntil`: once live, a row stays live, so
  // an already-unlocked achievement can never vanish from a user's collection.
  if (typeof availableFrom === "string" && availableFrom !== "") {
    const today = asOfDate === undefined || asOfDate === "" ? todayUtc8() : asOfDate;
    if (today < availableFrom) return false;
  }

  if (!isRecord(eligibility)) return true;
  const { includeUserIds, excludeUserIds } = eligibility;
  if (listOf(excludeUserIds).includes(userId)) return false;
  return !Array.isArray(includeUserIds) || includeUserIds.includes(userId);
}
export { isEligible as _isEligible };

function matchesAllKeywords(text: string, keywords: unknown): boolean {
  return listOf(keywords).every(keyword => text.includes(String(keyword)));
}

// Maps event types to achievement keys
const EVENT_ACHIEVEMENT_MAP: Readonly<Record<string, readonly string[]>> = {
  chat_message: [
    "chat_100",
    "chat_1000",
    "chat_5000",
    "chat_night_owl",
    "chat_multi_group",
    "social_all_features",
  ],
  gacha_pull: [
    "gacha_first",
    "gacha_100",
    "gacha_500",
    "gacha_collector_50",
    "gacha_lucky",
    "gacha_europe_1",
    "gacha_europe_10",
    "gacha_europe_50",
    "gacha_pickup_1",
    "gacha_pickup_10",
    "gacha_pickup_50",
    "gacha_ensure_1",
    "gacha_ensure_10",
    "gacha_ensure_50",
    "social_all_features",
  ],
  janken_win: [
    "janken_first_win",
    "janken_win_50",
    "janken_streak_5",
    "janken_streak_10",
    "social_all_features",
  ],
  janken_lose: [],
  janken_draw: [],
  janken_challenge: ["janken_challenged_10", "social_all_features"],
  boss_attack: ["social_all_features"],
  command_use: ["social_first_command"],
  subscribe: ["subscribe_first", "subscribe_3", "subscribe_6", "subscribe_12"],
  mention_keyword: ["mention_admin_hi", "mention_memory_seeker", "mention_void_gazer"],
  received_mention: [
    "mention_admin_hi_self",
    "mention_memory_seeker_self",
    "mention_void_gazer_self",
  ],
  race_bet_placed: ["race_first_bet", "race_all_in"],
  race_bet_won: ["race_win_10", "race_big_win"],
  trade_complete: ["trade_first", "trade_50"],
  atm_transfer: ["atm_whale"],
  coupon_redeem: ["coupon_first", "coupon_collector"],
  shop_exchange: ["shop_first_exchange", "shop_big_spender"],
  prestige_complete: ["prestige_first", "prestige_3", "prestige_5"],
};

// --- Progress calculation strategies by achievement type ---

const increment: Strategy = currentValue => currentValue + 1;

const instant: Strategy = (_currentValue, achievement) => achievement.target_value;

/** The context already holds the running value (a streak, a total): take it as it is. */
const contextValue =
  (contextKey: string): Strategy =>
  (currentValue, _achievement, context) => {
    const value = context[contextKey];
    return typeof value === "number" ? value : currentValue;
  };

const threshold =
  (contextKey: string, minValue: number): Strategy =>
  (currentValue, achievement, context) =>
    reaches(context[contextKey], minValue) ? achievement.target_value : currentValue;

// Generic threshold check driven entirely by DB `condition` JSON — used for
// hidden achievements whose exact numeric threshold must NOT be hardcoded in
// this file (keeps secret thresholds out of git; only the DB row seeded via
// raw SQL knows the real number).
const conditionThreshold: Strategy = (currentValue, achievement, context) => {
  const { contextKey, minValue } = conditionOf(achievement);
  if (typeof contextKey !== "string" || contextKey === "") return currentValue;
  return reaches(context[contextKey], minValue) ? achievement.target_value : currentValue;
};

// Fully definition-driven strategy: the DB row's `condition` names both the
// event and the metric, so a new achievement needs no code change here (and
// its key never has to appear in this file — secret keys stay out of git).
const conditionMetric: Strategy = (currentValue, achievement, context) => {
  const { metric, month, contextKey } = conditionOf(achievement);
  switch (metric) {
    case "streak":
    case "total":
      return contextValue(metric)(currentValue, achievement, context);
    case "full_month":
      // `condition.month` (YYYY-MM) pins a full-month achievement to one
      // specific month. streak/total are cumulative and deliberately NOT
      // gated: only the month-shaped metric can be month-specific.
      // No `month` set = any month counts.
      if (isSet(month) && context["month"] !== month) return currentValue;
      return isSet(context["fullMonth"]) ? achievement.target_value : currentValue;
    case "best": {
      // The highest value any one event brought in `condition.contextKey`. Progress is stored as
      // an integer, so it is rounded down: 94.9 has not reached 95.
      const value = typeof contextKey === "string" ? context[contextKey] : undefined;
      return typeof value === "number" && Number.isFinite(value)
        ? Math.max(currentValue, Math.floor(value))
        : currentValue;
    }
    default:
      DefaultLogger.warn(
        `AchievementEngine: unknown condition.metric=${String(metric)} for achievement id=${String(achievement.id)}`
      );
      return currentValue;
  }
};

const timeWindow =
  (startHour: number, endHour: number): Strategy =>
  (currentValue, achievement) => {
    const hour = new Date(Date.now() + 8 * 60 * 60 * 1000).getUTCHours(); // Asia/Taipei
    return hour >= startHour && hour < endHour ? achievement.target_value : currentValue;
  };

const conditionalIncrement: Strategy = (currentValue, achievement, context) => {
  const { pullType } = conditionOf(achievement);
  if (isSet(pullType) && context["pullType"] !== pullType) return currentValue;
  return currentValue + 1;
};

function textOr(value: unknown, fallback: string): string {
  return typeof value === "string" ? value : fallback;
}

const mentionKeyword: Strategy = (currentValue, achievement, context) => {
  const { mentionTargetUserIds, keywords } = conditionOf(achievement);
  const targets = listOf(mentionTargetUserIds);
  if (targets.length === 0) return currentValue;

  const mentioned = listOf(context["mentionedUserIds"]);
  const allTagged = targets.every(id => mentioned.includes(id));
  return allTagged && matchesAllKeywords(textOr(context["text"], ""), keywords)
    ? achievement.target_value
    : currentValue;
};

const receivedMentionKeyword: Strategy = (currentValue, achievement, context) => {
  const mentionedByUserId = context["mentionedByUserId"];
  if (!isSet(mentionedByUserId) || mentionedByUserId === context["_userId"]) return currentValue;
  const { keywords } = conditionOf(achievement);
  return matchesAllKeywords(textOr(context["text"], ""), keywords)
    ? currentValue + 1
    : currentValue;
};

const ACHIEVEMENT_STRATEGY: Readonly<Record<string, Strategy>> = {
  chat_100: increment,
  chat_1000: increment,
  chat_5000: increment,
  chat_night_owl: timeWindow(3, 4),
  // Durable tracked-set is intercepted in evaluateInTransaction. Keep these no-op entries so
  // resolveAchievements still treats the keys as hardcoded and cannot drag them into a foreign event.
  chat_multi_group: cv => cv,
  gacha_first: instant,
  gacha_100: increment,
  gacha_500: increment,
  gacha_collector_50: contextValue("uniqueCount"),
  gacha_lucky: threshold("threeStarCount", 3),
  gacha_europe_1: conditionalIncrement,
  gacha_europe_10: conditionalIncrement,
  gacha_europe_50: conditionalIncrement,
  gacha_pickup_1: conditionalIncrement,
  gacha_pickup_10: conditionalIncrement,
  gacha_pickup_50: conditionalIncrement,
  gacha_ensure_1: conditionalIncrement,
  gacha_ensure_10: conditionalIncrement,
  gacha_ensure_50: conditionalIncrement,
  janken_first_win: instant,
  janken_win_50: increment,
  janken_streak_5: contextValue("streak"),
  janken_streak_10: contextValue("streak"),
  janken_challenged_10: increment,
  social_first_command: instant,
  social_all_features: cv => cv,
  subscribe_first: increment,
  subscribe_3: increment,
  subscribe_6: increment,
  subscribe_12: increment,
  mention_admin_hi: mentionKeyword,
  mention_memory_seeker: mentionKeyword,
  mention_void_gazer: mentionKeyword,
  mention_admin_hi_self: receivedMentionKeyword,
  mention_memory_seeker_self: receivedMentionKeyword,
  mention_void_gazer_self: receivedMentionKeyword,
  race_first_bet: instant,
  race_win_10: increment,
  race_all_in: conditionThreshold,
  race_big_win: conditionThreshold,
  trade_first: instant,
  trade_50: increment,
  atm_whale: conditionThreshold,
  coupon_first: instant,
  coupon_collector: increment,
  shop_first_exchange: instant,
  shop_big_spender: conditionThreshold,
  prestige_first: instant,
  prestige_3: conditionThreshold,
  // 5 matches PrestigeService.PRESTIGE_CAP, which is already public to players.
  prestige_5: threshold("prestigeCount", 5),
};

// Distinct-feature 的 item 語意固定在 code；tracking_key 同時是 definition revision。
// 不保存原始 item，只保存 achievement_id | tracking_key | item 的 SHA-256。
const TRACKED_CONTEXT_KEYS: Readonly<Record<string, string>> = Object.freeze({
  chat_multi_group: "groupId",
  social_all_features: "feature",
});

/**
 * Candidate rows for an event = the hardcoded key list (legacy events) UNION
 * every definition whose `condition.event` names this event. The second half is
 * what lets a new achievement ship as a DB row alone: no key here, no strategy
 * entry, therefore no secret key or threshold committed to git.
 *
 * Keys that already own a hardcoded strategy are excluded from the second half:
 * their strategy is written for their own event's context, and `resolveStrategy`
 * prefers it over the generic one. Without this guard a DB row setting
 * `condition.event` on such a key would drag it into a foreign event and run
 * that strategy against the wrong context — e.g. `gacha_first` (instant, always
 * returns target_value) would unlock on a signin. The event map stays the only
 * way a hardcoded key gets evaluated.
 */
function resolveAchievements(
  cache: readonly AchievementWithCategory[],
  eventType: string
): AchievementWithCategory[] {
  const byKey = (EVENT_ACHIEVEMENT_MAP[eventType] ?? []).flatMap(
    key => cache.find(a => a.key === key) ?? []
  );

  const seen = new Set(byKey.map(a => a.id));
  const byCondition = cache.filter(
    a => conditionOf(a)["event"] === eventType && !seen.has(a.id) && !ACHIEVEMENT_STRATEGY[a.key]
  );

  return [...byKey, ...byCondition];
}

/**
 * Pick the progress strategy for one achievement: an explicit per-key entry
 * wins; otherwise a definition carrying `condition.event` falls back to the
 * generic metric strategy.
 */
function resolveStrategy(achievement: AchievementWithCategory): Strategy | null {
  const byKey = ACHIEVEMENT_STRATEGY[achievement.key];
  if (byKey) return byKey;
  return isSet(conditionOf(achievement)["event"]) ? conditionMetric : null;
}

/**
 * Mutex ensure 必須在交易外 autocommit 執行。若在交易內 INSERT IGNORE 撞既有列，MySQL 會先取得
 * shared lock，再於 SELECT FOR UPDATE 升級 exclusive lock，兩連線可能互相等待。
 * 獨立 lock table 不依賴 user 表，所以被 mention 但尚無 user row 的 userId 也能安全序列化。
 */
export async function ensureUserLock(userId: string): Promise<void> {
  await AchievementUserLock.ensure(userId);
}

export async function lockUserInTransaction(trx: Transaction, userId: string): Promise<void> {
  if (!(await AchievementUserLock.lock(userId, trx))) {
    throw new Error("achievement_user_lock missing; call ensureUserLock before transaction");
  }
}

function trackedItemHash(achievementId: number, trackingKey: string, item: string): string {
  return crypto
    .createHash("sha256")
    .update(`${String(achievementId)}|${trackingKey}|${item}`)
    .digest("hex");
}

function parseTrackedItems(data: string | null): { found: boolean; items: string[] } {
  if (data === null) return { found: false, items: [] };
  let items: unknown;
  try {
    items = JSON.parse(data);
  } catch (error) {
    throw new Error("achievement tracked Redis payload malformed", { cause: error });
  }
  if (!isItemList(items)) throw new Error("achievement tracked Redis payload malformed");
  return { found: true, items: [...new Set(items)] };
}

function isItemList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(item => typeof item === "string" && item !== "");
}

/**
 * Per-(user, achievement) lazy migration + durable distinct marker（KTD7）。
 * - migration 不存在：成功交易內對 legacy Redis key 唯讀 GET，保留當下仍可觀測 membership；nil 是合法空集合。
 * - migration 已存在：永遠不再 GET；tracking_key 不符視為 definition revision mismatch，throw。
 * - item_hash 不存在才 INSERT marker 並 +1；既有 MySQL progress 只作 opaque baseline，不重算。
 * Redis error／malformed／revision mismatch 一律 throw，讓 strict pending 或 legacy 外層整筆 rollback。
 */
async function handleTrackedSetInTransaction(
  trx: Transaction,
  userId: string,
  achievement: AchievementWithCategory,
  trackingKey: string,
  newItem: unknown,
  currentValue: number
): Promise<number> {
  const migration = await AchievementTracking.findMigration(userId, achievement.id, trx);
  if (migration && migration.tracking_key !== trackingKey) {
    throw new Error("achievement tracked definition revision mismatch");
  }

  if (!migration) {
    const key = redisKeys.achievementTracked(userId, achievement.id);
    // Deliberately read-only. This branch is permanent for users who have not yet entered the new core.
    const observed = parseTrackedItems(await redis.get(key));
    await AchievementTracking.insertItems(
      userId,
      achievement.id,
      observed.items.map(item => trackedItemHash(achievement.id, trackingKey, item)),
      trx
    );
    await AchievementTracking.insertMigration(
      {
        user_id: userId,
        achievement_id: achievement.id,
        tracking_key: trackingKey,
        redis_found: observed.found ? 1 : 0,
        item_count: observed.items.length,
        baseline_value: currentValue,
      },
      trx
    );
  }

  if (!isSet(newItem)) return currentValue;
  const itemHash = trackedItemHash(achievement.id, trackingKey, String(newItem));
  if (await AchievementTracking.hasItem(userId, achievement.id, itemHash, trx)) return currentValue;
  await AchievementTracking.insertItems(userId, achievement.id, [itemHash], trx);
  return currentValue + 1;
}

/**
 * 共用 unlock + reward。INSERT IGNORE 保留為 mutex 後的第二道防線；unlock、刪 progress、reward
 * 全部使用呼叫端 trx。錯誤不吞，讓整筆 rollback。
 */
async function unlockAchievementInTransaction(
  trx: Transaction,
  userId: string,
  achievement: AchievementWithCategory
): Promise<boolean> {
  const created = await UserAchievementModel.unlock(userId, achievement.id, trx);
  await UserProgressModel.delete(userId, achievement.id, trx);
  if (!created) return false;

  if (achievement.reward_stones > 0) {
    await StoneLedgerService.grant({
      userId,
      amount: achievement.reward_stones,
      kind: "achievement_reward",
      trx,
    });
  }
  return true;
}

function logUnlocked(userId: string, achievement: AchievementWithCategory): void {
  DefaultLogger.info(
    `Achievement unlocked: ${achievement.key} for user ${userId} (+${String(achievement.reward_stones)} stones)`
  );
}

/**
 * Strict internal transaction core（U4 outbox consumer 可直接呼叫）。呼叫前必須先在 trx 外
 * `ensureUserLock(userId)`；本函式只在 trx 內 FOR UPDATE mutex，不自行開／提交交易。
 * progress／marker／unlock／reward 任一錯誤都 throw，讓呼叫端 rollback。
 */
export async function evaluateInTransaction(
  trx: Transaction,
  userId: string,
  eventType: string,
  context: EventContext = {}
): Promise<EvaluationResult> {
  await lockUserInTransaction(trx, userId);
  const cache = await getCache();
  const date = context["date"];
  const asOfDate = typeof date === "string" ? date : undefined;
  const achievements = resolveAchievements(cache, eventType).filter(a =>
    isEligible(userId, a, asOfDate)
  );
  if (achievements.length === 0) return { unlocked: [] };

  const allIds = achievements.map(a => a.id);
  const [unlockedIds, progressMap] = await Promise.all([
    UserAchievementModel.getUnlockedIds(userId, allIds, trx),
    UserProgressModel.getProgressByIds(userId, allIds, trx),
  ]);
  const ctx: EventContext = { ...context, _userId: userId };
  const updates: ProgressUpdate[] = [];
  const toUnlock: AchievementWithCategory[] = [];

  for (const achievement of achievements.filter(a => !unlockedIds.has(a.id))) {
    const currentValue = progressMap.get(achievement.id) ?? 0;
    const trackingKey = TRACKED_CONTEXT_KEYS[achievement.key];
    let newValue: number;
    if (trackingKey !== undefined) {
      newValue = await handleTrackedSetInTransaction(
        trx,
        userId,
        achievement,
        trackingKey,
        ctx[trackingKey],
        currentValue
      );
    } else {
      const strategy = resolveStrategy(achievement);
      newValue = strategy ? strategy(currentValue, achievement, ctx) : currentValue;
    }
    if (newValue === currentValue) continue;
    updates.push({ userId, achievementId: achievement.id, currentValue: newValue });
    if (newValue >= achievement.target_value) toUnlock.push(achievement);
  }

  if (updates.length > 0) await UserProgressModel.upsertMany(updates, trx);
  const unlocked: AchievementWithCategory[] = [];
  for (const achievement of toUnlock) {
    if (await unlockAchievementInTransaction(trx, userId, achievement)) unlocked.push(achievement);
  }
  return { unlocked };
}

/** Strict wrapper：errors propagate；供 U4 使用或需要自行交易的 strict caller。 */
export async function evaluateStrict(
  userId: string,
  eventType: string,
  context: EventContext = {}
): Promise<EvaluationResult> {
  await ensureUserLock(userId);
  const result = await transaction(trx => evaluateInTransaction(trx, userId, eventType, context));
  for (const achievement of result.unlocked) logUnlocked(userId, achievement);
  return result;
}

/**
 * Legacy 外部 API：回傳形狀與吞錯行為不變；內部改走同一 strict core。`unlocked` 只有 transaction
 * commit 成功後才回傳，任何 core 錯誤整筆 rollback、最外層唯一 catch 回 `{ unlocked: [] }`。
 */
export async function evaluate(
  userId: string,
  eventType: string,
  context: EventContext = {}
): Promise<EvaluationResult> {
  try {
    return await evaluateStrict(userId, eventType, context);
  } catch (err) {
    DefaultLogger.error("AchievementEngine.evaluate error:", err);
    return { unlocked: [] };
  }
}

export async function getUserSummary(userId: string): Promise<UserSummary> {
  const [
    allAchievements,
    categories,
    unlocked,
    recentUnlocks,
    nearCompletion,
    progressList,
    userProfile,
  ] = await Promise.all([
    AchievementModel.allWithCategories(),
    CategoryModel.all(),
    UserAchievementModel.findByUser(userId),
    UserAchievementModel.getRecentByUser(userId, 3),
    UserProgressModel.getNearCompletion(userId, 2),
    UserProgressModel.findByUser(userId),
    UserModel.findByPlatformId(userId),
  ]);

  const unlockedIds = new Set(unlocked.map(u => u.id));
  const unlockedAt = new Map(unlocked.map(u => [u.id, u.unlocked_at]));
  const progressMap = new Map(progressList.map(p => [p.id, p.current_value]));

  const eligibleAchievements = allAchievements.filter(a => isEligible(userId, a));
  const total = eligibleAchievements.length;
  const unlockedCount = unlocked.length;

  const categorySummary = categories.map(cat => {
    const catAchievements = eligibleAchievements.filter(a => a.category_key === cat.key);
    const catUnlocked = catAchievements.filter(a => unlockedIds.has(a.id));
    return {
      ...cat,
      total: catAchievements.length,
      unlocked: catUnlocked.length,
      achievements: catAchievements.map(a =>
        toPublic(
          {
            ...a,
            isUnlocked: unlockedIds.has(a.id),
            currentValue: progressMap.get(a.id) ?? 0,
            unlockedAt: unlockedAt.get(a.id) ?? null,
          },
          { includeDescription: unlockedIds.has(a.id) }
        )
      ),
    };
  });

  // getUserSummary is the shared exit for the LIFF achievement page, the
  // `/api/achievements/user/:userId` endpoint and the LINE flex card, so the
  // projection lives here rather than in each caller. The flex template only
  // reads allowlisted fields (icon/name/rarity/unlocked_at/current_value/
  // target_value/percentage), so it is unaffected.
  return {
    total,
    unlocked: unlockedCount,
    percentage: total > 0 ? Math.round((unlockedCount / total) * 100) : 0,
    categories: categorySummary,
    recentUnlocks: toPublicList(recentUnlocks, { includeDescription: true }),
    nearCompletion: toPublicList(nearCompletion),
    profile: userProfile
      ? { displayName: userProfile.display_name, pictureUrl: userProfile.picture_url }
      : null,
  };
}

export async function getStats(): Promise<AchievementStats[]> {
  return await AchievementModel.getStats();
}

/**
 * Direct idempotent unlock by achievement key. Used by flows that know exactly
 * which achievement to award (e.g. PrestigeService), bypassing the strategy-
 * based evaluate() path. Errors are logged and swallowed so caller side-effects
 * never rollback on reward-pipeline failure.
 */
export async function unlockByKey(userId: string, key: string): Promise<UnlockByKeyResult> {
  try {
    const cache = await getCache();
    const achievement = cache.find(a => a.key === key);
    if (!achievement) {
      DefaultLogger.warn(`AchievementEngine.unlockByKey: unknown key=${key}`);
      return { unlocked: false, reason: "unknown_key" };
    }
    if (!isEligible(userId, achievement)) {
      return { unlocked: false, reason: "ineligible" };
    }
    await ensureUserLock(userId);
    const result = await transaction<UnlockByKeyResult>(async trx => {
      await lockUserInTransaction(trx, userId);
      const unlockedIds = await UserAchievementModel.getUnlockedIds(userId, [achievement.id], trx);
      if (unlockedIds.has(achievement.id)) {
        return { unlocked: false, reason: "already_unlocked" };
      }
      const created = await unlockAchievementInTransaction(trx, userId, achievement);
      if (!created) return { unlocked: false, reason: "already_unlocked" };
      return { unlocked: true, achievement };
    });
    if (result.unlocked) logUnlocked(userId, achievement);
    return result;
  } catch (err) {
    DefaultLogger.error(`AchievementEngine.unlockByKey error for ${key}:`, err);
    return { unlocked: false, reason: "error" };
  }
}

const VETERAN_DAYS = 30;

export async function batchEvaluate(): Promise<void> {
  DefaultLogger.info("AchievementEngine: starting batch evaluation");
  const cache = await getCache();

  // Chat milestones: batch query
  const chatAchievements = cache.filter(a =>
    ["chat_100", "chat_1000", "chat_5000"].includes(a.key)
  );
  if (chatAchievements.length > 0) {
    // Lifetime XP = fully-banked prestige cycles (LV_MAX_TOTAL_EXP per cycle) +
    // current cycle progress. Post-prestige `current_exp` resets to 0, so a raw
    // current_exp query would revoke chat milestones on every prestige.
    const chatUsers = await ChatLifetimeExp.listAll(LV_MAX_TOTAL_EXP);
    const chatAchievementIds = chatAchievements.map(a => a.id);

    const existingUnlocks = await UserAchievementModel.listUnlocksOf(chatAchievementIds);
    const unlockedSet = new Set(
      existingUnlocks.map(u => `${u.user_id}:${String(u.achievement_id)}`)
    );

    for (const user of chatUsers) {
      const userId = user.user_id;
      const count = user.lifetime_exp;
      const candidates = chatAchievements.filter(
        achievement => !unlockedSet.has(`${userId}:${String(achievement.id)}`)
      );
      if (candidates.length === 0) continue;
      await ensureUserLock(userId);
      const unlocked = await transaction(async trx => {
        await lockUserInTransaction(trx, userId);
        const unlockedIds = await UserAchievementModel.getUnlockedIds(
          userId,
          candidates.map(a => a.id),
          trx
        );
        const progressMap = await UserProgressModel.getProgressByIds(
          userId,
          candidates.map(a => a.id),
          trx
        );
        const newlyUnlocked: AchievementWithCategory[] = [];
        for (const achievement of candidates) {
          if (unlockedIds.has(achievement.id)) continue;
          // Broad scan happened before the mutex. Never let its stale absolute count overwrite a
          // newer event-path increment that committed before this transaction acquired the lock.
          const currentValue = Math.max(count, progressMap.get(achievement.id) ?? 0);
          await UserProgressModel.upsert(userId, achievement.id, currentValue, trx);
          if (currentValue >= achievement.target_value) {
            if (await unlockAchievementInTransaction(trx, userId, achievement)) {
              newlyUnlocked.push(achievement);
            }
          }
        }
        return newlyUnlocked;
      });
      for (const achievement of unlocked) logUnlocked(userId, achievement);
    }
  }

  // Veteran achievement: batch check
  const veteranAchievement = cache.find(a => a.key === "social_veteran_30d");
  if (veteranAchievement) {
    const existingUnlocks = await UserAchievementModel.listUnlocksOf([veteranAchievement.id]);
    const unlockedUserIds = new Set(existingUnlocks.map(u => u.user_id));

    const veterans = await UserModel.listIdsRegisteredFor(VETERAN_DAYS);

    for (const userId of veterans) {
      if (unlockedUserIds.has(userId)) continue;
      await ensureUserLock(userId);
      const unlocked = await transaction(async trx => {
        await lockUserInTransaction(trx, userId);
        const unlockedIds = await UserAchievementModel.getUnlockedIds(
          userId,
          [veteranAchievement.id],
          trx
        );
        if (!unlockedIds.has(veteranAchievement.id)) {
          return unlockAchievementInTransaction(trx, userId, veteranAchievement);
        }
        return false;
      });
      if (unlocked) logUnlocked(userId, veteranAchievement);
    }
  }

  DefaultLogger.info("AchievementEngine: batch evaluation complete");
}
