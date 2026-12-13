const ChatUserData = require("../../model/application/ChatUserData");
const ChatExpUnit = require("../../model/application/ChatExpUnit");
const XpHistoryService = require("../../service/XpHistoryService");
const XpHistoryBubble = require("../../templates/application/XpHistory/Bubble");
const ChatExpDaily = require("../../model/application/ChatExpDaily");
const PrestigeTrial = require("../../model/application/PrestigeTrial");
const UserBlessing = require("../../model/application/UserBlessing");
const PrestigeBlessing = require("../../model/application/PrestigeBlessing");
const UserPrestigeTrial = require("../../model/application/UserPrestigeTrial");
const UserPrestigeHistory = require("../../model/application/UserPrestigeHistory");
const UserModel = require("../../model/application/UserModel");
const MeTemplate = require("../../templates/application/Me");
const PrestigeStatusTemplate = require("../../templates/application/Prestige/Status");
const commonTemplate = require("../../templates/common");
const { DefaultLogger } = require("../../util/Logger");
const { getClient } = require("../../lib/bot");
const mysql = require("../../util/mysql");
const { evaluateBuildAchievementKeys, PRESTIGE_CAP } = require("../../service/PrestigeService");
const LineClient = getClient("line");
const GachaModel = require("../../model/princess/gacha");
const GachaRecord = require("../../model/princess/GachaRecord");
const JankenResult = require("../../model/application/JankenResult");
const SigninService = require("../../service/SigninService");
const DailyQuestModel = require("../../model/application/DailyQuest");
const SponsorshipModel = require("../../model/application/Sponsorship");
const SubscribeUserModel = require("../../model/application/SubscribeUser");
const SubscribeCardModel = require("../../model/application/SubscribeCard");
const SubscriptionService = require("../../service/SubscriptionService");
const { get } = require("lodash");
const moment = require("moment");
const i18n = require("../../util/i18n");
const { inventory } = require("../../model/application/Inventory");
const { time } = require("../../middleware/timing");

/**
 * Build the prestige status flags shown on the adventure card / queries.
 * Awakened players never show the active-trial flag (cap reached).
 *
 * @param {Object} input
 * @param {Number} input.prestigeCount
 * @param {Boolean} input.awakened
 * @param {Number|null} input.activeTrialStar
 * @returns {Array<String>}
 */
function buildPrestigeFlags({ prestigeCount, awakened, activeTrialStar }) {
  const flags = [];
  if (awakened) flags.push("✨ 覺醒者");
  if (!awakened && activeTrialStar) flags.push(`⚔️ ★${activeTrialStar} 試煉中`);
  if (!awakened && prestigeCount === 0) flags.push("🌱 蜜月 +20% XP");
  if (!awakened && prestigeCount > 0) {
    flags.push(`${"★".repeat(prestigeCount)} 轉生 ${prestigeCount} 次`);
  }
  return flags;
}

/**
 * Resolve the active trial star number from the user row + cached trial defs.
 */
function resolveActiveTrialStar(activeTrialId, allTrials) {
  if (!activeTrialId) return null;
  const cfg = allTrials.find(t => t.id === activeTrialId);
  return cfg ? cfg.star : null;
}

const { resolveTierUppers } = require("../../service/chatXp/diminishTier");
const { todayUtc8 } = require("../../util/date");

const XP_HISTORY_LIFF_PATH = "/xp-history";
const SIGNIN_LIFF_PATH = "/signin";

// 未暫停在前、暫停在後；同組內依此排序（其餘 key 排最後）。
const SUBSCRIPTION_RANK = { month_plus: 0, month: 1, season: 2 };
const subscriptionRank = key => (key in SUBSCRIPTION_RANK ? SUBSCRIPTION_RANK[key] : 99);

/**
 * 組出 /me 用的 subscriptionCards 契約（固定欄位，template lane 依此渲染，不得改欄位名）：
 * `{ key, titleText, expireText, effects: [{text, exclusive}], paused: null|"resume"|"expire" }[]`
 *
 * @param {Array<{key:String, effects:Array|String, end_at:Date|String, start_at:Date|String}>} subscribeInfo
 *   getSubscribeInfo() 的原始輸出，欄位名為 "key"（非 subscribe_card_key）。
 * @param {Date} now
 * @returns {Array<Object>}
 */
