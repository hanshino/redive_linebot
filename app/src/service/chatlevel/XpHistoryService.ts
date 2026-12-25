import * as ChatExpDaily from "../../model/chatlevel/ChatExpDaily";
import type { DailyExpWithWeather } from "../../model/chatlevel/ChatExpDaily";
import * as ChatExpEvent from "../../model/chatlevel/ChatExpEvent";
import type { ChatExpEventRow, EventRange } from "../../model/chatlevel/ChatExpEvent";
import * as UserBlessing from "../../model/chatlevel/UserBlessing";
import type { Id } from "../../model/queryBuilder";
import { todayUtc8, toUtc8Date } from "../../util/date";
import type { WeatherEffects } from "../../util/weatherEffectText";
import { resolveTierUppers } from "./chatXp/diminishTier";
import * as ChatWeatherService from "./ChatWeatherService";

export interface XpEvent {
  id: Id;
  ts: Date;
  group_id: string;
  raw_exp: number;
  effective_exp: number;
  cooldown_rate: number | null;
  group_bonus: number | null;
  base_xp: number | null;
  blessing1_mult: number | null;
  honeymoon_mult: number | null;
  diminish_factor: number | null;
  trial_mult: number | null;
  permanent_mult: number | null;
  modifiers: Record<string, unknown>;
  weather_protected: boolean;
}

export interface XpToday {
  /** YYYY-MM-DD */
  date: string;
  raw_exp: number;
  effective_exp: number;
  alchemy_exp: number;
  alchemy_rate: number | null;
  alchemy_stones: number;
  msg_count: number;
  tier: number;
  tier1_upper: number;
  tier2_upper: number;
  honeymoon_active: boolean;
  active_trial_star: unknown;
}

/** A day as stored. Rows from before alchemy weather may carry no `alchemy_exp`. */
export type XpDayRow = Omit<DailyExpWithWeather, "alchemy_exp"> & { alchemy_exp?: number | null };

export interface XpDay {
  /** YYYY-MM-DD */
  date: string;
  raw_exp: number;
  effective_exp: number;
  alchemy_exp: number;
  alchemy_stones: number;
  msg_count: number;
  honeymoon_active: boolean;
  trial_id: number | null;
  weather: {
    key: string;
    name: string | null;
    category: string | null;
    effects: WeatherEffects;
  } | null;
  weather_protection: "full" | "partial" | null;
}

function deriveTier(dailyRaw: number, tier1Upper: number, tier2Upper: number): number {
  if (dailyRaw < tier1Upper) return 1;
  if (dailyRaw < tier2Upper) return 2;
  return 3;
}

