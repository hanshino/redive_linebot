import config from "config";
import { genActionBubble, genLinkMenu, getLiffUri } from "../../templates/common";
import { DefaultLogger } from "../../util/Logger";
import * as traffic from "../../util/traffic";

/** What these commands use of the bot context. */
interface BotContext {
  event: {
    source: object;
    message: { mention?: { mentionees: { userId?: string }[] } };
  };
  state: object;
  replyText: (message: string) => unknown;
  replyFlex: (altText: string, contents: object) => unknown;
}

export async function showState(context: BotContext): Promise<void> {
  await context.replyText(JSON.stringify(context.state));
}

export async function showSource(context: BotContext): Promise<void> {
  await context.replyText(JSON.stringify(context.event.source));
}

export async function showMention(context: BotContext): Promise<void> {
  const { mention } = context.event.message;
  if (!mention) throw new TypeError("The message mentions nobody");
  await context.replyText(mention.mentionees.map(({ userId }) => userId).join("\n"));
}

export function resetState(context: { resetState: () => void }): void {
  context.resetState();
}

/** Only for the log: the chat gets no answer. */
export async function logSignTraffic(): Promise<void> {
  DefaultLogger.info("[traffic] signs", await traffic.getSignData());
}

/** Only for the log: the chat gets no answer. */
export async function logPeopleTraffic(): Promise<void> {
  DefaultLogger.info("[traffic] people", await traffic.getPeopleData());
}

export async function showPrestigeEntry(context: BotContext): Promise<void> {
  const bubble = genActionBubble({
    icon: "🪄",
    title: "轉生入口",
    subtitle: "Lv.100 後挑戰試煉、選祝福",
    url: getLiffUri("full", "/prestige"),
    theme: "indigo",
    cta: "前往",
  });
  await context.replyFlex("轉生入口", bubble);
}

export async function showLinks(context: BotContext): Promise<void> {
  const liffUri = getLiffUri("full");
  const bubble = genLinkMenu({
    title: "🔗 實用連結",
    subtitle: "快速前往常用功能",
    items: [
      { icon: "🏠", title: "首頁", subtitle: "主選單總覽", url: liffUri, theme: "indigo" },
      {
        icon: "🏆",
        title: "排行榜",
        subtitle: "活躍度與戰力榜",
        url: `${liffUri}/rankings`,
        theme: "amber",
      },
      {
        icon: "📑",
        title: "指令集",
        subtitle: "完整指令手冊",
        url: `${liffUri}/panel/manual`,
        theme: "indigo",
      },
      {
        icon: "📰",
        title: "巴哈更新",
        subtitle: "官方公告討論串",
        url: config.get<string>("links.bahamut"),
        theme: "cyan",
      },
      {
        icon: "💻",
        title: "GitHub",
        subtitle: "原始碼與回報",
        url: config.get<string>("links.github"),
        theme: "slate",
      },
    ],
  });
  await context.replyFlex("實用連結", bubble);
}
