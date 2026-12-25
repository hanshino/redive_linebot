// `god_stone_shop`: the characters sold for 女神石.
import { sql, type RawBuilder, type Selectable } from "kysely";
import { bound, queryBuilder, type Executor, type Id } from "../queryBuilder";
import type { GodStoneShop as GodStoneShopTable } from "../schema.generated";

export type ShopRow = Selectable<GodStoneShopTable>;

/** An item on sale, with the character it is. */
export interface ShopItem {
  id: number;
  itemId: number;
  itemImage: string | null;
  price: number;
  stock: number;
  limit: number;
  isEnable: number;
  name: string;
  headImage: string;
  /** "1" silver, "2" gold, "3" rainbow */
  star: string;
}

const WRITABLE = ["item_id", "price", "stock", "limit", "is_enable", "item_image"] as const;
type WritableColumn = (typeof WRITABLE)[number];

/** What the admin API sends for an item. The values are bound as they came. */
export type ShopItemFields = Readonly<Partial<Record<WritableColumn, unknown>>>;

/** The columns `fields` names; what it leaves out stays out. */
function toColumns(fields: ShopItemFields): Partial<Record<WritableColumn, RawBuilder<never>>> {
  const columns: Partial<Record<WritableColumn, RawBuilder<never>>> = {};
  for (const column of WRITABLE) {
    if (fields[column] !== undefined) columns[column] = bound(fields[column]);
  }
  return columns;
}

export async function findByItemId(
  itemId: number,
  trx?: Executor | null
): Promise<ShopRow | undefined> {
  return await queryBuilder(trx)
    .selectFrom("god_stone_shop")
    .selectAll()
    .where("item_id", "=", itemId)
    .limit(1)
    .executeTakeFirst();
}

export async function all(trx?: Executor | null): Promise<ShopItem[]> {
  return await queryBuilder(trx)
    .selectFrom("god_stone_shop")
    .innerJoin("gacha_pool", "gacha_pool.ID", "god_stone_shop.item_id")
    .select([
      "god_stone_shop.id",
      "item_id as itemId",
      "item_image as itemImage",
      "price",
      "stock",
      "limit",
      "is_enable as isEnable",
      "Name as name",
      "HeadImage_Url as headImage",
      "Star as star",
    ])
    .execute();
}

/** A column left out takes its default; MySQL refuses the row when it has none. */
export async function create(fields: ShopItemFields, trx?: Executor | null): Promise<void> {
  const columns = toColumns(fields);
  await queryBuilder(trx)
    .insertInto("god_stone_shop")
    .values({
      ...columns,
      item_id: columns.item_id ?? sql<never>`default`,
      price: columns.price ?? sql<never>`default`,
    })
    .execute();
}

/** @returns how many rows were updated */
export async function update(
  id: Id,
  fields: ShopItemFields,
  trx?: Executor | null
): Promise<number> {
  const columns = toColumns(fields);
  if (Object.keys(columns).length === 0) return 0;
  const result = await queryBuilder(trx)
    .updateTable("god_stone_shop")
    .set(columns)
    .where("id", "=", bound<number>(id))
    .executeTakeFirstOrThrow();
  return Number(result.numUpdatedRows);
}

/** @returns how many rows were deleted */
async function deleteItem(id: Id, trx?: Executor | null): Promise<number> {
  const result = await queryBuilder(trx)
    .deleteFrom("god_stone_shop")
    .where("id", "=", bound<number>(id))
    .executeTakeFirstOrThrow();
  return Number(result.numDeletedRows);
}
export { deleteItem as delete };
