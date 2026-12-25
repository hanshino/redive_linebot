// `sponsorship`: every registered payment, new or back-filled ("history").
import { sql, type Insertable, type Selectable } from "kysely";
import { queryBuilder, type Executor, type Transaction } from "../queryBuilder";
import type { Sponsorship as SponsorshipTable } from "../schema.generated";

export type SponsorshipRow = Selectable<SponsorshipTable>;
export type SponsorshipType = SponsorshipRow["type"];

export interface SponsorshipFilter {
  type?: SponsorshipType | undefined;
  /** true: only rows with a player; false: only rows without one */
  bound?: boolean | undefined;
}

export interface SponsorshipPage extends SponsorshipFilter {
  page?: number;
  perPage?: number;
}

/** Whole-ledger aggregates; the sums are decimal strings. */
export interface LedgerTotals {
  total: string;
  c: number;
  unbound: string;
  month: string;
}

export interface UserTotal {
  userId: number;
  totalAmount: string;
  firstReceivedAt: Date;
}

/** @returns the new sponsorship id */
export async function create(
  row: Insertable<SponsorshipTable>,
  trx?: Executor | null
): Promise<number> {
  const result = await queryBuilder(trx)
    .insertInto("sponsorship")
    .values(row)
    .executeTakeFirstOrThrow();
  return Number(result.insertId);
}

export async function find(id: number, trx?: Executor | null): Promise<SponsorshipRow | undefined> {
  return await queryBuilder(trx)
    .selectFrom("sponsorship")
    .selectAll()
    .where("id", "=", id)
    .limit(1)
    .executeTakeFirst();
}

/** 冪等鍵查找。重送同一 request_id 時由 service 比對 fingerprint。 */
export async function findByRequestId(
  requestId: string,
  trx?: Executor | null
): Promise<SponsorshipRow | undefined> {
  return await queryBuilder(trx)
    .selectFrom("sponsorship")
    .selectAll()
    .where("request_id", "=", requestId)
    .limit(1)
    .executeTakeFirst();
}

/** 該玩家累積登記贊助金額（decimal SUM，交給 DB 算，不在 JS 端加總 float）；沒有紀錄時 total 是 null。 */
export async function sumAmountByUser(
  userId: number,
  trx?: Executor | null
): Promise<{ total: string | null } | undefined> {
  return await queryBuilder(trx)
    .selectFrom("sponsorship")
    .select(eb => eb.fn.sum<string | null>("amount").as("total"))
    .where("user_id", "=", userId)
    .executeTakeFirst();
}

/** 已綁定給該玩家的贊助清單，新到舊。 */
export async function listByUser(userId: number, trx?: Executor | null): Promise<SponsorshipRow[]> {
  return await queryBuilder(trx)
    .selectFrom("sponsorship")
    .selectAll()
    .where("user_id", "=", userId)
    .orderBy("received_at", "desc")
    .execute();
}

function filtered({ type, bound }: SponsorshipFilter, trx?: Executor | null) {
  return queryBuilder(trx)
    .selectFrom("sponsorship")
    .$if(type !== undefined, query => query.where("type", "=", type ?? "new"))
    .$if(bound === true, query => query.where("user_id", "is not", null))
    .$if(bound === false, query => query.where("user_id", "is", null));
}

/** LIMIT / OFFSET take whole numbers only, and the page comes from a query string. */
function wholeRows(value: number): number {
  return Number.isFinite(value) ? Math.min(Math.trunc(value), Number.MAX_SAFE_INTEGER) : 0;
}

/** 列表查詢：依 type / 是否已綁定篩選，分頁。 */
export async function search(
  { page = 1, perPage = 20, ...filter }: SponsorshipPage = {},
  trx?: Executor | null
): Promise<SponsorshipRow[]> {
  return await filtered(filter, trx)
    .selectAll()
    .orderBy("received_at", "desc")
    .orderBy("id", "desc")
    .limit(wholeRows(perPage))
    .offset(wholeRows((page - 1) * perPage))
    .execute();
}

/** 與 search 用同一組條件計數，供分頁 total 使用。 */
export async function countSearch(
  filter: SponsorshipFilter = {},
  trx?: Executor | null
): Promise<number> {
  const row = await filtered(filter, trx)
    .select(eb => eb.fn.countAll<number>().as("c"))
    .executeTakeFirst();
  return row?.c ?? 0;
}

/**
 * 帳本總覽：累計金額、筆數、未綁定筆數、某時間點之後的金額（本月）。一次查詢、金額交給 DB 加總。
 * @param since 本月起點
 */
export async function overview(
  since: Date,
  trx?: Executor | null
): Promise<LedgerTotals | undefined> {
  return await queryBuilder(trx)
    .selectFrom("sponsorship")
    .select([
      sql<string>`COALESCE(SUM(amount), 0)`.as("total"),
      sql<number>`COUNT(*)`.as("c"),
      sql<string>`COALESCE(SUM(CASE WHEN user_id IS NULL THEN 1 ELSE 0 END), 0)`.as("unbound"),
      sql<string>`COALESCE(SUM(CASE WHEN received_at >= ${since} THEN amount ELSE 0 END), 0)`.as(
        "month"
      ),
    ])
    .executeTakeFirst();
}

/** 每位已綁定付款人的累計金額與最早入帳時間，未排序。 */
export async function totalsByUser(trx?: Executor | null): Promise<UserTotal[]> {
  return await queryBuilder(trx)
    .selectFrom("sponsorship")
    .select(eb => [
      eb.ref("user_id").$notNull().as("userId"),
      eb.fn.sum<string>("amount").as("totalAmount"),
      eb.fn.min("received_at").as("firstReceivedAt"),
    ])
    .where("user_id", "is not", null)
    .groupBy("user_id")
    .execute();
}

/** 補綁交易內用：鎖住該筆贊助再檢查/更新 user_id，避免併發補綁互相覆蓋。 */
export async function lockById(id: number, trx: Transaction): Promise<SponsorshipRow | undefined> {
  return await queryBuilder(trx)
    .selectFrom("sponsorship")
    .selectAll()
    .where("id", "=", id)
    .limit(1)
    .forUpdate()
    .executeTakeFirst();
}

/** 補綁交易內用：寫入玩家。呼叫端須先以 lockById 確認尚未綁定。 */
export async function bindUser(
  id: number,
  { userId, boundAt }: { userId: number; boundAt: Date },
  trx: Transaction
): Promise<void> {
  await queryBuilder(trx)
    .updateTable("sponsorship")
    .set({ user_id: userId, bound_at: boundAt })
    .where("id", "=", id)
    .execute();
}
