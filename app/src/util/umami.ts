import { createHmac } from "node:crypto";
import axios from "axios";
import { envText } from "./env";
import { errorInfo } from "./errorInfo";
import { DefaultLogger } from "./Logger";

const UMAMI_URL = envText("UMAMI_URL", "");
const UMAMI_WEBSITE_ID = envText("UMAMI_WEBSITE_ID", "");
const UMAMI_HOSTNAME = envText("APP_DOMAIN", "pudding.hanshino.dev");

const USER_AGENT = "Mozilla/5.0 (Linux; x86_64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36";

export type EventData = Record<string, string | number | boolean>;

/** What an event says about where it came from. */
interface BotContext {
  event: { source?: { type: string; userId?: string; groupId?: string } | null };
}

/**
 * Stands in for a LINE id: the same id always gives the same value, and nobody without the channel
 * secret can get the id back or recognise it.
 */
function pseudonym(id: string): string {
  return createHmac("sha256", envText("LINE_CHANNEL_SECRET", ""))
    .update(`umami:${id}`)
    .digest("hex")
    .slice(0, 32);
}

/**
 * Records that something of the bot was used. The player is the Umami session (so that people can
 * be counted) and the group a `group` property, both under a pseudonym.
 */
export function trackBot(context: BotContext, name: string, data: EventData = {}): void {
  const { type = "unknown", userId = "", groupId = "" } = context.event.source ?? {};
  send(
    name,
    `/bot/${name}`,
    { ...data, sourceType: type, ...(groupId === "" ? {} : { group: pseudonym(groupId) }) },
    userId === "" ? undefined : pseudonym(userId)
  );
}

/** Sends one event and does not wait for it; without the Umami settings it does nothing. */
function send(name: string, url: string, data: EventData, id?: string): void {
  if (UMAMI_URL === "" || UMAMI_WEBSITE_ID === "") return;

  axios
    .post(
      `${UMAMI_URL}/api/send`,
      {
        type: "event",
        payload: {
          hostname: UMAMI_HOSTNAME,
          language: "zh-TW",
          screen: "1920x1080",
          title: "RediveLineBot",
          referrer: "",
          website: UMAMI_WEBSITE_ID,
          url: `https://${UMAMI_HOSTNAME}${url}`,
          name,
          data,
          id,
        },
      },
      {
        headers: {
          "Content-Type": "application/json",
          "User-Agent": USER_AGENT,
        },
      }
    )
    .catch((error: unknown) => {
      DefaultLogger.error("[umami] send failed:", errorInfo(error).message);
    });
}
