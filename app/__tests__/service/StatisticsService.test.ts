import * as Statistics from "../../src/model/application/Statistics";
import { getBotStatistics } from "../../src/service/StatisticsService";
import { redis } from "../../src/util/redis";

describe("StatisticsService.getBotStatistics", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(redis.get).mockResolvedValue(null);
    jest.spyOn(Statistics, "countGuilds").mockResolvedValue(1);
    jest.spyOn(Statistics, "countUsers").mockResolvedValue(2);
    jest.spyOn(Statistics, "countCustomerOrders").mockResolvedValue(3);
    jest.spyOn(Statistics, "sumSpeakTimes").mockResolvedValue("4");
    jest.spyOn(Statistics, "sumTextEvents").mockResolvedValue("5");
  });

  it("caches every count for an hour, so none outlives its day", async () => {
    await expect(getBotStatistics()).resolves.toMatchObject({
      GuildCount: 1,
      UserCount: 2,
      CustomerOrderCount: 3,
      TotalSpeakTimes: 9,
    });

    const stored = jest.mocked(redis.set).mock.calls;
    expect(new Set(stored.map(([key]) => key))).toEqual(
      new Set([
        "stats:custom-command-count",
        "stats:guild-count",
        "stats:speak-count",
        "stats:user-count",
      ])
    );
    for (const [, , options] of stored) {
      expect(options).toEqual({ expiration: { type: "EX", value: 3600 } });
    }
  });
});
