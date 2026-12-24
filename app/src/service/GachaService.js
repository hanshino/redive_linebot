const moment = require("moment");
const config = require("config");
const { countBy, shuffle, uniqBy, difference, sum, uniq, pullAt } = require("lodash");

const GachaModel = require("../model/princess/gacha");
const InventoryModel = require("../model/application/Inventory");
const mysql = require("../util/mysql");
const redis = require("../util/redis");
const { inventory } = InventoryModel;
const GachaRecord = require("../model/princess/GachaRecord");
const GachaRecordDetail = require("../model/princess/GachaRecordDetail");
const GachaBanner = require("../model/princess/GachaBanner");
const SubscribeUser = require("../model/application/SubscribeUser");
const SubscribeCard = require("../model/application/SubscribeCard");

const SigninService = require("./SigninService");
const AchievementEngine = require("./AchievementEngine");
const SubscriptionService = require("./SubscriptionService");
const {
  play,
  filterPool,
  getRainbowCharater,
  makePickup,
  applyBannerRateUp,
  summarizePool,
  parseRate,
  fmtRate,
} = require("./gachaDrawUtil");
const i18n = require("../util/i18n");
const StoneLedger = require("./StoneLedger");
const STONE_ITEM_ID = require("./stoneItemId");
const { DefaultLogger } = require("../util/Logger");
const { time } = require("../middleware/timing");

class DailyQuotaExhaustedError extends Error {
  constructor(userId) {
    super("DAILY_QUOTA_EXHAUSTED");
    this.name = "DailyQuotaExhaustedError";
    this.code = "DAILY_QUOTA_EXHAUSTED";
    this.userId = userId;
  }
}

// Negative cache only: "this player has used today's quota". The gacha_record count read under
// the player lock inside the draw transaction is the authority; losing this key costs a query.
const quotaCacheKey = (userId, now = moment()) => `daily_gacha_${userId}_${now.format("MMDD")}`;

/**
 * @param {String} userId
 * @param {moment.Moment} day the day the quota was counted for
 */
async function rememberQuotaExhausted(userId, day) {
  const ttl = day.clone().endOf("day").diff(moment(), "seconds");
  // The count belongs to `day`; once that day is over there is nothing left to remember.
  if (ttl <= 0) return;
  // A subscription redeemed while the draw ran raises the quota: re-read it so the stale
  // number this draw started with cannot mark the player as done for the day.
  const [used, total] = await Promise.all([
    countTodayDraws(userId, mysql, day),
    dailyQuotaTotal(userId),
  ]);
  if (used < total) return;
  await redis.set(quotaCacheKey(userId, day), "1", { EX: ttl });
}

/**
 * Forget "quota used up" for today — call when a player's quota grows (new subscription).
 * @param {String} userId
 */
async function clearDailyQuotaCache(userId) {
  await redis.del(quotaCacheKey(userId));
}

function todayRange(now = moment()) {
  return [now.clone().startOf("day").toDate(), now.clone().endOf("day").toDate()];
}

async function countTodayDraws(userId, db, now = moment()) {
  const [row] = await db(GachaRecord.table)
    .where({ user_id: userId })
    .whereBetween("created_at", todayRange(now))
    .count({ count: "*" });
  return Number((row && row.count) || 0);
}

async function dailyQuotaTotal(userId) {
  const activeSubs = await getActiveGachaSubscriptions(userId, moment());
  return config.get("gacha.daily_limit") + sumGachaTimesBonus(activeSubs);
}

function resolveCost(pickup, ensure, europe, activeEuropeBanner) {
  if (pickup) {
    return { amount: config.get("gacha.pick_up_cost"), kind: "gacha_pickup_cost" };
  }
  if (ensure) {
    return { amount: config.get("gacha.ensure_cost"), kind: "gacha_ensure_cost" };
  }
  if (europe) {
    const amount =
      activeEuropeBanner && activeEuropeBanner.cost > 0
        ? activeEuropeBanner.cost
        : config.get("gacha.europe_cost");
    return { amount, kind: "gacha_europe_cost" };
  }
  return { amount: 0, kind: null };
}

