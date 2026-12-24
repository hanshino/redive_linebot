const PrestigeService = require("../../service/PrestigeService");
const { ApiError } = require("../../router/apiError");

const ERROR_MESSAGES = {
  AWAKENED: "已達覺醒狀態，無法再轉生",
  NOT_LEVEL_100: "需先達到 Lv.100 才能轉生",
  ALREADY_ACTIVE: "已有進行中的試煉",
  ALREADY_PASSED: "該試煉已通過",
  PENDING_PRESTIGE: "請先完成轉生才能挑選下一道試煉",
  LEVEL_GATE: "需先升到 Lv.50 才能挑選試煉",
  INVALID_TRIAL: "試煉不存在",
  NO_ACTIVE_TRIAL: "目前沒有進行中的試煉",
  NO_PASSED_TRIAL: "請先通過一個試煉",
  INVALID_BLESSING: "祝福不存在",
  BLESSING_ALREADY_OWNED: "已擁有此祝福",
};

const STATUS_400_CODES = new Set([
  "AWAKENED",
  "NOT_LEVEL_100",
  "ALREADY_ACTIVE",
  "ALREADY_PASSED",
  "PENDING_PRESTIGE",
  "LEVEL_GATE",
  "NO_ACTIVE_TRIAL",
  "NO_PASSED_TRIAL",
  "BLESSING_ALREADY_OWNED",
]);

const STATUS_404_CODES = new Set(["INVALID_TRIAL", "INVALID_BLESSING"]);

/** Which HTTP response a prestige domain error stands for; anything else is unexpected. */
exports.toApiError = err => {
  const code = err && err.code;
  const message = ERROR_MESSAGES[code];
  if (STATUS_400_CODES.has(code)) return new ApiError(400, { code, message });
  if (STATUS_404_CODES.has(code)) return new ApiError(404, { code, message });
  return null;
};

exports.api = {};

exports.api.status = async (req, res) => {
  const { userId } = req.profile;
  const result = await PrestigeService.getPrestigeStatus(userId);
  return res.json(result);
};

exports.api.startTrial = async (req, res) => {
  const { trialId } = req.body || {};
  if (!Number.isInteger(trialId) || trialId <= 0) {
    return res.status(400).json({ code: "INVALID_BODY", message: "參數格式錯誤" });
  }
  const { userId } = req.profile;
  const result = await PrestigeService.startTrial(userId, trialId);
  return res.json(result);
};

exports.api.forfeitTrial = async (req, res) => {
  const { userId } = req.profile;
  const result = await PrestigeService.forfeitTrial(userId);
  return res.json(result);
};

exports.api.prestige = async (req, res) => {
  const { blessingId } = req.body || {};
  if (!Number.isInteger(blessingId) || blessingId <= 0) {
    return res.status(400).json({ code: "INVALID_BODY", message: "參數格式錯誤" });
  }
  const { userId } = req.profile;
  const result = await PrestigeService.prestige(userId, blessingId);
  return res.json(result);
};
