import { text } from "../../lib/bot";
import * as PublicMarketService from "../../service/market/PublicMarketService";
import type { Summary } from "../../service/market/PublicMarketService";
import { generateMarketBubble } from "../../templates/market/PublicMarket";
import { DefaultLogger } from "../../util/Logger";

/** What this command uses of the bot context. */
interface BotContext {
  event: { source: { userId?: string | null } };
  replyText: (message: string) => unknown;
  replyFlex: (altText: string, contents: object) => unknown;
}

/** 顯示公開市場總覽 */
export async function showMarket(context: BotContext): Promise<void> {
  const { userId } = context.event.source;
  if (userId === undefined || userId === null || userId === "") return;

  let summary: Summary;
  try {
    summary = await PublicMarketService.getSummary(userId);
  } catch (e) {
    DefaultLogger.error(e);
    await context.replyText("市場現在有點忙，等一下再試試");
    return;
  }

  await context.replyFlex(
    `公開市場：我的開放委託 ${String(summary.myOpenCount)} / ${String(summary.maxOpen)}`,
    generateMarketBubble(summary)
  );
}

export const router = [text(/^[./#](市場|market)$/i, showMarket)];
