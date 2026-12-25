import { redis } from "./redis";

export interface PeopleCount {
  onlineCount: string | 0;
  speakTimes: string | 0;
}

/** A per-minute counter is read for three minutes; after an hour nothing asks for it. */
const MINUTE_COUNTER_TTL_SEC = 60 * 60;

function countMinute(key: string): void {
  void redis.incr(key);
  void redis.expire(key, MINUTE_COUNTER_TTL_SEC);
}

export const recordSign = (sign: string): void => {
  void redis.incr(`SignRecord_${sign}`);
};

export const recordPeople = (context: { event: { source: { userId?: string } } }): void => {
  const { userId } = context.event.source;
  const current = minuteKey(new Date());
  const personKey = `PersonTraffic_${String(userId)}_${current}`;

  countMinute(`SpeakTimes_${current}`);
  void redis
    .set(personKey, 1, { expiration: { type: "EX", value: 86400 }, condition: "NX" })
    .then(isFirst => {
      if (isFirst === null) void redis.incr(personKey);
      else countMinute(`OnlinePeople_${current}`);
    });
};

export const getSignData = async (): Promise<(string | null)[]> => {
  const keys = await redis.keys("SignRecord_*");
  // MGET with no key is an error.
  return keys.length === 0 ? [] : await redis.mGet(keys);
};

/** The current minute and the two before it, newest first. */
export const getPeopleData = async (): Promise<PeopleCount[]> => {
  const now = Date.now();
  return await Promise.all(
    [0, 60, 120].map(seconds => peopleAt(minuteKey(new Date(now - seconds * 1000))))
  );
};

async function peopleAt(minute: string): Promise<PeopleCount> {
  const [online, speak] = await Promise.all([
    redis.get(`OnlinePeople_${minute}`),
    redis.get(`SpeakTimes_${minute}`),
  ]);
  return { onlineCount: countOrZero(online), speakTimes: countOrZero(speak) };
}

const countOrZero = (count: string | null): string | 0 =>
  count === null || count === "" ? 0 : count;

const minuteKey = (time: Date): string =>
  [time.getFullYear(), time.getMonth(), time.getDate(), time.getHours(), time.getMinutes()].join(
    ""
  );
