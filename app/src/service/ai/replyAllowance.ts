import { redis } from "../../util/redis";
import { redisKeys } from "../../util/redisKeys";

/**
 * How many AI replies one player gets, in groups and private chat together, from the first one
 * until the period is over. All players share 500 requests a day.
 */
export const MAX_REPLIES = 10;
export const PERIOD_SECONDS = 3 * 60 * 60;

export type Allowance =
  | { allowed: true }
  /** `until` is when there are replies again; null when the player was told already. */
  | { allowed: false; until: Date | null };

export interface ReplyAllowance {
  check: (id: string) => Promise<Allowance>;
  /** Counts one reply. */
  spend: (id: string) => Promise<void>;
}

/** What the allowance uses of the Redis client. */
interface RedisCounter {
  get: (key: string) => Promise<string | null>;
  incr: (key: string) => Promise<number>;
  expire: (key: string, seconds: number, mode: "NX") => Promise<unknown>;
  pTTL: (key: string) => Promise<number>;
}

export function createReplyAllowance({
  redisClient = redis,
}: { redisClient?: RedisCounter } = {}): ReplyAllowance {
  return {
    async check(id) {
      const key = redisKeys.aiReplyCount(id);
      if (Number((await redisClient.get(key)) ?? 0) < MAX_REPLIES) return { allowed: true };

      // The first refusal is counted too: that is how a later one knows the player was told.
      const [count, ttl] = await Promise.all([redisClient.incr(key), redisClient.pTTL(key)]);
      const isFirst = count === MAX_REPLIES + 1 && ttl > 0;
      return { allowed: false, until: isFirst ? new Date(Date.now() + ttl) : null };
    },

    async spend(id) {
      const key = redisKeys.aiReplyCount(id);
      await redisClient.incr(key);
      await redisClient.expire(key, PERIOD_SECONDS, "NX");
    },
  };
}

export const defaultReplyAllowance = createReplyAllowance();
