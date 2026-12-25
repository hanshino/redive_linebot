import config from "config";
import type { WeatherEffects } from "../../../util/weatherEffectText";

/** One weather of `chat_level.dailyWeather.pool`. */
export interface WeatherDefinition {
  category: string;
  name: string;
  flavorText: string;
  effects: WeatherEffects;
  weight: unknown;
  protectionType: string | null;
  protectionName: string | null;
  protectionCost: number | null;
}

export interface WeatherConfig {
  enabled: boolean;
  purchaseEnabled: boolean;
  /** Relative chance of each category. */
  weights: Record<string, number>;
  defaultProtectionCost: number;
  pool: Record<string, WeatherDefinition>;
}

const PATH = "chat_level.dailyWeather";

function objectOf(value: unknown, name: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null) {
    throw new TypeError(`config ${PATH}${name} must be an object`);
  }
  return { ...value };
}

function textOf(value: unknown, name: string): string {
  if (typeof value !== "string") throw new TypeError(`config ${PATH}${name} must be text`);
  return value;
}

function numberOf(value: unknown, name: string): number {
  if (typeof value !== "number") throw new TypeError(`config ${PATH}${name} must be a number`);
  return value;
}

function definitionOf(value: unknown, name: string): WeatherDefinition {
  const def = objectOf(value, name);
  const { protectionType, protectionName, protectionCost } = def;
  return {
    category: textOf(def["category"], `${name}.category`),
    name: textOf(def["name"], `${name}.name`),
    flavorText: textOf(def["flavorText"], `${name}.flavorText`),
    effects: objectOf(def["effects"], `${name}.effects`),
    weight: def["weight"],
    protectionType: typeof protectionType === "string" ? protectionType : null,
    protectionName: typeof protectionName === "string" ? protectionName : null,
    protectionCost: typeof protectionCost === "number" ? protectionCost : null,
  };
}

function mapOf<T>(
  value: unknown,
  name: string,
  read: (item: unknown, name: string) => T
): Record<string, T> {
  return Object.fromEntries(
    Object.entries(objectOf(value, name)).map(([key, item]) => [key, read(item, `${name}.${key}`)])
  );
}

export function weatherConfig(): WeatherConfig {
  const section = objectOf(config.get<unknown>(PATH), "");
  return {
    enabled: Boolean(section["enabled"]),
    purchaseEnabled: Boolean(section["purchaseEnabled"]),
    weights: mapOf(section["weights"], ".weights", numberOf),
    defaultProtectionCost: numberOf(section["defaultProtectionCost"], ".defaultProtectionCost"),
    pool: mapOf(section["pool"], ".pool", definitionOf),
  };
}
