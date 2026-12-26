// `public_market`: listings (賣單) and buy orders (收購單) open to every player.
import {
  expressionBuilder,
  sql,
  type Expression,
  type Insertable,
  type Selectable,
  type SqlBool,
} from "kysely";
import { queryBuilder, type Executor, type Id } from "../queryBuilder";
import type { DB, PublicMarket as PublicMarketTable } from "../schema.generated";

export type PublicMarketRow = Selectable<PublicMarketTable>;
export type OrderType = PublicMarketRow["order_type"];
export type ListingStatus = PublicMarketRow["status"];
export type NewListing = Pick<
  Insertable<PublicMarketTable>,
  "order_type" | "seller_id" | "buyer_id" | "item_id" | "price" | "fee" | "status"
>;

/**
 * 一筆掛單 + 角色資料；gacha_pool 已經沒有這個角色時，角色欄位是 null。
 * 數字欄位可能是文字，由呼叫端轉成數字。
 */
export interface NamedListing {
  id: Id;
  itemId: number | string;
  orderType: OrderType;
  sellerId: string | null;
  buyerId: string | null;
  price: number | string;
  fee: number | string;
  status: ListingStatus;
  createdAt: Date;
  soldAt: Date | null;
  closedAt: Date | null;
  name: string | null;
  headImage: string | null;
  star: string | null;
}

/** 掛單簿裡的一個角色 */
export interface OpenCharacter {
  itemId: number;
  name: string | null;
  headImage: string | null;
  star: string | null;
  /** COUNT is a BIGINT */
  listingCount: number | string;
  bestPrice: number;
}

function selectWithName(trx?: Executor | null) {
  return queryBuilder(trx)
    .selectFrom("public_market")
    .leftJoin("gacha_pool", "gacha_pool.ID", "public_market.item_id")
    .select([
      "public_market.id as id",
      "item_id as itemId",
      "order_type as orderType",
      "seller_id as sellerId",
      "buyer_id as buyerId",
      "price",
      "fee",
      "status",
      "public_market.created_at as createdAt",
      "sold_at as soldAt",
      "closed_at as closedAt",
      "gacha_pool.Name as name",
      "gacha_pool.HeadImage_Url as headImage",
      "gacha_pool.Star as star",
    ]);
}

/** 「這張單是不是 userId 發的」的 where 片段，兩個方向各看各的欄位。 */
function requestedBy(userId: string): Expression<SqlBool> {
  const eb = expressionBuilder<DB, "public_market">();
  return eb.or([
    eb.and([
      eb("public_market.order_type", "=", "sell"),
      eb("public_market.seller_id", "=", userId),
    ]),
    eb.and([eb("public_market.order_type", "=", "buy"), eb("public_market.buyer_id", "=", userId)]),
  ]);
}

/** 單筆掛單 + 角色名稱。 */
export async function getById(id: Id, trx?: Executor | null): Promise<NamedListing | undefined> {
  return await selectWithName(trx).where("public_market.id", "=", id).limit(1).executeTakeFirst();
}

/**
 * 整列加上 `FOR UPDATE` 行鎖 —— 購買／履約流程用，
 * 兩個人同時打進來時第二個會卡在這裡直到第一個 commit，
 * 之後讀到的 status 已是 sold，於是拿到 ALREADY_TAKEN。
 */
/** The character each of these listings is about; null once it has left the pool. */
export async function listCharacterNames(
  ids: readonly number[],
  trx?: Executor | null
): Promise<{ id: Id; name: string | null }[]> {
  if (ids.length === 0) return [];
  return await queryBuilder(trx)
    .selectFrom("public_market")
    .leftJoin("gacha_pool", "gacha_pool.ID", "public_market.item_id")
    .select(["public_market.id as id", "gacha_pool.Name as name"])
    .where("public_market.id", "in", ids)
    .execute();
}

export async function lockById(id: Id, trx: Executor): Promise<PublicMarketRow | undefined> {
  return await queryBuilder(trx)
    .selectFrom("public_market")
    .selectAll()
    .where("id", "=", id)
    .limit(1)
    .forUpdate()
    .executeTakeFirst();
}

/**
 * 掛單簿：某方向目前有開放掛單的角色，附掛單數與「最佳價」。
 * 最佳價的定義隨方向翻轉：賣單是最低售價（買方角度最划算），
 * 收購單是最高收購價（賣方角度最划算）。排序同理。
 *
 * Star 一併帶出給前端渲染 ★；它跟著 item_id 走（函數相依），
 * 但 MySQL 8 預設 ONLY_FULL_GROUP_BY 不認這層推導，所以必須列進 groupBy。
 */
