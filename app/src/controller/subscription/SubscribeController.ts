import moment from "moment";
import * as AchievementEngineService from "../../service/achievement/AchievementEngineService";
import * as DailyRationService from "../../service/quest/DailyRationService";
import * as GachaService from "../../service/gacha/GachaService";
import * as SubscribeCardExchangeService from "../../service/subscription/SubscribeCardExchangeService";
import type { Redemption } from "../../service/subscription/SubscribeCardExchangeService";
import * as SubscriptionService from "../../service/subscription/SubscriptionService";
import { errorInfo } from "../../util/errorInfo";
import * as i18n from "../../util/i18n";
import { DefaultLogger } from "../../util/logger";
import { notifyUnlocks } from "../common/unlockNotice";
import { command } from "../common/tracked";

/** What these commands use of the bot context. */
interface BotContext {
  event: { source: { userId: string; groupId?: string } };
  replyText: (message: string) => Promise<unknown>;
  sendText: (message: string) => Promise<unknown>;
}

interface CommandProps {
  match: { groups?: Readonly<Record<string, string | undefined>> | undefined };
}

// Knex/mysql2 例外的 .message／.sqlMessage 可能夾帶 SQL 語句與 bindings
// （含女神石金額、訂閱序號等敏感值），一律不得寫進 log。只允許記錄這個白名單內的
// driver 錯誤碼分類，其餘一律 "UNKNOWN"（見 docs/plans/2026-09-09-sponsorship-admin-v1-plan.md §7）。
const LOGGABLE_ERROR_CODES: ReadonlySet<string> = new Set([
  "ER_DUP_ENTRY",
  "ER_LOCK_DEADLOCK",
  "ER_LOCK_WAIT_TIMEOUT",
  "ECONNRESET",
  "PROTOCOL_CONNECTION_LOST",
  "SERIAL_NOT_FOUND",
  "SERIAL_USED",
  "CARD_NOT_FOUND",
  "USER_NOT_FOUND",
  "NOT_ENOUGH_MONEY",
  "INVALID_CARD_KEY",
  "INVALID_COUNT",
  "INVALID_ISSUED_BY",
]);

function safeErrorCode(error: unknown): string {
  const { code } = errorInfo(error);
  return typeof code === "string" && LOGGABLE_ERROR_CODES.has(code) ? code : "UNKNOWN";
}

function contactAdminText(userId: string, errorKey: string): string {
  return i18n.__("message.error_contact_admin", { user_id: userId, error_key: errorKey });
}

async function announceSubscribeUnlocks(context: BotContext, userId: string): Promise<void> {
  const { unlocked } = await AchievementEngineService.evaluate(userId, "subscribe").catch(() => ({
    unlocked: [],
  }));
  await notifyUnlocks(context, userId, unlocked);
}

/** 用女神石購買月卡 */
async function buyMonthCard(context: BotContext, { match }: CommandProps): Promise<void> {
  const { userId } = context.event.source;
  const count = parseInt(match.groups?.["number"] ?? "1", 10);

  try {
    const coupons = await SubscribeCardExchangeService.buyMonthCards(userId, count);

    // Not awaited: the cards are paid for, so a failure here must not keep the serial numbers back.
    void context.replyText(i18n.__("message.subscribe.buy_month_card_success"));

    const serialMessages = coupons.map(coupon =>
      i18n.__("message.subscribe.give_serial_nubmer", { serial_number: coupon.serial_number })
    );
    await context.replyText(serialMessages.join("\n"));

    await announceSubscribeUnlocks(context, userId);
  } catch (error) {
    const { code } = errorInfo(error);
    if (code === "NOT_ENOUGH_MONEY") {
      await context.replyText(i18n.__("message.subscribe.not_enough_money"));
      return;
    }

    // 不印 message（Knex 例外的 message 可能夾帶 SQL/bindings，含女神石金額等敏感值），
    // 只留事件名 + 錯誤分類碼。
    DefaultLogger.error("[subscribe] buy month card failed", safeErrorCode(error));
    await context.replyText(
      contactAdminText(
        userId,
        code === "USER_NOT_FOUND" ? "buy_month_card_user_not_found" : "buy_month_card"
      )
    );
  }
}

