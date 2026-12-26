import config from "config";
import { genEntryCard, genLinkMenu, getLiffUri } from "../../templates/common";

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

export async function showPrestigeEntry(context: BotContext): Promise<void> {
  const bubble = genEntryCard({
    art: "pageXp.png",
    title: "轉生入口",
    subtitle: "Lv.100 後挑戰試煉、選祝福",
    url: getLiffUri("full", "/prestige"),
    cta: "前往轉生",
  });
  await context.replyFlex("轉生入口", bubble);
}

export async function showLinks(context: BotContext): Promise<void> {
  const liffUri = getLiffUri("full");
  const bubble = genLinkMenu({
    title: "實用連結",
    items: [
      { icon: "house", title: "首頁", subtitle: "主選單總覽", url: liffUri },
      {
        icon: "trophy",
        title: "排行榜",
        subtitle: "活躍度與戰力榜",
        url: `${liffUri}/rankings`,
      },
      {
        icon: "book-open",
        title: "指令集",
        subtitle: "完整指令手冊",
        url: `${liffUri}/panel/manual`,
      },
      {
        icon: "newspaper",
        title: "巴哈更新",
        subtitle: "官方公告討論串",
        url: config.get<string>("links.bahamut"),
      },
      {
        icon: "github",
        title: "GitHub",
        subtitle: "原始碼與回報",
        url: config.get<string>("links.github"),
      },
    ],
  });
  await context.replyFlex("實用連結", bubble);
}
