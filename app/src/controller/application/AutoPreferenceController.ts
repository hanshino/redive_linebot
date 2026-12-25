import { genActionBubble, getLiffUri } from "../../templates/common";

/** What this command uses of the bot context. */
interface BotContext {
  replyFlex: (altText: string, contents: object) => Promise<unknown>;
}

/**
 * LINE command handler: /#/.自動設定
 * Replies a Flex button bubble that opens the LIFF AutoSettings page.
 */
export async function showAutoSettings(context: BotContext): Promise<void> {
  const bubble = genActionBubble({
    icon: "⚙️",
    title: "自動設定",
    subtitle: "自動抽卡偏好",
    url: getLiffUri("tall", "/auto/settings"),
    theme: "emerald",
    cta: "開啟設定",
  });
  await context.replyFlex("自動設定", bubble);
}
