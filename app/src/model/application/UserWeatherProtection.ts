import type { Selectable } from "kysely";
import { dateValue, queryBuilder, type Executor } from "../queryBuilder";
import type { UserWeatherProtections } from "../schema.generated";

export type UserWeatherProtectionRow = Selectable<UserWeatherProtections>;

export interface NewUserWeatherProtection {
  user_id: string;
  /** YYYY-MM-DD */
  weather_date: string;
  weather_key: string;
  protection_type: string;
  protection_name: string;
  stone_cost: number;
  purchased_at: Date;
}

/** @param date YYYY-MM-DD */
export async function findByUserDate(
  userId: string,
  date: string,
  trx?: Executor | null
): Promise<UserWeatherProtectionRow | undefined> {
  return await queryBuilder(trx)
    .selectFrom("user_weather_protections")
    .selectAll()
    .where("user_id", "=", userId)
    .where("weather_date", "=", dateValue(date))
    .limit(1)
    .executeTakeFirst();
}

/** Rejects with ER_DUP_ENTRY when the player already has a protection for that day. */
export async function createProtection(
  protection: NewUserWeatherProtection,
  trx?: Executor | null
): Promise<void> {
  await queryBuilder(trx)
    .insertInto("user_weather_protections")
    .values({
      user_id: protection.user_id,
      weather_date: dateValue(protection.weather_date),
      weather_key: protection.weather_key,
      protection_type: protection.protection_type,
      protection_name: protection.protection_name,
      stone_cost: protection.stone_cost,
      purchased_at: protection.purchased_at,
    })
    .execute();
}
