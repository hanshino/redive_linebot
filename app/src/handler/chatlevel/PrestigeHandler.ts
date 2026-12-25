import type { Request, Response } from "express";
import * as PrestigeService from "../../service/chatlevel/PrestigeService";
import type { PrestigeErrorCode } from "../../service/chatlevel/PrestigeService";
import { ApiError } from "../../util/ApiError";
import { errorInfo } from "../../util/errorInfo";
import { callerOf } from "../../util/sessionProfile";

// domain error code → HTTP status + 使用者訊息。service 只回 code，不知道 HTTP。
const ERRORS: Record<PrestigeErrorCode, { status: number; message: string }> = {
  AWAKENED: { status: 400, message: "已達覺醒狀態，無法再轉生" },
  NOT_LEVEL_100: { status: 400, message: "需先達到 Lv.100 才能轉生" },
  ALREADY_ACTIVE: { status: 400, message: "已有進行中的試煉" },
  ALREADY_PASSED: { status: 400, message: "該試煉已通過" },
  PENDING_PRESTIGE: { status: 400, message: "請先完成轉生才能挑選下一道試煉" },
  LEVEL_GATE: { status: 400, message: "需先升到 Lv.50 才能挑選試煉" },
  INVALID_TRIAL: { status: 404, message: "試煉不存在" },
  NO_ACTIVE_TRIAL: { status: 400, message: "目前沒有進行中的試煉" },
  NO_PASSED_TRIAL: { status: 400, message: "請先通過一個試煉" },
  INVALID_BLESSING: { status: 404, message: "祝福不存在" },
  BLESSING_ALREADY_OWNED: { status: 400, message: "已擁有此祝福" },
};

function isPrestigeErrorCode(code: unknown): code is PrestigeErrorCode {
  return typeof code === "string" && Object.hasOwn(ERRORS, code);
}

/** Which HTTP response a prestige domain error stands for; anything else is unexpected. */
export function toApiError(error: unknown): ApiError | null {
  const { code } = errorInfo(error);
  if (!isPrestigeErrorCode(code)) return null;
  const { status: httpStatus, message } = ERRORS[code];
  return new ApiError(httpStatus, { code, message });
}

function isPositiveInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value > 0;
}

function refuseBody(res: Response): void {
  res.status(400).json({ code: "INVALID_BODY", message: "參數格式錯誤" });
}

// API: GET /api/prestige/status
export async function status(req: Request, res: Response): Promise<void> {
  const { userId } = callerOf(req);
  res.json(await PrestigeService.getPrestigeStatus(userId));
}

function trialIdIn(body: unknown): unknown {
  return typeof body === "object" && body !== null && "trialId" in body ? body.trialId : undefined;
}

// API: POST /api/prestige/trial/start
export async function startTrial(req: Request, res: Response): Promise<void> {
  const trialId = trialIdIn(req.body);
  if (!isPositiveInteger(trialId)) {
    refuseBody(res);
    return;
  }
  const { userId } = callerOf(req);
  res.json(await PrestigeService.startTrial(userId, trialId));
}

// API: POST /api/prestige/trial/forfeit
export async function forfeitTrial(req: Request, res: Response): Promise<void> {
  const { userId } = callerOf(req);
  res.json(await PrestigeService.forfeitTrial(userId));
}

function blessingIdIn(body: unknown): unknown {
  return typeof body === "object" && body !== null && "blessingId" in body
    ? body.blessingId
    : undefined;
}

// API: POST /api/prestige/prestige
export async function prestige(req: Request, res: Response): Promise<void> {
  const blessingId = blessingIdIn(req.body);
  if (!isPositiveInteger(blessingId)) {
    refuseBody(res);
    return;
  }
  const { userId } = callerOf(req);
  res.json(await PrestigeService.prestige(userId, blessingId));
}
