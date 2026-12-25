import type { Request, Response } from "express";
import * as ChatLevelRankingService from "../../service/chatlevel/ChatLevelRankingService";

// API: GET /api/chat-levels/rankings
export async function queryRank(_req: Request, res: Response): Promise<void> {
  res.json(await ChatLevelRankingService.getRankings());
}
