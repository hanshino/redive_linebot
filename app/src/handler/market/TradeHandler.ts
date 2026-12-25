import type { Request, Response } from "express";
import { validatePagination, validateTradeRequest } from "../../schema";
import * as TradeService from "../../service/market/TradeService";
import type { CreateRefusal } from "../../service/market/TradeService";
import * as i18n from "../../util/i18n";
import { callerOf } from "../../util/sessionProfile";

const REFUSALS: Readonly<Record<CreateRefusal, string>> = {
  notEnoughItem: "api.error.transaction.not_enough_item",
  selfTrade: "api.error.transaction.self_trade",
};

/** 建立一筆交易 */
export async function create(req: Request, res: Response): Promise<void> {
  const { userId } = callerOf(req);
  const body: unknown = req.body;
  if (!validateTradeRequest(body)) {
    res.status(400).json({
      message: i18n.__("api.error.bad_request"),
      error: validateTradeRequest.errors,
    });
    return;
  }

  const result = await TradeService.createTrade(userId, body);
  if (!result.ok) {
    res.status(400).json({ message: i18n.__(REFUSALS[result.code]) });
    return;
  }
  res.json({ ...body, userId, marketId: result.marketId });
}

/** 搜尋自己所有交易 */
export async function all(req: Request, res: Response): Promise<void> {
  const { userId } = callerOf(req);
  const query: unknown = req.query;
  if (!validatePagination(query)) {
    res.status(400).json({ message: "參數錯誤", error: validatePagination.errors });
    return;
  }

  const { page = "1", per_page = "10", order_by = "created_at", order = "desc" } = query;
  res.json(
    await TradeService.listTrades(userId, {
      page: Number(page),
      perPage: Number(per_page),
      orderBy: order_by,
      direction: order,
    })
  );
}
