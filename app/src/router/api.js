const express = require("express");
const router = express.Router();
const GroupRecordController = require("../controller/application/GroupRecord");
const CustomerOrderController = require("../controller/application/CustomerOrder");
const GroupConfigController = require("../controller/application/GroupConfig");
const GuildBattleController = require("../controller/princess/battle");
const GuildController = require("../controller/application/Guild");
const PrincessCharacterController = require("../controller/princess/character");
const GroupConfig = require("../../doc/GroupConfig.json");
const {
  verifyToken,
  lineSourceIdParam,
  lineGroupIdParam,
  lineUserIdParam,
  isSponsorshipOwner,
} = require("../middleware/validation");
const { ApiError, translateErrors, apiErrorHandler, INTERNAL_ERROR_BODY } = require("./apiError");
const { DefaultLogger } = require("../util/Logger");

/**
 * For endpoints whose errors may carry a player's private data: log only the event name, never
 * the error, and answer the common 500.
 * @param {(req: import("express").Request) => string} eventName
 */
const quietErrors = eventName =>
  translateErrors((_error, req) => {
    DefaultLogger.error(`${eventName(req)} failed`);
    return new ApiError(500, INTERNAL_ERROR_BODY);
  });
const gacha = require("../controller/princess/gacha");
const { webhook } = require("../util/discord");
const { showStatistics, showUserStatistics } = require("../controller/application/Statistics");
const ChatLevelController = require("../controller/application/ChatLevelController");
const AnnounceController = require("../controller/application/AnnounceController");
const WeatherController = require("../controller/application/WeatherController");
const SigninController = require("../controller/application/SigninController");
const YearRecapController = require("../controller/application/YearRecapController");
const SupportRankingController = require("../controller/application/SupportRankingController");
const { api: GodStoneShopApi } = require("../controller/princess/GodStoneShop");
const AdminModel = require("../model/application/Admin");
const ImgurRouter = require("./Imgur");
const { player: PlayerEquipmentRouter } = require("./Equipment");
const { public: PublicWorldBossRouter } = require("./WorldBoss");
const AdminRouter = require("./admin");
const { router: InventoryRouter } = require("./Inventory");
const { router: TradeRouter } = require("./Trade");
const { router: MarketRouter } = require("./Market");
const { router: PublicMarketRouter } = require("./PublicMarket");
const { router: SponsorshipRouter } = require("./Sponsorship");
const { getProfile } = require("../handler/Profile");
const { requireGroupAccess, requireSourceAccess } = require("../middleware/groupAccess");
const GroupAccessService = require("../service/GroupAccessService");
const moment = require("moment");
const XpHistoryService = require("../service/XpHistoryService");
const TodayService = require("../service/TodayService");
const { todayUtc8 } = require("../util/date");

router.use(require("./auth"));
router.use(MarketRouter);
router.use(PublicMarketRouter);
router.use(SponsorshipRouter);
router.use(InventoryRouter);
router.use(TradeRouter);
router.use(ImgurRouter);
router.use("/world-boss", verifyToken, PublicWorldBossRouter);
router.use("/admin", AdminRouter);

router.use("/god-stone-shop", GodStoneShopApi.shop);
router.use("/game", verifyToken, PlayerEquipmentRouter);

router.get("/me", verifyToken, async (req, res) => {
  const { userId } = req.profile;
  const adminData = (await AdminModel.find(userId)) || {};

  res.json({
    ...req.profile,
    ...adminData,
    canManageSponsorship: isSponsorshipOwner(userId),
  });
});

router.get("/profile/:userId", verifyToken, getProfile);

router.get("/me/xp-summary", verifyToken, async (req, res) => {
  const { userId } = req.profile;
  const summary = await XpHistoryService.buildSummary(userId);
  res.json(summary);
});

router.get("/me/xp-events", verifyToken, async (req, res) => {
  const { userId } = req.profile;
  const today = todayUtc8();
  const from = (req.query.from || today).slice(0, 10);
  const to = (req.query.to || today).slice(0, 10);

  // 7-day window cap
  const fromM = moment(from);
  const toM = moment(to);
  if (!fromM.isValid() || !toM.isValid() || toM.diff(fromM, "days") > 7) {
    return res.status(400).json({ error: "range must be ≤ 7 days" });
  }

  const result = await XpHistoryService.buildEvents(userId, {
    from,
    to,
    limit: Math.min(Number(req.query.limit) || 1000, 1000),
    beforeId: req.query.beforeId ? Number(req.query.beforeId) : null,
    beforeTs: req.query.beforeTs || null,
  });
  res.json(result);
});

