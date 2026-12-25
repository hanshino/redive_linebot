import { redis as redisModule } from "../../util/redis";
import { redisKeys } from "../../util/redisKeys";
import { rateLimit } from "../rateLimit";

const redis = jest.mocked(redisModule);
const next = Symbol("next");

const message = (source: { userId?: string; groupId?: string; roomId?: string }) => ({
  event: { isText: true, source },
});

beforeEach(() => {
  jest.clearAllMocks();
  redis.set.mockResolvedValue("OK");
});

test("limits a player by their own id", async () => {
  expect(await rateLimit(message({ userId: "U1", groupId: "C1" }), { next })).toBe(next);
  expect(redis.set.mock.calls[0]?.[0]).toBe(redisKeys.rateLimit("U1"));

  redis.set.mockResolvedValue(null);
  expect(await rateLimit(message({ userId: "U1", groupId: "C1" }), { next })).toBeUndefined();
});

test("limits members without a user id per chat, not all together", async () => {
  await rateLimit(message({ groupId: "C1" }), { next });
  await rateLimit(message({ roomId: "R1" }), { next });

  expect(redis.set.mock.calls.map(([key]) => key)).toEqual([
    redisKeys.rateLimit("C1"),
    redisKeys.rateLimit("R1"),
  ]);
});
