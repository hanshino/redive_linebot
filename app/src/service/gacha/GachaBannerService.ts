import * as GachaBanner from "../../model/gacha/GachaBanner";
import type { GachaBannerFields, GachaBannerWithCharacters } from "../../model/gacha/GachaBanner";
import { transaction } from "../../model/queryBuilder";

/** 設定 banner 的關聯角色，取代原有的整份名單 */
export async function setBannerCharacters(
  bannerId: number,
  characterIds: readonly number[]
): Promise<void> {
  await transaction(trx => GachaBanner.replaceCharacters(bannerId, characterIds, trx));
}

/** 全部 banner，開始時間新的在前 */
export async function listBanners(): Promise<GachaBannerWithCharacters[]> {
  return await GachaBanner.allWithCharacterIds({
    order: [{ column: "start_at", direction: "desc" }],
  });
}

/** 當前有效的 banner */
export async function listActiveBanners(): Promise<GachaBannerWithCharacters[]> {
  return await GachaBanner.getActiveBannersWithCharacters();
}

export async function findBanner(id: number): Promise<GachaBannerWithCharacters | null> {
  return await GachaBanner.findWithCharacters(id);
}

/** @returns the new banner's id */
export async function createBanner(
  fields: GachaBannerFields,
  characterIds: readonly number[]
): Promise<number> {
  const id = await GachaBanner.create(fields);
  if (characterIds.length > 0) await setBannerCharacters(id, characterIds);
  return id;
}

/** @param characterIds undefined 表示不動關聯角色 */
export async function updateBanner(
  id: number,
  fields: GachaBannerFields,
  characterIds: readonly number[] | undefined
): Promise<void> {
  await GachaBanner.update(id, fields);
  if (characterIds !== undefined) await setBannerCharacters(id, characterIds);
}

/** 刪除 banner（cascade 會自動刪除關聯角色） */
export async function deleteBanner(id: number): Promise<void> {
  await GachaBanner.delete(id);
}
