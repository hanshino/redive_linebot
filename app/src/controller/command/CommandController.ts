import { route, router, text, withProps, type BotAction, type Route } from "../../lib/bot";
import * as AdminService from "../../service/system/AdminService";
import * as i18n from "../../util/i18n";
import { DefaultLogger } from "../../util/logger";
import * as battle from "../guildbattle/GuildBattleController";
import * as CharacterController from "../character/CharacterController";
import * as gacha from "../gacha/GachaController";
import * as GodStoneShopController from "../stone/GodStoneShopController";
import * as AchievementController from "../achievement/AchievementController";
import * as AdminController from "../system/AdminController";
import * as AliasController from "./AliasController";
import * as AutoPreferenceController from "../user/AutoPreferenceController";
import * as ChatLevelController from "../chatlevel/ChatLevelController";
import * as CouponController from "../subscription/CouponController";
import * as CustomerOrderController from "./CustomerOrderController";
import * as GroupConfigController from "../group/GroupConfigController";
import * as GroupStatusController from "../group/GroupStatusController";
import * as HelpController from "./HelpController";
import * as ImageController from "../system/ImageController";
import * as JankenController from "../janken/JankenController";
import * as JobController from "../job/JobController";
import * as MarketController from "../market/MarketController";
import * as OpenaiController from "../ai/OpenaiController";
import * as PublicMarketController from "../market/PublicMarketController";
import * as RaceController from "../race/RaceController";
import * as StatusController from "../user/StatusController";
import * as SubscribeController from "../subscription/SubscribeController";
import * as SystemController from "../system/SystemController";
import * as TopicController from "../topic/TopicController";
import * as WeatherController from "../chatlevel/WeatherController";
import * as WorldBossController from "../worldboss/WorldBossController";
import * as YearRecapController from "../yearrecap/YearRecapController";
import { command } from "../common/tracked";

/** What the routing itself uses of the bot context; each command declares what it uses. */
interface BotContext {
  platform: string;
  event: {
    isText: boolean;
    source: { type: string; userId?: string };
  };
  state: { guildConfig: { Battle?: string; CustomerOrder?: string; Gacha?: string } };
  replyText: (message: string) => unknown;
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

  const player = (routes: readonly Route[]): readonly Route[] => playerOnly(context, routes);

