import * as SubscribeCard from "../../model/subscription/SubscribeCard";
import * as SubscribeUser from "../../model/subscription/SubscribeUser";
import type {
  ActiveSubscriptionRow,
  SubscriptionPeriod,
} from "../../model/subscription/SubscribeUser";
import { errorInfo } from "../../util/errorInfo";
import * as i18n from "../../util/i18n";
import { DefaultLogger } from "../../util/Logger";

/** One entry of subscribe_card.effects. The column is JSON, so `value` is whatever was stored. */
export interface SubscriptionEffect {
  type: string;
  value?: unknown;
}

/** Added to a subscription in effect by resolveActive. */
export interface SupersededState {
  /** 是否被覆蓋 */
  paused: boolean;
  /** 覆蓋它的那張卡的 end_at（paused=false 時為 null） */
  supersededByEndAt: Date | null;
}

export type ActiveSubscription = Omit<ActiveSubscriptionRow, "effects"> & {
  effects: unknown[];
} & SupersededState;

type DateInput = Date | string | number;

// Effect types that represent a feature unlock (binary perk) rather than a
// numeric bonus. Rendered without a "+N" suffix since the value is always 1.
// auto_janken_match = Plus 專屬「每日自動配對猜拳」展示用 effect，只有開關無數值。
// auto_world_boss = Plus 專屬「世界王自動攻擊」展示用 effect，只有開關無數值。
const FEATURE_EFFECT_TYPES: ReadonlySet<string> = new Set([
  "auto_daily_gacha",
  "auto_janken_fate",
  "auto_janken_match",
  "auto_world_boss",
]);

export function isEffect(entry: unknown): entry is SubscriptionEffect {
  return (
    typeof entry === "object" && entry !== null && "type" in entry && typeof entry.type === "string"
  );
}

