import { redis } from "../../src/util/redis";
import { getSignData, recordPeople } from "../../src/util/traffic";

// The shared redis mock in setup.js has none of these three.
const incr = jest.fn().mockResolvedValue(1);
const keys = jest.fn();
const mGet = jest.fn();
Object.assign(redis, { incr, keys, mGet });

describe("traffic", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("gives the per-minute counters a lifetime", async () => {
    jest.mocked(redis.set).mockResolvedValue("OK");

    recordPeople({ event: { source: { userId: "U1" } } });
    await new Promise(resolve => setImmediate(resolve));

    const counted = incr.mock.calls.map(([key]: [string]) => key);
    expect(counted).toEqual([
      expect.stringMatching(/^SpeakTimes_/),
      expect.stringMatching(/^OnlinePeople_/),
    ]);
    for (const key of counted) expect(redis.expire).toHaveBeenCalledWith(key, 3600);
  });

  it("reads no sign counter when there is none, instead of an empty MGET", async () => {
    keys.mockResolvedValue([]);

    await expect(getSignData()).resolves.toEqual([]);
    expect(mGet).not.toHaveBeenCalled();
  });

  it("reads the sign counters there are", async () => {
    keys.mockResolvedValue(["SignRecord_a"]);
    mGet.mockResolvedValue(["4"]);

    await expect(getSignData()).resolves.toEqual(["4"]);
  });
});
