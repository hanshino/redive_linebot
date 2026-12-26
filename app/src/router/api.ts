import { Router } from "express";
import * as AchievementHandler from "../handler/achievement/AchievementHandler";
import * as AnnouncementHandler from "../handler/system/AnnouncementHandler";
import * as AutoPreferenceHandler from "../handler/user/AutoPreferenceHandler";
import * as CharacterHandler from "../handler/character/CharacterHandler";
import * as ChatLevelHandler from "../handler/chatlevel/ChatLevelHandler";
import * as CustomerOrderHandler from "../handler/command/CustomerOrderHandler";
import * as GachaHandler from "../handler/gacha/GachaHandler";
import * as GroupAccessHandler from "../handler/group/GroupAccessHandler";
import * as GroupConfigHandler from "../handler/group/GroupConfigHandler";
import * as GroupRecordHandler from "../handler/group/GroupRecordHandler";
import * as GuildHandler from "../handler/group/GuildHandler";
import * as GuildBattleHandler from "../handler/guildbattle/GuildBattleHandler";
import * as JankenHandler from "../handler/janken/JankenHandler";
import * as JankenAutoMatchHandler from "../handler/janken/JankenAutoMatchHandler";
import * as LiffHandler from "../handler/system/LiffHandler";
import * as ManualHandler from "../handler/command/ManualHandler";
import * as MeHandler from "../handler/user/MeHandler";
import * as NotFoundHandler from "../handler/system/NotFoundHandler";
import * as PrestigeHandler from "../handler/chatlevel/PrestigeHandler";
import * as ProfileHandler from "../handler/user/ProfileHandler";
import * as RankingHandler from "../handler/user/RankingHandler";
import * as SigninHandler from "../handler/user/SigninHandler";
import * as SupportRankingHandler from "../handler/subscription/SupportRankingHandler";
import * as TopicHandler from "../handler/topic/TopicHandler";
import * as WeatherHandler from "../handler/chatlevel/WeatherHandler";
import * as StoneStatementHandler from "../handler/stone/StoneStatementHandler";
import * as XpHistoryHandler from "../handler/chatlevel/XpHistoryHandler";
import * as YearRecapHandler from "../handler/yearrecap/YearRecapHandler";
import { apiErrorHandler, quietErrors, translateErrors } from "../middleware/apiError";
import { requireGroupAccess, requireSourceAccess } from "../middleware/groupAccess";
import { positiveIdParam } from "../middleware/idParam";
import { noStore } from "../middleware/noStore";
import {
  lineGroupIdParam,
  lineSourceIdParam,
  lineUserIdParam,
  verifyToken,
} from "../middleware/validation";
import { router as AdminRouter } from "./admin";
import { router as AuthRouter } from "./user/authRouter";
import { player as PlayerEquipmentRouter } from "./inventory/equipmentRouter";
import { shop as GodStoneShopRouter } from "./stone/godStoneShopRouter";
import { router as ImgurRouter } from "./system/imageRouter";
import { router as InventoryRouter } from "./inventory/inventoryRouter";
import { router as MarketRouter } from "./market/marketRouter";
import { router as PublicMarketRouter } from "./market/publicMarketRouter";
import { router as RaceRouter } from "./race/raceRouter";
import { router as SponsorshipRouter } from "./subscription/sponsorshipRouter";
import { router as TradeRouter } from "./market/tradeRouter";
import { publicRouter as PublicWorldBossRouter } from "./worldboss/worldBossRouter";

export const router = Router();

router.use(AuthRouter);
router.use(MarketRouter);
router.use(PublicMarketRouter);
router.use(SponsorshipRouter);
router.use(InventoryRouter);
router.use(TradeRouter);
router.use(ImgurRouter);
router.use("/world-boss", verifyToken, PublicWorldBossRouter);
router.use("/admin", AdminRouter);

router.use("/god-stone-shop", GodStoneShopRouter);
router.use("/game", verifyToken, PlayerEquipmentRouter);

router.get("/me", verifyToken, MeHandler.show);

router.get("/profile/:userId", verifyToken, ProfileHandler.getProfile);

router.get("/me/xp-summary", verifyToken, XpHistoryHandler.summary);
router.get("/me/xp-events", verifyToken, XpHistoryHandler.events);
router.get("/me/xp-daily", verifyToken, XpHistoryHandler.daily);

router.get("/me/chat-weather/today", verifyToken, WeatherHandler.apiGetToday);
router.post("/me/chat-weather/protection/purchase", verifyToken, WeatherHandler.apiPurchase);

router.get("/me/signins", verifyToken, SigninHandler.getCalendar);
router.post("/me/signins/makeup", verifyToken, SigninHandler.makeup);

