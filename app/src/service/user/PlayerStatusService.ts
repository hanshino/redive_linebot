import moment from "moment";
import * as ChatExpDaily from "../../model/chatlevel/ChatExpDaily";
import * as DailyQuest from "../../model/quest/DailyQuest";
import * as Inventory from "../../model/inventory/Inventory";
import * as JankenResult from "../../model/janken/JankenResult";
import * as Sponsorship from "../../model/subscription/Sponsorship";
import type { ActiveSubscriptionRow } from "../../model/subscription/SubscribeUser";
import * as UserModel from "../../model/user/User";
import * as GachaPool from "../../model/gacha/GachaPool";
import * as GachaRecord from "../../model/gacha/GachaRecord";
import { todayUtc8 } from "../../util/date";
import type { IconName } from "../../util/flexIcon";
import * as i18n from "../../util/i18n";
import { time } from "../../util/timing";
import { resolveTierUppers } from "../chatlevel/chatXp/diminishTier";
import * as PrestigeService from "../chatlevel/PrestigeService";
import * as SigninService from "./SigninService";
import * as StoneLedger from "../stone/StoneLedger";
import * as SubscriptionService from "../subscription/SubscriptionService";

const MAX_STAR = 5;

// 未暫停在前、暫停在後；同組內依此排序（其餘 key 排最後）。
const SUBSCRIPTION_RANK: Readonly<Record<string, number>> = { month_plus: 0, month: 1, season: 2 };
const LAST_RANK = 99;

/** One subscription card of the player, ready to show. */
export interface SubscriptionCard {
  key: string;
  titleText: string;
  /** YYYY-MM-DD */
  expireText: string;
  effects: { text: string; exclusive: boolean }[];
  /** What happens to a card Plus overrides once Plus ends; null when it is not overridden. */
  paused: "resume" | "expire" | null;
}

/** What the /me cards show about a player, LINE profile and links aside. */
export interface PlayerStatus {
  level: number;
  expRate: number;
  expCurrent: number;
  expNext: number;
  flags: PrestigeFlag[];
  today: { gacha: boolean; janken: boolean; weeklyCompleted: number };
  signin: { streak: number; monthCount: number; daysInMonth: number; total: number };
  characterCurrent: number;
  /** A string when it comes from the Redis cache. */
  characterTotal: number | string;
  /** 0–100 */
  starProgress: number;
  godStone: number;
  paidStone: number;
  /** Days since the last one; null when there is none. */
  lastRainbowDays: number | null;
  lastHasNewDays: number | null;
  /** rate: 勝率 %; null before the first decisive match. */
  janken: { win: number; lose: number; draw: number; rate: number | null };
  subscriptionCards: SubscriptionCard[];
  dailyRaw: number;
  tier1Upper: number;
  tier2Upper: number;
}

/** One prestige status of a player, for the head of the status card. */
export interface PrestigeFlag {
  icon?: IconName;
  text: string;
}

/** Awakened players never show the active trial: they have reached the cap. */
export function buildPrestigeFlags({
  prestigeCount,
  awakened,
  activeTrialStar,
}: {
  prestigeCount: number;
  awakened: boolean;
  activeTrialStar: number | null;
}): PrestigeFlag[] {
  if (awakened) return [{ icon: "sparkles", text: "覺醒者" }];
  const flags: PrestigeFlag[] = [];
  if (activeTrialStar !== null)
    flags.push({ icon: "swords", text: `★${String(activeTrialStar)} 試煉中` });
  flags.push(
    prestigeCount === 0
      ? { icon: "heart", text: "蜜月 +20% XP" }
      : { text: `${"★".repeat(prestigeCount)} 轉生 ${String(prestigeCount)} 次` }
  );
  return flags;
}

/** @param subscriptions SubscriptionService.listActive() 的輸出 */
export function buildSubscriptionCards(
  subscriptions:
    | readonly (Pick<ActiveSubscriptionRow, "key" | "start_at" | "end_at"> & {
        effects: readonly unknown[];
      })[]
    | undefined,
  now: Date
): SubscriptionCard[] {
  const rankOf = (key: string): number => SUBSCRIPTION_RANK[key] ?? LAST_RANK;
  const resolved = SubscriptionService.resolveActive(
    (subscriptions ?? []).map(card => ({ ...card, subscribe_card_key: card.key })),
    now
  );

  return resolved
    .sort((a, b) =>
      a.paused === b.paused ? rankOf(a.key) - rankOf(b.key) : Number(a.paused) - Number(b.paused)
    )
    .map(card => ({
      key: card.key,
      titleText: i18n.__(`message.subscribe.${card.key}`),
      expireText: moment(card.end_at).format("YYYY-MM-DD"),
      effects: card.effects.filter(SubscriptionService.isEffect).map(effect => ({
        text: SubscriptionService.formatEffectRow(effect),
        exclusive: effect.type === "auto_janken_match",
      })),
      paused: pausedReason(card),
    }));
}

function pausedReason({
  end_at,
  supersededByEndAt,
}: {
  end_at: Date;
  supersededByEndAt: Date | null;
}): SubscriptionCard["paused"] {
  if (supersededByEndAt === null) return null;
  return moment(end_at).isAfter(moment(supersededByEndAt)) ? "resume" : "expire";
}

/**
 * 累積贊助金額，讀贊助後台登記的 sponsorship 帳本（user.id 對應，DB decimal SUM 回字串）。
 * 舊 donate_list 不計入，歷史贊助需走後台 history 補登 + 綁定。
 * @param platformId LINE userId
 */
