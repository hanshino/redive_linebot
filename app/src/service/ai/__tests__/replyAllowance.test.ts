import { createReplyAllowance, MAX_REPLIES, PERIOD_SECONDS } from "../replyAllowance";

/** A Redis that counts, with `now` as its clock. */
function makeRedis() {
  const counts = new Map<string, { value: number; expiresAt: number }>();
  const redis = {
    now: 0,
    live(key: string) {
      const entry = counts.get(key);
      return entry && entry.expiresAt > redis.now ? entry : undefined;
    },
    get: (key: string) => Promise.resolve(redis.live(key)?.value.toString() ?? null),
    incr: (key: string) => {
      const entry = redis.live(key) ?? { value: 0, expiresAt: Infinity };
      entry.value += 1;
      counts.set(key, entry);
      return Promise.resolve(entry.value);
    },
    expire: (key: string, seconds: number) => {
      const entry = redis.live(key);
      if (entry?.expiresAt === Infinity) entry.expiresAt = redis.now + seconds * 1000;
      return Promise.resolve(1);
    },
    pTTL: (key: string) => Promise.resolve((redis.live(key)?.expiresAt ?? -2) - redis.now),
  };
  return redis;
}

async function spendAll(allowance: ReturnType<typeof createReplyAllowance>) {
  for (let count = 0; count < MAX_REPLIES; count++) {
    expect(await allowance.check("U1")).toEqual({ allowed: true });
    await allowance.spend("U1");
  }
}

test("after ten replies, says when there are more, once", async () => {
  const allowance = createReplyAllowance({ redisClient: makeRedis() });
  await spendAll(allowance);

  expect(await allowance.check("U1")).toEqual({ allowed: false, until: expect.any(Date) });
  expect(await allowance.check("U1")).toEqual({ allowed: false, until: null });
  expect(await allowance.check("U2")).toEqual({ allowed: true });
});

test("the period runs from the first reply, and a refusal does not extend it", async () => {
  const redis = makeRedis();
  const allowance = createReplyAllowance({ redisClient: redis });
  await spendAll(allowance);
  redis.now = PERIOD_SECONDS * 1000 - 1;
  expect(await allowance.check("U1")).toMatchObject({ allowed: false });

  redis.now += 1;

  expect(await allowance.check("U1")).toEqual({ allowed: true });
});
