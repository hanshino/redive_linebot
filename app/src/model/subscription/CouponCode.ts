import type { Insertable, Selectable } from "kysely";
import { bound, queryBuilder, type Executor, type Id, type Transaction } from "../queryBuilder";
import type { CouponCode as CouponCodeTable } from "../schema.generated";

export type CouponRow = Selectable<CouponCodeTable>;
export type NewCouponRow = Pick<
  Insertable<CouponCodeTable>,
  "code" | "start_at" | "end_at" | "reward"
>;

/** Every coupon, newest first. */
export async function all(trx?: Executor | null): Promise<CouponRow[]> {
  return await queryBuilder(trx)
    .selectFrom("coupon_code")
    .selectAll()
    .orderBy("created_at", "desc")
    .execute();
}

export async function find(id: Id, trx?: Executor | null): Promise<CouponRow | undefined> {
  return await queryBuilder(trx)
    .selectFrom("coupon_code")
    .selectAll()
    .where("id", "=", bound<number>(id))
    .limit(1)
    .executeTakeFirst();
}

export async function findByCode(
  code: string,
  trx?: Executor | null
): Promise<CouponRow | undefined> {
  return await queryBuilder(trx)
    .selectFrom("coupon_code")
    .selectAll()
    .where("code", "=", code)
    .limit(1)
    .executeTakeFirst();
}

/** Locks the coupon's row until `trx` ends. */
export async function lock(id: number, trx: Transaction): Promise<void> {
  await queryBuilder(trx)
    .selectFrom("coupon_code")
    .select("id")
    .where("id", "=", id)
    .limit(1)
    .forUpdate()
    .execute();
}

/** @returns the new coupon's id */
export async function create(row: NewCouponRow, trx?: Executor | null): Promise<number> {
  const result = await queryBuilder(trx)
    .insertInto("coupon_code")
    .values(row)
    .executeTakeFirstOrThrow();
  return Number(result.insertId);
}

/** @returns how many rows were updated */
export async function update(id: Id, row: NewCouponRow, trx?: Executor | null): Promise<number> {
  const result = await queryBuilder(trx)
    .updateTable("coupon_code")
    .set(row)
    .where("id", "=", bound<number>(id))
    .executeTakeFirstOrThrow();
  return Number(result.numUpdatedRows);
}

/** @returns how many rows were deleted */
async function deleteCoupon(id: Id, trx?: Executor | null): Promise<number> {
  const result = await queryBuilder(trx)
    .deleteFrom("coupon_code")
    .where("id", "=", bound<number>(id))
    .executeTakeFirstOrThrow();
  return Number(result.numDeletedRows);
}
export { deleteCoupon as delete };
