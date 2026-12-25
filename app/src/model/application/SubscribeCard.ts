import type { Selectable } from "kysely";
import { queryBuilder, type Executor } from "../queryBuilder";
import type { SubscribeCard as SubscribeCardTable } from "../schema.generated";

export type SubscribeCardRow = Selectable<SubscribeCardTable>;

export const key = {
  month: "month",
  month_plus: "month_plus",
  season: "season",
} as const;

export type CardKey = (typeof key)[keyof typeof key];

// 覆蓋規則：某卡種若被其他卡種持有中覆蓋，其 daily_ration / gacha_times 不發不計
// （倒數不受影響）。見 docs/mockups/me-plus-subscription.html 與 SubscriptionService.resolveActive。
// key: 被覆蓋者 → value: 覆蓋它的卡種清單（目前每個 key 最多一張，用陣列是為了未來擴充不必改型別）。
export const SUPERSEDED_BY: Readonly<Record<string, readonly string[]>> = Object.freeze({
  month: Object.freeze([key.month_plus]),
});

export async function all(trx?: Executor | null): Promise<SubscribeCardRow[]> {
  return await queryBuilder(trx).selectFrom("subscribe_card").selectAll().execute();
}

export async function findByKey(
  cardKey: string,
  trx?: Executor | null
): Promise<SubscribeCardRow | undefined> {
  return await queryBuilder(trx)
    .selectFrom("subscribe_card")
    .selectAll()
    .where("key", "=", cardKey)
    .limit(1)
    .executeTakeFirst();
}

export async function listEffects(
  trx?: Executor | null
): Promise<Pick<SubscribeCardRow, "key" | "effects">[]> {
  return await queryBuilder(trx).selectFrom("subscribe_card").select(["key", "effects"]).execute();
}
