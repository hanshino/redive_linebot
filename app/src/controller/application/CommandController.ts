import { route, router, text, withProps, type BotAction, type Route } from "../../lib/bot";
import * as AdminService from "../../service/AdminService";
import { DefaultLogger } from "../../util/Logger";
import * as battle from "../princess/battle";
import * as CharacterController from "../princess/character";
import * as gacha from "../princess/gacha";
import * as GodStoneShopController from "../princess/GodStoneShop";
import * as AchievementController from "./AchievementController";
import * as AdminController from "./AdminController";
import * as AdvertisementController from "./AdvertisementController";
import * as AliasController from "./AliasController";
import * as AutoPreferenceController from "./AutoPreferenceController";
import * as ChatLevelController from "./ChatLevelController";
import * as CouponController from "./CouponController";
import * as CustomerOrderController from "./CustomerOrder";
import * as GroupConfigController from "./GroupConfig";
import * as GroupStatusController from "./GroupStatusController";
import * as HelpController from "./HelpController";
import * as ImageController from "./ImageController";
import * as JankenController from "./JankenController";
import * as JobController from "./JobController";
import * as MarketController from "./MarketController";
import * as OpenaiController from "./OpenaiController";
import * as PublicMarketController from "./PublicMarketController";
import * as RaceController from "./RaceController";
import * as StatusController from "./StatusController";
import * as SubscribeController from "./SubscribeController";
import * as SystemController from "./SystemController";
import * as TopicController from "./topic";
import * as WeatherController from "./WeatherController";
import * as WorldBossController from "./WorldBossController";
import * as YearRecapController from "./YearRecapController";

/** What the routing itself uses of the bot context; each command declares what it uses. */
interface BotContext {
  platform: string;
  event: {
    isText: boolean;
    source: { type: string; userId?: string };
  };
  state: { guildConfig: { Battle?: string; CustomerOrder?: string } };
}

interface MentionContext {
  event: { message: { mention?: { mentionees: { userId?: string }[] } } };
  replyText: (message: string) => unknown;
}

