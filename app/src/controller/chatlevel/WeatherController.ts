import * as WeatherService from "../../service/chatlevel/ChatWeatherService";
import { generateWeatherBubble } from "../../templates/chatlevel/Weather";
import { getLiffUri } from "../../templates/common";

/** What this command uses of the bot context. */
interface BotContext {
  event: { source: { userId?: string | null } };
  replyText: (message: string) => Promise<unknown>;
  replyFlex: (altText: string, contents: object) => Promise<unknown>;
}

const XP_HISTORY_LIFF_PATH = "/prestige";

export async function showToday(context: BotContext): Promise<unknown> {
  const userId = context.event.source.userId ?? "";
  if (userId === "") {
    return await context.replyText("獲取失敗，無法辨識用戶");
  }
  const { weather, ...status } = await WeatherService.getTodayStatus(userId);
  if (!weather) {
    return await context.replyText("今日天氣觀測暫停");
  }
  const bubble = generateWeatherBubble({
    ...status,
    weather,
    liffUri: getLiffUri("full", XP_HISTORY_LIFF_PATH),
  });
  return await context.replyFlex("今日天氣", bubble);
}
