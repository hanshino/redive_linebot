import { DefaultLogger } from "../util/Logger";
import { redis } from "../util/redis";
import { redisKeys } from "../util/redisKeys";

/** What this middleware uses of the bot context. */
interface BotContext {
  event: { isText: boolean; source: { userId?: string } };
}

/**
 * 收到用戶訊息時，最快只能每 0.5 秒回覆一次
 */
export async function rateLimit(
  context: BotContext,
  { next }: { next?: unknown }
): Promise<unknown> {
  if (!context.event.isText) return next;
  const userId = String(context.event.source.userId);
  const isSet = await redis.set(redisKeys.rateLimit(userId), 1, {
    expiration: { type: "PX", value: 500 },
    condition: "NX",
  });

  if (isSet === null) {
    DefaultLogger.info(`[rate-limit] ${userId} is rate limited`);
    return undefined;
  }

  return next;
}
