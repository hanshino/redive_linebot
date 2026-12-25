import { sql } from "kysely";
import { bound, queryBuilder, type Executor, type Id, type Transaction } from "../queryBuilder";

export interface Redemption {
  user_id: string;
  created_at: Date;
}

export async function countGroupedByCoupon(
  trx?: Executor | null
): Promise<{ coupon_code_id: number; count: number | string }[]> {
  return await queryBuilder(trx)
    .selectFrom("coupon_used_history")
    .select(eb => ["coupon_code_id", eb.fn.countAll<number | string>().as("count")])
    .groupBy("coupon_code_id")
    .execute();
}

export async function countByCoupon(couponCodeId: Id, trx?: Executor | null): Promise<number> {
  const row = await queryBuilder(trx)
    .selectFrom("coupon_used_history")
    .select(eb => eb.fn.countAll<number | string>().as("count"))
    .where("coupon_code_id", "=", bound<number>(couponCodeId))
    .executeTakeFirst();
  return Number(row?.count ?? 0);
}

/** The latest redemptions of one coupon, newest first. */
export async function recentByCoupon(
  couponCodeId: Id,
  limit = 100,
  trx?: Executor | null
): Promise<Redemption[]> {
  return await queryBuilder(trx)
    .selectFrom("coupon_used_history")
    .select(["user_id", "created_at"])
    .where("coupon_code_id", "=", bound<number>(couponCodeId))
    .orderBy("created_at", "desc")
    .limit(limit)
    .execute();
}

/** Redemptions of one coupon per day (YYYY-MM-DD), oldest first. */
export async function dailyByCoupon(
  couponCodeId: Id,
  trx?: Executor | null
): Promise<{ date: string; count: number | string }[]> {
  return await queryBuilder(trx)
    .selectFrom("coupon_used_history")
    .select(eb => [
      sql<string>`DATE_FORMAT(created_at, '%Y-%m-%d')`.as("date"),
      eb.fn.countAll<number | string>().as("count"),
    ])
    .where("coupon_code_id", "=", bound<number>(couponCodeId))
    .groupBy("date")
    .orderBy("date", "asc")
    .execute();
}

export async function hasUsed(
  couponCodeId: number,
  userId: string,
  trx?: Executor | null
): Promise<boolean> {
  const row = await queryBuilder(trx)
    .selectFrom("coupon_used_history")
    .select("id")
    .where("coupon_code_id", "=", couponCodeId)
    .where("user_id", "=", userId)
    .limit(1)
    .executeTakeFirst();
  return row !== undefined;
}

export async function record(
  couponCodeId: number,
  userId: string,
  trx: Transaction
): Promise<void> {
  await queryBuilder(trx)
    .insertInto("coupon_used_history")
    .values({ user_id: userId, coupon_code_id: couponCodeId })
    .execute();
}
