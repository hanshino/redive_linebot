import type { Request, Response } from "express";
import * as TradeService from "../../service/market/TradeService";
import type { BuyRefusal } from "../../service/market/TradeService";
import * as i18n from "../../util/i18n";
import { callerOf } from "../../util/sessionProfile";

const REFUSALS: Readonly<Record<BuyRefusal, { status: number; message: string }>> = {
  notFound: { status: 404, message: "api.error.notFound" },
  forbidden: { status: 403, message: "api.error.forbidden" },
  notOpen: { status: 409, message: "api.error.forbidden" },
  notEnoughMoney: { status: 409, message: "api.error.transaction.notEnoughMoney" },
  alreadyBought: { status: 409, message: "api.error.transaction.alreadyBought" },
};

function refuse(res: Response, code: BuyRefusal): void {
  const { status, message } = REFUSALS[code];
  res.status(status).json({ message: i18n.__(message) });
}

function tradeId(req: Request): string {
  return String(req.params["id"]);
}

/** 顯示商品詳細資訊 */
export async function show(req: Request, res: Response): Promise<void> {
  const result = await TradeService.viewTrade(callerOf(req).userId, tradeId(req));
  if (result.ok) res.json(result.trade);
  else refuse(res, result.code);
}

/** 進行交易 */
export async function transaction(req: Request, res: Response): Promise<void> {
  const result = await TradeService.buy(callerOf(req).userId, tradeId(req));
  if (result.ok) res.json({ message: i18n.__("api.success") });
  else refuse(res, result.code);
}

/** 取消交易 */
export async function cancel(req: Request, res: Response): Promise<void> {
  const result = await TradeService.cancel(callerOf(req).userId, tradeId(req));
  if (result.ok) res.json({ message: i18n.__("api.success") });
  else refuse(res, result.code);
}
