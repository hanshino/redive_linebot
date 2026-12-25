import type { Selectable } from "kysely";
import { dateValue, queryBuilder, type Executor } from "../queryBuilder";
import type { ChatDailyWeather as ChatDailyWeatherTable } from "../schema.generated";

export type ChatDailyWeatherRow = Selectable<ChatDailyWeatherTable>;

export interface NewChatDailyWeather {
  /** YYYY-MM-DD */
  date: string;
  weather_key: string;
  category: string;
  name: string;
  flavor_text: string;
  /** Stored as JSON. */
  effects: object;
  protection_type?: string | null;
  protection_name?: string | null;
  protection_cost?: number | null;
  generated_at: Date;
}

/** @param date YYYY-MM-DD */
export async function findByDate(
  date: string,
  trx?: Executor | null
): Promise<ChatDailyWeatherRow | undefined> {
  return await queryBuilder(trx)
    .selectFrom("chat_daily_weather")
    .selectAll()
    .where("date", "=", dateValue(date))
    .limit(1)
    .executeTakeFirst();
}

/**
 * Atomic lazy-generation guard. `date` is the PK, so INSERT IGNORE lets the bot
 * and worker processes race a first-access generation without creating two rows
 * — callers re-SELECT via findByDate and use whichever row won.
 */
export async function insertIfAbsent(
  weather: NewChatDailyWeather,
  trx?: Executor | null
): Promise<void> {
  await queryBuilder(trx)
    .insertInto("chat_daily_weather")
    .ignore()
    .values({
      date: dateValue(weather.date),
      weather_key: weather.weather_key,
      category: weather.category,
      name: weather.name,
      flavor_text: weather.flavor_text,
      effects: JSON.stringify(weather.effects),
      protection_type: weather.protection_type ?? null,
      protection_name: weather.protection_name ?? null,
      protection_cost: weather.protection_cost ?? null,
      generated_at: weather.generated_at,
    })
    .execute();
}
