import { silenceTiers, type WeatherEffects } from "../../../util/weatherEffectText";

// The wording lives in src/util so the weather card, a template, can use it too.
export { describeEffects } from "../../../util/weatherEffectText";
export type { WeatherEffects };

export const EFFECT_IDENTITY = 1;

export interface AppliedWeather {
  category: string;
  effects: WeatherEffects;
}

export interface WeatherChoice {
  category: string;
  /** Relative chance within its category; 1 when left out. */
  weight?: unknown;
}

/**
 * The effects actually applied to an event, plus whether protection was active.
 * V1: only debuff weathers are protectable, and protection neutralises the whole
 * weather (all-or-nothing) — see design §6.1.
 */
export function resolveEffectiveEffects(
  weather: AppliedWeather | null,
  protection: { purchased_at: Date } | null | undefined,
  eventTs: number
): { effects: WeatherEffects; protected: boolean } {
  if (!weather) return { effects: {}, protected: false };
  const isProtected =
    weather.category === "debuff" &&
    protection !== null &&
    protection !== undefined &&
    eventTs >= protection.purchased_at.getTime();
  return {
    effects: isProtected ? {} : weather.effects,
    protected: isProtected,
  };
}

/** Whether exp earned under these effects turns into 女神石 instead of level progress. */
export function divertsToStones(effects: WeatherEffects | null): boolean {
  return Boolean(effects?.exp_to_stone_rate);
}

export function mult(effects: WeatherEffects | null | undefined, field: string): number {
  const v = effects?.[field];
  return typeof v === "number" && v > 0 ? v : EFFECT_IDENTITY;
}

export function silenceMult(
  effects: WeatherEffects | null | undefined,
  timeSinceLastMsg: number | null | undefined
): number {
  // null = 沉默超過 touch key 的 TTL（見 EventDequeue handleChatExp）→ 視為最高階。
  const gap = timeSinceLastMsg ?? Infinity;
  // ponytail: 依賴 config 中 tiers 由大到小排序，不在每則訊息重複排序。
  for (const t of silenceTiers(effects?.silence_burst)) {
    if (gap >= t.gapMs) return t.mult > 0 ? t.mult : EFFECT_IDENTITY;
  }
  return EFFECT_IDENTITY;
}

/**
 * Weighted category pick, then weighted pick within the category, avoiding
 * avoidKey when the category has an alternative. rand() ∈ [0,1), called twice.
 * Per-weather `weight` defaults to 1; equal weights reduce to a uniform pick.
 */
export function pickWeather(
  pool: Readonly<Record<string, WeatherChoice>>,
  weights: Readonly<Record<string, number>>,
  avoidKey: string | null | undefined,
  rand: () => number = Math.random
): string {
  const byCategory = new Map<string, { key: string; weight: number }[]>();
  for (const [key, { category, weight }] of Object.entries(pool)) {
    const members = byCategory.get(category) ?? [];
    members.push({ key, weight: typeof weight === "number" && weight > 0 ? weight : 1 });
    byCategory.set(category, members);
  }
  const categories = [...byCategory]
    .map(([name, members]) => ({ members, weight: weights[name] ?? 0 }))
    .filter(c => c.weight > 0);

  const { members } = pickWeighted(categories, rand);
  const others = members.filter(m => m.key !== avoidKey);
  return pickWeighted(others.length > 0 ? others : members, rand).key;
}

/** The item whose stretch of the summed weights rand() lands in. */
function pickWeighted<T extends { weight: number }>(items: readonly T[], rand: () => number): T {
  let r = rand() * items.reduce((sum, item) => sum + item.weight, 0);
  for (const item of items) {
    if (r < item.weight) return item;
    r -= item.weight;
  }
  const last = items.at(-1);
  if (!last) throw new Error("No weather to pick from");
  return last;
}
