const GachaModel = require("../../model/princess/gacha");
const GachaTemplate = require("../../templates/princess/gacha");
const allowParameter = ["name", "headimage_url", "star", "rate", "is_princess", "tag"];
const redis = require("../../util/redis");
const { DefaultLogger } = require("../../util/Logger");
const { isNull, countBy, shuffle } = require("lodash");
const GachaBanner = require("../../model/princess/GachaBanner");
const config = require("config");
const i18n = require("../../util/i18n");
const commonTemplate = require("../../templates/common");
const { notifyUnlocks } = require("../application/unlockNotice");
const GachaService = require("../../service/GachaService");
const GachaRankService = require("../../service/GachaRankService");
const StoneLedger = require("../../service/StoneLedger");
const { play, filterPool, summarizePool, fmtRate } = require("../../service/gachaDrawUtil");
const { time } = require("../../util/timing");
const UserModel = require("../../model/application/UserModel");

function GachaException(message, code) {
  this.message = message;
  this.code = code;
  this.name = "Gacha";
}

GachaException.prototype = new Error();

/**
 * 針對群組單一用戶進行冷卻時間設定
 * @param {String} userId
 * @param {String} groupId
 */
async function isAble(userId, groupId) {
  const groupCooldown = config.get("gacha.group_cooldown");
  // 使用 setnx 限制群組單一用戶轉蛋次數
  let key = `GachaCoolDown_${userId}_${groupId}`;
  let result = await redis.set(key, 1, {
    EX: groupCooldown,
    NX: true,
  });

  return !isNull(result);
}

/**
 * 針對用戶進行冷卻時間設定，避免用戶快速轉蛋
 * @param {String} userId 用戶ID
 */
async function userCooldown(userId) {
  const userCooldown = config.get("gacha.user_cooldown");
  // 使用 setnx 限制用戶轉蛋次數
  let key = `GachaCoolDown_${userId}`;
  let result = await redis.set(key, 1, {
    EX: userCooldown,
    NX: true,
  });

  return !isNull(result);
}

/**
 * 檢視自己的轉蛋包包
 * @param {import("../../lib/bot").LineContext} context
 */
async function showGachaBag(context) {
  if (context.state.guildConfig.Gacha === "N") return;
  const bagUri = commonTemplate.getLiffUri("tall", "/bag");
  const bubble = commonTemplate.genActionBubble({
    icon: "🎁",
    title: "轉蛋包包",
    subtitle: "管理你的抽卡紀錄",
    url: bagUri,
    theme: "indigo",
    cta: "開啟包包",
  });

  context.replyFlex("轉蛋包包：管理你的抽卡紀錄", bubble);
}

/**
 * 進行模擬轉蛋
 * @param {import("../../lib/bot").LineContext} context
 * @param {import("../../lib/bot").Props} param1
 * @param {Boolean} param1.pickup
 * @param {Boolean} param1.ensure
 */
