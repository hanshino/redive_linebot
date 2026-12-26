import * as InventoryService from "../../service/inventory/InventoryService";
import * as StoneLedger from "../../service/stone/StoneLedger";
import * as i18n from "../../util/i18n";
import { command } from "../command/tracked";

/** What these commands use of the bot context. */
interface BotContext {
  event: { source: { userId: string } };
  replyText: (message: string) => unknown;
}

export const router = [
  command("status_godstone", /^[.#/](my[-_]?money|我的錢錢|我的女神石)$/, godStone),
  command("status_character", /^[.#/](my[-_]?character|我的角色|我的角色數量)$/, ownCharacter),
];

/** 查詢我的女神石 */
async function godStone(context: BotContext): Promise<void> {
  const amount = await StoneLedger.getBalance(context.event.source.userId);
  await context.replyText(i18n.__("message.user_own_god_stone", { god_stone: amount }));
}

/** 查詢我擁有的角色數量 */
async function ownCharacter(context: BotContext): Promise<void> {
  const items = await InventoryService.listOwnedItems(context.event.source.userId);
  await context.replyText(
    i18n.__("message.user_own_character_count", { character_count: items.length })
  );
}
