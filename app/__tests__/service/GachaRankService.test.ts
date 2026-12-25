import * as Inventory from "../../src/model/application/Inventory";
import * as GachaRankService from "../../src/service/GachaRankService";
import * as ProfileService from "../../src/service/ProfileService";
import { redis } from "../../src/util/redis";

const TOP_TEN = JSON.stringify([{ userId: "Utop", cnt: 99, displayName: "Top" }]);
const EVERYONE = [
  { userId: "Utop", cnt: 99 },
  { userId: "Ulow", cnt: 3 },
];

describe("GachaRankService.getCollectedRank", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(Inventory, "countItemsByUser").mockResolvedValue(EVERYONE);
    jest.spyOn(ProfileService, "fetchLineDisplayName").mockResolvedValue("Name");
  });

  it("counts again, past a cached ranking, when the caller turns the cache off", async () => {
    jest.mocked(redis.get).mockResolvedValue(TOP_TEN);

    const rank = await GachaRankService.getCollectedRank({
      type: 0,
      limit: 0,
      showName: false,
      cache: false,
    });

    expect(rank).toEqual(EVERYONE);
    expect(redis.get).not.toHaveBeenCalled();
    expect(redis.set).not.toHaveBeenCalled();
  });

  it("keeps rankings of different sizes under different keys", async () => {
    jest.mocked(redis.get).mockResolvedValue(null);

    await GachaRankService.getCollectedRank({ type: 0 });
    await GachaRankService.getCollectedRank({ type: 0, limit: 0, showName: false });

    const keys = jest.mocked(redis.set).mock.calls.map(([key]) => key);
    expect(new Set(keys).size).toBe(2);
  });

  it("answers from the cache for the same request", async () => {
    jest.mocked(redis.get).mockResolvedValue(TOP_TEN);

    await expect(GachaRankService.getCollectedRank({ type: 0 })).resolves.toEqual(
      JSON.parse(TOP_TEN)
    );
    expect(Inventory.countItemsByUser).not.toHaveBeenCalled();
  });
});
