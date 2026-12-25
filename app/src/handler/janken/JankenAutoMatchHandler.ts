import type { Request, Response } from "express";
import * as JankenAutoMatchResultService from "../../service/janken/JankenAutoMatchResultService";

const HISTORY_DEFAULT_LIMIT = 30;
const HISTORY_MAX_LIMIT = 60;

/** The player behind the session, or null once the request has been answered with a 401. */
function callerOrRefuse(req: Request, res: Response): string | null {
  const userId = req.profile?.userId ?? "";
  if (userId !== "") return userId;
  res.status(401).json({ error: "unauthenticated" });
  return null;
}

function historyLimit(raw: unknown): number {
  const requested = typeof raw === "string" && raw.trim() !== "" ? Number(raw) : NaN;
  if (!Number.isFinite(requested)) return HISTORY_DEFAULT_LIMIT;
  return Math.max(1, Math.min(HISTORY_MAX_LIMIT, Math.trunc(requested)));
}

// API: GET /api/janken/auto-match/today
export async function today(req: Request, res: Response): Promise<void> {
  const userId = callerOrRefuse(req, res);
  if (userId === null) return;
  res.json(await JankenAutoMatchResultService.getTodayResult(userId));
}

// API: GET /api/janken/auto-match/history
export async function history(req: Request, res: Response): Promise<void> {
  const userId = callerOrRefuse(req, res);
  if (userId === null) return;
  const limit = historyLimit(req.query["limit"]);
  res.json({ items: await JankenAutoMatchResultService.getRecentResults(userId, limit) });
}
