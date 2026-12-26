import type { Request, Response } from "express";
import * as GachaPoolService from "../../service/gacha/GachaPoolService";
import * as InventoryService from "../../service/inventory/InventoryService";
import * as StoneLedgerService from "../../service/stone/StoneLedgerService";
import { callerOf } from "../../util/sessionProfile";

/** 取得所有物品 */
export async function all(req: Request, res: Response): Promise<void> {
  res.json(await InventoryService.listOwnedItems(callerOf(req).userId));
}

/** 取得角色池 */
export async function getPool(_req: Request, res: Response): Promise<void> {
  const pool = await GachaPoolService.listPrincessCharacters();
  res.json(
    pool.map(item => ({
      itemId: item.ID,
      headImage: item.headImage,
      name: item.Name,
      star: Number(item.star),
    }))
  );
}

export async function totalGodStone(req: Request, res: Response): Promise<void> {
  res.json({ total: await StoneLedgerService.getBalance(callerOf(req).userId) });
}
