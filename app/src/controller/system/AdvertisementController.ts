import minimist from "minimist";
import { text } from "../../lib/bot";
import * as AdvertisementService from "../../service/system/AdvertisementService";
import * as i18n from "../../util/i18n";
import { DefaultLogger } from "../../util/Logger";

/** What this command uses of the bot context. */
interface BotContext {
  state: { isAdmin?: boolean };
  event: { source: { type: string }; message: { text: string } };
  replyText: (message: string) => unknown;
}

export const router = [text(/^\/addad/, addAdvertisement)];

/** 新增廣告 */
async function addAdvertisement(context: BotContext): Promise<void> {
  // 僅限於管理員
  if (context.state.isAdmin === false && context.event.source.type === "user") {
    return;
  }

  const input = context.event.message.text;
  const options: Record<string, unknown> = minimist(input.split(" "));
  const { senderName, senderIcon, title = "未指定" } = options;
  const [message] = /{.*?}/s.exec(input) ?? [];

  if (message === undefined) {
    await context.replyText(i18n.__("message.advertisement.add_usage"));
    return;
  }

  const ad = await AdvertisementService.addAdvertisement({
    message: JSON.stringify(parseMessage(message)),
    title,
    senderName,
    senderIcon,
  });

  await context.replyText(
    i18n.__("message.advertisement.add_success", {
      title: ad.title,
      id: ad.id,
      senderName: textOr(ad.sender_name, "未指定"),
      senderIcon: textOr(ad.sender_iconUrl, "未更換"),
    })
  );
}

function textOr(value: string | null, fallback: string): string {
  return value === null || value === "" ? fallback : value;
}

function parseMessage(rawMessage: string): unknown[] {
  let message: unknown;
  try {
    message = JSON.parse(rawMessage);
  } catch (e) {
    DefaultLogger.info("[addad] not JSON, stored as a text message", e);
    message = { type: "text", text: rawMessage };
  }

  return Array.isArray(message) ? message : [message];
}
