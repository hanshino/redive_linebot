import type { Request, Response } from "express";
import * as SigninService from "../../service/user/SigninService";
import type { MakeupErrorCode } from "../../service/user/SigninService";
import { toUnlockNoticeList } from "../../service/achievement/achievementPublicView";
import { callerOf } from "../../util/sessionProfile";

// domain error code → HTTP status + 使用者訊息。
// 這張表就是 API 契約本身，service 只回 code，不知道 HTTP。
const ERRORS: Record<MakeupErrorCode, { status: number; message: string }> = {
  INVALID_DATE: { status: 400, message: "日期格式錯誤" },
  NOT_CURRENT_MONTH: { status: 400, message: "只能補簽當月的日期" },
  DATE_NOT_PAST: { status: 400, message: "只能補簽今天以前的日期" },
  INSUFFICIENT_STONES: { status: 400, message: "女神石不足" },
  ALREADY_SIGNED: { status: 409, message: "這天已經簽到過了" },
};

function dateIn(body: unknown): unknown {
  return typeof body === "object" && body !== null && "date" in body ? body.date : undefined;
}

// API: GET /api/me/signins
export async function getCalendar(req: Request, res: Response): Promise<void> {
  const { userId } = callerOf(req);
  res.json(await SigninService.getCalendar(userId));
}

// API: POST /api/me/signins/makeup
export async function makeup(req: Request, res: Response): Promise<void> {
  const { userId } = callerOf(req);

  const result = await SigninService.makeup(userId, dateIn(req.body));
  if (!result.ok) {
    const { status, message } = ERRORS[result.code];
    res.status(status).json({ code: result.code, message });
    return;
  }

  // 成功回傳最新月曆，前端不必再打一次 GET。
  // unlocked 為本次補簽新解鎖的成就（可能為空陣列），讓前端直接跳慶祝動畫。
  const payload = await SigninService.getCalendar(userId);
  res.json({
    ...payload,
    ok: true,
    created: { date: result.date, cost: result.cost },
    // Projected again here: this is the way out to the client, whatever the service handed over.
    unlocked: toUnlockNoticeList(result.unlocked),
  });
}
