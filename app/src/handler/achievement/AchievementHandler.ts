import type { Request, Response } from "express";
import * as AchievementEngine from "../../service/achievement/AchievementEngine";
import * as AchievementService from "../../service/achievement/AchievementService";

export async function getAll(_req: Request, res: Response): Promise<void> {
  res.json(await AchievementService.listPublic());
}

export async function getUserAchievements(
  req: Request<{ userId: string }>,
  res: Response
): Promise<void> {
  res.json(await AchievementEngine.getUserSummary(req.params.userId));
}

export async function getStats(_req: Request, res: Response): Promise<void> {
  res.json(await AchievementEngine.getStats());
}

export async function getRanking(_req: Request, res: Response): Promise<void> {
  res.json(await AchievementService.getRanking());
}
