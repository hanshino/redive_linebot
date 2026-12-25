// `market_detail`: private trades, each offered by one player to another.
import { sql, type Insertable, type Selectable } from "kysely";
import { bound, queryBuilder, type Executor, type Id } from "../queryBuilder";
import type { MarketDetail as MarketDetailTable } from "../schema.generated";

export type MarketDetailRow = Selectable<MarketDetailTable>;
export type NewMarketDetail = Pick<
  Insertable<MarketDetailTable>,
  "seller_id" | "item_id" | "price" | "quantity" | "sell_target" | "sell_target_list"
>;

export const status = {
  closed: -1,
  open: 0,
  sold: 1,
} as const;

/** A trade with the character it is about, whose fields are null when the pool no longer has it. */
export interface MarketListing extends Omit<MarketDetailRow, "sell_target" | "updated_at"> {
  name: string | null;
  image: string | null;
  star: string | null;
}

export interface SellerPage {
  limit: number;
  offset: number;
  /** a column name as the caller gave it; MySQL refuses one the table does not have */
  orderBy: string | null;
  direction: "asc" | "desc";
}

export async function getById(id: Id, trx?: Executor | null): Promise<MarketListing | undefined> {
  return await queryBuilder(trx)
    .selectFrom("market_detail")
    .leftJoin("gacha_pool", "gacha_pool.ID", "market_detail.item_id")
    .select([
      "market_detail.id",
      "item_id",
      "seller_id",
      "price",
      "quantity",
      "sell_target_list",
      "status",
      "created_at",
      "sold_at",
      "closed_at",
      "gacha_pool.Name as name",
      "gacha_pool.HeadImage_Url as image",
      "gacha_pool.Star as star",
    ])
    .where("market_detail.id", "=", bound<number>(id))
    .limit(1)
    .executeTakeFirst();
}

export async function find(id: Id, trx?: Executor | null): Promise<MarketDetailRow | undefined> {
  return await queryBuilder(trx)
    .selectFrom("market_detail")
    .selectAll()
    .where("id", "=", bound<number>(id))
    .limit(1)
    .executeTakeFirst();
}

export async function listBySeller(
  sellerId: string,
  { limit, offset, orderBy, direction }: SellerPage,
  trx?: Executor | null
): Promise<MarketDetailRow[]> {
  const query = queryBuilder(trx)
    .selectFrom("market_detail")
    .selectAll()
    .where("seller_id", "=", sellerId)
    .limit(limit)
    .offset(offset);
  return await (orderBy === null ? query : query.orderBy(sql.ref(orderBy), direction)).execute();
}

/** @returns the new row's id */
export async function create(row: NewMarketDetail, trx?: Executor | null): Promise<number> {
  const result = await queryBuilder(trx)
    .insertInto("market_detail")
    .values(row)
    .executeTakeFirstOrThrow();
  return Number(result.insertId);
}

/**
 * Marks an open trade sold. The status is part of the condition, so of two requests for the same
 * trade only one updates it; the other waits on the row, then matches nothing.
 * @returns 1 when this call sold the trade, 0 when it was no longer open
 */
export async function setSold(id: Id, trx?: Executor | null): Promise<number> {
  const result = await queryBuilder(trx)
    .updateTable("market_detail")
    .set({ status: status.sold, sold_at: new Date() })
    .where("id", "=", bound<number>(id))
    .where("status", "=", status.open)
    .executeTakeFirstOrThrow();
  return Number(result.numUpdatedRows);
}

/**
 * Closes an open trade, on the same condition as {@link setSold}.
 * @returns 1 when this call closed the trade, 0 when it was no longer open
 */
export async function setClosed(id: Id, trx?: Executor | null): Promise<number> {
  const result = await queryBuilder(trx)
    .updateTable("market_detail")
    .set({ status: status.closed, closed_at: new Date() })
    .where("id", "=", bound<number>(id))
    .where("status", "=", status.open)
    .executeTakeFirstOrThrow();
  return Number(result.numUpdatedRows);
}