function buildDailyPool(filteredPool, rateUpBanners, { pickup, ensure, europe }) {
  let pool = filteredPool;
  for (const banner of rateUpBanners) {
    if (banner.characterIds.length > 0) {
      pool = applyBannerRateUp(pool, banner.characterIds, banner.rate_boost);
    }
  }
  if (pickup) return makePickup(pool, 200);
  if (ensure) return pool;
  if (europe) return pool.filter(data => data.star == "3");
  return pool;
}

function drawRewards(dailyPool, times, { userId, ensure }) {
  let rareCount;
  let rewards;
  do {
    rewards = shuffle(play(dailyPool, times));
    if (ensure) {
      DefaultLogger.info(`${userId} 使用了保證抽，扣除3000顆女神石，並且將最後一抽強制轉彩！`);
      const rainbowPool = getRainbowCharater(dailyPool);
      rewards.pop();
      rewards.push(...play(rainbowPool, 1));
    }
    rareCount = countBy(rewards, "star");
  } while (rareCount[1] === 10);
  return { rewards, rareCount };
}

function computeRepeatReward(uniqRewards, duplicateItems) {
  return sum(
    duplicateItems.map(id => {
      const target = uniqRewards.find(r => r.id === id);
      switch (parseInt(target.star)) {
        case 1:
          return config.get("gacha.silver_repeat_reward");
        case 2:
          return config.get("gacha.gold_repeat_reward");
        case 3:
          return config.get("gacha.rainbow_repeat_reward");
        default:
          return 0;
      }
    })
  );
}

/**
 * 每日一抽：入場（今日額度）、扣款、抽卡、入帳，一次完成。不涉及任何 bot context / reply。
 * 呼叫端只需要說「這個人用這個模式抽一次」，並處理兩種拒絕：
 *   - DailyQuotaExhaustedError：今日額度已用完，什麼都沒寫入。
 *   - StoneLedger.InsufficientStoneError：女神石不足，什麼都沒寫入。
 * 額度在抽卡交易內、鎖住玩家後才計數，所以 bot 指令與排程同時抽也不會超額。
 * 群組冷卻、成功後的回覆與 notifyUnlocks 仍由呼叫端負責。
 *
 * @param {string} userId LINE User ID
 * @param {Object} [opts]
 * @param {string} [opts.tag]       轉蛋池標籤（undefined 即為預設公主池）
 * @param {boolean} [opts.pickup]   祈願（花費女神石提升彩率）
 * @param {boolean} [opts.ensure]   保證（最後一抽必彩）
 * @param {boolean} [opts.europe]   歐洲（只彩池）
 * @returns {Promise<{
 *   rewards: Array,
 *   rareCount: Object,
 *   newCharacters: Array,
 *   ownCharactersCount: number,
 *   repeatReward: number,
 *   godStoneCost: number,
 *   unlocks: Array
 * }>}
 * @throws {DailyQuotaExhaustedError}
 * @throws {StoneLedger.InsufficientStoneError}
 */
