import type { Request, Response } from "express";
import * as SupportRankingService from "../../service/subscription/SupportRankingService";
import { callerOf } from "../../util/sessionProfile";

/**
 * `GET /api/support-rankings` — 公開榜單，不驗證身分。
 * 回應絕不含金額/卡種等機密欄位（見任務規格），只有 rank/display_name/picture_url/months。
 */
export async function getRankings(_req: Request, res: Response): Promise<void> {
  res.json(await SupportRankingService.getPublicRanking());
}

/**
 * `GET /api/support-rankings/me` — 需登入。userId 來自 req.profile（LINE platform_id），
 * 轉成 user.id 後查詢；查無使用者一律回未上榜的預設 shape。
 */
export async function getMe(req: Request, res: Response): Promise<void> {
  const id = await SupportRankingService.findUserId(callerOf(req).userId);
  if (id === null) {
    res.json({ has_support: false, hidden: false, months: 0, rank: null });
    return;
  }
  res.json(await SupportRankingService.getMyStatus(id));
}

/**
 * `PUT /api/support-rankings/me` — 更新隱藏偏好。
 * body.hidden 必須是嚴格 boolean；無支持資格（months<=0）的使用者不得設定，回 403。
 */
export async function putMe(req: Request, res: Response): Promise<void> {
  const body: unknown = req.body;
  const hidden =
    typeof body === "object" && body !== null && "hidden" in body ? body.hidden : undefined;
  if (typeof hidden !== "boolean") {
    res.status(400).json({ error: "invalid_hidden" });
    return;
  }

  const id = await SupportRankingService.findUserId(callerOf(req).userId);
  if (id === null || !(await SupportRankingService.getMyStatus(id)).has_support) {
    res.status(403).json({ error: "no_support" });
    return;
  }

  await SupportRankingService.setHidden(id, hidden);
  res.json(await SupportRankingService.getMyStatus(id));
}