function buildSubscriptionCards(subscribeInfo, now) {
  // resolveActive 依 subscribe_card_key 判斷覆蓋規則；這裡的查詢欄位叫 "key"
  // （沿用既有輸出契約，未更動查詢），餵給 helper 前先映射一次欄位名。
  const resolved = SubscriptionService.resolveActive(
    (subscribeInfo || []).map(card => ({ ...card, subscribe_card_key: card.key })),
    now
  );

  return resolved
    .slice()
    .sort((a, b) => {
      if (a.paused !== b.paused) return a.paused ? 1 : -1;
      return subscriptionRank(a.key) - subscriptionRank(b.key);
    })
    .map(card => {
      let paused = null;
      if (card.paused) {
        paused = moment(card.end_at).isAfter(moment(card.supersededByEndAt)) ? "resume" : "expire";
      }
      return {
        key: card.key,
        titleText: i18n.__(`message.subscribe.${card.key}`),
        expireText: moment(card.end_at).format("YYYY-MM-DD"),
        effects: (card.effects || []).map(effect => ({
          text: SubscriptionService.formatEffectRow(effect),
          exclusive: effect.type === "auto_janken_match",
        })),
        paused,
      };
    });
}

/**
 * 累積贊助金額，讀贊助後台登記的 sponsorship 帳本（user.id 對應，DB decimal SUM 回字串）。
 * ponytail: 舊 donate_list 不再計入，歷史贊助需走後台 history 補登 + 綁定。
 * @param {String} platformId LINE userId
 * @returns {Promise<Number>}
 */
async function getSponsorAmount(platformId) {
  const id = await UserModel.getId(platformId);
  if (!id) return 0;
  const row = await SponsorshipModel.sumAmountByUser(id);
  return Number((row && row.total) || 0);
}

/**
 * 顯示個人狀態，現複合了其他布丁系統的資訊
 * @param {import("../../lib/bot").LineContext} context
 */