async function runDailyDraw(userId, opts = {}) {
  const { tag, pickup = false, ensure = false, europe = false } = opts;
  const times = 10;

  // One "today" for the whole draw, so a draw that straddles midnight is counted and cached
  // against the day it started on.
  const day = moment();
  const rememberExhausted = () =>
    rememberQuotaExhausted(userId, day).catch(err =>
      DefaultLogger.warn(`GachaService.runDailyDraw quota cache failed: ${err && err.message}`)
    );

  if (await redis.get(quotaCacheKey(userId, day))) throw new DailyQuotaExhaustedError(userId);
  const quotaTotal = await dailyQuotaTotal(userId);
  // Cheap early exit; the locked count inside the transaction below is what actually decides.
  if ((await countTodayDraws(userId, mysql, day)) >= quotaTotal) {
    await rememberExhausted();
    throw new DailyQuotaExhaustedError(userId);
  }

  // banners and the gacha pool are independent reads — fetch them concurrently
  // to save one DB round-trip on the hot daily-draw path.
  const [allActiveBanners, gachaPool] = await Promise.all([
    time("rd.banners", () => GachaBanner.getActiveBannersWithCharacters()),
    time("rd.pool", () => GachaModel.getDatabasePool()),
  ]);
  const rateUpBanners = allActiveBanners.filter(b => b.type === "rate_up");
  const europeBanners = allActiveBanners.filter(b => b.type === "europe");
  const activeEuropeBanner = europe && europeBanners.length > 0 ? europeBanners[0] : null;

  const filteredPool = filterPool(gachaPool, tag);
  const dailyPool = buildDailyPool(filteredPool, rateUpBanners, { pickup, ensure, europe });

  const cost = resolveCost(pickup, ensure, europe, activeEuropeBanner);

  const debugEnabled = process.env.GACHA_DEBUG_LOG === "1";
  let debugCtx = null;
  if (debugEnabled) {
    const mode = europe ? "europe" : ensure ? "ensure" : pickup ? "pickup" : "daily";
    const bannerIdSet = new Set(rateUpBanners.flatMap(b => b.characterIds || []));
    const prePool = summarizePool(filteredPool);
    const postPool = summarizePool(dailyPool);
    const bannerMeta = rateUpBanners.map(b => ({
      id: b.id,
      name: b.name,
      rate_boost: b.rate_boost,
      characters: (b.characterIds || []).length,
    }));
    // 在 sum-of-rate 權重池下，per-pull 命中機率 = rate / total，
    // 因此 10 抽期望命中次數（不是百分比）= 10 × rate / total。
    const expectedRainbowPer10 =
      postPool.total > 0 ? fmtRate((postPool.byStar[3] / postPool.total) * times) : 0;
    DefaultLogger.info(
      `[gacha-draw] user=${userId} tag=${tag || "default"} mode=${mode} cost=${cost.amount} ` +
        `banners=${rateUpBanners.length} bannerCharacters=${bannerIdSet.size} ` +
        `bannerMeta=${JSON.stringify(bannerMeta)} ` +
        `pre={"entries":${prePool.entries},"total":${fmtRate(prePool.total)},` +
        `"star1":${fmtRate(prePool.byStar[1])},"star2":${fmtRate(prePool.byStar[2])},"star3":${fmtRate(prePool.byStar[3])}} ` +
        `post={"entries":${postPool.entries},"total":${fmtRate(postPool.total)},` +
        `"star1":${fmtRate(postPool.byStar[1])},"star2":${fmtRate(postPool.byStar[2])},"star3":${fmtRate(postPool.byStar[3])}} ` +
        `expectedRainbowPer10=${expectedRainbowPer10}`
    );

    if (rateUpBanners.length > 0 && postPool.total > 0) {
      const preMap = new Map(filteredPool.map(d => [d.id, d]));
      const postMap = new Map(dailyPool.map(d => [d.id, d]));
      const bannerDetails = rateUpBanners.map(b => ({
        id: b.id,
        name: b.name,
        rate_boost: b.rate_boost,
        characters: (b.characterIds || []).map(cid => {
          const preR = parseRate(preMap.get(cid));
          const postR = parseRate(postMap.get(cid));
          return {
            id: cid,
            preRate: fmtRate(preR),
            postRate: fmtRate(postR),
            shareOfPool: fmtRate((postR / postPool.total) * 100),
            expectedPer10: fmtRate((postR / postPool.total) * times),
          };
        }),
      }));
      DefaultLogger.info(
        `[gacha-banner] user=${userId} mode=${mode} details=${JSON.stringify(bannerDetails)}`
      );
    }

    debugCtx = { mode, bannerIdSet };
  }

  const { rewards, rareCount } = drawRewards(dailyPool, times, { userId, ensure });

  if (debugCtx) {
    const bannerHits = rewards.filter(r => debugCtx.bannerIdSet.has(r.id)).length;
    DefaultLogger.info(
      `[gacha-result] user=${userId} mode=${debugCtx.mode} ` +
        `silver=${rareCount[1] || 0} gold=${rareCount[2] || 0} rainbow=${rareCount[3] || 0} ` +
        `bannerHits=${bannerHits}`
    );
  }

  const uniqRewards = uniqBy(rewards, "id");
  const rawRewardIds = rewards.map(r => r.id);
  const rewardIds = uniq(rawRewardIds);

  // Filled in under the player lock: what counts as "new" depends on what the player owns at
  // that moment, and two draws of one player must not both treat the same character as new.
  let ownCharactersCount = 0;
  let newCharacters = [];
  let repeatReward = 0;

  let signinCreated = false;
  let signinDate = null;
  let usedBefore = 0;
  await time("rd.tx", async () => {
    await mysql.transaction(async trx => {
      // The player's `user` row is the mutex for their daily draws (free draws touch no 餘額).
      // No row means nothing to lock, so refuse instead of drawing unserialised.
      const player = await trx("user").where({ platform_id: userId }).forUpdate().first("id");
      if (!player) throw new Error(`GachaService.runDailyDraw: no user row for ${userId}`);
      usedBefore = await countTodayDraws(userId, trx, day);
      if (usedBefore >= quotaTotal) throw new DailyQuotaExhaustedError(userId);

      const ownItems = await time("rd.inventory", () =>
        trx(inventory.table)
          .where({ userId })
          .select("itemId")
          .andWhereNot("itemId", STONE_ITEM_ID)
          .orderBy("itemId", "asc")
      );
      const ownItemIds = ownItems.map(item => item.itemId);
      ownCharactersCount = ownItemIds.length;

      const duplicateItems = [...rawRewardIds];
      const newItemIds = difference(rewardIds, ownItemIds);
      pullAt(
        duplicateItems,
        newItemIds.map(id => duplicateItems.indexOf(id))
      );

      repeatReward = computeRepeatReward(uniqRewards, duplicateItems);
      newCharacters = uniqRewards.filter(r => newItemIds.includes(r.id));

      if (cost.amount > 0) {
        // Throws InsufficientStoneError and rolls the whole draw back when the player cannot pay.
        await StoneLedger.deduct({ userId, amount: cost.amount, kind: cost.kind, trx });
      }

      if (newCharacters.length > 0) {
        await trx(inventory.table).insert(
          newCharacters.map(character => ({
            userId,
            itemId: character.id,
            itemAmount: 1,
            attributes: JSON.stringify([{ key: "star", value: parseInt(character.star) }]),
            note: i18n.__("message.gacha.new_character_note"),
          }))
        );
      }

      if (repeatReward > 0) {
        await StoneLedger.grant({
          userId,
          amount: repeatReward,
          kind: "gacha_repeat_reward",
          trx,
        });
      }

      const [insertedId] = await trx(GachaRecord.table).insert({
        user_id: userId,
        silver: rareCount[1] || 0,
        gold: rareCount[2] || 0,
        rainbow: rareCount[3] || 0,
        has_new: newCharacters.length > 0 ? 1 : 0,
      });
      const gachaRecordId = insertedId;

      if (rewards.length > 0 && gachaRecordId) {
        const newIdSet = new Set(newCharacters.map(c => c.id));
        await trx(GachaRecordDetail.table).insert(
          rewards.map(r => ({
            gacha_record_id: gachaRecordId,
            user_id: userId,
            character_id: r.id,
            star: parseInt(r.star),
            is_new: newIdSet.has(r.id) ? 1 : 0,
          }))
        );
      }

      // 簽到與轉蛋紀錄同進同退：交易回滾時不會留下「有簽到、沒轉蛋」的孤兒列。
      const signin = await SigninService.recordNormal(userId, { trx });
      signinCreated = signin.created;
      signinDate = signin.date;
    });
  });

  if (usedBefore + 1 >= quotaTotal) await rememberExhausted();

  // 成就評估必須在 commit 之後 —— 交易內查 streak/total 會讀到未提交的狀態。
  // 只有真的新增了 ledger 才評估，同一天重抽不重複觸發。
  const signinUnlocks = signinCreated
    ? await time("rd.signinAchievement", () =>
        SigninService.evaluateAchievements(userId, {
          source: "normal",
          date: signinDate,
        }).then(r => r.unlocked || [])
      )
    : [];

  const { unlocked } = await time("rd.achievement", () =>
    AchievementEngine.evaluate(userId, "gacha_pull", {
      threeStarCount: rareCount[3] || 0,
      uniqueCount: ownCharactersCount + newCharacters.length,
      pullType: europe ? "europe" : ensure ? "ensure" : pickup ? "pickup" : undefined,
      feature: "gacha",
    }).catch(err => {
      DefaultLogger.warn(
        `GachaService.runDailyDraw achievement.evaluate failed user=${userId}: ${err && err.message}`
      );
      return { unlocked: [] };
    })
  );

  return {
    rewards,
    rareCount,
    newCharacters,
    ownCharactersCount,
    repeatReward,
    godStoneCost: cost.amount,
    unlocks: [...(unlocked || []), ...signinUnlocks],
  };
}

