import type { Insertable } from "kysely";
import { queryBuilder, type Executor } from "../queryBuilder";
import type { TradeHistory as TradeHistoryTable } from "../schema.generated";

export type NewTradeHistory = Pick<
  Insertable<TradeHistoryTable>,
  "seller_id" | "buyer_id" | "item_id" | "price" | "quantity"
>;

/** @returns the new row's id */
export async function create(row: NewTradeHistory, trx?: Executor | null): Promise<number> {
  const result = await queryBuilder(trx)
    .insertInto("trade_history")
    .values(row)
    .executeTakeFirstOrThrow();
  return Number(result.insertId);
}
