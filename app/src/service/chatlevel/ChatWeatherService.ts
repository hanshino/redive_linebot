import moment from "moment";
import * as ChatDailyWeather from "../../model/chatlevel/ChatDailyWeather";
import type { ChatDailyWeatherRow } from "../../model/chatlevel/ChatDailyWeather";
import * as UserWeatherProtection from "../../model/chatlevel/UserWeatherProtection";
import type { UserWeatherProtectionRow } from "../../model/chatlevel/UserWeatherProtection";
import { transaction } from "../../model/queryBuilder";
import { todayUtc8 } from "../../util/date";
import { errorInfo } from "../../util/errorInfo";
import { DefaultLogger } from "../../util/logger";
import { weatherConfig } from "./chatXp/weatherConfig";
import { pickWeather, type WeatherEffects } from "./chatXp/weatherEffects";
import * as StoneLedgerService from "../stone/StoneLedgerService";

/** A day's weather, with its effects read out of their JSON. */
export type DailyWeather = Omit<ChatDailyWeatherRow, "effects"> & { effects: WeatherEffects };

export interface WeatherStatus {
  /** YYYY-MM-DD */
  date: string;
  weather: DailyWeather | null;
  protection: UserWeatherProtectionRow | null;
  godStoneBalance: number;
  purchaseEnabled: boolean;
}

export type PurchaseErrorCode =
  "DISABLED" | "NO_PROTECTION" | "ALREADY_PROTECTED" | "INSUFFICIENT_STONE";

export type PurchaseResult =
  | { ok: true; protection: UserWeatherProtectionRow | undefined }
  | {
      ok: false;
      code: PurchaseErrorCode;
      protection?: UserWeatherProtectionRow;
      balance?: number;
      cost?: number;
    };

function readEffects(stored: unknown): WeatherEffects {
  const effects: unknown = typeof stored === "string" ? JSON.parse(stored) : stored;
  return typeof effects === "object" && effects !== null ? { ...effects } : {};
}

export async function generateWeatherForDate(date: string): Promise<void> {
  const c = weatherConfig();
  const prevDate = moment(date, "YYYY-MM-DD").subtract(1, "day").format("YYYY-MM-DD");
  const prev = await ChatDailyWeather.findByDate(prevDate);
  const key = pickWeather(c.pool, c.weights, prev?.weather_key);
  const def = c.pool[key];
  if (!def) throw new Error(`Unknown weather ${key}`);
  const isDebuff = def.category === "debuff";
  await ChatDailyWeather.insertIfAbsent({
    date,
    weather_key: key,
    category: def.category,
    name: def.name,
    flavor_text: def.flavorText,
    effects: def.effects,
    protection_type: isDebuff ? def.protectionType : null,
    protection_name: isDebuff ? def.protectionName : null,
    protection_cost: isDebuff ? (def.protectionCost ?? c.defaultProtectionCost) : null,
    generated_at: new Date(),
  });
  DefaultLogger.info(`[weather] ${date} -> ${key} (${def.category})`);
}

export async function getWeatherForDate(date: string): Promise<DailyWeather | null> {
  if (!weatherConfig().enabled) return null;
  let row = await ChatDailyWeather.findByDate(date);
  if (!row) {
    await generateWeatherForDate(date);
    row = await ChatDailyWeather.findByDate(date);
  }
  return row ? { ...row, effects: readEffects(row.effects) } : null;
}

export async function getUserProtection(
  userId: string,
  date: string
): Promise<UserWeatherProtectionRow | undefined> {
  return await UserWeatherProtection.findByUserDate(userId, date);
}

export async function getTodayStatus(userId: string): Promise<WeatherStatus> {
  const date = todayUtc8();
  const weather = await getWeatherForDate(date);
  const [protection, godStoneBalance] = await Promise.all([
    getUserProtection(userId, date),
    StoneLedgerService.getBalance(userId),
  ]);
  const { enabled, purchaseEnabled } = weatherConfig();
  return {
    date,
    weather,
    protection: protection ?? null,
    godStoneBalance,
    purchaseEnabled: enabled && purchaseEnabled,
  };
}

export async function purchaseTodayProtection(
  userId: string,
  now = Date.now()
): Promise<PurchaseResult> {
  const c = weatherConfig();
  if (!c.enabled || !c.purchaseEnabled) return { ok: false, code: "DISABLED" };

  const date = todayUtc8();
  const weather = await getWeatherForDate(date);
  const protectionType = weather?.protection_type ?? "";
  if (!weather || protectionType === "") return { ok: false, code: "NO_PROTECTION" };

  const existing = await getUserProtection(userId, date);
  if (existing) return { ok: false, code: "ALREADY_PROTECTED", protection: existing };

  const { protection_cost: cost, protection_name: protectionName } = weather;
  if (cost === null || protectionName === null) {
    throw new Error(`Weather ${weather.weather_key} has a protection without a name or a price`);
  }

  try {
    await transaction(async trx => {
      await StoneLedgerService.deduct({
        userId,
        amount: cost,
        kind: "weather_protection",
        ref: weather.weather_key,
        trx,
      });
      await UserWeatherProtection.createProtection(
        {
          user_id: userId,
          weather_date: date,
          weather_key: weather.weather_key,
          protection_type: protectionType,
          protection_name: protectionName,
          stone_cost: cost,
          purchased_at: new Date(now),
        },
        trx
      );
    });
  } catch (e) {
    if (errorInfo(e).code === "ER_DUP_ENTRY") return { ok: false, code: "ALREADY_PROTECTED" };
    if (e instanceof StoneLedgerService.InsufficientStoneError) {
      return { ok: false, code: "INSUFFICIENT_STONE", balance: e.balance, cost };
    }
    throw e;
  }

  const protection = await getUserProtection(userId, date);
  return { ok: true, protection };
}