router.get("/me/today", verifyToken, MeHandler.today);

router.get("/me/stones", verifyToken, StoneStatementHandler.overview);
router.get("/me/stones/:month/categories", verifyToken, StoneStatementHandler.categories);
router.get("/me/stones/:month/entries", verifyToken, StoneStatementHandler.entries);

router.get("/me/recap", verifyToken, YearRecapHandler.apiGetLatest);

router.get("/liff-ids", LiffHandler.showId);

/**
 * 目前登入者在這個群組的身分，供群組頁切換成員／管理員畫面
 */
router.get(
  "/groups/:groupId/me",
  lineGroupIdParam("groupId"),
  verifyToken,
  GroupAccessHandler.showMine
);

router.get(
  "/groups/:groupId/speak-rank",
  lineGroupIdParam("groupId"),
  verifyToken,
  requireGroupAccess("member"),
  GroupRecordHandler.getRankDatas
);

/** Customer Orders */
router.get(
  "/sources/:sourceId/custom-orders",
  lineSourceIdParam("sourceId"),
  verifyToken,
  requireSourceAccess("member"),
  CustomerOrderHandler.fetchCustomerOrders
);
router.post(
  "/sources/:sourceId/custom-orders",
  lineSourceIdParam("sourceId"),
  verifyToken,
  requireSourceAccess("admin"),
  CustomerOrderHandler.insertOrder
);

/**
 * 更新指令內容
 */
router.put(
  "/sources/:sourceId/custom-orders",
  lineSourceIdParam("sourceId"),
  verifyToken,
  requireSourceAccess("admin"),
  CustomerOrderHandler.updateOrder
);

/**
 * 修改指令狀態
 */
router.put(
  "/sources/:sourceId/custom-orders/:orderKey/status",
  lineSourceIdParam("sourceId"),
  verifyToken,
  requireSourceAccess("admin"),
  CustomerOrderHandler.setCustomerOrderStatus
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
  GroupConfigHandler.setSender
);

/**
 * 群組功能開關切換
 */
router.put(
  "/groups/:groupId/features/:name/:status",
  lineGroupIdParam("groupId"),
  verifyToken,
  requireGroupAccess("admin"),
  GroupConfigHandler.switchConfig
);

/**
 * 群組 Discord Webhook 連動設定
 */
router.post(
  "/groups/:groupId/discord-webhook",
  lineGroupIdParam("groupId"),
  verifyToken,
  requireGroupAccess("admin"),
  GroupConfigHandler.setDiscordWebhook
);

/**
 * 群組加入新成員歡迎語句設定
 */
router.post(
  "/groups/:groupId/welcome-message",
  lineGroupIdParam("groupId"),
  verifyToken,
  requireGroupAccess("admin"),
  GroupConfigHandler.setWelcomeMessage
);

/**
 * 群組 Discord Webhook 解除設定
 */
router.delete(
  "/groups/:groupId/discord-webhook",
  lineGroupIdParam("groupId"),
  verifyToken,
  requireGroupAccess("admin"),
  GroupConfigHandler.removeDiscordWebhook
);

/**
 * 綁定群組 Discord Webhook
 */
router.post("/discord/webhook-test", verifyToken, GroupConfigHandler.testDiscordWebhook);

/**
 * 取得群組設定
 */
router.get(
  "/groups/:groupId/config",
  lineGroupIdParam("groupId"),
  verifyToken,
  requireGroupAccess("member"),
  GroupConfigHandler.fetchConfig
);

/**
 * 群組設定檔
 */
router.get("/group-config", GroupConfigHandler.listConfigs);

/**
 * 取得轉蛋排行
 */
router.get("/gacha/rankings/:type", GachaHandler.showGachaRank);

/**
 * 取得女神石排行榜
 */
router.get("/god-stone/rankings", GachaHandler.showGodStoneRank);

/**
 * 取得個人群組資料
 */
router.get("/guilds", verifyToken, GuildHandler.getGuildSummarys);

/**
 * 取得特定群組資訊
 */
router.get(
  "/guilds/:guildId",
  lineGroupIdParam("guildId"),
  verifyToken,
  requireGroupAccess("member", "guildId"),
  GuildHandler.getGuildSummary
);

/**
 * 取得群組三刀簽到表
 */
router.get(
  "/guilds/:guildId/battle-signs/months/:month",
  lineGroupIdParam("guildId"),
  verifyToken,
  requireGroupAccess("member", "guildId"),
  GuildBattleHandler.showSigninList
);

/**
 * 群組戰隊設定資訊
 */
