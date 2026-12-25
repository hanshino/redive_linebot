// 物品 only. The 女神石 rows still in this table (STONE_ITEM_ID) are the frozen pre-2026-12
// history: reading or changing a 餘額 belongs to src/service/StoneLedger, never to this model.
import type { Insertable, Selectable } from "kysely";
import { STONE_ITEM_ID } from "../../util/stoneItemId";
import { queryBuilder, type Executor } from "../queryBuilder";
import type { Inventory as InventoryTable } from "../schema.generated";

// Player and item are always two separate conditions, never `eb.and({ userId, itemId })`: Kysely
// leaves an undefined value out of the object form, so a missing item id from a .js caller would
// reach every item the player owns. As separate conditions knex refuses the undefined binding.

export type InventoryRow = Selectable<InventoryTable>;
export type NewInventoryRow = Pick<
  Insertable<InventoryTable>,
  "userId" | "itemId" | "itemAmount" | "attributes" | "note"
>;

export interface OwnedItem {
  itemId: number;
  /** SUM over an INT column is a DECIMAL, which mysql2 returns as a string. */
  amount: number | string;
  name: string;
  headImage: string;
}

export interface OwnedCharacter extends Pick<InventoryRow, "itemId" | "attributes"> {
  name: string;
  headImage: string;
}

/** 用戶持有的列之中，itemId 在 `itemIds` 裡的那些 */
export async function fetchUserOwnItems(
  userId: string,
  itemIds: readonly number[],
  trx?: Executor | null
): Promise<InventoryRow[]> {
  // `IN ()` is a syntax error in MySQL.
  if (itemIds.length === 0) return [];
  return await queryBuilder(trx)
    .selectFrom("inventory")
    .selectAll()
    .where(eb => eb("itemId", "in", itemIds))
    .where("userId", "=", userId)
    .execute();
}

export async function getAllUserOwn(userId: string, trx?: Executor | null): Promise<OwnedItem[]> {
  return await queryBuilder(trx)
    .selectFrom("inventory")
    .innerJoin("gacha_pool", "gacha_pool.ID", "inventory.itemId")
    .select(eb => [
      "inventory.itemId",
      eb.fn.sum<number | string>("inventory.itemAmount").as("amount"),
      "gacha_pool.Name as name",
      "gacha_pool.HeadImage_Url as headImage",
    ])
    .where("inventory.userId", "=", userId)
    .groupBy("inventory.itemId")
    .execute();
}

export async function getAllUserOwnCharacters(
  userId: string,
  trx?: Executor | null
): Promise<OwnedCharacter[]> {
  return await queryBuilder(trx)
    .selectFrom("inventory")
    .innerJoin("gacha_pool", "gacha_pool.ID", "inventory.itemId")
    .select([
      "inventory.itemId",
      "gacha_pool.Name as name",
      "gacha_pool.HeadImage_Url as headImage",
      "inventory.attributes",
    ])
    .where("inventory.userId", "=", userId)
    .where("inventory.itemId", "!=", STONE_ITEM_ID)
    .execute();
}

/** The players with the most items, 女神石 aside, best first. */
export async function topCollectors(
  limit: number,
  trx?: Executor | null
): Promise<{ userId: string; count: number }[]> {
  return await queryBuilder(trx)
    .selectFrom("inventory")
    .select(eb => ["userId", eb.fn.count<number>("itemId").as("count")])
    .where("itemId", "!=", STONE_ITEM_ID)
    .groupBy("userId")
    .orderBy("count", "desc")
    .limit(limit)
    .execute();
}

/**
 * How many items each player has, 女神石 aside.
 * @param options.direction "desc" for the biggest collections first
 * @param options.limit 0 for every player
 */
export async function countItemsByUser(
  { direction, limit }: { direction: "asc" | "desc"; limit: number },
  trx?: Executor | null
): Promise<{ userId: string; cnt: number }[]> {
  const query = queryBuilder(trx)
    .selectFrom("inventory")
    .select(eb => ["userId", eb.fn.count<number>("itemId").as("cnt")])
    .where("itemId", "!=", STONE_ITEM_ID)
    .groupBy("userId")
    .orderBy("cnt", direction);
  return await (limit === 0 ? query : query.limit(limit)).execute();
}

/** The ids of the player's items, 女神石 aside, in id order. */
export async function listItemIds(userId: string, trx?: Executor | null): Promise<number[]> {
  const rows = await queryBuilder(trx)
    .selectFrom("inventory")
    .select("itemId")
    .where("userId", "=", userId)
    .where("itemId", "!=", STONE_ITEM_ID)
    .orderBy("itemId", "asc")
    .execute();
  return rows.map(row => row.itemId);
}

/** Locks the player's rows of one item and returns the attributes of the first. */
export async function findAttributesForUpdate(
  userId: string,
  itemId: number,
  trx: Executor
): Promise<Pick<InventoryRow, "attributes"> | undefined> {
  return await queryBuilder(trx)
    .selectFrom("inventory")
    .select("attributes")
    .where("userId", "=", userId)
    .where(eb => eb("itemId", "=", itemId))
    .limit(1)
    .forUpdate()
    .executeTakeFirst();
}