exports.showStatus = async (context, props) => {
  try {
    const userId = get(props, "userId", context.event.source.userId);
    const profile =
      context.event.source.type === "user"
        ? context.event.source
        : await time("me.lineProfile", () =>
            LineClient.getGroupMemberProfile(context.event.source.groupId, userId)
          );
    let { displayName, pictureUrl } = profile;
    pictureUrl = pictureUrl || "https://i.imgur.com/NMl4z2u.png";

    if (!userId || !displayName) {
      context.replyText("獲取失敗，無法辨識用戶");
      throw "userId or displayName is empty";
    }

    const today = todayUtc8();
    const [chatRow, expRows, allTrials, dailyRow, blessingIds] = await Promise.all([
      time("me.chatRow", () => ChatUserData.findByUserId(userId)),
      time("me.expUnits", () => ChatExpUnit.all()),
      time("me.trials", () => PrestigeTrial.all()),
      time("me.dailyXp", () => ChatExpDaily.findByUserDate(userId, today)),
      time("me.blessings", () => UserBlessing.listBlessingIdsByUserId(userId)),
    ]);
    const dailyRaw = dailyRow?.raw_exp ?? 0;
    const { tier1Upper, tier2Upper } = resolveTierUppers(blessingIds);

    const prestigeCount = chatRow?.prestige_count ?? 0;
    const currentLevel = chatRow?.current_level ?? 0;
    const currentExp = chatRow?.current_exp ?? 0;
    const activeTrialId = chatRow?.active_trial_id ?? null;
    const awakened = prestigeCount >= PRESTIGE_CAP;

    const nowThreshold = ChatExpUnit.getTotalExpForLevel(currentLevel, expRows) ?? 0;
    const nextThreshold = ChatExpUnit.getTotalExpForLevel(currentLevel + 1, expRows) ?? 0;
    const expCurrent = Math.max(0, currentExp - nowThreshold);
    const expNext = Math.max(0, nextThreshold - nowThreshold);
    const expRate = expNext > 0 ? Math.round((expCurrent / expNext) * 100) : 0;

    const activeTrialStar = resolveActiveTrialStar(activeTrialId, allTrials);
    const flags = buildPrestigeFlags({ prestigeCount, awakened, activeTrialStar });

    const [
      characterCurrent = 0,
      characterTotal = 0,
      godStone = 0,
      jankenResult,
      signinInfo,
      questInfo,
      donateAmount,
      subscribeInfo,
      gachaHistory,
      gachaProgress,
    ] = await Promise.all([
      time("me.charOwned", () => GachaModel.getUserCollectedCharacterCount(userId)),
      time("me.charTotal", () => GachaModel.getPrincessCharacterCount()),
      time("me.godStone", () => GachaModel.getUserGodStoneCount(userId)),
      time("me.janken", () => JankenResult.findUserGrade(userId)),
      time("me.signin", () => SigninService.getSummary(userId)),
      getQuestInfo(userId),
      time("me.donate", () => getSponsorAmount(userId)),
      time("me.subscribe", () => getSubscribeInfo(userId)),
      getGachaHistory(userId),
      getGachaCollectProgress(userId),
    ]);

    const winCount = get(
      jankenResult.find(data => data.result === JankenResult.resultMap.win),
      "count",
      0
    );
    const loseCount = get(
      jankenResult.find(data => data.result === JankenResult.resultMap.lose),
      "count",
      0
    );
    const drawCount = get(
      jankenResult.find(data => data.result === JankenResult.resultMap.draw),
      "count",
      0
    );
    const decisive = winCount + loseCount;
    const winRate = decisive > 0 ? Math.floor((winCount / decisive) * 100) : null;

    const subscriptionCards = buildSubscriptionCards(subscribeInfo, new Date());

    const bubbles = MeTemplate.buildBubbles({
      displayName,
      pictureUrl,
      level: currentLevel,
      expRate,
      expCurrent,
      expNext,
      flags,
      today: {
        gacha: questInfo.gacha,
        janken: questInfo.janken,
        weeklyCompleted: questInfo.weeklyCompletedCount,
      },
      signin: {
        streak: get(signinInfo, "streak", 0),
        monthCount: get(signinInfo, "monthCount", 0),
        daysInMonth: get(signinInfo, "daysInMonth", 0),
        total: get(signinInfo, "total", 0),
      },
      signinUri: commonTemplate.getLiffUri("full", SIGNIN_LIFF_PATH),
      characterCurrent,
      characterTotal,
      starProgress: gachaProgress.progress,
      godStone,
      paidStone: donateAmount || 0,
      lastRainbowDays: gachaHistory.rainbow,
      lastHasNewDays: gachaHistory.hasNew,
      janken: { win: winCount, lose: loseCount, draw: drawCount, rate: winRate },
      subscriptionCards,
      dailyRaw,
      tier1Upper,
      tier2Upper,
      xpHistoryUri: commonTemplate.getLiffUri("full", XP_HISTORY_LIFF_PATH),
    });

    await time("me.reply", () =>
      context.replyFlex(`${displayName} 的狀態`, { type: "carousel", contents: bubbles })
    );
  } catch (e) {
    console.error(e);
    DefaultLogger.error(e);
  }
};

/**
 * 取得轉蛋進度
 * @param {String} userId
 * @returns {Promise<{userTotalStar: Number, totalStarInGame: Number, progress: Number}>}
 */
async function getGachaCollectProgress(userId) {
  const ownItems = await time("me.gachaProg.inv", () => inventory.getAllUserOwnCharacters(userId));
  const princessCountInGame = await time("me.gachaProg.total", () =>
    GachaModel.getPrincessCharacterCount()
  );
  const userTotalStar = ownItems.reduce((acc, item) => {
    const attributes = item?.attributes;
    if (!Array.isArray(attributes)) return acc;
    const star = attributes.find(attr => attr.key === "star");
    const value = parseInt(star?.value, 10);
    return Number.isFinite(value) ? acc + value : acc;
  }, 0);

  const totalStarInGame = princessCountInGame * 5;
  const progress = totalStarInGame > 0 ? Math.floor((userTotalStar / totalStarInGame) * 100) : 0;

  return { userTotalStar, totalStarInGame, progress };
}

