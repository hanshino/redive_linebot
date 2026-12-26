/**
 * GET /api/me/today — one-shot aggregate for the v2 home page ("today's order slip").
 * Contract: docs/plans/home-today-api.md. Every section is computed independently:
 * a failing source is logged and that section degrades to null (or an empty list),
 * never failing the whole response.
 */
import moment from "moment";
import * as PublicMarketModel from "../../model/market/PublicMarket";
import * as RaceModel from "../../model/race/Race";
import type { RaceRow } from "../../model/race/Race";
import * as RaceBetModel from "../../model/race/RaceBet";
import * as UserProgressModel from "../../model/achievement/UserAchievementProgress";
import { todayUtc8 } from "../../util/date";
import { DefaultLogger } from "../../util/logger";
import * as ChatWeatherService from "../chatlevel/ChatWeatherService";
import { describeEffects } from "../chatlevel/chatXp/weatherEffects";
import * as JankenAutoMatchResultService from "../janken/JankenAutoMatchResultService";
import type { AutoMatchDetail, AutoMatchResult } from "../janken/JankenAutoMatchResultService";
import * as PrestigeService from "../chatlevel/PrestigeService";
import * as SigninService from "./SigninService";
import type { SigninCalendar } from "./SigninService";
import * as StoneLedgerService from "../stone/StoneLedgerService";
import type { Income } from "../stone/StoneLedgerService";
import * as WorldBossAttackService from "../worldboss/WorldBossAttackService";
import * as WorldBossBattleService from "../worldboss/WorldBossBattleService";
import * as WorldBossSeasonService from "../worldboss/WorldBossSeasonService";
import * as XpHistoryService from "../chatlevel/XpHistoryService";

const TPE_OFFSET_MIN = 480;
const NEAR_ACHIEVEMENT_LIMIT = 3;

/**
 * suggestProtection threshold: only nudge players who are actually chatting today.
 * Protection costs ~30 stones and a debuff is ~10%, so a player with a handful of
 * messages gains almost nothing from buying it. 20 messages is roughly "active today".
 */
export const SUGGEST_PROTECTION_MIN_MSGS = 20;

interface DayRange {
  start: Date;
  end: Date;
}

/** Every time below is an ISO 8601 text. */
interface MeSection {
  level: number;
  exp: number;
  levelExpStart: number;
  levelExpEnd: number | null;
  maxLevel: number;
  prestigeCount: number;
  awakened: boolean;
  trial: { star: number; name: string; progress: number; endsAt: string | null } | null;
  godStones: number;
}

interface XpSection {
  rawExp: number;
  tier: number;
  tier1Upper: number;
  tier2Upper: number;
  msgCount: number;
}

interface WeatherSection {
  name: string;
  category: string;
  summary: string | null;
  protection: { available: boolean; price: number | null; purchased: boolean };
  purchaseEnabled: boolean;
  suggestProtection: boolean;
}

interface WorldBossSection {
  seasonActive: boolean;
  remainingAttacks: number;
  maxAttacks: number;
  hpPercent: number | null;
  round: number | null;
  bossName: string | null;
}

interface RaceSection {
  id: number;
  status: RaceRow["status"];
  bettingEndsAt: string | null;
  startsAt: string | null;
  hasBet: boolean;
}

interface JankenSection {
  status: AutoMatchResult["status"];
  reason: string | null;
  won: boolean | null;
  stonesDelta: number | null;
}

interface MarketSection {
  trades: {
    listingId: number;
    orderType: "buy" | "sell";
    itemName: string | null;
    price: number;
    at: string | null;
  }[];
}

interface NearAchievement {
  key: string;
  name: string;
  icon: string | null;
  current: number;
  target: number;
}

/** A section is null when its source failed or has nothing to show. */
export interface Today {
  /** YYYY-MM-DD */
  date: string;
  now: string;
  me: MeSection | null;
  signin: SigninCalendar | null;
  xp: XpSection | null;
  weather: WeatherSection | null;
  worldBoss: WorldBossSection | null;
  race: RaceSection | null;
  janken: JankenSection | null;
  earned: Income;
  market: MarketSection;
  nearAchievements: NearAchievement[];
  tomorrow: string[];
}

function dayRange(date: string): DayRange {
  const start = moment.parseZone(`${date}T00:00:00+08:00`);
  return { start: start.toDate(), end: start.clone().add(1, "day").toDate() };
}

