import type { Request, Response } from "express";
import * as JankenAutoMatchResultService from "../../service/janken/JankenAutoMatchResultService";
import { callerOf } from "../../util/sessionProfile";

const HISTORY_DEFAULT_LIMIT = 30;
const HISTORY_MAX_LIMIT = 60;

function historyLimit(raw: unknown): number {
  const requested = typeof raw === "string" && raw.trim() !== "" ? Number(raw) : NaN;
  if (!Number.isFinite(requested)) return HISTORY_DEFAULT_LIMIT;
  return Math.max(1, Math.min(HISTORY_MAX_LIMIT, Math.trunc(requested)));
}

// API: GET /api/janken/auto-match/today
export async function today(req: Request, res: Response): Promise<void> {
  const { userId } = callerOf(req);
  res.json(await JankenAutoMatchResultService.getTodayResult(userId));
}

// API: GET /api/janken/auto-match/history
export async function history(req: Request, res: Response): Promise<void> {
  const { userId } = callerOf(req);
  const limit = historyLimit(req.query["limit"]);
  res.json({ items: await JankenAutoMatchResultService.getRecentResults(userId, limit) });
}
