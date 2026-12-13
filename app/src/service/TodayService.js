"use strict";

/**
 * GET /api/me/today — one-shot aggregate for the v2 home page ("today's order slip").
 * Contract: docs/plans/home-today-api.md. Every section is computed independently:
 * a failing source is logged and that section degrades to null (or an empty list),
 * never failing the whole response.
 */
const moment = require("moment");
const mysql = require("../util/mysql");
const { DefaultLogger } = require("../util/Logger");
const { todayUtc8 } = require("../util/date");
const SigninService = require("./SigninService");
const PrestigeService = require("./PrestigeService");
const XpHistoryService = require("./XpHistoryService");
const ChatWeatherService = require("./ChatWeatherService");
const { describeEffects } = require("./chatXp/weatherEffects");
const WorldBossSeasonService = require("./WorldBossSeasonService");
const WorldBossBattleService = require("./WorldBossBattleService");
const WorldBossAttackService = require("./WorldBossAttackService");
const EquipmentService = require("./EquipmentService");
const MinigameService = require("./MinigameService");
const { race: RaceModel } = require("../model/application/Race");
const { raceBet: RaceBetModel } = require("../model/application/RaceBet");
const JankenAutoMatchController = require("../controller/application/JankenAutoMatchController");
const UserProgressModel = require("../model/application/UserAchievementProgress");
const PublicMarketModel = require("../model/application/PublicMarket");
const ChatExpUnit = require("../model/application/ChatExpUnit");
const GachaModel = require("../model/princess/gacha");
const { MAX_LEVEL } = require("../../seeds/ChatExpUnitSeeder");

const TPE_OFFSET_MIN = 480;
const GOD_STONE_ITEM_ID = 999;
const NEAR_ACHIEVEMENT_LIMIT = 3;

/**
 * suggestProtection threshold: only nudge players who are actually chatting today.
 * Protection costs ~30 stones and a debuff is ~10%, so a player with a handful of
 * messages gains almost nothing from buying it. 20 messages is roughly "active today".
 */
const SUGGEST_PROTECTION_MIN_MSGS = 20;

// The gacha repeat-reward note is written through i18n (message.gacha.repeat_reward_note).
const GACHA_REPEAT_NOTES = new Set(["重複角色女神石", "message.gacha.repeat_reward_note"]);

/**
 * Fixed source buckets for today's god-stone income, matched against inventory.note
 * in order. Betting sources (janken, race) are netted: the stake is escrowed as a
 * negative row and the payout returns it, so only the signed sum is real profit.
 * Every other source counts positive rows only (spending there is not "income").
 */
const EARNED_SOURCES = [
  { source: "quest", label: "每日任務", match: n => n.startsWith("daily_quest") },
  { source: "janken", label: "猜拳", match: n => n.startsWith("janken_"), net: true },
  { source: "race", label: "賽馬", match: n => n.startsWith("race_"), net: true },
  { source: "worldboss", label: "世界王", match: n => n.startsWith("worldboss_") },
  { source: "market", label: "交易", match: n => n.startsWith("public_market:") },
  { source: "achievement", label: "成就", match: n => n === "成就獎勵" },
  { source: "gacha", label: "轉蛋", match: n => GACHA_REPEAT_NOTES.has(n) },
  { source: "weather", label: "天氣", match: n => n === "alchemy_mist" },
  { source: "subscription", label: "訂閱", match: n => n.endsWith(" daily ration") },
];
const OTHER_SOURCE = { source: "other", label: "其他" };

// Escrow refunds (e.g. a cancelled buy order) give back the player's own stones.
function isRefund(note) {
  return /refund|rollback/.test(note);
}

/**
 * @param {Array<{note: ?string, amount: number|string}>} rows signed amounts grouped by note
 * @returns {{total: number, bySource: Array<{source: string, label: string, amount: number}>}}
 */
function groupEarned(rows) {
  const buckets = new Map();
  for (const row of rows || []) {
    const note = String(row.note || "");
    const amount = Number(row.amount) || 0;
    const def = EARNED_SOURCES.find(s => s.match(note)) || OTHER_SOURCE;
    // Netted sources keep refunds and stakes: they cancel out inside the bucket.
    if (!def.net && (amount <= 0 || isRefund(note))) continue;
    const bucket = buckets.get(def.source) || { source: def.source, label: def.label, amount: 0 };
    bucket.amount += amount;
    buckets.set(def.source, bucket);
  }
  // A losing betting day nets negative: it is not income, so it drops out.
  const bySource = [...buckets.values()]
    .filter(b => b.amount > 0)
    .sort((a, b) => b.amount - a.amount);
  return { total: bySource.reduce((sum, s) => sum + s.amount, 0), bySource };
}