router.get(
  "/guilds/:guildId/battle-config",
  lineGroupIdParam("guildId"),
  verifyToken,
  requireGroupAccess("member", "guildId"),
  GuildBattleHandler.getGuildBattleConfig
);

router.put(
  "/guilds/:guildId/battle-config",
  lineGroupIdParam("guildId"),
  verifyToken,
  requireGroupAccess("admin", "guildId"),
  GuildBattleHandler.updateGuildBattleConfig
);

router.get("/characters/images", CharacterHandler.getCharacterImages);

router.get("/chat-levels/rankings", ChatLevelHandler.queryRank);

/**
 * 支持榜（sponsorship 排行）
 */
router.get("/support-rankings", SupportRankingHandler.getRankings);
router.get("/support-rankings/me", verifyToken, SupportRankingHandler.getMe);
router.put("/support-rankings/me", verifyToken, SupportRankingHandler.putMe);

router.get("/rankings/me", verifyToken, RankingHandler.getMe);

router.get("/announcements/:page", AnnouncementHandler.queryData);

router.get("/manual", ManualHandler.show);

router.get("/janken/rankings", JankenHandler.rankings);
router.get("/janken/recent-matches", JankenHandler.recentMatches);
router.get("/janken/me", verifyToken, JankenHandler.me);
router.get("/janken/bounties", JankenHandler.bounties);
router.use("/janken/auto-match", noStore);
router.get("/janken/auto-match/today", verifyToken, JankenAutoMatchHandler.today);
router.get("/janken/auto-match/history", verifyToken, JankenAutoMatchHandler.history);
router.use(
  "/janken/auto-match",
  quietErrors(req => `janken.auto-match.${req.path.slice(1)}`)
);
router.get("/janken/seasons", JankenHandler.seasons);
router.get(
  "/janken/seasons/:id/top",
  positiveIdParam("id", 400, { message: "Invalid season id" }),
  JankenHandler.seasonTop
);

router.use("/race", RaceRouter);

router.get("/achievements", AchievementHandler.getAll);
router.get("/achievements/rankings", AchievementHandler.getRanking);
/**
 * 刻意公開：v1/v2 成就頁支援 ?userId= 看別人的收藏。回應只走
 * AchievementEngineService.getUserSummary → achievementPublicView 的 allowlist
 * （不含 condition / notify_message / eligibility 名單；未解鎖的不給 description），
 * 外加暱稱與頭像——都是排行榜上本來就公開的東西。
 */
router.get(
  "/achievements/user/:userId",
  lineUserIdParam("userId"),
  AchievementHandler.getUserAchievements
);
router.get("/achievements/stats", AchievementHandler.getStats);

/**
 * 訂閱者自動行為偏好 / 歷史
 */
router.get("/auto-preference/match", verifyToken, AutoPreferenceHandler.getMatchPreference);
router.put("/auto-preference/match", verifyToken, AutoPreferenceHandler.setMatchPreference);
router.get("/auto-preference/match-bet", verifyToken, AutoPreferenceHandler.getMatchBetPreference);
router.put("/auto-preference/match-bet", verifyToken, AutoPreferenceHandler.setMatchBetPreference);
router.use(
  ["/auto-preference/match", "/auto-preference/match-bet"],
  quietErrors(
    req =>
      `auto-preference.${req.baseUrl.endsWith("match-bet") ? "match_bet" : "match"}.${req.method.toLowerCase()}`
  )
);
router.get("/auto-preference", verifyToken, AutoPreferenceHandler.getPreference);
router.put("/auto-preference", verifyToken, AutoPreferenceHandler.setPreference);
router.get("/auto-history", verifyToken, AutoPreferenceHandler.getHistory);

/**
 * 轉生系統
 */
router.get("/prestige/status", verifyToken, PrestigeHandler.status);
router.post("/prestige/trial/start", verifyToken, PrestigeHandler.startTrial);
router.post("/prestige/trial/forfeit", verifyToken, PrestigeHandler.forfeitTrial);
router.post("/prestige/prestige", verifyToken, PrestigeHandler.prestige);
router.use("/prestige", translateErrors(PrestigeHandler.toApiError));

/**
 * 文字雲（topic word-cloud）LIFF 資料來源
 */
router.get("/topic/me", verifyToken, TopicHandler.myKeywords);
router.get(
  "/topic/group/:groupId",
  lineGroupIdParam("groupId"),
  verifyToken,
  requireGroupAccess("member"),
  TopicHandler.groupKeywords
);

router.use(NotFoundHandler.invalidApiUrl);

// Every failure under /api ends here, including rejections from async handlers and
// the errors the sub-routers translated on the way up.
router.use(apiErrorHandler);