/** 基於功能指令優先辨識 */
export async function OrderBased(
  context: BotContext,
  { next }: { next: BotAction }
): Promise<unknown> {
  const { userId = "", type } = context.event.source;
  const isAdmin = userId !== "" && (await AdminService.isAdminFromCache(userId));

  return router([
    ...BattleOrder(context),
    ...(isAdmin ? AdminOrder() : []),
    ...CustomerOrder(context),
    ...GroupOrder(context),
    ...AdvertisementController.router,
    ...GodStoneShopController.router,
    ...JankenController.router,
    ...WorldBossController.router,
    ...RaceController.router,
    ...AchievementController.router,
    ...AchievementController.titleRouter,
    ...MarketController.router,
    // 放在 MarketController 之後：`.市場` 與 `.交易`/`.trade` 前綴不重疊，不會互相遮蔽
    ...PublicMarketController.router,
    ...CouponController.router,
    ...ImageController.router,
    ...StatusController.router,
    ...SubscribeController.router,
    ...TopicController.router,
    ...CharacterController.router,
    ...(type === "user" ? JobController.router : []),
    ...(type === "user" ? SubscribeController.privateRouter : []),
    text(/^[/#.](使用說明|help)$/, HelpController.showHelp),
    text(/^[/#.]抽(\*(?<times>\d+))?(\s*(?<tag>[\s\S]+))?$/, gacha.play),
    text(/^[/#.]消耗抽(\*(?<times>\d+))?(\s*(?<tag>[\s\S]+))?$/, gachaWith({ pickup: true })),
    text(/^[/#.]歐洲抽(\*(?<times>\d+))?(\s*(?<tag>[\s\S]+))?$/, gachaWith({ europe: true })),
    text(/^[/#.]保證抽(\*(?<times>\d+))?(\s*(?<tag>[\s\S]+))?$/, gachaWith({ ensure: true })),
    text(["#我的包包", "/mybag"], gacha.showGachaBag),
    text(/^[/#.]自動設定$/, AutoPreferenceController.showAutoSettings),
    text("/state", SystemController.showState),
    text(/^.show/, SystemController.showMention),
    text("/source", SystemController.showSource),
    text("/resetstate", SystemController.resetState),
    text("/traffic", SystemController.logSignTraffic),
    text("/people", SystemController.logPeopleTraffic),
    text(/^[.#]自訂頭像( (?<param1>\S+))?( (?<param2>\S+))?/, GroupConfigController.setSender),
    text(/^(#我的狀態|\/me)$/, showMyStatus),
    text(/^[.#/](你的狀態|you)/, showYourStatus),
    text(/^[#!！]轉生狀態$/, ChatLevelController.showPrestigeStatus),
    text(/^[#!！]經驗歷程$/, ChatLevelController.showXpHistory),
    text(/^[#!！]今天天氣$/, WeatherController.showToday),
    text(/^[/#.]年度回顧$/, YearRecapController.showEntry),
    text(["#轉生", "/轉生"], SystemController.showPrestigeEntry),
    text(["/link", "#實用連結", "#連結"], SystemController.showLinks),
    text(".test", () => {
      DefaultLogger.debug("test");
    }),
    text("/resetsession", OpenaiController.resetSession),
    route("*", next),
  ]);
}

/** 轉蛋的變化型：消耗、歐洲、保證 */
function gachaWith(mode: { pickup?: true; europe?: true; ensure?: true }): BotAction {
  return (_context: unknown, props: object) => withProps(gacha.play, { ...props, ...mode });
}

function showMyStatus(context: BotContext): unknown {
  const { userId } = context.event.source;
  return withProps(ChatLevelController.showStatus, { userId });
}

async function showYourStatus(context: MentionContext): Promise<unknown> {
  const { mention } = context.event.message;
  if (!mention) throw new TypeError("The message mentions nobody");
  const [mentionee] = mention.mentionees;
  if (!mentionee) return await context.replyText("請標記要查詢的對象");

  return withProps(ChatLevelController.showStatus, { userId: mentionee.userId });
}

function AdminOrder(): Route[] {
  return [
    text(/^[.#/](後台管理|system(call)?)/i, AdminController.showManagePlace),
    ...AchievementController.adminRouter,
    ...AliasController.adminRouter,
    ...CouponController.adminRouter,
  ];
}

function GroupOrder(context: BotContext): Route[] {
  if (context.platform !== "line") return [];
  if (context.event.source.type !== "group") return [];

  return [
    text(/^[#.]?(群組(設定|狀態|管理)|groupconfig)$/, GroupStatusController.showGroupStatus),
    text(/^[#./]group$/, GroupStatusController.showGroupConfig),
  ];
}

function CustomerOrder(context: BotContext): Route[] {
  if (context.state.guildConfig.CustomerOrder === "N") return [];

  return [
    text(/^[#.]?(指令列表|orderlist)$/, CustomerOrderController.showOrderManager),
    text(
      /^[#.]?新增指令/,
      withProps(CustomerOrderController.insertCustomerOrder, { touchType: 1 })
    ),
    text(
      /^[#.]?新增關鍵字指令/,
      withProps(CustomerOrderController.insertCustomerOrder, { touchType: 2 })
    ),
    text(
      /^[#.]?[移刪]除指令(\s*(?<order>\S+))?(\s*(?<orderKey>\S+))?$/,
      CustomerOrderController.deleteCustomerOrder
    ),
  ];
}

function BattleOrder(context: BotContext): Route[] {
  if (context.platform !== "line") return [];
  if (context.event.source.type !== "group") return [];
  if (context.state.guildConfig.Battle === "N") return [];

  return [
    text(/^[#.](三刀出完|出完三刀|done)$/, battle.reportFinish),
    text(/^[#.](三刀重置|重置三刀|reset)$/, battle.reportReset),
    text(/^[#.](出完沒|趕快出|gblist)(\s(?<date>\d{1,2}))?$/, battle.showSigninList),
  ];
}

/** 群組或使用者自訂的指令 */
export async function CustomerOrderBased(
  context: BotContext & Parameters<typeof CustomerOrderController.CustomerOrderDetect>[0],
  { next }: { next: BotAction }
): Promise<unknown> {
  if (!context.event.isText) return next;
  if (context.state.guildConfig.CustomerOrder === "N") return next;

  const isAnswered = await CustomerOrderController.CustomerOrderDetect(context);
  return isAnswered ? undefined : next;
}