async function getGachaHistory(userId) {
  const [lastRainbowRecord, lastHasNewRecord] = await Promise.all([
    time("me.gachaHist.rainbow", () =>
      GachaRecord.first({
        filter: {
          user_id: userId,
          rainbow: { operator: ">", value: 0 },
        },
        order: [{ column: "created_at", direction: "desc" }],
      })
    ),
    time("me.gachaHist.new", () =>
      GachaRecord.first({
        filter: { user_id: userId, has_new: 1 },
        order: [{ column: "created_at", direction: "desc" }],
      })
    ),
  ]);

  const now = moment();
  const countLastDay = createdAt => now.diff(moment(createdAt).startOf("day"), "days");

  return {
    rainbow: lastRainbowRecord ? countLastDay(lastRainbowRecord.created_at) : null,
    hasNew: lastHasNewRecord ? countLastDay(lastHasNewRecord.created_at) : null,
  };
}

/**
 * 取得使用者「當下有效」的訂閱列（含 start_at，供 SubscriptionService.resolveActive 判斷覆蓋規則）。
 * 原查詢沒有 active 時間窗過濾、也沒有選 start_at —— 過期的訂閱列會一路顯示在 /me，
 * 且缺 start_at 會讓 resolveActive 的邊界判斷失真（Invalid Date 一律視為非有效）。
 * 這裡補上 active 過濾與 start_at，行為變更：過期訂閱不再出現在 /me。
 */
function getSubscribeInfo(userId) {
  const now = new Date();
  return SubscribeUserModel.knex
    .select(["effects", "end_at", "start_at", "key"])
    .where({ user_id: userId })
    .andWhere(SubscribeUserModel.getColumnName("start_at"), "<=", now)
    .andWhere(SubscribeUserModel.getColumnName("end_at"), ">", now)
    .join(
      SubscribeCardModel.table,
      SubscribeCardModel.getColumnName("key"),
      SubscribeUserModel.getColumnName("subscribe_card_key")
    );
}

async function getQuestInfo(userId) {
  const start = moment().startOf("day").toDate();
  const end = moment().endOf("day").toDate();
  const questNow = moment().utcOffset(8 * 60);
  const questWeekStart = questNow.clone().subtract(questNow.day(), "days");
  let jankenOptions = {
    filter: {
      userId,
      createdAt: {
        start,
        end,
      },
    },
  };

  let signinOptions = {
    filter: {
      user_id: userId,
    },
  };

  let weeklyQuestOptions = {
    filter: {
      questDate: {
        start: questWeekStart.format("YYYY-MM-DD"),
        end: questWeekStart.clone().add(6, "days").format("YYYY-MM-DD"),
      },
    },
  };

  let [gachaRecord, jankenResult, weekQuestRecord] = await Promise.all([
    time("me.quest.gacha", () =>
      GachaRecord.first(signinOptions).andWhereBetween("created_at", [start, end])
    ),
    time("me.quest.janken", () => JankenResult.all(jankenOptions)),
    time("me.quest.weekly", () => DailyQuestModel.all(userId, weeklyQuestOptions)),
  ]);

  return {
    gacha: !!gachaRecord,
    janken: jankenResult.length > 0,
    weeklyCompletedCount: weekQuestRecord.length,
  };
}

/**
 * Resolve the unconsumed passed trial (ready to be consumed by next prestige), if any.
 */
async function resolveReadyTrial(userId, allTrials) {
  const passed = (await UserPrestigeTrial.listPassedByUserId(userId)) || [];
  if (passed.length === 0) return null;
  const consumed = (await UserPrestigeHistory.listByUserId(userId)) || [];
  const consumedSet = new Set(consumed.map(h => h.trial_id));
  const unconsumed = passed.find(p => !consumedSet.has(p.trial_id));
  if (!unconsumed) return null;
  const cfg = allTrials.find(t => t.id === unconsumed.trial_id);
  if (!cfg) return null;
  return { star: cfg.star, display_name: cfg.display_name };
}

