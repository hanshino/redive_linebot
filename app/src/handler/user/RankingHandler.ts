import type { Request, Response } from "express";
import * as RankingService from "../../service/user/RankingService";
import { callerOf } from "../../util/sessionProfile";

/**
 * `GET /api/rankings/me` — 需登入。登入者在等級／收集／女神石／成就四個累積榜的名次。
 * 支持榜另有 `/api/support-rankings/me`（含隱藏開關），不重複放這裡。
 */
export async function getMe(req: Request, res: Response): Promise<void> {
  const result = await RankingService.getMyRanks(callerOf(req).userId);
  res.set("Cache-Control", "no-store");
  res.json(result);
}