function dayRange(date) {
  const start = moment.parseZone(`${date}T00:00:00+08:00`);
  return { start: start.toDate(), end: start.clone().add(1, "day").toDate() };
}

function iso(value) {
  if (value === null || value === undefined) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

async function section(name, fn, fallback = null) {
  try {
    return await fn();
  } catch (e) {
    DefaultLogger.error(`[today] section ${name} failed`, e);
    return fallback;
  }
}

async function buildMe(userId) {
  const [status, expRows, godStones] = await Promise.all([
    PrestigeService.getPrestigeStatus(userId),
    ChatExpUnit.all(),
    GachaModel.getUserGodStoneCount(userId),
  ]);
  const level = status.currentLevel;
  const active = status.activeTrial;
  return {
    level,
    exp: status.currentExp,
    levelExpStart: ChatExpUnit.getTotalExpForLevel(level, expRows) ?? 0,
    levelExpEnd: level >= MAX_LEVEL ? null : ChatExpUnit.getTotalExpForLevel(level + 1, expRows),
    maxLevel: MAX_LEVEL,
    prestigeCount: status.prestigeCount,
    awakened: status.awakened,
    trial: active
      ? {
          star: active.star,
          name: active.displayName,
          progress:
            active.requiredExp > 0 ? Math.min(1, (active.progress || 0) / active.requiredExp) : 0,
          endsAt: iso(active.expiresAt),
        }
      : null,
    godStones: Number(godStones) || 0,
  };
}

async function buildXp(userId) {
  const { today } = await XpHistoryService.buildSummary(userId);
  return {
    rawExp: today.raw_exp,
    tier: today.tier,
    tier1Upper: today.tier1_upper,
    tier2Upper: today.tier2_upper,
    msgCount: today.msg_count,
  };
}

async function buildWeather(userId) {
  const status = await ChatWeatherService.getTodayStatus(userId);
  const { weather } = status;
  if (!weather) return null;
  const available = Boolean(weather.protection_type);
  const purchased = Boolean(status.protection);
  return {
    name: weather.name,
    category: weather.category,
    summary: describeEffects(weather.effects).join("、") || null,
    protection: {
      available,
      price: available ? (weather.protection_cost ?? null) : null,
      purchased,
    },
    purchaseEnabled: status.purchaseEnabled,
    // filled in by build() once the xp section (msgCount) is known
    suggestProtection: false,
  };
}

/** Returns { value, seasonEndTime } so the tomorrow lines can reuse the season row. */
async function buildWorldBoss(userId) {
  const status = await WorldBossSeasonService.getBattleStatus();
  if (!status || !status.season || status.ended) {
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
  const [daily, progress, bonuses] = await Promise.all([
    WorldBossBattleService.getRemainingDailyCost(userId),
    MinigameService.findByUserId(userId),
    EquipmentService.getEquipmentBonuses(userId),
  ]);
  // Same cost rule the attack path uses (job + equipment cost_reduction); "attacks" are
  // counted in standard attacks since the daily limit is a cost budget, not a hit count.
  const { standardCost } = WorldBossAttackService.resolveCosts(
    progress || { level: 1, job_key: "adventurer" },
    bonuses
  );
  const rounds = status.rounds || [];
  const target =
    rounds.find(r => !r.cleared_at && Number(r.current_hp) > 0) || rounds[rounds.length - 1];
  const maxHp = target ? Number(target.max_hp) : 0;
  return {
    value: {
      seasonActive: true,
      remainingAttacks: Math.floor(Number(daily.remaining) / standardCost),
      maxAttacks: Math.floor(Number(daily.limit) / standardCost),
      hpPercent:
        target && maxHp > 0 ? Math.round((Number(target.current_hp) / maxHp) * 1000) / 10 : null,
      round: status.cycleNo || null,
      bossName: target ? target.name : null,
    },
    seasonEndTime: status.season.end_time || null,
  };
}

async function buildRace(userId) {
  const active = await RaceModel.getActive();
  if (!active) return null;
  const bets = await RaceBetModel.getUserBets(active.id, userId);
  return {
    id: active.id,
    status: active.status,
    bettingEndsAt: iso(active.betting_end_at),
    // A betting race starts once betting closes (the RaceAdvance cron runs every minute).
    startsAt: iso(active.started_at || active.betting_end_at),
    hasBet: Array.isArray(bets) && bets.length > 0,
  };
}

function jankenStonesDelta(match) {
  const s = match && match.settlement;
  if (!s || !s.betAmount) return 0;
  // Winner nets the opponent's stake minus the pot fee, plus any bounty claimed in the
  // same settlement (janken_bounty_claim). Loser loses the stake. Draw is refunded.
  if (match.result === "win") return s.betAmount - s.fee + (s.bountyWon || 0);
  if (match.result === "lose") return -s.betAmount;
  return 0;
}

async function buildJanken(userId) {
  const result = await JankenAutoMatchController.getTodayResult(userId);
  const completed = result.status === "completed" && result.match;
  return {
    status: result.status,
    reason: result.reason ?? null,
    won: completed ? result.match.result === "win" : null,
    stonesDelta: completed ? jankenStonesDelta(result.match) : null,
  };
}

async function buildEarned(userId, range) {
  const rows = await mysql("inventory")
    .where({ userId, itemId: GOD_STONE_ITEM_ID })
    .where("createDTM", ">=", range.start)
    .where("createDTM", "<", range.end)
    .select("note")
    .sum({ amount: "itemAmount" })
    .groupBy("note");
  return groupEarned(rows);
}

async function buildMarket(userId, range) {
  const table = PublicMarketModel.table;
  const rows = await PublicMarketModel.selectWithName()
    .where(`${table}.status`, "sold")
    .where(qb => PublicMarketModel.applyRequesterFilter(qb, userId))
    .where(`${table}.sold_at`, ">=", range.start)
    .where(`${table}.sold_at`, "<", range.end)
    .orderBy(`${table}.sold_at`, "desc");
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

async function buildNearAchievements(userId) {
  const rows = await UserProgressModel.getNearCompletion(userId, NEAR_ACHIEVEMENT_LIMIT);
  return rows
    .filter(row => Number(row.target_value) > 0)
    .map(row => ({
      key: row.key,
      name: row.name,
      icon: row.icon || null,
      current: Number(row.current_value) || 0,
      target: Number(row.target_value) || 0,
    }));
}

function isTomorrow(value, tomorrow) {
  if (!value) return false;
  return moment(value).utcOffset(TPE_OFFSET_MIN).format("YYYY-MM-DD") === tomorrow;
}

function hhmm(value) {
  return moment(value).utcOffset(TPE_OFFSET_MIN).format("HH:mm");
}

/**
 * Only lines backed by a stored timestamp: race start, season end, trial deadline.
 * Weather and new races are generated on the day itself, so they are never previewed.
 */
function buildTomorrow({ date, race, seasonEndTime, me }) {
  const tomorrow = moment.utc(date, "YYYY-MM-DD").add(1, "day").format("YYYY-MM-DD");
  const lines = [];
  if (race && race.status === "betting" && isTomorrow(race.startsAt, tomorrow)) {
    lines.push(`賽馬 ${hhmm(race.startsAt)} 開跑`);
  }
  if (isTomorrow(seasonEndTime, tomorrow)) {
    lines.push(`世界王賽季 ${hhmm(seasonEndTime)} 結束`);
  }
  if (me && me.trial && isTomorrow(me.trial.endsAt, tomorrow)) {
    lines.push(`★${me.trial.star} 試煉 ${hhmm(me.trial.endsAt)} 到期`);
  }
  return lines;
}

/**
 * @param {string} userId
 * @param {Date} [now]
 */
async function build(userId, now = new Date()) {
  const date = todayUtc8();
  const range = dayRange(date);

  const [me, signin, xp, weather, worldBossRaw, race, janken, earned, market, nearAchievements] =
    await Promise.all([
      section("me", () => buildMe(userId)),
      section("signin", () => SigninService.getCalendar(userId)),
      section("xp", () => buildXp(userId)),
      section("weather", () => buildWeather(userId)),
      section("worldBoss", () => buildWorldBoss(userId)),
      section("race", () => buildRace(userId)),
      section("janken", () => buildJanken(userId)),
      section("earned", () => buildEarned(userId, range), { total: 0, bySource: [] }),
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

module.exports = {
  build,
  groupEarned,
  jankenStonesDelta,
  SUGGEST_PROTECTION_MIN_MSGS,
  EARNED_SOURCES,
};
