import * as YearRecapTemplate from "../../templates/application/YearRecap";

/** What this command uses of the bot context. */
interface BotContext {
  replyFlex: (altText: string, contents: object) => unknown;
}

// Safe to send into a group: the card is only a doorway, every personal number stays in LIFF.
export async function showEntry(context: BotContext): Promise<void> {
  await context.replyFlex("年度回顧", YearRecapTemplate.generateEntryBubble());
}
