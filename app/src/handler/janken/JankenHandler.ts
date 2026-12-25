import type { Request, Response } from "express";
import * as JankenStandingsService from "../../service/janken/JankenStandingsService";
import { optionalText } from "../../util/optionalText";
import { callerOf } from "../../util/sessionProfile";

// API: GET /api/janken/rankings
export async function rankings(_req: Request, res: Response): Promise<void> {
  res.json(await JankenStandingsService.getRankings());
}

// API: GET /api/janken/me
export async function me(req: Request, res: Response): Promise<void> {
  res.json(await JankenStandingsService.getMyStanding(callerOf(req).userId));
}

// API: GET /api/janken/bounties
export async function bounties(_req: Request, res: Response): Promise<void> {
  res.json(await JankenStandingsService.getBounties());
}

// API: GET /api/janken/recent-matches
export async function recentMatches(_req: Request, res: Response): Promise<void> {
  res.json(await JankenStandingsService.getRecentMatches());
}

// API: GET /api/janken/seasons
export async function seasons(_req: Request, res: Response): Promise<void> {
  res.json(await JankenStandingsService.getSeasons());
}

// API: GET /api/janken/seasons/:id/top
export async function seasonTop(req: Request, res: Response): Promise<void> {
  const id = parseInt(String(req.params["id"]), 10);
  if (Number.isNaN(id) || id === 0) {
    res.status(400).json({ message: "Invalid season id" });
    return;
  }
  res.json(await JankenStandingsService.getSeasonTop(id));
}

// API: GET /api/janken/me/today-reward
export async function todayReward(req: Request, res: Response): Promise<void> {
  const userId = optionalText(req.query["userId"]);
  if (userId === null || userId === "") {
    res.status(400).json({ message: "userId required" });
    return;
  }
  res.json(await JankenStandingsService.getTodayReward(userId));
}
