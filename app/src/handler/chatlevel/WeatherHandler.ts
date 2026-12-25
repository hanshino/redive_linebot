import type { Request, Response } from "express";
import * as WeatherService from "../../service/chatlevel/ChatWeatherService";
import type { PurchaseErrorCode } from "../../service/chatlevel/ChatWeatherService";
import { callerOf } from "../../util/sessionProfile";

const PURCHASE_MESSAGES: Record<PurchaseErrorCode, string> = {
  DISABLED: "今日無法購買防護",
  NO_PROTECTION: "今日天氣沒有可購買的防護",
  ALREADY_PROTECTED: "你今天已經購買防護了",
  INSUFFICIENT_STONE: "女神石不足",
};

// API: GET /api/me/chat-weather/today
export async function apiGetToday(req: Request, res: Response): Promise<void> {
  const { userId } = callerOf(req);
  const status = await WeatherService.getTodayStatus(userId);
  res.json({
    date: status.date,
    weather: status.weather,
    protection: status.protection,
    god_stone_balance: status.godStoneBalance,
    purchase_enabled: status.purchaseEnabled,
  });
}

// API: POST /api/me/chat-weather/protection/purchase
export async function apiPurchase(req: Request, res: Response): Promise<void> {
  const { userId } = callerOf(req);
  const result = await WeatherService.purchaseTodayProtection(userId);
  if (result.ok) {
    res.json({ ok: true, protection: result.protection });
    return;
  }
  res.status(400).json({ code: result.code, message: PURCHASE_MESSAGES[result.code] });
}
