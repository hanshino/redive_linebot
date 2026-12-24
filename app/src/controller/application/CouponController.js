const { text } = require("../../lib/bot");
const { get } = require("lodash");
const minimist = require("minimist");
const i18n = require("../../util/i18n");
const CouponService = require("../../service/CouponService");
const { DefaultLogger } = require("../../util/Logger");
const { notifyUnlocks } = require("../../service/achievementNotifier");

exports.adminRouter = [text(/^[!]coupon add/, adminAdd)];

exports.router = [text(/^[/.#]兌換 (?<code>\S+)$/, userUse)];

/**
 * [管理員] 新增優惠券
 * @param {import ("../../lib/bot").LineContext} context
 */
async function adminAdd(context) {
  const args = minimist(context.event.text.split(" "));

  if (args.h || args.help) {
    return context.replyText(i18n.__("message.coupon.admin_add_usage"));
  }

  const [code, startAt, endAt, reward] = [
    get(args, "_.2"),
    get(args, "start", get(args, "s")),
    get(args, "end", get(args, "e")),
    get(args, "reward", get(args, "r")),
  ];

  try {
    const id = await CouponService.create({ code, startAt, endAt, reward });
    return context.replyText(i18n.__("message.coupon.admin_add_success", { id, code }));
  } catch (e) {
    if (e.code === "COUPON_INVALID") {
      DefaultLogger.warn(
        `[CouponController.adminAdd] Validation failed: ${JSON.stringify(e.errors)}`
      );
      return context.replyText(i18n.__("message.coupon.admin_add_invalid_param"));
    }
    DefaultLogger.error(e);
    return context.replyText(i18n.__("message.coupon.admin_add_failed"));
  }
}

const REDEEM_REFUSALS = {
  not_found: "message.coupon.not_found",
  not_yet_available: "message.coupon.not_yet_available",
  expired: "message.coupon.expired",
  already_used: "message.coupon.already_used",
};

/**
 * 使用者使用優惠券
 * @param {import ("../../lib/bot").LineContext} context
 */
async function userUse(context, props) {
  const { code } = props.match.groups;
  const { userId } = context.event.source;

  if (!userId) {
    return context.replyText(i18n.__("message.user_unreconized"));
  }

  let result;
  try {
    result = await CouponService.redeem({ userId, code });
  } catch (e) {
    DefaultLogger.error(e);
    return context.replyText(i18n.__("message.coupon.failed", { userId, code }));
  }

  if (REDEEM_REFUSALS[result.status]) {
    return context.replyText(i18n.__(REDEEM_REFUSALS[result.status], { code }));
  }

  await notifyUnlocks(context, userId, result.unlocked);
  return context.replyText(
    i18n.__("message.coupon.success", { code, reward: getRewardMessage(result.reward) })
  );
}

/**
 * 取得優惠券兌換成功的訊息
 * @param {Object} reward
 * @returns {String}
 */
function getRewardMessage(reward) {
  switch (reward.type) {
    case "god_stone":
      return i18n.__("message.coupon.reward_god_stone", { amount: reward.value });
    default:
      return i18n.__("message.coupon.reward_unknown");
  }
}
