import * as Manual from "../../../handler/Manual";
import { redis as redisClient } from "../../../util/redis";
import { throughApi } from "../../../../__tests__/helpers/throughApi";

jest.mock("../../../util/redis", () => ({
  redis: {
    keys: jest.fn(),
    get: jest.fn(),
  },
}));

const redis = jest.mocked(redisClient);
const ManualHandler = throughApi(Manual);

function mockRes() {
  return {
    status: jest.fn().mockReturnThis(),
    json: jest.fn().mockReturnThis(),
    set: jest.fn().mockReturnThis(),
  };
}

describe("ManualHandler.show", () => {
  beforeEach(() => jest.clearAllMocks());

  it("returns aliases from redis with the prefix stripped, plus gacha costs", async () => {
    const store: Record<string, string | null> = {
      "alias:抽": "#抽",
      "alias:爆": "#消耗抽",
      "alias:壞": null,
    };
    redis.keys.mockResolvedValue(Object.keys(store));
    redis.get.mockImplementation(key => Promise.resolve(store[String(key)] ?? null));
    const res = mockRes();

    await ManualHandler.show({}, res);

    expect(redis.keys).toHaveBeenCalledWith("alias:*");
    const body = res.json.mock.calls[0][0];
    expect(body.aliases).toHaveLength(2);
    expect(body.aliases).toEqual(
      expect.arrayContaining([
        { alias: "抽", command: "#抽" },
        { alias: "爆", command: "#消耗抽" },
      ])
    );
    expect(body.gacha).toEqual({ pickupCost: 1500, ensureCost: 3000 });
    expect(res.status).not.toHaveBeenCalled();
  });

  it("returns an empty alias list when none are set", async () => {
    redis.keys.mockResolvedValue([]);
    const res = mockRes();

    await ManualHandler.show({}, res);

    expect(res.json.mock.calls[0][0].aliases).toEqual([]);
  });

  it("answers 500 instead of an empty list when redis fails", async () => {
    redis.keys.mockRejectedValue(new Error("down"));
    const res = mockRes();

    await ManualHandler.show({}, res);

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json.mock.calls[0][0]).not.toHaveProperty("aliases");
  });
});
