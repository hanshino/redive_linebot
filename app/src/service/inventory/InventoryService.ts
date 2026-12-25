import * as Inventory from "../../model/inventory/Inventory";
import type { OwnedItem } from "../../model/inventory/Inventory";

/** 玩家持有的所有物品 */
export async function listOwnedItems(userId: string): Promise<OwnedItem[]> {
  return await Inventory.getAllUserOwn(userId);
}
