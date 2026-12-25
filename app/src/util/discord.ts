import axios from "axios";
import { DefaultLogger } from "./Logger";

export interface WebhookMessage {
  content: string;
  username?: string | undefined;
  avatar_url?: string | undefined;
}

// Only real Discord webhook URLs: the bot must never POST to an arbitrary URL a user supplies.
const DISCORD_WEBHOOK =
  /^https:\/\/(?:canary\.|ptb\.)?(?:discord|discordapp)\.com\/api\/webhooks\/\d+\/[\w-]+$/;

const isValid = (url: unknown): url is string =>
  typeof url === "string" && DISCORD_WEBHOOK.test(url);

/** 發送webhook訊息. Resolves to whether Discord took it; it never rejects. */
async function send(url: unknown, message: WebhookMessage): Promise<boolean> {
  if (!isValid(url)) return false;
  const params = new URLSearchParams();
  // An undefined field goes out as the text "undefined", as it always has.
  for (const [key, value] of Object.entries(message)) params.append(key, String(value));

  try {
    await axios.post(url, params, {
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
    });
    return true;
  } catch (error) {
    DefaultLogger.error(error);
    return false;
  }
}

export const webhook = {
  isValid,
  send,
  test: (url: unknown): Promise<boolean> =>
    send(url, { content: "Webhook 連動測試", username: "Re:Dive 機器人" }),
};
