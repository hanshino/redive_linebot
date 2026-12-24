jest.mock("../../../util/redis", () => ({
  keys: jest.fn(),
  get: jest.fn(),
}));

const redis = require("../../../util/redis");
const { throughApi } = require("../../../../__tests__/helpers/throughApi");
const ManualController = { api: throughApi(require("../ManualController").api) };

function mockRes() {
  const res = {};
  res.status = jest.fn(() => res);
  res.json = jest.fn(() => res);
  res.set = jest.fn(() => res);
  return res;
}

describe("ManualController.api.show", () => {
  beforeEach(() => jest.clearAllMocks());

  it("returns aliases from redis with the prefix stripped, plus gacha costs", async () => {
    const store = { "alias:抽": "#抽", "alias:爆": "#消耗抽", "alias:壞": null };
    redis.keys.mockResolvedValue(Object.keys(store));
    redis.get.mockImplementation(async key => store[key]);
    const res = mockRes();

    await ManualController.api.show({}, res);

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

    await ManualController.api.show({}, res);

    expect(res.json.mock.calls[0][0].aliases).toEqual([]);
  });

  it("answers 500 instead of an empty list when redis fails", async () => {
    redis.keys.mockRejectedValue(new Error("down"));
    const res = mockRes();

    await ManualController.api.show({}, res);

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json.mock.calls[0][0]).not.toHaveProperty("aliases");
  });
});
