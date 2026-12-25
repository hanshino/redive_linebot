import { generateManagePlaceBubble } from "../../templates/application/Admin";
import { getLiffUri } from "../../templates/common";

interface BotContext {
  replyFlex: (altText: string, contents: object) => Promise<unknown>;
}

export async function showManagePlace(context: BotContext): Promise<void> {
  await context.replyFlex("管理員頁面", generateManagePlaceBubble(getLiffUri("default")));
}
