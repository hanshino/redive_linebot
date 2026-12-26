import { redis } from "../../util/redis";
import { redisKeys } from "../../util/redisKeys";

const REMIND_AFTER_SECONDS = 180 * 24 * 60 * 60;

export const PRIVACY_NOTICE = "（先說一聲：跟我聊天的內容會交給 Google 的 AI 處理，別傳個資喔）";

/** Whether to show the notice to a player now: the first time, and again after half a year. */
export async function claimPrivacyNotice(userId: string): Promise<boolean> {
  const isSet = await redis.set(redisKeys.aiPrivacyNotice(userId), 1, {
    expiration: { type: "EX", value: REMIND_AFTER_SECONDS },
    condition: "NX",
  });
  return isSet !== null;
}