async function gacha(context, { match, pickup, ensure = false, europe = false }) {
  let { tag, times = 10 } = match.groups;
  const { userId, type, groupId } = context.event.source;

  // Europe banner pre-check for the early-return text; the service resolves the cost itself.
  const allActiveBanners = await time("gacha.banners", () =>
    GachaBanner.getActiveBannersWithCharacters()
  );
  const europeBanners = allActiveBanners.filter(b => b.type === "europe");
  const rateUpBanners = allActiveBanners.filter(b => b.type === "rate_up");

  if (europe && europeBanners.length === 0) {
    return context.replyText(i18n.__("message.gacha.cross_year_only"));
  }

  if (type === "group" && context.state.guildConfig.Gacha === "N") {
    DefaultLogger.info(`${userId} 在群組 ${groupId} 嘗試進行轉蛋，但該群組已關閉轉蛋功能`);
    return;
  }

  // 檢查是否能進行轉蛋
  // 測試環境中，不進行冷卻時間檢查
  // 私聊狀態下，不進行冷卻時間檢查
  // 群組狀態下，進行冷卻時間檢查
  const isAbleGacha =
    process.env.NODE_ENV !== "production" ||
    (type !== "group" && (await userCooldown(userId))) ||
    (type === "group" && (await isAble(userId, groupId)));

  if (!isAbleGacha) {
    return;
  }

  const gachaPool = await time("gacha.pool", () => GachaModel.getDatabasePool());
  const filteredPool = filterPool(gachaPool, tag);
  // 是否為公主池
  const isPrincessPool = filteredPool.findIndex(pool => pool.isPrincess == 0) === -1;
  // 暫時恆為 10 次
  times = 10;

  // 不包含每日一抽的普通模擬轉蛋
  const normalGacha = () => {
    const rewards = shuffle(play(filteredPool, times));
    const rareCount = countBy(rewards, "star");
    if (process.env.GACHA_DEBUG_LOG === "1") {
      const summary = summarizePool(filteredPool);
      const bannerIdSet = new Set(rateUpBanners.flatMap(b => b.characterIds || []));
      const bannerHits = rewards.filter(r => bannerIdSet.has(r.id)).length;
      const expectedRainbowPer10 =
        summary.total > 0 ? fmtRate((summary.byStar[3] / summary.total) * times) : 0;
      DefaultLogger.info(
        `[gacha-normal] user=${userId} tag=${tag || "default"} ` +
          `banners=${rateUpBanners.length} bannerCharacters=${bannerIdSet.size} ` +
          `note=banner-rate-up-not-applied ` +
          `pool={"entries":${summary.entries},"total":${fmtRate(summary.total)},` +
          `"star1":${fmtRate(summary.byStar[1])},"star2":${fmtRate(summary.byStar[2])},"star3":${fmtRate(summary.byStar[3])}} ` +
          `silver=${rareCount[1] || 0} gold=${rareCount[2] || 0} rainbow=${rareCount[3] || 0} ` +
          `bannerHits=${bannerHits} expectedRainbowPer10=${expectedRainbowPer10}`
      );
    }
    const bubble = GachaTemplate.line.generateGachaResult({
      rewards,
      tag,
      rareCount,
      hasCooldown: type === "group",
    });
    return time("gacha.reply.normal", () =>
      context.replyFlex(`轉蛋結果：${GachaTemplate.line.formatRareSummary(rareCount)}`, bubble)
    );
  };
  // 非公主轉蛋池，無法進行每日一抽，直接抽完並且發送結果
  if (!isPrincessPool) {
    return await normalGacha();
  }

  // 進行每日一抽：額度與女神石是否足夠由 GachaService.runDailyDraw 判斷。
  // 這裡讀的餘額只用來顯示在結果卡上。
  const userOwnStone = await StoneLedger.getBalance(userId);

  let result;
  try {
    result = await time("gacha.runDaily", () =>
      GachaService.runDailyDraw(userId, { tag, pickup, ensure, europe })
    );
  } catch (err) {
    // 今日額度已用完：改成不入帳的模擬轉蛋
    if (err instanceof GachaService.DailyQuotaExhaustedError) {
      return await normalGacha();
    }
    if (err instanceof StoneLedger.InsufficientStoneError) {
      return context.replyText(i18n.__("message.gacha.not_enough_stone"));
    }
    DefaultLogger.warn(`[gacha] runDailyDraw failed for ${userId}: ${err.message}`);
    console.log(err);
    return context.replyText(
      i18n.__("message.error_contact_admin", {
        user_id: userId,
        error_key: "gacha_daily: transaction error when insert data",
      })
    );
  }

  const bubbles = [];
  bubbles.push(
    GachaTemplate.line.generateGachaResult({
      rewards: result.rewards,
      tag,
      rareCount: result.rareCount,
      hasCooldown: type === "group",
    })
  );

  const allCharactersCount = await time("gacha.allChars", () =>
    GachaModel.getPrincessCharacterCount()
  );

  bubbles.unshift(
    GachaTemplate.line.generateDailyGachaInfo({
      newCharacters: result.newCharacters,
      collectedCount: result.ownCharactersCount + result.newCharacters.length,
      allCount: allCharactersCount,
      ownGodStone: userOwnStone,
      costGodStone: result.godStoneCost,
      gainGodStoneAmount: result.repeatReward,
    })
  );

  await time("gacha.notify", () => notifyUnlocks(context, userId, result.unlocks));

  return time("gacha.reply.daily", () =>
    context.replyFlex(`每日一抽結果：${GachaTemplate.line.formatRareSummary(result.rareCount)}`, {
      type: "carousel",
      contents: bubbles,
    })
  );
}

exports.play = gacha;
exports.showGachaBag = showGachaBag;

exports.api = {};

exports.api.showGachaPool = (req, res) => {
  GachaModel.getDatabasePool().then(pool => res.json(pool));
};