router.get("/me/xp-daily", verifyToken, async (req, res) => {
  const { userId } = req.profile;
  const today = todayUtc8();
  const from = (req.query.from || moment(today).subtract(29, "days").format("YYYY-MM-DD")).slice(
    0,
    10
  );
  const to = (req.query.to || today).slice(0, 10);

  const fromM = moment(from);
  const toM = moment(to);
  if (!fromM.isValid() || !toM.isValid() || toM.diff(fromM, "days") > 365) {
    return res.status(400).json({ error: "range must be ≤ 365 days" });
  }

  const result = await XpHistoryService.buildDaily(userId, { from, to });
  res.json(result);
});

router.get("/me/chat-weather/today", verifyToken, WeatherController.apiGetToday);
router.post("/me/chat-weather/protection/purchase", verifyToken, WeatherController.apiPurchase);

router.get("/me/signins", verifyToken, SigninController.apiGetCalendar);
router.post("/me/signins/makeup", verifyToken, SigninController.apiMakeup);

router.get("/me/today", verifyToken, async (req, res) => {
  res.json(await TodayService.build(req.profile.userId));
});

router.get("/me/recap", verifyToken, YearRecapController.apiGetLatest);

router.get("/liff-ids", (req, res) => {
  const { size } = req.query || "full";
  let liffId = "";

  switch (size.toLowerCase()) {
    case "compact":
      liffId = process.env.LINE_LIFF_COMPACT_ID;
      break;
    case "tall":
      liffId = process.env.LINE_LIFF_TALL_ID;
      break;
    case "full":
      liffId = process.env.LINE_LIFF_FULL_ID;
      break;
  }

  liffId = liffId || process.env.LINE_LIFF_ID;

  res.json({ id: liffId });
});

/**
 * 目前登入者在這個群組的身分，供群組頁切換成員／管理員畫面
 */
router.get("/groups/:groupId/me", lineGroupIdParam("groupId"), verifyToken, async (req, res) => {
  res.json(await GroupAccessService.resolve(req.params.groupId, req.profile.userId));
});

router.get(
  "/groups/:groupId/speak-rank",
  lineGroupIdParam("groupId"),
  verifyToken,
  requireGroupAccess("member"),
  GroupRecordController.getRankDatas
);

/** Customer Orders */
router.get(
  "/sources/:sourceId/custom-orders",
  lineSourceIdParam("sourceId"),
  verifyToken,
  requireSourceAccess("member"),
  CustomerOrderController.api.fetchCustomerOrders
);
router.post(
  "/sources/:sourceId/custom-orders",
  lineSourceIdParam("sourceId"),
  verifyToken,
  requireSourceAccess("admin"),
  CustomerOrderController.api.insertOrder
);

/**
 * 更新指令內容
 */
router.put(
  "/sources/:sourceId/custom-orders",
  lineSourceIdParam("sourceId"),
  verifyToken,
  requireSourceAccess("admin"),
  CustomerOrderController.api.updateOrder
);

/**
 * 修改指令狀態
 */
router.put(
  "/sources/:sourceId/custom-orders/:orderKey/status",
  lineSourceIdParam("sourceId"),
  verifyToken,
  requireSourceAccess("admin"),
  CustomerOrderController.api.setCustomerOrderStatus
);
/** Customer Orders */

/**
 * 設定群組發送人
 */
router.put(
  "/groups/:groupId/sender",
  lineGroupIdParam("groupId"),
  verifyToken,
  requireGroupAccess("admin"),
  GroupConfigController.api.setSender
);

/**
 * 群組功能開關切換
 */
router.put(
  "/groups/:groupId/features/:name/:status",
  lineGroupIdParam("groupId"),
  verifyToken,
  requireGroupAccess("admin"),
  GroupConfigController.api.switchConfig
);

/**
 * 群組 Discord Webhook 連動設定
 */
router.post(
  "/groups/:groupId/discord-webhook",
  lineGroupIdParam("groupId"),
  verifyToken,
  requireGroupAccess("admin"),
  GroupConfigController.api.setDiscordWebhook
);

