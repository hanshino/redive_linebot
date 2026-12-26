// `gacha_pool`: every character that can be drawn.
import { sql, type RawBuilder, type Selectable } from "kysely";
import { redis } from "../../util/redis";
import { redisKeys } from "../../util/redisKeys";
import { bound, queryBuilder, type Executor, type Id } from "../queryBuilder";
import type { GachaPool } from "../schema.generated";

export type GachaPoolRow = Selectable<GachaPool>;

/** A character as the draw logic and the pool API see it. */
export interface PoolCharacter {
  id: number;
  name: string;
  /** "1" silver, "2" gold, "3" rainbow */
  star: string;
  /** a percentage, "2.5%" */
  rate: string;
  /** comma-separated */
  tag: string | null;
  imageUrl: string;
  /** "1" when the character is in the default pool */
  isPrincess: string;
}

export interface PrincessCharacter {
  ID: number;
  headImage: string;
  Name: string;
  star: string;
}

/**
 * What the admin API sends for a character: name, headimage_url, star, rate, is_princess, tag, in
 * any letter case. The values are bound as they came.
 */
export type CharacterFields = Readonly<Record<string, unknown>>;

const PRINCESS_COUNT_TTL_SEC = 60;

export async function find(id: Id, trx?: Executor | null): Promise<GachaPoolRow | undefined> {
  return await queryBuilder(trx)
    .selectFrom("gacha_pool")
    .selectAll()
    .where("ID", "=", bound<number>(id))
    .limit(1)
    .executeTakeFirst();
}

/** The names of these characters; one no longer in the pool is left out. */
export async function listNames(
  ids: readonly number[],
  trx?: Executor | null
): Promise<{ id: number; name: string }[]> {
  if (ids.length === 0) return [];
  return await queryBuilder(trx)
    .selectFrom("gacha_pool")
    .select(["ID as id", "Name as name"])
    .where("ID", "in", ids)
    .execute();
}

export async function getDatabasePool(trx?: Executor | null): Promise<PoolCharacter[]> {
  return await queryBuilder(trx)
    .selectFrom("gacha_pool")
    .select([
      "ID as id",
      "Name as name",
      "Star as star",
      "Rate as rate",
      "Tag as tag",
      "HeadImage_Url as imageUrl",
      "Is_Princess as isPrincess",
    ])
    .execute();
}

const WRITABLE = ["Name", "HeadImage_Url", "Star", "Rate", "Is_Princess", "Tag"] as const;
type WritableColumns = Partial<Record<(typeof WRITABLE)[number], RawBuilder<string>>>;

/** The columns `fields` names; what it leaves out stays out. */
function toColumns(fields: CharacterFields): WritableColumns {
  const values = new Map(
    Object.entries(fields).map(([name, value]) => [name.toLowerCase(), value])
  );
  const columns: WritableColumns = {};
  for (const column of WRITABLE) {
    const name = column.toLowerCase();
    if (values.has(name)) columns[column] = bound<string>(values.get(name));
  }
  return columns;
}

/** 新增角色。A column left out takes its default; MySQL refuses the row when it has none. */
export async function insertNewData(fields: CharacterFields, trx?: Executor | null): Promise<void> {
  const columns = toColumns(fields);
  const valueOf = (column: keyof WritableColumns): RawBuilder<string> =>
    columns[column] ?? sql<string>`default`;
  await queryBuilder(trx)
    .insertInto("gacha_pool")
    .values({
      Name: valueOf("Name"),
      HeadImage_Url: valueOf("HeadImage_Url"),
      Star: valueOf("Star"),
      Rate: valueOf("Rate"),
      Is_Princess: valueOf("Is_Princess"),
      Tag: valueOf("Tag"),
      Modify_TS: new Date(),
    })
    .execute();
}

/** 修改角色資料 @returns how many rows were updated */
export async function updateData(
  id: Id,
  fields: CharacterFields,
  trx?: Executor | null
): Promise<number> {
  const result = await queryBuilder(trx)
    .updateTable("gacha_pool")
    .set({ ...toColumns(fields), Modify_TS: new Date() })
    .where("ID", "=", bound<number>(id))
    .executeTakeFirstOrThrow();
  return Number(result.numUpdatedRows);
}

/** 刪除角色資料 @returns how many rows were deleted */
export async function deleteData(id: Id, trx?: Executor | null): Promise<number> {
  const result = await queryBuilder(trx)
    .deleteFrom("gacha_pool")
    .where("ID", "=", bound<number>(id))
    .executeTakeFirstOrThrow();
  return Number(result.numDeletedRows);
}

/** 獲取所有公主角色 */
export async function getPrincessCharacter(trx?: Executor | null): Promise<PrincessCharacter[]> {
  return await queryBuilder(trx)
    .selectFrom("gacha_pool")
    .select(["ID", "HeadImage_Url as headImage", "Name", "Star as star"])
    .where("Is_Princess", "=", bound<string>(1))
    .execute();
}

/** Cached for a minute. A cached count comes back as its text. */
export async function getPrincessCharacterCount(): Promise<number | string> {
  const cached = await redis.get(redisKeys.gachaPrincessCount);
  if (cached !== null) return cached;

  const { length } = await getPrincessCharacter();
  void redis.set(redisKeys.gachaPrincessCount, length, {
    expiration: { type: "EX", value: PRINCESS_COUNT_TTL_SEC },
  });
  return length;
}

/** 取得用戶收集到的角色數 */
export async function getUserCollectedCharacterCount(
  userId: string,
  trx?: Executor | null
): Promise<number> {
  const row = await queryBuilder(trx)
    .selectFrom("inventory")
    .innerJoin("gacha_pool", "inventory.itemId", "gacha_pool.ID")
    .select(eb => eb.fn.countAll<number>().as("count"))
    .where("userId", "=", userId)
    .executeTakeFirst();
  return row?.count ?? 0;
}
