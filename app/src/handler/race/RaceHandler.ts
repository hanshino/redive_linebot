import type { Request, Response } from "express";
import * as RaceBoardService from "../../service/race/RaceBoardService";
import * as RaceService from "../../service/race/RaceService";
import { bodyFields } from "../../util/requestBody";
import { callerOf } from "../../util/sessionProfile";

/** The whole number a request field starts with; NaN when it does not start with one. */
function wholeNumber(value: unknown): number {
  return parseInt(String(value), 10);
}

/** `?limit=` as a whole number up to `max`; `fallback` when it is absent, 0 or not a number. */
function limitOf(req: Request, fallback: number, max: number): number {
  const requested = wholeNumber(req.query["limit"]);
  return Math.min(Number.isNaN(requested) || requested === 0 ? fallback : requested, max);
}

/** Whether the field was sent with something in it. */
function isGiven(value: unknown): boolean {
  return Boolean(value);
}

function isId(value: unknown): value is number | string {
  return (typeof value === "number" || typeof value === "string") && isGiven(value);
}

// API: GET /api/race/current
export async function current(_req: Request, res: Response): Promise<void> {
  res.json(await RaceBoardService.getCurrent());
}

// API: GET /api/race/current/my-bets
export async function myBets(req: Request, res: Response): Promise<void> {
  res.json({ bets: await RaceBoardService.getCurrentBets(callerOf(req).userId) });
}

// API: GET /api/race/my-history
export async function myHistory(req: Request, res: Response): Promise<void> {
  const { userId } = callerOf(req);
  res.json(await RaceBoardService.getBetHistory(userId, limitOf(req, 20, 50)));
}

// API: POST /api/race/bet
export async function placeBet(req: Request, res: Response): Promise<void> {
  const { userId } = callerOf(req);
  const { raceId, runnerId, amount } = bodyFields(req.body);

  if (!isId(raceId) || !isId(runnerId) || !isGiven(amount)) {
    res.status(400).json({ error: "Missing required fields" });
    return;
  }

  const result = await RaceService.placeBet(userId, raceId, runnerId, wholeNumber(amount));
  // `unlocked` is for the chat reply; the HTTP response keeps its existing shape.
  res.json(result.success ? { success: true, isAllIn: result.isAllIn } : result);
}

// API: GET /api/race/recent-finished
export async function recentFinished(_req: Request, res: Response): Promise<void> {
  res.json(await RaceBoardService.getLastFinished());
}

// API: GET /api/race/history
export async function history(req: Request, res: Response): Promise<void> {
  res.json({ history: await RaceBoardService.getHistory(limitOf(req, 5, 20)) });
}

// API: GET /api/race/:raceId
export async function show(req: Request, res: Response): Promise<void> {
  const race = await RaceBoardService.getRace(String(req.params["raceId"]));
  if (race) res.json(race);
  else res.status(404).json({ error: "Race not found" });
}
