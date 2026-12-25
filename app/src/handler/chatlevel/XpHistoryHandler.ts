import type { Request, Response } from "express";
import moment from "moment";
import * as XpHistoryService from "../../service/chatlevel/XpHistoryService";
import { todayUtc8 } from "../../util/date";
import { optionalText } from "../../util/optionalText";
import { callerOf } from "../../util/sessionProfile";

const MAX_EVENTS = 1000;

/** The day a query parameter names, `fallback` when it is absent. One sent twice names no day. */
function queryDay(value: unknown, fallback: string): string {
  if (value === undefined || value === "") return fallback;
  return typeof value === "string" ? value.slice(0, 10) : "";
}

function isRangeWithin(from: string, to: string, maxDays: number): boolean {
  const start = moment(from);
  const end = moment(to);
  return start.isValid() && end.isValid() && end.diff(start, "days") <= maxDays;
}

function isGiven(value: unknown): boolean {
  return value !== undefined && value !== "";
}

// API: GET /api/me/xp-summary
export async function summary(req: Request, res: Response): Promise<void> {
  const { userId } = callerOf(req);
  res.json(await XpHistoryService.buildSummary(userId));
}

// API: GET /api/me/xp-events
export async function events(req: Request, res: Response): Promise<void> {
  const { userId } = callerOf(req);
  const today = todayUtc8();
  const from = queryDay(req.query["from"], today);
  const to = queryDay(req.query["to"], today);

  if (!isRangeWithin(from, to, 7)) {
    res.status(400).json({ error: "range must be ≤ 7 days" });
    return;
  }

  const { limit, beforeId, beforeTs } = req.query;
  const result = await XpHistoryService.buildEvents(userId, {
    from,
    to,
    limit: Math.min(Number(limit) || MAX_EVENTS, MAX_EVENTS),
    beforeId: isGiven(beforeId) ? Number(beforeId) : null,
    beforeTs: isGiven(beforeTs) ? optionalText(beforeTs) : null,
  });
  res.json(result);
}

// API: GET /api/me/xp-daily
export async function daily(req: Request, res: Response): Promise<void> {
  const { userId } = callerOf(req);
  const today = todayUtc8();
  const from = queryDay(req.query["from"], moment(today).subtract(29, "days").format("YYYY-MM-DD"));
  const to = queryDay(req.query["to"], today);

  if (!isRangeWithin(from, to, 365)) {
    res.status(400).json({ error: "range must be ≤ 365 days" });
    return;
  }

  res.json(await XpHistoryService.buildDaily(userId, { from, to }));
}
