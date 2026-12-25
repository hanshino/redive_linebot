import { redis } from "./redis";

export interface PeopleCount {
  onlineCount: string | 0;
  speakTimes: string | 0;
}

export const recordSign = (sign: string): void => {
  void redis.incr(`SignRecord_${sign}`);
};

export const recordPeople = (context: { event: { source: { userId?: string } } }): void => {
  const { userId } = context.event.source;
  const current = minuteKey(new Date());
  const personKey = `PersonTraffic_${String(userId)}_${current}`;

  void redis.incr(`SpeakTimes_${current}`);
  void redis
    .set(personKey, 1, { expiration: { type: "EX", value: 86400 }, condition: "NX" })
    .then(isFirst => {
      void redis.incr(isFirst === null ? personKey : `OnlinePeople_${current}`);
    });
};

export const getSignData = async (): Promise<(string | null)[]> =>
  await redis.mGet(await redis.keys("SignRecord_*"));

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