export async function getOpenCharacters(orderType: OrderType = "sell"): Promise<OpenCharacter[]> {
  const isBuy = orderType === "buy";
  return await queryBuilder()
    .selectFrom("public_market")
    .leftJoin("gacha_pool", "gacha_pool.ID", "public_market.item_id")
    .select(eb => [
      "public_market.item_id as itemId",
      "gacha_pool.Name as name",
      "gacha_pool.HeadImage_Url as headImage",
      "gacha_pool.Star as star",
      eb.fn.countAll<number | string>().as("listingCount"),
      (isBuy ? eb.fn.max<number>("price") : eb.fn.min<number>("price")).as("bestPrice"),
    ])
    .where("status", "=", "open")
    .where("order_type", "=", orderType)
    .groupBy([
      "public_market.item_id",
      "gacha_pool.Name",
      "gacha_pool.HeadImage_Url",
      "gacha_pool.Star",
    ])
    .orderBy("bestPrice", isBuy ? "desc" : "asc")
    .execute();
}

/** 某角色某方向的開放掛單。賣單價低優先、收購單價高優先。 */
export async function getOpenListingsByItemId(
  itemId: number,
  orderType: OrderType = "sell"
): Promise<NamedListing[]> {
  return await selectWithName()
    .where("public_market.item_id", "=", itemId)
    .where("public_market.status", "=", "open")
    .where("public_market.order_type", "=", orderType)
    .orderBy("price", orderType === "buy" ? "desc" : "asc")
    .orderBy("public_market.id", "asc")
    .execute();
}

/**
 * 發布者的開放掛單（賣單 + 收購單）。
 *
 * 「發布者」欄位隨方向不同：賣單看 seller_id，收購單看 buyer_id
 * （收購單開著的時候 seller_id 是 NULL，成交才填上履約的人）。
 */
export async function getOpenListingsByRequester(
  userId: string,
  trx?: Executor | null
): Promise<NamedListing[]> {
  return await selectWithName(trx)
    .where("public_market.status", "=", "open")
    .where(requestedBy(userId))
    .orderBy("public_market.created_at", "desc")
    .execute();
}

/** 發布者在 `start`（含）到 `end`（不含）之間成交的掛單，新的在前。 */
export async function getSoldByRequester(
  userId: string,
  { start, end }: { start: Date; end: Date },
  trx?: Executor | null
): Promise<NamedListing[]> {
  return await selectWithName(trx)
    .where("public_market.status", "=", "sold")
    .where(requestedBy(userId))
    .where("public_market.sold_at", ">=", start)
    .where("public_market.sold_at", "<", end)
    .orderBy("public_market.sold_at", "desc")
    .execute();
}

/** 使用者參與過、已結束的掛單（賣家或買家皆算，兩個方向都包含）。 */
export async function getClosedListingsByUser(userId: string, limit = 50): Promise<NamedListing[]> {
  return await selectWithName()
    .where("public_market.status", "!=", "open")
    .where(eb =>
      eb.or([eb("public_market.seller_id", "=", userId), eb("public_market.buyer_id", "=", userId)])
    )
    .orderBy(
      sql`coalesce(${sql.ref("sold_at")}, ${sql.ref("closed_at")}, ${sql.ref("public_market.updated_at")})`,
      "desc"
    )
    .limit(limit)
    .execute();
}

/** 最近成交（兩個方向都算），給前端當定價參考。帶 itemId 就只看某角色。 */
export async function getRecentSold({
  itemId,
  limit = 20,
}: { itemId?: number | undefined; limit?: number } = {}): Promise<NamedListing[]> {
  const query = selectWithName()
    .where("public_market.status", "=", "sold")
    .orderBy("sold_at", "desc")
    .orderBy("public_market.id", "desc")
    .limit(limit);
  return await (
    itemId === undefined ? query : query.where("public_market.item_id", "=", itemId)
  ).execute();
}

/**
 * 發布者目前的開放掛單數 —— 賣單與收購單「合計」，上限是共用的。
 *
 * 刻意「不」加 FOR UPDATE。這個 where 是跨兩支索引的 OR，加鎖會變成範圍鎖甚至全表掃描，
 * 而呼叫端（發收購單）當下正握著自己 inventory 的餘額鎖 —— purchase / fulfill 的鎖序
 * 卻是「先掛單列、後 inventory」，兩邊相反就有死鎖。
 * 正確性由呼叫端保證：發單流程的第一個語句是餘額的 locking read，同一使用者的並發
 * 發單已經在那裡排隊；等它醒來才做這次計數，快照建立在前一筆 commit 之後，數得到。
 */