export async function getSponsorAmount(platformId: string): Promise<number> {
  const id = await UserModel.getId(platformId);
  if (id === null) return 0;
  const row = await Sponsorship.sumAmountByUser(id);
  return Number(row?.total ?? 0);
}

function isStarAttribute(entry: unknown): entry is { key: "star"; value?: unknown } {
  return typeof entry === "object" && entry !== null && "key" in entry && entry.key === "star";
}

/** The star of an owned character; 0 when its attributes hold none. */
function starOf(attributes: unknown): number {
  if (!Array.isArray(attributes)) return 0;
  const star = parseInt(String(attributes.find(isStarAttribute)?.value), 10);
  return Number.isFinite(star) ? star : 0;
}

/** 轉蛋進度：擁有的星數占全角色滿星的百分比 */
async function getStarProgress(userId: string): Promise<number> {
  const owned = await time("me.gachaProg.inv", () => Inventory.getAllUserOwnCharacters(userId));
  const characterTotal = await time("me.gachaProg.total", () =>
    GachaPool.getPrincessCharacterCount()
  );
  const stars = owned.reduce((sum, { attributes }) => sum + starOf(attributes), 0);
  const maxStars = Number(characterTotal) * MAX_STAR;
  return maxStars > 0 ? Math.floor((stars / maxStars) * 100) : 0;
}

async function getGachaHistory(
  userId: string
): Promise<Pick<PlayerStatus, "lastRainbowDays" | "lastHasNewDays">> {
  const [lastRainbow, lastHasNew] = await Promise.all([
    time("me.gachaHist.rainbow", () => GachaRecord.findLatestRainbow(userId)),
    time("me.gachaHist.new", () => GachaRecord.findLatestWithNew(userId)),
  ]);

  const now = moment();
  const daysSince = (record: { created_at: Date } | undefined): number | null =>
    record ? now.diff(moment(record.created_at).startOf("day"), "days") : null;
  return { lastRainbowDays: daysSince(lastRainbow), lastHasNewDays: daysSince(lastHasNew) };
}

async function getQuestInfo(userId: string): Promise<PlayerStatus["today"]> {
  const start = moment().startOf("day").toDate();
  const end = moment().endOf("day").toDate();
  const questNow = moment().utcOffset(8 * 60);
  const weekStart = questNow.clone().subtract(questNow.day(), "days");
  const questDate = {
    start: weekStart.format("YYYY-MM-DD"),
    end: weekStart.clone().add(6, "days").format("YYYY-MM-DD"),
  };

  const [gachaCount, jankenResults, weekQuests] = await Promise.all([
    time("me.quest.gacha", () => GachaRecord.countBetween(userId, { start, end })),
    time("me.quest.janken", () =>
      JankenResult.all({ filter: { userId, createdAt: { start, end } } })
    ),
    time("me.quest.weekly", () => DailyQuest.all(userId, { filter: { questDate } })),
  ]);

  return {
    gacha: gachaCount > 0,
    janken: jankenResults.length > 0,
    weeklyCompleted: weekQuests.length,
  };
}

function jankenRecord(
  grades: Awaited<ReturnType<typeof JankenResult.findUserGrade>>
): PlayerStatus["janken"] {
  const countOf = (result: number): number =>
    Number(grades.find(grade => grade.result === result)?.count ?? 0);
  const win = countOf(JankenResult.resultMap.win);
  const lose = countOf(JankenResult.resultMap.lose);
  const draw = countOf(JankenResult.resultMap.draw);
  const decisive = win + lose;
  return { win, lose, draw, rate: decisive > 0 ? Math.floor((win / decisive) * 100) : null };
}

/** Everything /me shows about a player, across the bot's systems. */
export async function getStatus(userId: string): Promise<PlayerStatus> {
  const [prestige, dailyRow] = await Promise.all([
    time("me.prestige", () => PrestigeService.getPrestigeStatus(userId)),
    time("me.dailyXp", () => ChatExpDaily.findByUserDate(userId, todayUtc8())),
  ]);

  const [
    characterCurrent,
    characterTotal,
    godStone,
    jankenGrades,
    signin,
    today,
    paidStone,
    subscriptions,
    gachaHistory,
    starProgress,
  ] = await Promise.all([
    time("me.charOwned", () => GachaPool.getUserCollectedCharacterCount(userId)),
    time("me.charTotal", () => GachaPool.getPrincessCharacterCount()),
    time("me.godStone", () => StoneLedger.getBalance(userId)),
    time("me.janken", () => JankenResult.findUserGrade(userId)),
    time("me.signin", () => SigninService.getSummary(userId)),
    getQuestInfo(userId),
    time("me.donate", () => getSponsorAmount(userId)),
    time("me.subscribe", () => SubscriptionService.listActive(userId)),
    getGachaHistory(userId),
    getStarProgress(userId),
  ]);

  const { current: expCurrent, needed: expNext, percent: expRate } = prestige.levelProgress;
  return {
    level: prestige.currentLevel,
    expRate,
    expCurrent,
    expNext,
    flags: buildPrestigeFlags({
      prestigeCount: prestige.prestigeCount,
      awakened: prestige.awakened,
      activeTrialStar: prestige.activeTrial?.star ?? null,
    }),
    today,
    signin: {
      streak: signin.streak,
      monthCount: signin.monthCount,
      daysInMonth: signin.daysInMonth,
      total: signin.total,
    },
    characterCurrent,
    characterTotal,
    starProgress,
    godStone,
    paidStone,
    ...gachaHistory,
    janken: jankenRecord(jankenGrades),
    subscriptionCards: buildSubscriptionCards(subscriptions, new Date()),
    dailyRaw: dailyRow?.raw_exp ?? 0,
    ...resolveTierUppers(prestige.ownedBlessings),
  };
}
