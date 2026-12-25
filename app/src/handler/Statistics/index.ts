import type { Request, Response } from "express";
import * as StatisticsService from "../../service/StatisticsService";
import { DefaultLogger } from "../../util/Logger";
import { callerOf } from "../../util/sessionProfile";

// API: GET /api/statistics
export async function showStatistics(_req: Request, res: Response): Promise<void> {
  try {
    res.json(await StatisticsService.getBotStatistics());
  } catch (e) {
    DefaultLogger.error("[statistics] failed", e);
    res.json({ Message: "unknown" });
  }
}

// API: GET /api/users/me/statistics
export async function showUserStatistics(req: Request, res: Response): Promise<void> {
  const { userId } = callerOf(req);
  if (userId === "") {
    res.status(400).json({ message: "Bad Request." });
    return;
  }
  res.json(await StatisticsService.getUserStatistics(userId));
}
