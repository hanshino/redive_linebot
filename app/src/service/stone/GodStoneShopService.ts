import * as Inventory from "../../model/inventory/Inventory";
import * as GachaPool from "../../model/gacha/GachaPool";
import * as GodStoneShop from "../../model/stone/GodStoneShop";
import type { ShopItem, ShopItemFields } from "../../model/stone/GodStoneShop";
import { transaction, type Id } from "../../model/queryBuilder";
import * as AchievementEngine from "../achievement/AchievementEngine";
import * as StoneLedger from "./StoneLedger";

/** 角色一人一隻，價格也是「一份」的價格。 */
const EXCHANGE_QUANTITY = 1;

export type ExchangeErrorCode = "itemNotFound" | "exchanged" | "notEnoughGodStone";
export type ExchangeResult =
  { ok: true; itemCount: number; remainGodStone: number } | { ok: false; code: ExchangeErrorCode };

export async function listItems(): Promise<ShopItem[]> {
  return await GodStoneShop.all();
}

/**
 * 使用女神石兌換一隻角色。
 * @param itemId 角色編號（呼叫端已驗證為正整數且不是女神石本身）
 */
export async function exchange(userId: string, itemId: number): Promise<ExchangeResult> {
  // 快速失敗：已擁有就不用再往下查商品／開交易。
  // 這只是省一趟來回，真正說了算的是交易內那次 locking read（見下方）。
  const targetList = await Inventory.fetchUserOwnItems(userId, [itemId]);
  if (targetList.length !== 0) return { ok: false, code: "exchanged" };

  const itemInfo = await GodStoneShop.findByItemId(itemId);
  if (!itemInfo) return { ok: false, code: "itemNotFound" };

  // 商品價格來自 DB，理論上可信，但壞資料（NULL／非數字／負數）會讓扣款變成加錢。
  const price = parseInt(String(itemInfo.price), 10);
  if (!Number.isInteger(price) || price < 0) return { ok: false, code: "itemNotFound" };

  const character = await GachaPool.find(itemId);
  if (!character) return { ok: false, code: "itemNotFound" };

  // 扣款只 append 一列負數的分錄，其他來源的入帳（公開市場退款、成交撥款、轉帳）碰都不碰。
  //
  // 鎖序：先鎖餘額再鎖 itemId（持有），與 PublicMarketService 一致，兩邊交錯執行不會反向取鎖。
  const outcome = await transaction<ExchangeResult>(async trx => {
    const godStone = await StoneLedger.lockBalance(userId, trx);

    // 權威的重複持有檢查。交易外那次是快取式的 fast-path，讀的是自己交易開始前的
    // 快照，兩個並發請求會雙雙看到「還沒有」而各寫入一次，同一角色拿到兩隻。
    // FOR UPDATE 讀最新已提交版本並上鎖，後到的那筆在這裡排隊，醒來就看得到。
    const owned = await Inventory.sumAmountForUpdate(userId, itemId, trx);
    if (Number(owned) > 0) return { ok: false, code: "exchanged" };

    if (godStone < price) return { ok: false, code: "notEnoughGodStone" };

    await Inventory.create(
      {
        userId,
        itemId,
        itemAmount: EXCHANGE_QUANTITY,
        attributes: JSON.stringify([{ key: "star", value: character.Star }]),
        note: `god_stone_shop:exchange:${String(itemId)}`,
      },
      trx
    );

    // A free item (price 0) is exchanged without a 分錄.
    if (price > 0) {
      await StoneLedger.deduct({
        userId,
        amount: price,
        kind: "god_stone_shop_exchange",
        ref: itemId,
        trx,
      });
    }

    return { ok: true, itemCount: EXCHANGE_QUANTITY, remainGodStone: godStone - price };
  });

  if (outcome.ok) {
    await AchievementEngine.evaluate(userId, "shop_exchange", {
      spend: price * EXCHANGE_QUANTITY,
    }).catch(() => undefined);
  }
  return outcome;
}

/** 用戶持有的商店角色、商店的角色編號與女神石餘額 */
export async function getHistory(userId: string): Promise<{
  holdingList: Inventory.InventoryRow[];
  shopList: number[];
  godStone: number;
}> {
  const shopList = (await GodStoneShop.all()).map(item => item.itemId);
  const [holdingList, godStone] = await Promise.all([
    Inventory.fetchUserOwnItems(userId, shopList),
    StoneLedger.getBalance(userId),
  ]);
  return { holdingList, shopList, godStone };
}

export async function addItem(fields: ShopItemFields): Promise<void> {
  await GodStoneShop.create(fields);
}

/** @returns false when there is no such item */
export async function removeItem(id: Id): Promise<boolean> {
  return (await GodStoneShop.delete(id)) > 0;
}

/** @returns false when there is no such item */
export async function updateItem(id: Id, fields: ShopItemFields): Promise<boolean> {
  return (await GodStoneShop.update(id, fields)) > 0;
}