/**
 * 群組加入新成員歡迎語句設定
 */
router.post(
  "/groups/:groupId/welcome-message",
  lineGroupIdParam("groupId"),
  verifyToken,
  requireGroupAccess("admin"),
  GroupConfigController.api.setWelcomeMessage
);

/**
 * 群組 Discord Webhook 解除設定
 */
router.delete(
  "/groups/:groupId/discord-webhook",
  lineGroupIdParam("groupId"),
  verifyToken,
  requireGroupAccess("admin"),
  GroupConfigController.api.removeDiscordWebhook
);

/**
 * 綁定群組 Discord Webhook
 */
router.post("/discord/webhook-test", verifyToken, (req, res) => {
  if (!GroupConfigController.isDiscordWebhook(req.body.webhook)) {
    return res.status(400).json({ code: "invalid_webhook", message: "invalid webhook" });
  }
  webhook
    .test(req.body.webhook)
    .then(isSuccess => res.status(isSuccess ? 200 : 403).send(""))
    .catch(err => {
      console.error(err);
      res.status(403).send("");
    });
});

/**
 * 取得群組設定
 */
router.get(
  "/groups/:groupId/config",
  lineGroupIdParam("groupId"),
  verifyToken,
  requireGroupAccess("member"),
  GroupConfigController.api.fetchConfig
);

/**
 * 群組設定檔
 */
router.get("/group-config", (req, res) => res.json(GroupConfig));

/**
 * 取得轉蛋排行
 */
router.get("/gacha/rankings/:type", gacha.api.showGachaRank);

/**
 * 取得女神石排行榜
 */
router.get("/god-stone/rankings", gacha.api.showGodStoneRank);

/**
 * 取得布丁使用數據
 */
router.get("/statistics", showStatistics);

/**
 * 取得個人用戶使用數據
 */
router.get("/users/me/statistics", verifyToken, showUserStatistics);

/**
 * 取得個人群組資料
 */
router.get("/guilds", verifyToken, GuildController.api.getGuildSummarys);

/**
 * 取得特定群組資訊
 */
router.get(
  "/guilds/:guildId",
  lineGroupIdParam("guildId"),
  verifyToken,
  requireGroupAccess("member", "guildId"),
  GuildController.api.getGuildSummary
);

/**
 * 取得群組三刀簽到表
 */
router.get(
  "/guilds/:guildId/battle-signs/months/:month",
  lineGroupIdParam("guildId"),
  verifyToken,
  requireGroupAccess("member", "guildId"),
  GuildBattleController.api.showSigninList
);

/**
 * 群組戰隊設定資訊
 */
router.get(
  "/guilds/:guildId/battle-config",
  lineGroupIdParam("guildId"),
  verifyToken,
  requireGroupAccess("member", "guildId"),
  GuildBattleController.api.getGuildBattleConfig
);

router.put(
  "/guilds/:guildId/battle-config",
  lineGroupIdParam("guildId"),
  verifyToken,
  requireGroupAccess("admin", "guildId"),
  GuildBattleController.api.updateGuildBattleConfig
);

router.get("/characters/images", PrincessCharacterController.api.getCharacterImages);

router.get("/chat-levels/rankings", ChatLevelController.api.queryRank);

/**
 * 支持榜（sponsorship 排行）
 */
router.get("/support-rankings", SupportRankingController.getRankings);
router.get("/support-rankings/me", verifyToken, SupportRankingController.getMe);
router.put("/support-rankings/me", verifyToken, SupportRankingController.putMe);

const RankingController = require("../controller/application/RankingController");
router.get("/rankings/me", verifyToken, RankingController.getMe);

router.get("/announcements/:page", AnnounceController.api.queryData);

const ManualController = require("../controller/application/ManualController");
router.get("/manual", ManualController.api.show);

const JankenController = require("../controller/application/JankenController");
const JankenAutoMatchController = require("../controller/application/JankenAutoMatchController");

