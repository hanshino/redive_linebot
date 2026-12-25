import type { Request, Response } from "express";
import * as GodStoneShopService from "../../service/stone/GodStoneShopService";
import * as i18n from "../../util/i18n";
import { bodyFields } from "../../util/requestBody";
import { callerOf } from "../../util/sessionProfile";
import { STONE_ITEM_ID } from "../../util/stoneItemId";

// i18n 的 `updateFiles: false` 讓查無的 key 直接回傳 key 字串本身，
// 而 locales/zh_tw.json 沒有這條訊息，所以先寫死。
// 真正的前端送不出這種請求（寫死 itemCount: 1），會看到它的只有直接打 API 的人。
const INVALID_ITEM_COUNT_MESSAGE = "兌換數量不正確，一次只能兌換一個";

/**
 * 兌換數量的信任邊界。
 *
 * 商店的商品是角色，角色一人一隻 —— 前端寫死送 1，價格也是「一份」的價格。
 * 但這是使用者可控的輸入：送 itemCount: 5 進來，舊碼會照 price × 1 扣款卻寫入
 * itemAmount: 5，等於用一份的錢拿五份；送負數則反而把持有量寫成負的。
 * 所以這裡不做「夾在合法範圍」而是嚴格只收整數 1，其餘一律擋掉 ——
 * 商業上本來就沒有第二種合法值，放寬只會多開一條要驗的路。
 *
 * 字串 "1" 也接受：JSON body 經過某些客戶端會變成字串，那不是攻擊。
 * 但 1.0 以外的浮點、"1abc"、true、[1] 全部拒絕。
 */
function isValidItemCount(value: unknown): boolean {
  if (typeof value === "number") return value === 1;
  if (typeof value === "string") return /^\s*1\s*$/.test(value);
  return false;
}

/**
 * itemId 必須是正整數，且不能是女神石本身（999）——
 * 拿女神石當商品會走進「用女神石買女神石」的自我扣款路徑。
 *
 * 只收 number 或數字字串：`Number(true)` 是 1、`Number([101])` 是 101，
 * 直接 Number() 會讓 `true` / `[101]` 這種輸入變成合法的商品編號。
 *
 * @returns 商品編號；不合法時為 null
 */
function parseItemId(value: unknown): number | null {
  if (typeof value !== "number" && typeof value !== "string") return null;
  if (typeof value === "string" && !/^\s*\d+\s*$/.test(value)) return null;

  const id = Number(value);
  return Number.isInteger(id) && id > 0 && id !== STONE_ITEM_ID ? id : null;
}

function refuse(res: Response, code: GodStoneShopService.ExchangeErrorCode): void {
  res.status(400).json({ error: i18n.__(`api.error.gacha.shop.${code}`) });
}

/** 商店的商品列表 */
export async function listItems(_req: Request, res: Response): Promise<void> {
  res.json(await GodStoneShopService.listItems());
}

/** 使用女神石兌換物品 */
export async function exchangeItem(req: Request, res: Response): Promise<void> {
  const { userId } = callerOf(req);
  const body = bodyFields(req.body);

  const itemId = parseItemId(body["itemId"]);
  if (itemId === null) {
    refuse(res, "itemNotFound");
    return;
  }
  if (!isValidItemCount(body["itemCount"])) {
    res.status(400).json({ error: INVALID_ITEM_COUNT_MESSAGE });
    return;
  }

  const result = await GodStoneShopService.exchange(userId, itemId);
  if (!result.ok) {
    refuse(res, result.code);
    return;
  }
  const { itemCount, remainGodStone } = result;
  res.json({ userId, itemId, itemCount, remainGodStone });
}

/** 查看用戶兌換記錄 */
export async function history(req: Request, res: Response): Promise<void> {
  const { userId } = callerOf(req);
  const { holdingList, shopList, godStone } = await GodStoneShopService.getHistory(userId);
  res.json({ userId, holdingList, shopList, godStone });
}

/** 新增女神石商品 */
export async function addGodStoneShopItem(req: Request, res: Response): Promise<void> {
  const { id, price, item_image } = bodyFields(req.body);
  await GodStoneShopService.addItem({ item_id: id, item_image, price });
  res.json({ item_id: id, price, item_image });
}

/** Answers {} when `change` reached an item, and 400 when it did not or failed. */
async function answerChange(res: Response, change: () => Promise<boolean>): Promise<void> {
  let changed: boolean;
  try {
    changed = await change();
  } catch (error) {
    res.status(400).json({ error });
    return;
  }
  if (changed) res.json({});
  else refuse(res, "itemNotFound");
}

/** 刪除女神石商品 */
export async function destroyGodStoneShopItem(req: Request, res: Response): Promise<void> {
  const id = String(req.params["id"]);
  await answerChange(res, () => GodStoneShopService.removeItem(id));
}

/** 更新女神石商品 */
export async function updateGodStoneShopItem(req: Request, res: Response): Promise<void> {
  const { id, price, item_image } = bodyFields(req.body);
  if (typeof id !== "string" && typeof id !== "number") {
    refuse(res, "itemNotFound");
    return;
  }
  await answerChange(res, () => GodStoneShopService.updateItem(id, { price, item_image }));
}
