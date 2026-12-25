import * as GachaBanner from "../model/princess/GachaBanner";
import { transaction } from "../model/queryBuilder";

/** 設定 banner 的關聯角色，取代原有的整份名單 */
export async function setBannerCharacters(
  bannerId: number,
  characterIds: readonly number[]
): Promise<void> {
  await transaction(trx => GachaBanner.replaceCharacters(bannerId, characterIds, trx));
}