export function parseEffects(raw: unknown): unknown[] {
  if (Array.isArray(raw)) return raw;
  if (typeof raw === "string") {
    try {
      const parsed: unknown = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch (error) {
      DefaultLogger.warn("subscription.effects.parse_error", { error: errorInfo(error).message });
      return [];
    }
  }
  return [];
}

/**
 * 卡片 effects 裡某個效果的值；沒有這個效果或值為 falsy 時回傳 null。
 * @param effects 已解析的 effects
 */
export function effectValue(
  effects: readonly unknown[] | null | undefined,
  effectType: string
): unknown {
  const effect = (effects ?? [])
    .filter(isEffect)
    .find(entry => entry.type === effectType && Boolean(entry.value));
  return effect ? effect.value : null;
}

/**
 * 某玩家「當下有效」的訂閱，每張卡一列，帶卡片的 effects（已解析）與覆蓋標記。
 * 單人權益查詢都從這裡出發：每日抽卡額度、/me 的訂閱卡、hasEffect。
 */
export async function listActive(
  userId: string,
  now: DateInput = new Date()
): Promise<ActiveSubscription[]> {
  if (!userId) return [];
  const at = new Date(now);
  const rows = await SubscribeUser.listActiveWithCard(userId, at);

  return resolveActive(
    rows.map(row => ({ ...row, effects: parseEffects(row.effects) })),
    at
  );
}

/**
 * 判斷使用者目前的訂閱是否包含某個效果（effect type）。
 * 只要有任一張當下有效的訂閱卡，其 effects 含 {type: effectType, value: truthy} 就回傳 true。
 * 被覆蓋（paused）的卡也算：覆蓋規則只管 daily_ration / gacha_times 的發放與計數，
 * 功能開關類效果不受影響。
 *
 * @param effectType 例如 "auto_daily_gacha" / "auto_janken_fate" / "daily_ration"
 */
export async function hasEffect(userId: string, effectType: string): Promise<boolean> {
  if (!userId || !effectType) return false;
  const active = await listActive(userId);
  return active.some(sub => effectValue(sub.effects, effectType) !== null);
}

/**
 * hasEffect 的批次版（給 cron）：當下有某個效果的所有玩家，判斷規則與 hasEffect 相同。
 * @returns user_id，依字典序、不重複
 */
export async function listUserIdsWithEffect(
  effectType: string,
  now: DateInput = new Date()
): Promise<string[]> {
  if (!effectType) return [];
  const cards = await SubscribeCard.listEffects();
  const keys = cards
    .filter(card => effectValue(parseEffects(card.effects), effectType) !== null)
    .map(card => card.key);
  if (keys.length === 0) return [];

  return await SubscribeUser.listActiveUserIds(keys, new Date(now));
}

/** 刪除已過期的訂閱。 @returns 刪除的列數 */
export async function removeExpired(): Promise<number> {
  return await SubscribeUser.deleteEndedBefore(new Date());
}

/**
 * Render a subscribe card effect as a single localized display row.
 * Feature-unlock effects omit the numeric "+value" suffix.
 */
export function formatEffectRow(effect: SubscriptionEffect): string {
  const type = i18n.__(`message.subscribe.effects.${effect.type}`);
  if (FEATURE_EFFECT_TYPES.has(effect.type)) {
    return i18n.__("message.subscribe.effects_row_feature", { type });
  }
  const { value } = effect;
  const isText =
    typeof value === "string" || typeof value === "number" || typeof value === "boolean";
  return i18n.__("message.subscribe.effects_row_positive", {
    type,
    value: isText ? String(value) : "",
  });
}

/**
 * 篩出某玩家「當下有效」的訂閱列，並依 SubscribeCard.SUPERSEDED_BY 標記被覆蓋者。
 * 有效邊界見 SubscribeUser.isActiveAt：start_at <= now < end_at。
 * 被覆蓋的卡（例如持有中 month_plus 時的 month）daily_ration / gacha_times 不發不計，
 * 但仍照常倒數（本函式不動 end_at），故回傳時原樣保留 end_at，只加註 paused 資訊。
 * season 目前沒有任何 SUPERSEDED_BY 條目，永遠不會被標記 paused（與 Plus 疊加，舊承諾）。
 *
 * @returns 每列原樣保留輸入欄位，並附加 SupersededState
 */
export function resolveActive<T extends SubscriptionPeriod & { subscribe_card_key: string }>(
  rows: readonly T[] | null | undefined,
  now: DateInput
): (T & SupersededState)[] {
  const active = (rows ?? []).filter(row => SubscribeUser.isActiveAt(row, now));

  return active.map(row => {
    const overriddenByKeys = supersedingKeysOf(row.subscribe_card_key);
    let supersededByEndAt: Date | null = null;
    for (const other of active) {
      if (!overriddenByKeys.includes(other.subscribe_card_key)) continue;
      const end = new Date(other.end_at);
      if (!supersededByEndAt || end > supersededByEndAt) supersededByEndAt = end;
    }
    return { ...row, paused: supersededByEndAt !== null, supersededByEndAt };
  });
}

/**
 * 期中升級折算的核心數學：某段時間長度（ms）依兩卡單價比例換算成另一張卡的時間長度。
 * 見 docs/plans/2026-09-09-sponsorship-subscription-roadmap.md §5「2026-09-23 Plus 售價與折算決策」：
 * 比例 = 被折算卡單價 ÷ 目標卡單價，精確到毫秒，不進位。
 * 純函式、fail closed：durationMs/fromPrice/toPrice 任一非正數就回傳 0（不平白送出時間），
 * 對應「月卡恰好到期／已過期不折算」的邊界。
 * @param durationMs 被折算的時間長度（ms）
 * @param fromPrice 被折算卡種的單價
 * @param toPrice 目標卡種的單價
 * @returns 換算後加到目標卡的毫秒數
 */
export function convertDurationByPrice(
  durationMs: number,
  fromPrice: number | string | null | undefined,
  toPrice: number | string | null | undefined
): number {
  const from = Number(fromPrice);
  const to = Number(toPrice);
  if (!(durationMs > 0) || !(from > 0) || !(to > 0)) return 0;
  return durationMs * (from / to);
}

/**
 * 依 SubscribeCard.SUPERSEDED_BY 反查：哪些卡種持有中會被 key 覆蓋／折算吸收。
 * 例：keysSupersededBy("month_plus") → ["month"]；keysSupersededBy("season") → []
 * （season 從未出現在 SUPERSEDED_BY 的 value 裡，不參與折算）。
 */
export function keysSupersededBy(key: string): string[] {
  return Object.entries(SubscribeCard.SUPERSEDED_BY)
    .filter(([, supersedingKeys]) => supersedingKeys.includes(key))
    .map(([supersededKey]) => supersededKey);
}

/**
 * 依 SubscribeCard.SUPERSEDED_BY 正查：哪些卡種持有中會覆蓋 key（key 因而被折算吸收）。
 * 例：supersedingKeysOf("month") → ["month_plus"]；supersedingKeysOf("season") → []。
 */
export function supersedingKeysOf(key: string): readonly string[] {
  return SubscribeCard.SUPERSEDED_BY[key] ?? [];
}
