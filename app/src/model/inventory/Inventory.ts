// 物品 only, one row per player and item. 女神石 is not a 物品: src/service/stone/StoneLedgerService.
import type { Insertable, Selectable } from "kysely";
import { queryBuilder, type Executor } from "../queryBuilder";
import type { Inventory as InventoryTable } from "../schema.generated";

// Player and item are always two separate conditions, never `eb.and({ userId, itemId })`: Kysely
// leaves an undefined value out of the object form, so a missing item id from a .js caller would
// reach every item the player owns. As separate conditions knex refuses the undefined binding.

export type InventoryRow = Selectable<InventoryTable>;
export type NewInventoryRow = Pick<
  Insertable<InventoryTable>,
  "userId" | "itemId" | "star" | "note"
>;

export interface OwnedItem extends Pick<InventoryRow, "itemId" | "star"> {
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

/** Everything the player has, in item order. */
export async function listOwned(userId: string, trx?: Executor | null): Promise<OwnedItem[]> {
  return await queryBuilder(trx)
    .selectFrom("inventory")
    .innerJoin("gacha_pool", "gacha_pool.ID", "inventory.itemId")
    .select([
      "inventory.itemId",
      "inventory.star",
      "gacha_pool.Name as name",
      "gacha_pool.HeadImage_Url as headImage",
    ])
    .where("inventory.userId", "=", userId)
    .orderBy("inventory.itemId")
    .execute();
}

/** The players with the most items, best first. */
export async function topCollectors(
  limit: number,
  trx?: Executor | null
): Promise<{ userId: string; count: number }[]> {
  return await queryBuilder(trx)
    .selectFrom("inventory")
    .select(eb => ["userId", eb.fn.count<number>("itemId").as("count")])
    .groupBy("userId")
    .orderBy("count", "desc")
    .limit(limit)
    .execute();
}

/**
 * How many items each player has.
 * @param options.direction "desc" for the biggest collections first
 */
export async function countItemsByUser(
  { direction, limit }: { direction: "asc" | "desc"; limit: number },
  trx?: Executor | null
): Promise<{ userId: string; cnt: number }[]> {
  return await queryBuilder(trx)
    .selectFrom("inventory")
    .select(eb => ["userId", eb.fn.count<number>("itemId").as("cnt")])
    .groupBy("userId")
    .orderBy("cnt", direction)
    .limit(limit)
    .execute();
}

/** The ids of the player's items, in id order. */
export async function listItemIds(userId: string, trx?: Executor | null): Promise<number[]> {
  const rows = await queryBuilder(trx)
    .selectFrom("inventory")
    .select("itemId")
    .where("userId", "=", userId)
    .orderBy("itemId", "asc")
    .execute();
  return rows.map(row => row.itemId);
}

/** @returns the star of the player's item, or undefined when they do not have it */
export async function findStar(
  userId: string,
  itemId: number,
  trx?: Executor | null
): Promise<number | undefined> {
  const row = await starQuery(userId, itemId, trx).executeTakeFirst();
  return row?.star;
}

/**
 * The same under a lock. Reads the latest committed row, so of two transactions the later one
 * waits here and sees what the first wrote.
 */
export async function findStarForUpdate(
  userId: string,
  itemId: number,
  trx: Executor
): Promise<number | undefined> {
  const row = await starQuery(userId, itemId, trx).forUpdate().executeTakeFirst();
  return row?.star;
}

function starQuery(userId: string, itemId: number, trx?: Executor | null) {
  return queryBuilder(trx)
    .selectFrom("inventory")
    .select("star")
    .where("userId", "=", userId)
    .where(eb => eb("itemId", "=", itemId))
    .limit(1);
}

/** @returns how many rows were updated */
export async function setStar(
  userId: string,
  itemId: number,
  star: number,
  trx?: Executor | null
): Promise<number> {
  const result = await queryBuilder(trx)
    .updateTable("inventory")
    .set({ star })
    .where("userId", "=", userId)
    .where(eb => eb("itemId", "=", itemId))
    .executeTakeFirstOrThrow();
  return Number(result.numUpdatedRows);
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

/** How many items the player has. */
export async function countItemsOf(userId: string, trx?: Executor | null): Promise<number> {
  const row = await queryBuilder(trx)
    .selectFrom("inventory")
    .select(eb => eb.fn.count<number>("itemId").as("n"))
    .where("userId", "=", userId)
    .executeTakeFirstOrThrow();
  return row.n;
}

/** How many players have more than `count` items. */
export async function countUsersWithMoreItemsThan(
  count: number,
  trx?: Executor | null
): Promise<number> {
  const row = await queryBuilder(trx)
    .selectFrom(eb =>
      eb
        .selectFrom("inventory")
        .select("userId")
        .groupBy("userId")
        .having(having => having(having.fn.count("itemId"), ">", count))
        .as("t")
    )
    .select(eb => eb.fn.countAll<number>().as("n"))
    .executeTakeFirstOrThrow();
  return row.n;
}
