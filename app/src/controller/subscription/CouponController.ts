import minimist from "minimist";
import { text } from "../../lib/bot";
import * as CouponService from "../../service/subscription/CouponService";
import type { RedeemResult } from "../../service/subscription/CouponService";
import { errorInfo } from "../../util/errorInfo";
import * as i18n from "../../util/i18n";
import { DefaultLogger } from "../../util/Logger";
import { notifyUnlocks } from "../achievement/unlockNotice";

/** What these commands use of the bot context. */
interface BotContext {
  event: { text: string; source: { userId?: string; groupId?: string } };
  replyText: (message: string) => Promise<unknown>;
}

interface CommandProps {
  match: { groups?: Readonly<Record<string, string | undefined>> | undefined };
}

const REDEEM_REFUSALS = {
  not_found: "message.coupon.not_found",
  not_yet_available: "message.coupon.not_yet_available",
  expired: "message.coupon.expired",
  already_used: "message.coupon.already_used",
} as const;

/** [管理員] 新增優惠券 */
async function adminAdd(context: BotContext): Promise<void> {
  const args: { _: readonly unknown[]; [option: string]: unknown } = minimist(
    context.event.text.split(" ")
  );

  if (Boolean(args["h"]) || Boolean(args["help"])) {
    await context.replyText(i18n.__("message.coupon.admin_add_usage"));
    return;
  }

  const code = args._[2];
  let id: number;
  try {
    id = await CouponService.create({
      code,
      startAt: args["start"] ?? args["s"],
      endAt: args["end"] ?? args["e"],
      reward: args["reward"] ?? args["r"],
    });
  } catch (error) {
    const { code: errorCode, errors } = errorInfo(error);
    if (errorCode === "COUPON_INVALID") {
      DefaultLogger.warn(
        `[CouponController.adminAdd] Validation failed: ${JSON.stringify(errors)}`
      );
      await context.replyText(i18n.__("message.coupon.admin_add_invalid_param"));
      return;
    }
    DefaultLogger.error(error);
    await context.replyText(i18n.__("message.coupon.admin_add_failed"));
    return;
  }
  await context.replyText(
    i18n.__("message.coupon.admin_add_success", { id: String(id), code: String(code) })
  );
}

/** 使用者使用優惠券 */
async function userUse(context: BotContext, { match }: CommandProps): Promise<void> {
  const code = match.groups?.["code"] ?? "";
  const { userId = "" } = context.event.source;

  if (userId === "") {
    await context.replyText(i18n.__("message.user_unreconized"));
    return;
  }

  let result: RedeemResult;
  try {
    result = await CouponService.redeem({ userId, code });
  } catch (error) {
    DefaultLogger.error(error);
    await context.replyText(i18n.__("message.coupon.failed", { userId, code }));
    return;
  }

  if (result.status !== "redeemed") {
    await context.replyText(i18n.__(REDEEM_REFUSALS[result.status], { code }));
    return;
  }

  await notifyUnlocks(context, userId, result.unlocked);
  const reward = i18n.__("message.coupon.reward_god_stone", {
    amount: String(result.reward.value),
  });
  await context.replyText(i18n.__("message.coupon.success", { code, reward }));
}

export const adminRouter = [text(/^[!]coupon add/, adminAdd)];

export const router = [text(/^[/.#]兌換 (?<code>\S+)$/, userUse)];
