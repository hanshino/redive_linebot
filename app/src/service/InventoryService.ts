import * as Inventory from "../model/application/Inventory";
import type { OwnedItem } from "../model/application/Inventory";

/** 玩家持有的所有物品 */
export async function listOwnedItems(userId: string): Promise<OwnedItem[]> {
  return await Inventory.getAllUserOwn(userId);
}
