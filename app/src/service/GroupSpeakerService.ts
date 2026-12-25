import { redis } from "../util/redis";

const KEEP_MS = 30 * 60 * 1000;

const speakersKey = (groupId: string): string => `latestGroupUser:${groupId}`;

/** Remembers that a member just caused an event, and forgets those quiet for 30 minutes. */
export async function recordSpeaker(groupId: string, userId: string): Promise<void> {
  const key = speakersKey(groupId);
  await redis.zAdd(key, [{ score: Date.now(), value: userId }]);
  await redis.zRemRangeByScore(key, 0, Date.now() - KEEP_MS);
}

/** The members recorded lately, the most recent last. */
export async function recentSpeakers(groupId: string): Promise<string[]> {
  return await redis.zRange(speakersKey(groupId), 0, -1);
}
