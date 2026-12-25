import type { Request, Response } from "express";
import * as CouponService from "../../service/subscription/CouponService";
import { ApiError } from "../../util/ApiError";
import { errorInfo } from "../../util/errorInfo";
import * as i18n from "../../util/i18n";
import { bodyFields } from "../../util/requestBody";

const NOT_FOUND_MSG = "找不到此兌換券";

const CONFLICTS: ReadonlyMap<unknown, string> = new Map([
  ["COUPON_DUPLICATED", "兌換碼已存在"],
  ["COUPON_CODE_LOCKED", "已有領取紀錄，無法修改兌換碼"],
  ["COUPON_HAS_REDEMPTIONS", "已有領取紀錄，無法刪除"],
]);

/** Which HTTP response a coupon domain error stands for; anything else is unexpected. */
export function toApiError(error: unknown): ApiError | null {
  const { code, errors } = errorInfo(error);
  if (code === "COUPON_INVALID") {
    return new ApiError(400, { message: i18n.__("api.error.bad_request"), error: errors });
  }
  if (code === "COUPON_NOT_FOUND") return new ApiError(404, { message: NOT_FOUND_MSG });
  const conflict = CONFLICTS.get(code);
  return conflict === undefined ? null : new ApiError(409, { message: conflict });
}

function couponId(req: Request): string {
  return String(req.params["id"]);
}

export async function list(_req: Request, res: Response): Promise<void> {
  res.json(await CouponService.list());
}

export async function detail(req: Request, res: Response): Promise<void> {
  const coupon = await CouponService.find(couponId(req));
  if (!coupon) {
    res.status(404).json({ message: NOT_FOUND_MSG });
    return;
  }
  res.json(coupon);
}

export async function store(req: Request, res: Response): Promise<void> {
  const id = await CouponService.create(bodyFields(req.body));
  res.status(201).json({ id });
}

export async function update(req: Request, res: Response): Promise<void> {
  await CouponService.update(couponId(req), bodyFields(req.body));
  res.json({});
}

export async function destroy(req: Request, res: Response): Promise<void> {
  await CouponService.destroy(couponId(req));
  res.json({});
}