function decimalOrNull(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/** The object in a JSON column, which the driver may hand over parsed or as text. */
function jsonObject(raw: unknown): Record<string, unknown> {
  let value = raw;
  if (typeof raw === "string") {
    try {
      value = JSON.parse(raw);
    } catch {
      return {};
    }
  }
  return typeof value === "object" && value !== null ? { ...value } : {};
}

export function shapeEvent(row: ChatExpEventRow): XpEvent {
  return {
    id: row.id,
    ts: row.ts,
    group_id: row.group_id,
    raw_exp: row.raw_exp,
    effective_exp: row.effective_exp,
    cooldown_rate: decimalOrNull(row.cooldown_rate),
    group_bonus: decimalOrNull(row.group_bonus),
    base_xp: decimalOrNull(row.base_xp),
    blessing1_mult: decimalOrNull(row.blessing1_mult),
    honeymoon_mult: decimalOrNull(row.honeymoon_mult),
    diminish_factor: decimalOrNull(row.diminish_factor),
    trial_mult: decimalOrNull(row.trial_mult),
    permanent_mult: decimalOrNull(row.permanent_mult),
    modifiers: jsonObject(row.modifiers),
    weather_protected: Boolean(row.weather_protected),
  };
}

// The alchemy conversion ratio for a day, read off that day's weather effects.
// null = not an alchemy day (or no weather row / weather feature off).
function alchemyRate(effects: WeatherEffects | null | undefined): number | null {
  const rate = Number(effects?.exp_to_stone_rate);
  return Number.isFinite(rate) && rate > 0 ? rate : null;
}

// Stones actually minted for a day. The pipeline mints off the *day-cumulative*
// alchemy_exp counter (floor(new/rate) - floor(prev/rate) per batch), so the
// per-batch terms telescope and the day total is exactly floor(total/rate) —
// reproducing it here needs no event-level replay.
function alchemyStones(exp: number, rate: number | null, dailyCap: unknown): number {
  if (rate === null) return 0;
  const cappedExp =
    typeof dailyCap === "number" && Number.isFinite(dailyCap) && dailyCap > 0
      ? Math.min(exp, dailyCap * rate)
      : exp;
  return Math.floor(cappedExp / rate);
}

export async function buildSummary(
  userId: string
): Promise<{ today: XpToday; last_event: XpEvent | null }> {
  const date = todayUtc8();
  const [daily, blessingIds, lastEvent, weather] = await Promise.all([
    ChatExpDaily.findByUserDate(userId, date),
    UserBlessing.listBlessingIdsByUserId(userId),
    ChatExpEvent.findLatestByUser(userId),
    ChatWeatherService.getWeatherForDate(date),
  ]);

  const { tier1Upper, tier2Upper } = resolveTierUppers(blessingIds);

  const dailyRaw = daily?.raw_exp ?? 0;
  const alchemyExp = daily?.alchemy_exp ?? 0;
  const rate = alchemyRate(weather?.effects);
  const last = lastEvent ? shapeEvent(lastEvent) : null;
  const today: XpToday = {
    date,
    raw_exp: dailyRaw,
    effective_exp: daily?.effective_exp ?? 0,
    alchemy_exp: alchemyExp,
    alchemy_rate: rate,
    alchemy_stones: alchemyStones(alchemyExp, rate, weather?.effects.exp_to_stone_daily_cap),
    msg_count: daily?.msg_count ?? 0,
    tier: deriveTier(dailyRaw, tier1Upper, tier2Upper),
    tier1_upper: tier1Upper,
    tier2_upper: tier2Upper,
    honeymoon_active: Boolean(daily?.honeymoon_active),
    active_trial_star: last?.modifiers["active_trial_star"] ?? null,
  };

  return { today, last_event: last };
}

export async function buildEvents(
  userId: string,
  { from, to, limit = 1000, beforeId, beforeTs }: Omit<EventRange, "userId">
): Promise<{ events: XpEvent[] }> {
  const rows = await ChatExpEvent.findInRange({
    userId,
    from,
    to,
    limit,
    beforeId,
    beforeTs,
  });
  return { events: rows.map(shapeEvent) };
}

// Daily protection coverage from the per-day protected-message count (which the
// pipeline accumulates from the time-gated per-event flag). "full" = every
// message that day was protected, "partial" = protection was bought mid-day so
// only some were, null = took the full hit (or not a debuff day).
function protectionState(row: XpDayRow): XpDay["weather_protection"] {
  if (row.weather_category !== "debuff") return null;
  const { msg_count: total, protected_msg_count: covered } = row;
  if (covered <= 0) return null;
  return covered >= total ? "full" : "partial";
}

export function shapeDay(row: XpDayRow): XpDay {
  const effects = jsonObject(row.weather_effects);
  const alchemyExp = row.alchemy_exp ?? 0;
  return {
    date: toUtc8Date(row.date),
    raw_exp: row.raw_exp,
    effective_exp: row.effective_exp,
    alchemy_exp: alchemyExp,
    // Rate comes from the chat_daily_weather join already in buildDaily — no
    // per-row query.
    alchemy_stones: alchemyStones(
      alchemyExp,
      alchemyRate(effects),
      effects["exp_to_stone_daily_cap"]
    ),
    msg_count: row.msg_count,
    honeymoon_active: Boolean(row.honeymoon_active),
    trial_id: row.trial_id,
    weather:
      row.weather_key !== null
        ? {
            key: row.weather_key,
            name: row.weather_name,
            category: row.weather_category,
            effects,
          }
        : null,
    weather_protection: protectionState(row),
  };
}

export async function buildDaily(
  userId: string,
  { from, to }: { from: string; to: string }
): Promise<{ days: XpDay[] }> {
  const rows = await ChatExpDaily.listWithWeather(userId, { from, to });
  return { days: rows.map(shapeDay) };
}
