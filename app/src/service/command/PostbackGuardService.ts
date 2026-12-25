import { redis } from "../../util/redis";
import { redisKeys } from "../../util/redisKeys";

/**
 * 限制每位使用者在 cooldown 秒內不能連續重複同一個 postback 動作。
 * @returns false when the player did the same thing a moment ago
 */
export async function claimPostback(
  userId: string,
  action: string,
  cooldownSeconds: number
): Promise<boolean> {
  const reply = await redis.set(redisKeys.postbackCooldown(userId, action), 1, {
    expiration: { type: "EX", value: cooldownSeconds },
    condition: "NX",
  });
  return reply !== null;
}
