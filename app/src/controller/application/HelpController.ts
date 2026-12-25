import config from "config";
import { getLiffUri } from "../../templates/common";
import { generateWelcomeBubble } from "../../templates/common/welcome";

interface BotContext {
  replyFlex: (altText: string, contents: object) => Promise<unknown>;
}

function configNumber(key: string): number {
  const value = config.get<unknown>(key);
  if (typeof value !== "number") throw new TypeError(`config ${key} must be a number`);
  return value;
}

function configText(key: string): string {
  const value = config.get<unknown>(key);
  if (typeof value !== "string") throw new TypeError(`config ${key} must be text`);
  return value;
}

/** 使用說明: also what the bot says when it is added as a friend or to a room. */
export async function showHelp(context: BotContext): Promise<void> {
  const bubble = generateWelcomeBubble({
    availableFunds: configNumber("app.funds.available"),
    serverFunds: configNumber("app.funds.server"),
    homeUri: getLiffUri("full"),
    manualUri: `${getLiffUri("tall")}/panel/manual`,
    github: { color: configText("color.github"), uri: configText("links.github") },
    bahamut: { color: configText("color.bahamut"), uri: configText("links.bahamut") },
  });
  await context.replyFlex("布丁機器人使用說明", bubble);
}
