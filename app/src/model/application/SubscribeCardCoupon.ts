import type { Insertable, Selectable } from "kysely";
import { queryBuilder, type Executor } from "../queryBuilder";
import type { SubscribeCardCoupon as SubscribeCardCouponTable } from "../schema.generated";

export type SubscribeCardCouponRow = Selectable<SubscribeCardCouponTable>;
export type NewSubscribeCardCoupon = Insertable<SubscribeCardCouponTable>;

export const status = {
  unused: 0,
  used: 1,
} as const;

export async function insert(
  coupons: readonly NewSubscribeCardCoupon[],
  trx?: Executor | null
): Promise<void> {
  if (coupons.length === 0) return;
  await queryBuilder(trx).insertInto("subscribe_card_coupon").values(coupons).execute();
}

/**
 * 兌換交易內用：鎖住序號那一行再檢查狀態，避免兩個玩家同時判定「未使用」。
 * 見 docs/plans/2026-09-09-sponsorship-admin-v1-plan.md §7。
 */
export async function lockBySerialNumber(
  serialNumber: string,
  trx: Executor
): Promise<SubscribeCardCouponRow | undefined> {
  return await queryBuilder(trx)
    .selectFrom("subscribe_card_coupon")
    .selectAll()
    .where("serial_number", "=", serialNumber)
    .limit(1)
    .forUpdate()
    .executeTakeFirst();
}

export async function markUsed(
  id: number,
  { usedAt, usedBy }: { usedAt: Date; usedBy: string },
  trx: Executor
): Promise<void> {
  await queryBuilder(trx)
    .updateTable("subscribe_card_coupon")
    .set({ status: status.used, used_at: usedAt, used_by: usedBy })
    .where("id", "=", id)
    .execute();
}
