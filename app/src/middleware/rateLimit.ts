import { DefaultLogger } from "../util/Logger";
import { redis } from "../util/redis";
import { redisKeys } from "../util/redisKeys";

/** What this middleware uses of the bot context. */
interface BotContext {
  event: { isText: boolean; source: { userId?: string; groupId?: string; roomId?: string } };
}

/**
 * 收到用戶訊息時，最快只能每 0.5 秒回覆一次
 */
export async function rateLimit(
  context: BotContext,
  { next }: { next?: unknown }
): Promise<unknown> {
  if (!context.event.isText) return next;
  const { userId, groupId, roomId } = context.event.source;
  // LINE leaves the user id out for some members: those share the limit of their chat.
  const id = userId ?? groupId ?? roomId;
  if (id === undefined) return next;
  const isSet = await redis.set(redisKeys.rateLimit(id), 1, {
    expiration: { type: "PX", value: 500 },
    condition: "NX",
  });

  if (isSet === null) {
    DefaultLogger.info(`[rate-limit] ${id} is rate limited`);
    return undefined;
  }

  return next;
}
