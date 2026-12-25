import * as Inventory from "../../src/model/application/Inventory";
import * as UserModel from "../../src/model/application/UserModel";
import * as GachaRankService from "../../src/service/GachaRankService";
import * as ProfileService from "../../src/service/ProfileService";
import { redis } from "../../src/util/redis";

describe("GachaRankService.getPublicCollectedRank", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(Inventory, "countItemsByUser").mockResolvedValue([{ userId: "Utop", cnt: 99 }]);
    jest.spyOn(ProfileService, "fetchLineDisplayName").mockResolvedValue("Name");
    jest.spyOn(UserModel, "getProfiles").mockResolvedValue(new Map());
  });

  it("counts the ten biggest collections and caches them for an hour", async () => {
    jest.mocked(redis.get).mockResolvedValue(null);

    await expect(GachaRankService.getPublicCollectedRank(0)).resolves.toEqual([
      { displayName: "Name", cnt: 99, pictureUrl: null },
    ]);

    expect(Inventory.countItemsByUser).toHaveBeenCalledWith({ direction: "desc", limit: 10 });
    expect(redis.set).toHaveBeenCalledWith(
      "gacha:rank:0",
      JSON.stringify([{ userId: "Utop", cnt: 99, displayName: "Name" }]),
      { expiration: { type: "EX", value: 3600 } }
    );
  });

  it("answers from the cache of the same ranking", async () => {
    jest
      .mocked(redis.get)
      .mockResolvedValue(JSON.stringify([{ userId: "Ulow", cnt: 1, displayName: "Low" }]));

    await expect(GachaRankService.getPublicCollectedRank(1)).resolves.toEqual([
      { displayName: "Low", cnt: 1, pictureUrl: null },
    ]);

    expect(redis.get).toHaveBeenCalledWith("gacha:rank:1");
    expect(Inventory.countItemsByUser).not.toHaveBeenCalled();
  });
});