/**
 * Locks the player's rows of one item and returns how many of it they hold. Reads the latest
 * committed rows, so of two transactions the later one waits here and sees what the first wrote.
 */
export async function sumAmountForUpdate(
  userId: string,
  itemId: number,
  trx: Executor
): Promise<number | string> {
  const row = await queryBuilder(trx)
    .selectFrom("inventory")
    .select(eb => eb.fn.sum<number | string | null>("itemAmount").as("amount"))
    .where("userId", "=", userId)
    .where(eb => eb("itemId", "=", itemId))
    .limit(1)
    .forUpdate()
    .executeTakeFirst();
  return row?.amount ?? 0;
}

/** @returns how many rows were updated */
export async function editAttributesByItemId(
  userId: string,
  itemId: number,
  attributes: readonly unknown[],
  trx?: Executor | null
): Promise<number> {
  const result = await queryBuilder(trx)
    .updateTable("inventory")
    .set({ attributes: JSON.stringify(attributes) })
    .where("userId", "=", userId)
    .where(eb => eb("itemId", "=", itemId))
    .executeTakeFirstOrThrow();
  return Number(result.numUpdatedRows);
}

/**
 * SUM(itemAmount) 在該 userId+itemId 完全沒有任何 inventory 列時，MySQL 回傳一列
 * `{ amount: null }`（聚合函式對空集合的定義行為），不是「查無此列」。過去呼叫端
 * `const { amount = 0 } = await getUserOwnCountByItemId(...)` 的解構預設值只對 `undefined`
 * 生效，對 `null` 無效，導致 `parseInt(null)` = `NaN`，餘額檢查 `NaN < cost` 恆為
 * false，跳過餘額檢查（production bug：從未持有女神石的玩家可以扣成負數）。
 *
 * 這裡只把 `amount === null` 正規化成 `0`；其餘數值（含 DECIMAL 以字串型式回傳、
 * 負數）原樣保留，不經 `Number()`/`parseInt()`，避免大數精度流失或把非法值吞成 0。
 * 聚合查詢恆回一列；若真的沒有列就回 `undefined`，不替「查無此列」發明新的回傳形狀。
 */
export async function getUserOwnCountByItemId(
  userId: string,
  itemId: number,
  trx?: Executor | null
): Promise<{ amount: number | string } | undefined> {
  const row = await queryBuilder(trx)
    .selectFrom("inventory")
    .select(eb => eb.fn.sum<number | string | null>("itemAmount").as("amount"))
    .where("userId", "=", userId)
    .where(eb => eb("itemId", "=", itemId))
    .limit(1)
    .executeTakeFirst();
  return row && { amount: row.amount ?? 0 };
}

/** @returns the new row's id */
export async function create(row: NewInventoryRow, trx?: Executor | null): Promise<number> {
  const result = await queryBuilder(trx)
    .insertInto("inventory")
    .values(row)
    .executeTakeFirstOrThrow();
  return Number(result.insertId);
}

/** Writes the rows in one statement. */
export async function createMany(
  rows: readonly NewInventoryRow[],
  trx?: Executor | null
): Promise<void> {
  if (rows.length === 0) return;
  await queryBuilder(trx).insertInto("inventory").values(rows).execute();
}

/** @returns how many rows were deleted; 0 means the player did not have the item */
export async function deleteUserItem(
  userId: string,
  itemId: number,
  trx?: Executor | null
): Promise<number> {
  const result = await queryBuilder(trx)
    .deleteFrom("inventory")
    .where("userId", "=", userId)
    .where(eb => eb("itemId", "=", itemId))
    .executeTakeFirstOrThrow();
  return Number(result.numDeletedRows);
}

/** Deletes every row a batch job wrote under `note`. @returns how many rows were deleted */
export async function deleteByNote(note: string, trx?: Executor | null): Promise<number> {
  const result = await queryBuilder(trx)
    .deleteFrom("inventory")
    .where("note", "=", note)
    .executeTakeFirstOrThrow();
  return Number(result.numDeletedRows);
}

/** How many items the player has, 女神石 aside. */
export async function countItemsOf(userId: string, trx?: Executor | null): Promise<number> {
  const row = await queryBuilder(trx)
    .selectFrom("inventory")
    .select(eb => eb.fn.count<number>("itemId").as("n"))
    .where("userId", "=", userId)
    .where("itemId", "!=", STONE_ITEM_ID)
    .executeTakeFirstOrThrow();
  return row.n;
}

/** How many players have more than `count` items, 女神石 aside. */
export async function countUsersWithMoreItemsThan(
  count: number,
  trx?: Executor | null
): Promise<number> {
  const row = await queryBuilder(trx)
    .selectFrom(eb =>
      eb
        .selectFrom("inventory")
        .select("userId")
        .where("itemId", "!=", STONE_ITEM_ID)
        .groupBy("userId")
        .having(having => having(having.fn.count("itemId"), ">", count))
        .as("t")
    )
    .select(eb => eb.fn.countAll<number>().as("n"))
    .executeTakeFirstOrThrow();
  return row.n;
}
