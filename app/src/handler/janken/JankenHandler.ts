import type { Request, Response } from "express";
import * as JankenStandingsService from "../../service/janken/JankenStandingsService";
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
  res.json(await JankenStandingsService.getSeasonTop(Number(req.params["id"])));
}
