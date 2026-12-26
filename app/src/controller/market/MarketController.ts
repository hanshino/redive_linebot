import { getMentionName, trimMentionees, type Mentionee } from "../../lib/line";
import { resolveDisplayName } from "../../service/user/ProfileService";
import * as StoneLedgerService from "../../service/stone/StoneLedgerService";
import * as StoneTransferService from "../../service/stone/StoneTransferService";
import * as marketTemplate from "../../templates/market/Market";
import { humanNumber } from "../../util/humanNumber";
import * as i18n from "../../util/i18n";
import { isLineUserId, removeOrder } from "../../util/string";
import { notifyUnlocks } from "../common/unlockNotice";
import { command } from "../common/tracked";

interface BotSource {
  userId: string;
  groupId?: string;
  displayName?: string;
}

/** What confirming a transfer uses of the bot context. */
interface BotContext {
  event: { source: BotSource };
  replyText: (message: string) => unknown;
}

/** What the transfer commands use on top of it. */
interface CommandContext extends BotContext {
  event: {
    source: BotSource;
    message: { text: string; mention?: { mentionees?: (Mentionee & { userId?: string })[] } };
  };
  replyFlex: (altText: string, contents: object) => unknown;
}

type TransferCommand =
  | { ok: true; targetId: string; targetName: string; amount: number }
  | { ok: false; message: string };

/** 檢查是否為金額參數，目前限定為整數並且最小值為1，最大單位為百萬 */
function isMoneyParam(param: string): boolean {
  return /^[1-9]\d{0,6}$/.test(param);
}

/** Who the command pays and how much, or the locale key of what is wrong with it. */
function parseCommand({ event }: CommandContext): TransferCommand {
  const { text: rawText, mention } = event.message;
  const mentionees = mention?.mentionees ?? [];
  const param = removeOrder(trimMentionees(rawText, mentionees));
  const [target] = mentionees;

  if (target === undefined || mentionees.length !== 1) {
    return { ok: false, message: "message.trade.mention_invalid" };
  }
  if (!isMoneyParam(param)) return { ok: false, message: "message.trade.transfer_money_invalid" };

  const { userId: targetId } = target;
  if (!isLineUserId(targetId)) return { ok: false, message: "message.trade.mention_invalid" };

  return {
    ok: true,
    targetId,
    targetName: getMentionName(rawText, target),
    amount: parseInt(param, 10),
  };
}

/** 建立轉帳申請，付款人按下卡片按鈕後才轉出 */
async function transferMoney(context: CommandContext): Promise<void> {
  const parsed = parseCommand(context);
  if (!parsed.ok) {
    await context.replyText(i18n.__(parsed.message));
    return;
  }
  const { targetId, targetName, amount } = parsed;
  const { userId, displayName } = context.event.source;

  if (amount > (await StoneLedgerService.getBalance(userId))) {
    await context.replyText(i18n.__("message.trade.transfer_money_not_enough"));
    return;
  }

  const transferId = await StoneTransferService.requestTransfer({
    sourceId: userId,
    targetId,
    amount,
    targetName,
  });
  // The profile middleware leaves displayName unset when LINE does not give one.
  const sourceName = displayName ?? (await resolveDisplayName(userId)) ?? "";
  const amountText = humanNumber(amount);
  const orderBubble = marketTemplate.generateTransferOrderBubble({
    sourceName,
    sourceId: userId,
    targetName,
    targetId,
    amount: amountText,
    transferId,
  });

  await context.replyText(
    i18n.__("message.trade.transfer_money_established", {
      time: `${String(StoneTransferService.countdownSeconds())}秒`,
      displayName: sourceName,
    })
  );
  await context.replyFlex(
    `轉帳申請：${sourceName} → ${targetName} ${amountText} 女神石`,
    orderBubble
  );
}

/** 進行快速轉帳：不必再按確認 */
async function doFastTransfer(context: CommandContext): Promise<void> {
  const parsed = parseCommand(context);
  if (!parsed.ok) {
    await context.replyText(i18n.__(parsed.message));
    return;
  }
  const { targetId, targetName, amount } = parsed;
  const { userId } = context.event.source;

  const transferId = await StoneTransferService.requestTransfer({
    sourceId: userId,
    targetId,
    amount,
    targetName,
  });
  await doTransfer(context, { payload: { transferId } });
}

/** 確定交易 */
export async function doTransfer(
  context: BotContext,
  { payload }: { payload: { transferId?: unknown } }
): Promise<void> {
  const { userId, displayName } = context.event.source;
  const result = await StoneTransferService.confirmTransfer(String(payload.transferId), userId);

  switch (result.status) {
    case "ignored":
      return;
    case "samePlayer":
      await context.replyText(i18n.__("message.trade.mention_invalid"));
      return;
    case "notEnoughMoney":
      await context.replyText(i18n.__("message.trade.transfer_money_not_enough"));
      return;
    case "failed":
      await context.replyText(i18n.__("message.trade.transfer_money_failed"));
      return;
    case "transferred": {
      const { sourceId, targetName, amount } = result.request;
      await notifyUnlocks(context, sourceId, result.unlocked);
      await context.replyText(
        i18n.__("message.trade.transfer_money_success", {
          displayName: displayName ?? "",
          targetDisplayName: targetName,
          amount: humanNumber(amount),
        })
      );
    }
  }
}

export const router = [
  command("market_transfer", /^[./#](轉帳|atm)/i, transferMoney),
  command("market_fast_transfer", /^[./#](快速轉帳|fastatm)/i, doFastTransfer),
];
