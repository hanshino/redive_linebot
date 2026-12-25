import type { Request, Response } from "express";
import * as SponsorshipService from "../../service/subscription/SponsorshipService";
import { ApiError, INTERNAL_ERROR_BODY } from "../../util/ApiError";
import { driverErrorCode, errorInfo } from "../../util/errorInfo";
import { DefaultLogger } from "../../util/Logger";
import { callerOf } from "../../util/sessionProfile";

const CONFLICT_STATUS: ReadonlyMap<unknown, number> = new Map([
  ["CONFLICT", 409],
  ["ALREADY_BOUND_OTHER", 409],
  ["SPONSORSHIP_NOT_FOUND", 404],
  ["NOT_HISTORY_TYPE", 409],
]);

const VALIDATION_CODES: ReadonlySet<unknown> = new Set([
  "INVALID_INPUT",
  "UNKNOWN_FIELD",
  "INVALID_TYPE",
  "INVALID_CURRENCY",
  "USER_REQUIRED",
  "INVALID_USER_ID",
  "INVALID_AMOUNT",
  "INVALID_RECEIVED_AT",
  "INVALID_CARD_COUNT",
  "INVALID_CARD_KEY",
  "CARD_KEY_REQUIRED",
  "HISTORY_CANNOT_ISSUE_CARD",
  "INVALID_REQUEST_ID",
  "INVALID_OPERATOR",
]);

/** The input fields an UNKNOWN_FIELD error names. */
function rejectedFields(error: unknown): unknown {
  return typeof error === "object" && error !== null && "fields" in error
    ? error.fields
    : undefined;
}

/**
 * 錯誤分類：驗證錯誤 / 衝突 / 未預期例外，分別回應對應狀態碼與精簡訊息。
 * 不把底層 DB error（含 SQL/bindings）整個印出，只留精簡摘要。
 */
export function toApiError(error: unknown): ApiError {
  const { code } = errorInfo(error);

  if (code === "USER_NOT_FOUND") return new ApiError(400, { message: "玩家不存在", code });
  if (VALIDATION_CODES.has(code)) {
    return new ApiError(400, { message: "輸入資料不正確", code, fields: rejectedFields(error) });
  }
  const conflictStatus = CONFLICT_STATUS.get(code);
  if (conflictStatus !== undefined) {
    return new ApiError(conflictStatus, { message: "資料狀態衝突", code });
  }

  // 未預期例外也在這裡收掉，不交給共用的 error handler 記錄：
  // 不印 error.message/.sqlMessage（可能夾帶 SQL/bindings，含金額/序號等敏感值），也不把
  // error.code 未經檢查就當字串記錄——只留事件名 + allowlist 過的錯誤分類碼
  // （見 docs/plans/2026-09-09-sponsorship-admin-v1-plan.md §7）。
  DefaultLogger.error("sponsorship.api.unexpected", { code: driverErrorCode(error, "UNEXPECTED") });
  return new ApiError(500, INTERNAL_ERROR_BODY);
}

function parseId(raw: unknown): number | null {
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
}

/** A page number of the query string: 0 and anything that is not a number count as absent. */
function pageNumber(raw: unknown, fallback: number): number {
  const value = Number(raw);
  return Number.isNaN(value) || value === 0 ? fallback : value;
}

function boundFilter(raw: unknown): boolean | undefined {
  if (raw === "true") return true;
  if (raw === "false") return false;
  return undefined;
}

/** The body's fields, each still to be checked; none when there is no JSON object. */
function fieldsOf(body: unknown): Readonly<Record<string, unknown>> {
  return typeof body === "object" && body !== null ? { ...body } : {};
}

function notFound(res: Response): void {
  res.status(404).json({ message: "找不到此贊助紀錄" });
}

export async function searchPlayers(req: Request, res: Response): Promise<void> {
  const q = typeof req.query["q"] === "string" ? req.query["q"] : "";
  res.json({ items: await SponsorshipService.searchPlayers(q) });
}

export async function playerSummary(req: Request, res: Response): Promise<void> {
  const id = parseId(req.params["id"]);
  if (id === null) {
    res.status(400).json({ message: "玩家 ID 不正確" });
    return;
  }
  res.json(await SponsorshipService.getPlayerSummary(id));
}

export async function cards(_req: Request, res: Response): Promise<void> {
  res.json({ items: await SponsorshipService.listCards() });
}

export async function overview(_req: Request, res: Response): Promise<void> {
  res.json(await SponsorshipService.overview());
}

export async function list(req: Request, res: Response): Promise<void> {
  const { type, bound, page, perPage } = req.query;
  res.json(
    await SponsorshipService.list({
      type: type === "new" || type === "history" ? type : undefined,
      bound: boundFilter(bound),
      page: Math.max(1, pageNumber(page, 1)),
      perPage: Math.min(100, Math.max(1, pageNumber(perPage, 20))),
    })
  );
}

export async function detail(req: Request, res: Response): Promise<void> {
  const id = parseId(req.params["id"]);
  const item = id === null ? null : await SponsorshipService.detail(id);
  if (!item) {
    notFound(res);
    return;
  }
  res.json(item);
}

export async function create(req: Request, res: Response): Promise<void> {
  const idempotencyKey = req.get("Idempotency-Key");
  // requestId 只是冪等鍵，不是 sponsorship 的欄位——必須從 body 拆掉才能丟給 service 的
  // 固定欄位白名單，否則 normalizeCreateInput 會把它當 UNKNOWN_FIELD 拒絕，導致所有真實
  // POST 都失敗（見 oracle 覆核發現）。
  const { requestId, ...input } = fieldsOf(req.body);

  if (idempotencyKey === undefined || idempotencyKey === "" || idempotencyKey !== requestId) {
    res.status(400).json({ message: "Idempotency-Key 與 requestId 必須一致且皆為必填" });
    return;
  }

  const result = await SponsorshipService.create(input, idempotencyKey, callerOf(req).userId);
  res.status(result.created ? 201 : 200).json({
    created: result.created,
    sponsorship: SponsorshipService.shapeSponsorship(result.sponsorship),
    serialNumbers: result.coupons.map(coupon => coupon.serial_number),
  });
}

export async function bind(req: Request, res: Response): Promise<void> {
  const id = parseId(req.params["id"]);
  if (id === null) {
    notFound(res);
    return;
  }

  const { userId } = fieldsOf(req.body);
  const result = await SponsorshipService.bind(id, userId, callerOf(req).userId);
  res.json({
    bound: result.bound,
    sponsorship: SponsorshipService.shapeSponsorship(result.sponsorship),
  });
}