  return router([
    ...BattleOrder(context),
    ...(isAdmin ? AdminOrder() : []),
    ...CustomerOrder(context),
    ...GroupOrder(context),
    ...GodStoneShopController.router,
    ...player(JankenController.router),
    ...WorldBossController.router,
    ...RaceController.router,
    ...player(RaceController.playerRouter),
    ...player(AchievementController.router),
    ...player(AchievementController.titleRouter),
    ...player(MarketController.router),
    // 放在 MarketController 之後：`.市場` 與 `.交易`/`.trade` 前綴不重疊，不會互相遮蔽
    ...player(PublicMarketController.router),
    ...player(CouponController.router),
    ...ImageController.router,
    ...player(StatusController.router),
    ...player(SubscribeController.router),
    ...TopicController.router,
    ...player(TopicController.playerRouter),
    ...player(CharacterController.router),
    ...(type === "user" ? JobController.router : []),
    ...(type === "user" ? SubscribeController.privateRouter : []),
    command("help", /^[/#.](使用說明|help)$/, HelpController.showHelp),
    ...GachaOrder(context),
    command("auto_settings", /^[/#.]自動設定$/, AutoPreferenceController.showAutoSettings),
    text(/^.show/, SystemController.showMention),
    text("/source", SystemController.showSource),
    text("/resetstate", SystemController.resetState),
    command(
      "set_sender",
      /^[.#]自訂頭像( (?<param1>\S+))?( (?<param2>\S+))?/,
      GroupConfigController.setSender
    ),
    ...player([command("level_status", /^(#我的狀態|\/me)$/, showMyStatus)]),
    command("level_friend_status", /^[.#/](你的狀態|you)/, showYourStatus),
    ...player([
      command("prestige_status", /^[#!！]轉生狀態$/, ChatLevelController.showPrestigeStatus),
      command("xp_history", /^[#!！]經驗歷程$/, ChatLevelController.showXpHistory),
      command("weather_today", /^[#!！]今天天氣$/, WeatherController.showToday),
    ]),
    command("year_recap", /^[/#.]年度回顧$/, YearRecapController.showEntry),
    command("prestige_entry", ["#轉生", "/轉生"], SystemController.showPrestigeEntry),
    command("link", ["/link", "#實用連結", "#連結"], SystemController.showLinks),
    text(".test", () => {
      DefaultLogger.debug("test");
    }),
    command("ai_reset", "/resetsession", OpenaiController.resetSession),
    route("*", next),
  ]);
}

/**
 * Commands about the player who sent them. LINE leaves the user id out for some members, who get
 * the same answer to all of these; the commands themselves can rely on the id.
 */
function playerOnly(context: BotContext, routes: readonly Route[]): readonly Route[] {
  if ((context.event.source.userId ?? "") !== "") return routes;
  const refuse = (): unknown => context.replyText(i18n.__("message.user_unreconized"));
  return routes.map(({ predicate }) => route(predicate, refuse));
}

function GachaOrder(context: BotContext): Route[] {
  if (context.state.guildConfig.Gacha === "N") return [];

  return [
    ...playerOnly(context, [
      command("gacha_play", /^[/#.]抽(\*(?<times>\d+))?(\s*(?<tag>[\s\S]+))?$/, gacha.play),
      command(
        "gacha_pickup",
        /^[/#.]消耗抽(\*(?<times>\d+))?(\s*(?<tag>[\s\S]+))?$/,
        gachaWith({ pickup: true })
      ),
      command(
        "gacha_europe",
        /^[/#.]歐洲抽(\*(?<times>\d+))?(\s*(?<tag>[\s\S]+))?$/,
        gachaWith({ europe: true })
      ),
      command(
        "gacha_ensure",
        /^[/#.]保證抽(\*(?<times>\d+))?(\s*(?<tag>[\s\S]+))?$/,
        gachaWith({ ensure: true })
      ),
    ]),
    command("gacha_bag", ["#我的包包", "/mybag"], gacha.showGachaBag),
  ];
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
    // 會列出聊天室成員的個人資料快取
    text("/state", SystemController.showState),
  ];
}

function GroupOrder(context: BotContext): Route[] {
  if (context.platform !== "line") return [];
  if (context.event.source.type !== "group") return [];

  return [
    command(
      "group_config",
      /^[#.]?(群組(設定|狀態|管理)|groupconfig)$/,
      GroupStatusController.showGroupStatus
    ),
    command("group_panel", /^[#./]group$/, GroupStatusController.showGroupConfig),
  ];
}

function CustomerOrder(context: BotContext): Route[] {
  if (context.state.guildConfig.CustomerOrder === "N") return [];

  return [
    command("order_list", /^[#.]?(指令列表|orderlist)$/, CustomerOrderController.showOrderManager),
    ...playerOnly(context, [
      command(
        "order_create",
        /^[#.]?新增指令/,
        withProps(CustomerOrderController.insertCustomerOrder, { touchType: 1 })
      ),
      command(
        "order_create_keyword",
        /^[#.]?新增關鍵字指令/,
        withProps(CustomerOrderController.insertCustomerOrder, { touchType: 2 })
      ),
      command(
        "order_delete",
        /^[#.]?[移刪]除指令(\s*(?<order>\S+))?(\s*(?<orderKey>\S+))?$/,
        CustomerOrderController.deleteCustomerOrder
      ),
    ]),
  ];
}

function BattleOrder(context: BotContext): Route[] {
  if (context.platform !== "line") return [];
  if (context.event.source.type !== "group") return [];
  if (context.state.guildConfig.Battle === "N") return [];

  return [
    ...playerOnly(context, [
      command("battle_done", /^[#.](三刀出完|出完三刀|done)$/, battle.reportFinish),
      command("battle_reset", /^[#.](三刀重置|重置三刀|reset)$/, battle.reportReset),
    ]),
    command(
      "battle_list",
      /^[#.](出完沒|趕快出|gblist)(\s(?<date>\d{1,2}))?$/,
      battle.showSigninList
    ),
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
