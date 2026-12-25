import axios from "axios";
import { envText } from "./env";
import { errorInfo } from "./errorInfo";
import { DefaultLogger } from "./Logger";

const UMAMI_URL = envText("UMAMI_URL", "");
const UMAMI_WEBSITE_ID = envText("UMAMI_WEBSITE_ID", "");
const UMAMI_HOSTNAME = envText("APP_DOMAIN", "pudding.hanshino.dev");

const USER_AGENT = "Mozilla/5.0 (Linux; x86_64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36";

export interface SourceData {
  sourceType: string;
  groupId?: string;
}

/** 從 context 提取來源資訊 */
export function getSourceData(context: {
  event: { source: { type: string; groupId?: string } };
}): SourceData {
  const { type, groupId } = context.event.source;
  const data: SourceData = { sourceType: type };
  if (type === "group" && groupId !== undefined && groupId !== "") data.groupId = groupId;
  return data;
}

/** Sends one event and does not wait for it; without the Umami settings it does nothing. */
export function track(name: string, url: string, data?: object): void {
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
