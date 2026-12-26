import { chunk } from "lodash";
import * as GodStoneShopService from "../../service/stone/GodStoneShopService";
import { genShopItem } from "../../templates/stone/GodStoneShop";
import * as i18n from "../../util/i18n";
import { command } from "../command/tracked";

/** What this command uses of the bot context. */
interface BotContext {
  replyText: (message: string) => unknown;
  replyFlex: (altText: string, contents: object) => unknown;
}

const BUBBLES_PER_CAROUSEL = 10;

async function showStoneShop(context: BotContext): Promise<void> {
  const items = await GodStoneShopService.listItems();
  if (items.length === 0) {
    await context.replyText(i18n.__("message.god_stone_shop_empty"));
    return;
  }

  const bubbles = items.map(item => genShopItem({ ...item, image: item.itemImage }));
  for (const contents of chunk(bubbles, BUBBLES_PER_CAROUSEL)) {
    await context.replyFlex(`女神石兌換商店：${String(contents.length)} 項商品`, {
      type: "carousel",
      contents,
    });
  }
}

export const router = [command("godstone_shop", /^[.#]轉蛋(兌換|商店)/, showStoneShop)];
