import type { Request, Response } from "express";
import * as TopicQuery from "../../service/topic/query";
import { callerOf } from "../../util/sessionProfile";

/**
 * 文字雲（topic word-cloud）LIFF 資料來源。
 * userId 一律取自驗證過的 LIFF token（req.profile），不接受 client 傳入。
 */

/** days 只允許 7 或 30，其餘一律歸 30。 */
function clampDays(raw: unknown): number {
  return Number(raw) === 7 ? 7 : 30;
}

// API: GET /api/topic/me
export async function myKeywords(req: Request, res: Response): Promise<void> {
  const { userId } = callerOf(req);
  const { groupId: requested } = req.query;
  const groupId =
    typeof requested === "string" && /^C[a-f0-9]{32}$/.test(requested) ? requested : null;
  const days = clampDays(req.query["days"]);
  res.json(await TopicQuery.topUserKeywords(userId, { groupId, days }));
}

// API: GET /api/topic/group/:groupId
export async function groupKeywords(req: Request, res: Response): Promise<void> {
  const days = clampDays(req.query["days"]);
  res.json(await TopicQuery.topGroupKeywords(String(req.params["groupId"]), { days }));
}