function redemptionText({ card, subscription, isContinue, conversion }: Redemption): string {
  const messages = [i18n.__("message.subscribe.coupon_exchange_success", { name: card.name })];

  if (conversion?.mode === "absorbsOther") {
    // 兌換卡種（Plus）吸收了持有中的月卡剩餘時間：先講折算，再用既有「延期至」文案
    // 顯示折算後的到期日——subscription.end_at 此時已是 Plus 本身折算後的到期日。
    messages.push(
      i18n.__("message.subscribe.conversion_absorbs_other", {
        from_days: conversion.fromDays,
        to_days: conversion.toDays,
      })
    );
  } else if (conversion?.mode === "absorbedByOther") {
    messages.push(
      i18n.__("message.subscribe.conversion_absorbed_by_plus", { to_days: conversion.toDays })
    );
  }

  if (conversion !== null || isContinue) {
    messages.push(
      i18n.__("message.subscribe.coupon_exchange_success_continue", {
        end_at: moment(subscription.end_at).format("YYYY-MM-DD"),
      })
    );
  }

  // 兌換卡種（月卡）被持有中的 Plus 吸收時，card 是月卡，其 effects 不會生效，不列出。
  if (conversion?.mode !== "absorbedByOther") {
    messages.push(
      ...SubscriptionService.parseEffects(card.effects)
        .filter(SubscriptionService.isEffect)
        .map(SubscriptionService.formatEffectRow)
    );
  }
  return messages.join("\n");
}

async function replyRedeemFailure(
  context: BotContext,
  userId: string,
  error: unknown
): Promise<void> {
  switch (errorInfo(error).code) {
    case "SERIAL_NOT_FOUND":
      await context.sendText(i18n.__("message.subscribe.serial_number_not_found"));
      return;
    case "SERIAL_USED":
      await context.replyText(i18n.__("message.subscribe.serial_number_used"));
      return;
    case "CARD_NOT_FOUND":
      await context.replyText(contactAdminText(userId, "subscribe_card_not_found"));
      return;
    default:
      // 未分類例外：不印整個 error 物件或 message（可能含 SQL/bindings，含女神石/序號等
      // 敏感值），只留事件名 + 錯誤分類碼。
      DefaultLogger.error("[subscribe] coupon exchange failed", safeErrorCode(error));
      await context.replyText(contactAdminText(userId, "subscribe_coupon_exchange"));
  }
}

/** 兌換訂閱卡 */
async function subscribeCouponExchange(
  context: BotContext,
  { match }: CommandProps
): Promise<void> {
  const serialNumber = match.groups?.["serial_number"] ?? "";
  const { userId } = context.event.source;

  let redemption: Redemption;
  try {
    redemption = await SubscribeCardExchangeService.redeem(serialNumber, userId);
  } catch (error) {
    await replyRedeemFailure(context, userId, error);
    return;
  }

  // 以下副作用一律排在交易 commit 之後、重試迴圈之外；本身失敗不觸發重跑兌換交易。
  await GachaService.clearDailyQuotaCache(userId);
  await context.replyText(redemptionText(redemption));
  if (!redemption.isContinue) await DailyRationService.grantDailyRations();
  await announceSubscribeUnlocks(context, userId);
}

export const router = [
  command("subscribe_coupon_manual", /^[.#/](訂閱兌換|sub-coupon)$/, (context: BotContext) =>
    context.replyText(i18n.__("message.subscribe.coupon_exchange_manual"))
  ),
  command(
    "subscribe_coupon",
    /^[.#/](訂閱兌換|sub-coupon)\s(?<serial_number>[\w-]{36})$/,
    subscribeCouponExchange
  ),
];

export const privateRouter = [
  command("subscribe_buy", /^[.#/](我要買月卡)\s(?<number>[135]{1})$/, buyMonthCard),
];