function iso(date: Date | null): string | null {
  return date === null || Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/** What `fn` answers, or `fallback` when it fails. */
async function section<T, F>(name: string, fn: () => Promise<T> | T, fallback: F): Promise<T | F> {
  try {
    return await fn();
  } catch (e) {
    DefaultLogger.error(`[today] section ${name} failed`, e);
    return fallback;
  }
}

async function buildMe(userId: string): Promise<MeSection> {
  const [status, godStones] = await Promise.all([
    PrestigeService.getPrestigeStatus(userId),
    StoneLedgerService.getBalance(userId),
  ]);
  const level = status.currentLevel;
  const active = status.activeTrial;
  return {
    level,
    exp: status.currentExp,
    levelExpStart: status.levelExpStart,
    levelExpEnd: status.levelExpEnd,
    maxLevel: status.maxLevel,
    prestigeCount: status.prestigeCount,
    awakened: status.awakened,
    trial: active
      ? {
          star: active.star,
          name: active.displayName,
          progress: active.requiredExp > 0 ? Math.min(1, active.progress / active.requiredExp) : 0,
          endsAt: iso(active.expiresAt),
        }
      : null,
    godStones,
  };
}

async function buildXp(userId: string): Promise<XpSection> {
  const { today } = await XpHistoryService.buildSummary(userId);
  return {
    rawExp: today.raw_exp,
    tier: today.tier,
    tier1Upper: today.tier1_upper,
    tier2Upper: today.tier2_upper,
    msgCount: today.msg_count,
  };
}

async function buildWeather(userId: string): Promise<WeatherSection | null> {
  const status = await ChatWeatherService.getTodayStatus(userId);
  const { weather } = status;
  if (!weather) return null;
  const available = weather.protection_type !== null && weather.protection_type !== "";
  const summary = describeEffects(weather.effects).join("、");
  return {
    name: weather.name,
    category: weather.category,
    summary: summary === "" ? null : summary,
    protection: {
      available,
      price: available ? weather.protection_cost : null,
      purchased: status.protection !== null,
    },
    purchaseEnabled: status.purchaseEnabled,
    // filled in by build() once the xp section (msgCount) is known
    suggestProtection: false,
  };
}

/** Returns { value, seasonEndTime } so the tomorrow lines can reuse the season row. */
async function buildWorldBoss(
  userId: string
): Promise<{ value: WorldBossSection; seasonEndTime: Date | null }> {
  const status = await WorldBossSeasonService.getBattleStatus();
  if (!status || status.ended) {
    return {
      value: {
        seasonActive: false,
        remainingAttacks: 0,
        maxAttacks: 0,
        hpPercent: null,
        round: null,
        bossName: null,
      },
      seasonEndTime: null,
    };
  }
  const [daily, loadout] = await Promise.all([
    WorldBossBattleService.getRemainingDailyCost(userId),
    WorldBossAttackService.getLoadout(userId),
  ]);
  // "Attacks" are counted in standard attacks since the daily limit is a cost budget, not
  // a hit count.
  const { standardCost } = loadout.costs;
  const { rounds, cycleNo } = status;
  const target = rounds.find(r => !r.cleared_at && Number(r.current_hp) > 0) ?? rounds.at(-1);
  const maxHp = target ? Number(target.max_hp) : 0;
  return {
    value: {
      seasonActive: true,
      remainingAttacks: Math.floor(daily.remaining / standardCost),
      maxAttacks: Math.floor(daily.limit / standardCost),
      hpPercent:
        target && maxHp > 0 ? Math.round((Number(target.current_hp) / maxHp) * 1000) / 10 : null,
      round: cycleNo === 0 ? null : cycleNo,
      bossName: target ? target.name : null,
    },
    seasonEndTime: status.season.end_time,
  };
}

async function buildRace(userId: string): Promise<RaceSection | null> {
  const active = await RaceModel.getActive();
  if (!active) return null;
  const bets = await RaceBetModel.getUserBets(active.id, userId);
  return {
    id: active.id,
    status: active.status,
    bettingEndsAt: iso(active.betting_end_at),
    // A betting race starts once betting closes (the RaceAdvance cron runs every minute).
    startsAt: iso(active.started_at ?? active.betting_end_at),
    hasBet: bets.length > 0,
  };
}

export function jankenStonesDelta(match: {
  result: AutoMatchDetail["result"];
  settlement: Pick<AutoMatchDetail["settlement"], "betAmount" | "fee" | "bountyWon">;
}): number {
  const s = match.settlement;
  if (s.betAmount === 0) return 0;
  // Winner nets the opponent's stake minus the pot fee, plus any bounty claimed in the
  // same settlement (janken_bounty_claim). Loser loses the stake. Draw is refunded.
  if (match.result === "win") return s.betAmount - s.fee + s.bountyWon;
  if (match.result === "lose") return -s.betAmount;
  return 0;
}

async function buildJanken(userId: string): Promise<JankenSection> {
  const result = await JankenAutoMatchResultService.getTodayResult(userId);
  const match = result.status === "completed" ? result.match : null;
  return {
    status: result.status,
    reason: result.reason,
    won: match ? match.result === "win" : null,
    stonesDelta: match ? jankenStonesDelta(match) : null,
  };
}

async function buildMarket(userId: string, range: DayRange): Promise<MarketSection> {
  const rows = await PublicMarketModel.getSoldByRequester(userId, range);
  return {
    trades: rows.map(row => ({
      listingId: Number(row.id),
      orderType: row.orderType === "buy" ? "buy" : "sell",
      itemName: row.name,
      price: Number(row.price),
      at: iso(row.soldAt),
    })),
  };
}

async function buildNearAchievements(userId: string): Promise<NearAchievement[]> {
  const rows = await UserProgressModel.getNearCompletion(userId, NEAR_ACHIEVEMENT_LIMIT);
  return rows
    .filter(row => row.target_value > 0)
    .map(row => ({
      key: row.key,
      name: row.name,
      icon: row.icon === "" ? null : row.icon,
      current: row.current_value,
      target: row.target_value,
    }));
}

function isOn(value: Date | string | null, date: string): value is Date | string {
  if (value === null) return false;
  return moment(value).utcOffset(TPE_OFFSET_MIN).format("YYYY-MM-DD") === date;
}

function hhmm(value: Date | string): string {
  return moment(value).utcOffset(TPE_OFFSET_MIN).format("HH:mm");
}

/**
 * Only lines backed by a stored timestamp: race start, season end, trial deadline.
 * Weather and new races are generated on the day itself, so they are never previewed.
 */
function buildTomorrow({
  date,
  race,
  seasonEndTime,
  me,
}: Pick<Today, "date" | "race" | "me"> & { seasonEndTime: Date | null }): string[] {
  const tomorrow = moment.utc(date, "YYYY-MM-DD").add(1, "day").format("YYYY-MM-DD");
  const lines: string[] = [];
  if (race?.status === "betting" && isOn(race.startsAt, tomorrow)) {
    lines.push(`賽馬 ${hhmm(race.startsAt)} 開跑`);
  }
  if (isOn(seasonEndTime, tomorrow)) {
    lines.push(`世界王賽季 ${hhmm(seasonEndTime)} 結束`);
  }
  if (me?.trial && isOn(me.trial.endsAt, tomorrow)) {
    lines.push(`★${String(me.trial.star)} 試煉 ${hhmm(me.trial.endsAt)} 到期`);
  }
  return lines;
}

export async function build(userId: string, now = new Date()): Promise<Today> {
  const date = todayUtc8();
  const range = dayRange(date);

  const [me, signin, xp, weather, worldBossRaw, race, janken, earned, market, nearAchievements] =
    await Promise.all([
      section("me", () => buildMe(userId), null),
      section("signin", () => SigninService.getCalendar(userId), null),
      section("xp", () => buildXp(userId), null),
      section("weather", () => buildWeather(userId), null),
      section("worldBoss", () => buildWorldBoss(userId), null),
      section("race", () => buildRace(userId), null),
      section("janken", () => buildJanken(userId), null),
      section("earned", () => StoneLedgerService.incomeBySource(userId, range), {
        total: 0,
        bySource: [],
      }),
      section("market", () => buildMarket(userId, range), { trades: [] }),
      section("nearAchievements", () => buildNearAchievements(userId), []),
    ]);

  if (weather) {
    weather.suggestProtection =
      weather.category === "debuff" &&
      weather.protection.available &&
      !weather.protection.purchased &&
      (xp ? xp.msgCount : 0) >= SUGGEST_PROTECTION_MIN_MSGS;
  }

  const tomorrow = await section(
    "tomorrow",
    () =>
      buildTomorrow({
        date,
        race,
        seasonEndTime: worldBossRaw ? worldBossRaw.seasonEndTime : null,
        me,
      }),
    []
  );

  return {
    date,
    now: now.toISOString(),
    me,
    signin,
    xp,
    weather,
    worldBoss: worldBossRaw ? worldBossRaw.value : null,
    race,
    janken,
    earned,
    market,
    nearAchievements,
    tomorrow,
  };
}
