const CouponService = require("../../service/CouponService");
const i18n = require("../../util/i18n");
const { ApiError } = require("../../router/apiError");

const NOT_FOUND_MSG = "找不到此兌換券";

const CONFLICT = {
  COUPON_DUPLICATED: "兌換碼已存在",
  COUPON_CODE_LOCKED: "已有領取紀錄，無法修改兌換碼",
  COUPON_HAS_REDEMPTIONS: "已有領取紀錄，無法刪除",
};

/** Which HTTP response a coupon domain error stands for; anything else is unexpected. */
exports.toApiError = e => {
  const code = e && e.code;
  if (code === "COUPON_INVALID") {
    return new ApiError(400, { message: i18n.__("api.error.bad_request"), error: e.errors });
  }
  if (code === "COUPON_NOT_FOUND") return new ApiError(404, { message: NOT_FOUND_MSG });
  if (CONFLICT[code]) return new ApiError(409, { message: CONFLICT[code] });
  return null;
};

exports.list = async (req, res) => {
  res.json(await CouponService.list());
};

exports.detail = async (req, res) => {
  const coupon = await CouponService.find(req.params.id);
  if (!coupon) return res.status(404).json({ message: NOT_FOUND_MSG });
  res.json(coupon);
};

exports.store = async (req, res) => {
  const id = await CouponService.create(req.body);
  res.status(201).json({ id });
};

exports.update = async (req, res) => {
  await CouponService.update(req.params.id, req.body);
  res.json({});
};

exports.destroy = async (req, res) => {
  await CouponService.destroy(req.params.id);
  res.json({});
};