exports.api.updateCharacter = updateCharacter;
exports.api.insertCharacter = insertCharacter;
exports.api.deleteCharacter = deleteCharacter;
exports.api.showGachaRank = showGachaRank;
exports.api.showGodStoneRank = showGodStoneRank;

function trimParamter(rowData) {
  let objParam = {};

  Object.keys(rowData).forEach(key => {
    if (allowParameter.includes(key.toLocaleLowerCase())) {
      objParam[key] = rowData[key];
    }
  });

  return objParam;
}

function validateRate(value) {
  const rateValue = parseFloat(value);
  if (isNaN(rateValue) || rateValue < 0)
    throw new GachaException("rate must be a valid number >= 0", 5);
}

function sanitizeImageUrl(url) {
  if (!url) return url;
  const cleaned = url
    .trim()
    .replace(/^['"]+|['"]+$/g, "")
    .trim();
  if (!cleaned.startsWith("https://")) {
    throw new GachaException("headimage_url must start with https://", 4);
  }
  return cleaned;
}

function applyImageUrlSanitize(objParam) {
  const urlKey = Object.keys(objParam).find(k => k.toLowerCase() === "headimage_url");
  if (urlKey && objParam[urlKey]) {
    objParam[urlKey] = sanitizeImageUrl(objParam[urlKey]);
  }
}

async function updateCharacter(req, res) {
  const { id, data } = req.body;
  let result = {};

  try {
    if (id === undefined) throw new GachaException("Parameter id missing", 1);
    if (data === undefined) throw new GachaException("Parameter data missing", 2);

    let objParam = trimParamter(data);

    if (objParam.rate !== undefined) validateRate(objParam.rate);

    applyImageUrlSanitize(objParam);

    await GachaModel.updateData(id, objParam);
  } catch (e) {
    if (!(e instanceof GachaException)) throw e;
    res.status(400);
    result = { message: e.message };
  }

  res.json(result);
}

async function insertCharacter(req, res) {
  const data = req.body;
  let result = {};

  try {
    if (data === undefined) throw new GachaException("Parameter data missing", 2);

    let objParam = trimParamter(data);

    if (Object.keys(objParam).length < 5) throw new GachaException("Parameter Leak", 3);

    validateRate(objParam.rate);

    applyImageUrlSanitize(objParam);

    await GachaModel.insertNewData(objParam);
  } catch (e) {
    if (!(e instanceof GachaException)) throw e;
    res.status(400);
    result = { message: e.message };
  }

  res.json(result);
}

async function deleteCharacter(req, res) {
  const { id } = req.params;
  let result = {};

  try {
    if (id === undefined) throw new GachaException("Parameter id missing", 1);
    await GachaModel.deleteData(id);
  } catch (e) {
    if (!(e instanceof GachaException)) throw e;
    res.status(400);
    result = { message: e.message };
  }

  res.json(result);
}

async function showGachaRank(req, res) {
  try {
    let { type } = req.params;
    let rankDatas = await GachaRankService.getCollectedRank({ type: parseInt(type) });
    // 名字沿用 model 的快取；頭像從 user 表補（一次查詢）
    const profiles = await UserModel.getProfiles(rankDatas.map(data => data.userId));

    // 公開 API 不回 LINE userId
    res.json(
      rankDatas.map(data => ({
        displayName: data.displayName,
        cnt: data.cnt,
        pictureUrl: profiles.get(data.userId)?.pictureUrl || null,
      }))
    );
  } catch (e) {
    if (!(e instanceof GachaException)) throw e;
    res.status(400).json({ message: e.message });
  }
}

/**
 * 呼叫女神石排行 api
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 */
async function showGodStoneRank(req, res) {
  try {
    const rankData = await StoneLedger.topBalances({ limit: 10 });
    const userIds = rankData.map(data => data.userId);
    // Batch-resolve displayName once (DB-backed cache, no LINE call) instead of
    // one LINE profile fetch per ranked user.
    const profiles = await UserModel.getProfiles(userIds);
    // 公開 API 不回 LINE userId
    const result = rankData.map((data, index) => ({
      amount: data.amount,
      displayName: profiles.get(data.userId)?.displayName || `未知${index + 1}`,
      pictureUrl: profiles.get(data.userId)?.pictureUrl || null,
    }));

    res.json(result);
  } catch (e) {
    DefaultLogger.warn(e);
    return res.status(400).json({ message: e.message });
  }
}
