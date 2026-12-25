import { redis } from "./redis";

// LINE reply tokens are valid for ~60 seconds. We keep newest 5 per source and
// drop anything older than 55s so we never hand out an about-to-expire token.
export const KEY = (sourceId: string): string => `REPLY_TOKEN_QUEUE_${sourceId}`;
export const FRESHNESS_MS = 55000;
export const KEEP_NEWEST = 5;

type Maybe = string | null | undefined;
const isBlank = (value: Maybe): value is "" | null | undefined =>
  value === undefined || value === null || value === "";

export async function saveToken(sourceId: Maybe, token: Maybe, timestamp?: number): Promise<void> {
  if (isBlank(sourceId) || isBlank(token)) return;
  const score = timestamp !== undefined && Number.isFinite(timestamp) ? timestamp : Date.now();
  const key = KEY(sourceId);
  await redis.zAdd(key, { score, value: token });
  await redis.zRemRangeByRank(key, 0, -(KEEP_NEWEST + 1));
  await redis.zRemRangeByScore(key, 0, score - FRESHNESS_MS);
  await redis.expire(key, Math.ceil(FRESHNESS_MS / 1000));
}

export async function pullFreshToken(sourceId: Maybe): Promise<string | null> {
  if (isBlank(sourceId)) return null;
  const key = KEY(sourceId);
  const min = Date.now() - FRESHNESS_MS;
  const fresh = await redis.zRangeByScore(key, min, "+inf");
  const token = fresh.at(-1);
  if (token === undefined) return null;
  await redis.zRem(key, token);
  return token;
}
