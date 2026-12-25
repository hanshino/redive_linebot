import { redis } from "../../src/util/redis";
import { recordPeople } from "../../src/util/traffic";

// The shared redis mock in setup.js has no `incr`.
const incr = jest.fn().mockResolvedValue(1);
Object.assign(redis, { incr });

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
});
