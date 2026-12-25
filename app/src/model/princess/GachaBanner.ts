import type { Insertable, Selectable } from "kysely";
import { pick } from "lodash";
import { queryBuilder, type Executor, type Transaction } from "../queryBuilder";
import type { GachaBanner as GachaBannerTable } from "../schema.generated";

export type GachaBannerRow = Selectable<GachaBannerTable>;
export type GachaBannerType = GachaBannerRow["type"];
export type GachaBannerWithCharacters = GachaBannerRow & { characterIds: number[] };

const WRITABLE = ["name", "type", "rate_boost", "cost", "start_at", "end_at", "is_active"] as const;
export type NewGachaBanner = Pick<Insertable<GachaBannerTable>, (typeof WRITABLE)[number]>;

export interface GachaBannerListOptions {
  order?: readonly { column: keyof GachaBannerRow; direction?: "asc" | "desc" }[];
}

async function attachCharacterIds(
  banners: readonly GachaBannerRow[],
  trx?: Executor | null
): Promise<GachaBannerWithCharacters[]> {
  if (banners.length === 0) return [];

  const rows = await queryBuilder(trx)
    .selectFrom("gacha_banner_characters")
    .select(["banner_id", "character_id"])
    .where(
      "banner_id",
      "in",
      banners.map(banner => banner.id)
    )
    .execute();

  const idsByBanner = new Map<number, number[]>();
  for (const row of rows) {
    const ids = idsByBanner.get(row.banner_id);
    if (ids) ids.push(row.character_id);
    else idsByBanner.set(row.banner_id, [row.character_id]);
  }
  return banners.map(banner => ({ ...banner, characterIds: idsByBanner.get(banner.id) ?? [] }));
}

/** 查詢當前有效的 banner（時間內且啟用中），並一次載入所有關聯角色（避免 N+1） */
export async function getActiveBannersWithCharacters(
  options: { type?: GachaBannerType } = {},
  trx?: Executor | null
): Promise<GachaBannerWithCharacters[]> {
  const now = new Date();
  let query = queryBuilder(trx)
    .selectFrom("gacha_banner")
    .selectAll()
    .where("is_active", "=", 1)
    .where("start_at", "<=", now)
    .where("end_at", ">=", now);
  if (options.type !== undefined) query = query.where("type", "=", options.type);

  return await attachCharacterIds(await query.orderBy("start_at", "desc").execute(), trx);
}

/** 列出全部 banner 並一次附上各自的 characterIds（後台列表用，避免 N+1） */
export async function allWithCharacterIds(
  options: GachaBannerListOptions = {},
  trx?: Executor | null
): Promise<GachaBannerWithCharacters[]> {
  let query = queryBuilder(trx).selectFrom("gacha_banner").selectAll();
  for (const { column, direction } of options.order ?? []) {
    query = query.orderBy(column, direction ?? "asc");
  }
  return await attachCharacterIds(await query.execute(), trx);
}

/** 取得 banner 詳情（含關聯角色） */
export async function findWithCharacters(
  id: number,
  trx?: Executor | null
): Promise<GachaBannerWithCharacters | null> {
  const banner = await queryBuilder(trx)
    .selectFrom("gacha_banner")
    .selectAll()
    .where("id", "=", id)
    .limit(1)
    .executeTakeFirst();
  if (!banner) return null;

  const rows = await queryBuilder(trx)
    .selectFrom("gacha_banner_characters")
    .select("character_id")
    .where("banner_id", "=", id)
    .execute();
  return { ...banner, characterIds: rows.map(row => row.character_id) };
}

/** @returns the new banner's id */
export async function create(banner: NewGachaBanner, trx?: Executor | null): Promise<number> {
  const result = await queryBuilder(trx)
    .insertInto("gacha_banner")
    .values(pick(banner, WRITABLE))
    .executeTakeFirstOrThrow();
  return Number(result.insertId);
}

/** @returns how many rows were updated */
export async function update(
  id: number,
  changes: Partial<NewGachaBanner>,
  trx?: Executor | null
): Promise<number> {
  const result = await queryBuilder(trx)
    .updateTable("gacha_banner")
    .set(pick(changes, WRITABLE))
    .where("id", "=", id)
    .executeTakeFirstOrThrow();
  return Number(result.numUpdatedRows);
}

/** 刪除 banner（關聯角色由外鍵 cascade 刪除） @returns how many rows were deleted */
async function deleteBanner(id: number, trx?: Executor | null): Promise<number> {
  const result = await queryBuilder(trx)
    .deleteFrom("gacha_banner")
    .where("id", "=", id)
    .executeTakeFirstOrThrow();
  return Number(result.numDeletedRows);
}
export { deleteBanner as delete };

/** 設定 banner 的關聯角色：先刪後插，兩句必須在同一個交易裡 */
export async function replaceCharacters(
  bannerId: number,
  characterIds: readonly number[],
  trx: Transaction
): Promise<void> {
  await queryBuilder(trx)
    .deleteFrom("gacha_banner_characters")
    .where("banner_id", "=", bannerId)
    .execute();
  if (characterIds.length === 0) return;
  await queryBuilder(trx)
    .insertInto("gacha_banner_characters")
    .values(characterIds.map(characterId => ({ banner_id: bannerId, character_id: characterId })))
    .execute();
}
