import * as InventoryService from "../../service/inventory/InventoryService";
import * as StoneLedgerService from "../../service/stone/StoneLedgerService";
import { getLiffUri } from "../../templates/common";
import * as StoneBalance from "../../templates/stone/StoneBalance";
import * as i18n from "../../util/i18n";
import { command } from "../common/tracked";

/** What these commands use of the bot context. */
interface BotContext {
  event: { source: { userId: string } };
  replyText: (message: string) => unknown;
  replyFlex: (altText: string, contents: object) => unknown;
}

export const router = [
  command("status_godstone", /^[.#/](my[-_]?money|我的錢錢|我的女神石|(女神石)?帳本)$/, godStone),
  command("status_character", /^[.#/](my[-_]?character|我的角色|我的角色數量)$/, ownCharacter),
];

/** 查詢我的女神石 */
async function godStone(context: BotContext): Promise<void> {
  const balance = await StoneLedgerService.getBalance(context.event.source.userId);
  await context.replyFlex(
    `你有 ${balance.toLocaleString("en-US")} 女神石`,
    StoneBalance.build({ balance, liffUri: getLiffUri("full", "/stones") })
  );
}

/** 查詢我擁有的角色數量 */
async function ownCharacter(context: BotContext): Promise<void> {
  const items = await InventoryService.listOwnedItems(context.event.source.userId);
  await context.replyText(
    i18n.__("message.user_own_character_count", { character_count: items.length })
  );
}