router.get("/janken/rankings", JankenController.api.rankings);
router.get("/janken/recent-matches", JankenController.api.recentMatches);
router.get("/janken/me", verifyToken, JankenController.api.me);
router.get("/janken/bounties", JankenController.api.bounties);
router.use("/janken/auto-match", (_req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});
router.get("/janken/auto-match/today", verifyToken, JankenAutoMatchController.api.today);
router.get("/janken/auto-match/history", verifyToken, JankenAutoMatchController.api.history);
router.use(
  "/janken/auto-match",
  quietErrors(req => `janken.auto-match.${req.path.slice(1)}`)
);
router.get("/janken/seasons", JankenController.api.seasons);
router.get("/janken/seasons/:id/top", JankenController.api.seasonTop);
router.get("/janken/me/today-reward", JankenController.api.todayReward);

const RaceRouter = require("./race");
router.use("/race", RaceRouter);

const AchievementController = require("../controller/application/AchievementController");

router.get("/achievements", AchievementController.api.getAll);
router.get("/achievements/rankings", AchievementController.api.getRanking);
/**
 * 刻意公開：v1/v2 成就頁支援 ?userId= 看別人的收藏。回應只走
 * AchievementEngine.getUserSummary → achievementPublicView 的 allowlist
 * （不含 condition / notify_message / eligibility 名單；未解鎖的不給 description），
 * 外加暱稱與頭像——都是排行榜上本來就公開的東西。
 */
router.get(
  "/achievements/user/:userId",
  lineUserIdParam("userId"),
  AchievementController.api.getUserAchievements
);
router.get("/achievements/stats", AchievementController.api.getStats);

/**
 * 訂閱者自動行為偏好 / 歷史
 */
const AutoPreferenceController = require("../controller/application/AutoPreferenceController");
router.get("/auto-preference/match", verifyToken, AutoPreferenceController.api.getMatchPreference);
router.put("/auto-preference/match", verifyToken, AutoPreferenceController.api.setMatchPreference);
router.get(
  "/auto-preference/match-bet",
  verifyToken,
  AutoPreferenceController.api.getMatchBetPreference
);
router.put(
  "/auto-preference/match-bet",
  verifyToken,
  AutoPreferenceController.api.setMatchBetPreference
);
router.use(
  ["/auto-preference/match", "/auto-preference/match-bet"],
  quietErrors(
    req =>
      `auto-preference.${req.baseUrl.endsWith("match-bet") ? "match_bet" : "match"}.${req.method.toLowerCase()}`
  )
);
router.get("/auto-preference", verifyToken, AutoPreferenceController.api.getPreference);
router.put("/auto-preference", verifyToken, AutoPreferenceController.api.setPreference);
router.get("/auto-history", verifyToken, AutoPreferenceController.api.getHistory);

/**
 * 轉生系統
 */
const PrestigeController = require("../controller/application/PrestigeController");
router.get("/prestige/status", verifyToken, PrestigeController.api.status);
router.post("/prestige/trial/start", verifyToken, PrestigeController.api.startTrial);
router.post("/prestige/trial/forfeit", verifyToken, PrestigeController.api.forfeitTrial);
router.post("/prestige/prestige", verifyToken, PrestigeController.api.prestige);
router.use("/prestige", translateErrors(PrestigeController.toApiError));

/**
 * 文字雲（topic word-cloud）LIFF 資料來源。
 * userId 一律取自驗證過的 LIFF token（req.profile），不接受 client 傳入。
 * days 只允許 7 或 30，其餘一律歸 30。
 */
const TopicQuery = require("../service/topic/query");

function clampTopicDays(raw) {
  return Number(raw) === 7 ? 7 : 30;
}

router.get("/topic/me", verifyToken, async (req, res) => {
  const { userId } = req.profile;
  const days = clampTopicDays(req.query.days);
  const groupId = /^C[a-f0-9]{32}$/.test(req.query.groupId || "") ? req.query.groupId : null;
  const rows = await TopicQuery.topUserKeywords(userId, { groupId, days });
  res.json(rows);
});

router.get(
  "/topic/group/:groupId",
  lineGroupIdParam("groupId"),
  verifyToken,
  requireGroupAccess("member"),
  async (req, res) => {
    const days = clampTopicDays(req.query.days);
    const rows = await TopicQuery.topGroupKeywords(req.params.groupId, { days });
    res.json(rows);
  }
);

router.use((_, res) => {
  res.status(404).json({ message: "invalid api url." });
});

// Every failure under /api ends here, including rejections from async handlers and
// the errors the sub-routers translated on the way up.
router.use(apiErrorHandler);

module.exports = router;