function parseRestrictionMeta(raw) {
  if (!raw) return null;
  if (typeof raw === "object") return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

/**
 * `!轉生狀態` — Flex bubble of prestige progress (4 scenarios: honeymoon /
 * in-trial / ready-to-prestige / awakened).
 * @param {import("../../lib/bot").LineContext} context
 */
exports.showPrestigeStatus = async context => {
  try {
    const userId = context.event.source.userId;
    if (!userId) return;

    const profile =
      context.event.source.type === "user"
        ? context.event.source
        : await LineClient.getGroupMemberProfile(context.event.source.groupId, userId).catch(
            () => null
          );
    const displayName = profile?.displayName || "你";
    const pictureUrl = profile?.pictureUrl;

    const [chatRow, expRows, allTrials, allBlessingDefs, ownedRows] = await Promise.all([
      ChatUserData.findByUserId(userId),
      ChatExpUnit.all(),
      PrestigeTrial.all(),
      PrestigeBlessing.all(),
      UserBlessing.listByUserId(userId),
    ]);

    const prestigeCount = chatRow?.prestige_count ?? 0;
    const awakened = prestigeCount >= PRESTIGE_CAP;
    const currentLevel = chatRow?.current_level ?? 0;
    const currentExp = chatRow?.current_exp ?? 0;
    const activeTrialId = chatRow?.active_trial_id ?? null;
    const activeTrialStartedAt = chatRow?.active_trial_started_at ?? null;
    const activeTrialProgress = chatRow?.active_trial_exp_progress ?? 0;

    const nowThreshold = ChatExpUnit.getTotalExpForLevel(currentLevel, expRows) ?? 0;
    const nextThreshold = ChatExpUnit.getTotalExpForLevel(currentLevel + 1, expRows) ?? 0;
    const expCurrent = Math.max(0, currentExp - nowThreshold);
    const expNext = Math.max(0, nextThreshold - nowThreshold);
    const expRate = expNext > 0 ? Math.round((expCurrent / expNext) * 100) : 0;

    const activeTrialCfg = activeTrialId ? allTrials.find(t => t.id === activeTrialId) : null;
    const activeTrial = activeTrialCfg
      ? {
          ...activeTrialCfg,
          restriction_meta: parseRestrictionMeta(activeTrialCfg.restriction_meta),
        }
      : null;

    let activeTrialRemainingDays = null;
    let activeTrialDeadlineLabel = null;
    if (activeTrial && activeTrialStartedAt) {
      const expiresAt = moment(activeTrialStartedAt).add(activeTrial.duration_days || 60, "days");
      activeTrialRemainingDays = Math.max(0, expiresAt.diff(moment(), "days"));
      activeTrialDeadlineLabel = expiresAt.format("MM/DD");
    }

    const readyTrial = awakened ? null : await resolveReadyTrial(userId, allTrials);

    const blessingDefById = new Map(allBlessingDefs.map(b => [b.id, b]));
    const ownedBlessings = ownedRows
      .map(r => blessingDefById.get(r.blessing_id))
      .filter(Boolean)
      .map(b => ({ slug: b.slug, display_name: b.display_name }));

    const liffUri = commonTemplate.getLiffUri("full", "/prestige");
    const liffUriSummary = `${liffUri}?view=summary`;

    const flex = PrestigeStatusTemplate.build({
      displayName,
      pictureUrl,
      prestigeCount,
      awakened,
      level: currentLevel,
      expCurrent,
      expNext,
      expRate,
      activeTrial,
      activeTrialProgress,
      activeTrialRemainingDays,
      activeTrialDeadlineLabel,
      readyTrial,
      ownedBlessings,
      liffUri,
      liffUriSummary,
    });

    context.replyFlex(flex.altText, flex.contents);
  } catch (e) {
    console.error(e);
    DefaultLogger.error(e);
  }
};

/**
 * `#經驗歷程` — Flex bubble of today's XP summary + last event breakdown.
 * @param {import("../../lib/bot").LineContext} context
 */
exports.showXpHistory = async context => {
  try {
    const userId = context.event.source.userId;
    if (!userId) return;

    const summary = await XpHistoryService.buildSummary(userId);
    let groupName = null;
    if (summary.last_event?.group_id && context.event.source.type !== "user") {
      try {
        const g = await LineClient.getGroupSummary(summary.last_event.group_id);
        groupName = g?.groupName || null;
      } catch {
        groupName = null;
      }
    }

    const liffUri = commonTemplate.getLiffUri("full", XP_HISTORY_LIFF_PATH);
    const prestigeLiffUri = commonTemplate.getLiffUri("full", "/prestige");
    const flex = XpHistoryBubble.build({ summary, groupName, liffUri, prestigeLiffUri });
    context.replyFlex(flex.altText, flex.contents);
  } catch (e) {
    console.error(e);
    DefaultLogger.error(e);
  }
};

exports.api = {};

/**
 * Resolve a single buildTag string from the array returned by
 * evaluateBuildAchievementKeys, applying priority: breeze > torrent >
 * temperature > solitude.
 *
 * Note: evaluateBuildAchievementKeys emits "blessing_solitude" for any user
 * who does not own blessing id 6 — including users with zero blessings. The
 * >=3 owned-blessings check below is a DISPLAY-ONLY gate enforced here to
 * avoid tagging fresh accounts as solitude build.
 */
function resolveBuildTag(keys, ownedBlessingIds) {
  const priority = ["blessing_breeze", "blessing_torrent", "blessing_temperature"];
  for (const key of priority) {
    if (keys.includes(key)) return key.replace("blessing_", "");
  }
  if (keys.includes("blessing_solitude") && ownedBlessingIds.length >= 3) {
    return "solitude";
  }
  return null;
}

// Global top-10 across all groups (intentional). Per-group rankings live
// at GET /api/groups/:groupId/speak-rank (see api.js:79).
//
// Tie-break (after unchanged primary prestige_count DESC, current_exp DESC):
// final_max_level_reached_at ASC already puts the legacy (NULL) cohort
// ahead of every timestamped finisher and orders timestamped finishers by
// actual time (MySQL ASC sorts NULL first). Two CASE clauses, both scoped
// to `WHEN final_max_level_reached_at IS NULL` (ELSE NULL — a no-op for
// timestamped rows), then order the legacy cohort: explicit
// final_max_level_legacy_order ASC (1 = earliest, adopted from historical
// evidence, never inferred) ranks ahead of legacy rows with no known order.
// user_id ASC is the final stable fallback.
exports.api.queryRank = async (req, res) => {
  const rows = await mysql("chat_user_data")
    .select("user_id", "current_level", "current_exp", "prestige_count")
    .where("current_exp", ">", 0)
    .orderBy("prestige_count", "desc")
    .orderBy("current_exp", "desc")
    .orderBy("final_max_level_reached_at", "asc")
    .orderByRaw("case when ?? is null then (?? is null) end asc", [
      "final_max_level_reached_at",
      "final_max_level_legacy_order",
    ])
    .orderByRaw("case when ?? is null then ?? end asc", [
      "final_max_level_reached_at",
      "final_max_level_legacy_order",
    ])
    .orderBy("user_id", "asc")
    .limit(10);

  if (rows.length === 0) {
    return res.json([]);
  }

  const userIds = rows.map(r => r.user_id);

  // Batch-fetch all blessing ids for ranked users in a single query
  const blessingRows = await mysql("user_blessings")
    .select("user_id", "blessing_id")
    .whereIn("user_id", userIds);

  // Group blessing ids by user_id
  const blessingMap = {};
  for (const row of blessingRows) {
    if (!blessingMap[row.user_id]) blessingMap[row.user_id] = [];
    blessingMap[row.user_id].push(row.blessing_id);
  }

  // Batch-resolve displayName once (DB-backed cache, no LINE call) instead of
  // one LINE profile fetch per ranked user.
  const profileByUserId = await UserModel.getProfiles(userIds);

  const result = rows.map((row, index) => {
    const profile = profileByUserId.get(row.user_id);
    const displayName = profile?.displayName || `未知${index + 1}`;

    const ownedBlessingIds = blessingMap[row.user_id] || [];
    const buildKeys = evaluateBuildAchievementKeys(ownedBlessingIds);
    const buildTag = resolveBuildTag(buildKeys, ownedBlessingIds);

    // awakened = reached prestige cap (5); PRESTIGE_CAP imported from PrestigeService
    const awakened = row.prestige_count >= PRESTIGE_CAP;

    return {
      rank: index + 1,
      level: row.current_level,
      experience: row.current_exp,
      prestigeCount: row.prestige_count,
      awakened,
      blessingIds: ownedBlessingIds,
      buildTag,
      displayName,
      pictureUrl: profile?.pictureUrl || null,
    };
  });

  res.json(result);
};

// Exposed for unit tests.
exports._internal = {
  buildPrestigeFlags,
  resolveActiveTrialStar,
  buildSubscriptionCards,
  getSponsorAmount,
};