export async function countOpenByRequester(userId: string, trx?: Executor | null): Promise<number> {
  const row = await queryBuilder(trx)
    .selectFrom("public_market")
    .select(eb => eb.fn.countAll<number | string>().as("c"))
    .where("status", "=", "open")
    .where(requestedBy(userId))
    .limit(1)
    .executeTakeFirst();
  return Number(row?.c ?? 0);
}

/** 全站開放掛單數（兩個方向合計）。 */
export async function countOpen(): Promise<number> {
  const row = await queryBuilder()
    .selectFrom("public_market")
    .select(eb => eb.fn.countAll<number | string>().as("c"))
    .where("status", "=", "open")
    .limit(1)
    .executeTakeFirst();
  return Number(row?.c ?? 0);
}

/** 賣家是否已對同一角色掛過賣單。 */
export async function findOpenBySellerAndItem(
  sellerId: string,
  itemId: number,
  trx?: Executor | null
): Promise<PublicMarketRow | undefined> {
  return await queryBuilder(trx)
    .selectFrom("public_market")
    .selectAll()
    .where("seller_id", "=", sellerId)
    .where("item_id", "=", itemId)
    .where("status", "=", "open")
    .where("order_type", "=", "sell")
    .limit(1)
    .executeTakeFirst();
}

/**
 * 買家是否已對同一角色掛過收購單。同一角色同時只能有一張，
 * 否則同一個人可以用多張單把自己的餘額重複預扣到不成比例。
 */
export async function findOpenBuyByBuyerAndItem(
  buyerId: string,
  itemId: number,
  trx?: Executor | null
): Promise<PublicMarketRow | undefined> {
  return await queryBuilder(trx)
    .selectFrom("public_market")
    .selectAll()
    .where("buyer_id", "=", buyerId)
    .where("item_id", "=", itemId)
    .where("status", "=", "open")
    .where("order_type", "=", "buy")
    .limit(1)
    .executeTakeFirst();
}

/** @returns the new row's id */
export async function create(row: NewListing, trx?: Executor | null): Promise<number> {
  const result = await queryBuilder(trx)
    .insertInto("public_market")
    .values(row)
    .executeTakeFirstOrThrow();
  return Number(result.insertId);
}

/**
 * 條件式成交（賣單）：只有還在 open 的賣單會被更新，回傳受影響列數。
 * 即使沒有 FOR UPDATE 也不可能兩個買家都拿到 1。
 */
export async function markSold(id: Id, buyerId: string, trx: Executor): Promise<number> {
  const result = await queryBuilder(trx)
    .updateTable("public_market")
    .set({ status: "sold", buyer_id: buyerId, sold_at: new Date() })
    .where("id", "=", id)
    .where("status", "=", "open")
    .where("order_type", "=", "sell")
    .executeTakeFirstOrThrow();
  return Number(result.numUpdatedRows);
}

/**
 * 條件式履約（收購單）：把履約者（賣出角色的人）寫進 seller_id 並結案，回傳受影響列數。
 * 帶上 order_type 條件，賣單絕不可能走到這條路徑上。
 */
export async function markFulfilled(id: Id, sellerId: string, trx: Executor): Promise<number> {
  const result = await queryBuilder(trx)
    .updateTable("public_market")
    .set({ status: "sold", seller_id: sellerId, sold_at: new Date() })
    .where("id", "=", id)
    .where("status", "=", "open")
    .where("order_type", "=", "buy")
    .executeTakeFirstOrThrow();
  return Number(result.numUpdatedRows);
}

/**
 * 條件式關閉（取消 / 失效）。受影響列數為 0 代表別人先關掉了 ——
 * 收購單的退款一律綁在這個回傳值上，才不會退兩次。
 */
export async function markClosed(
  id: Id,
  status: "cancelled" | "invalid",
  trx: Executor
): Promise<number> {
  const result = await queryBuilder(trx)
    .updateTable("public_market")
    .set({ status, closed_at: new Date() })
    .where("id", "=", id)
    .where("status", "=", "open")
    .executeTakeFirstOrThrow();
  return Number(result.numUpdatedRows);
}