/**
 * 取得某玩家「當下有效」的訂閱列（含覆蓋規則的 paused 標記，見 SubscriptionService.resolveActive）。
 * 每日額度（runDailyDraw 的入場判斷與 getRemainingDailyQuota 的顯示）都從這裡算。
 * @param {String} userId
 * @param {Date|import("moment").Moment} now
 * @returns {Promise<Array<Object>>} 每列含 paused/supersededByEndAt，見 SubscriptionService.resolveActive
 */
async function getActiveGachaSubscriptions(userId, now) {
  const nowDate = moment(now).toDate();
  const rows = await SubscribeUser.all({ filter: { user_id: userId } }).join(
    SubscribeCard.table,
    SubscribeCard.getColumnName("key"),
    SubscribeUser.getColumnName("subscribe_card_key")
  );
  return SubscriptionService.resolveActive(rows, nowDate);
}

/**
 * 加總「未被覆蓋」訂閱卡的 gacha_times effect。輸入為 getActiveGachaSubscriptions 的結果，
 * 純函式、不查詢。
 * @param {Array<Object>} activeSubs
 * @returns {Number}
 */
function sumGachaTimesBonus(activeSubs) {
  return activeSubs
    .filter(sub => !sub.paused)
    .reduce((acc, sub) => {
      const effects = Array.isArray(sub.effects)
        ? sub.effects
        : typeof sub.effects === "string"
          ? JSON.parse(sub.effects || "[]")
          : [];
      const eff = effects.find(e => e && e.type === "gacha_times");
      return acc + (eff && eff.value ? eff.value : 0);
    }, 0);
}

/**
 * 回傳使用者今日的每日抽卡配額狀態（顯示用；真正的入場判斷在 runDailyDraw 的交易內）。
 * 基礎額度 = config.gacha.daily_limit，每張有效且未被覆蓋的訂閱卡額外加上其 gacha_times effect。
 * @param {string} userId
 * @returns {Promise<{total:number, used:number, remaining:number}>}
 */
async function getRemainingDailyQuota(userId) {
  const total = await dailyQuotaTotal(userId);
  const used = await countTodayDraws(userId, mysql);

  return { total, used, remaining: Math.max(0, total - used) };
}

module.exports = {
  runDailyDraw,
  DailyQuotaExhaustedError,
  clearDailyQuotaCache,
  getRemainingDailyQuota,
  getActiveGachaSubscriptions,
  sumGachaTimesBonus,
  resolveCost,
};
