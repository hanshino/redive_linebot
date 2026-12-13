// GachaBanner.allWithCharacterIds — one extra query attaches characterIds to every banner.

const GachaBanner = require("../../src/model/princess/GachaBanner");

describe("GachaBanner.allWithCharacterIds", () => {
  afterEach(() => jest.restoreAllMocks());

  it("groups character ids by banner and defaults to an empty list", async () => {
    jest.spyOn(GachaBanner, "all").mockResolvedValue([{ id: 1 }, { id: 2 }]);
    const query = {
      whereIn: jest.fn(() => query),
      select: jest.fn().mockResolvedValue([
        { banner_id: 1, character_id: 10 },
        { banner_id: 1, character_id: 11 },
      ]),
    };
    const connection = jest.fn(() => query);
    jest.spyOn(GachaBanner, "connection", "get").mockReturnValue(connection);

    const out = await GachaBanner.allWithCharacterIds({ order: [] });

    expect(GachaBanner.all).toHaveBeenCalledWith({ order: [] });
    expect(connection).toHaveBeenCalledWith("gacha_banner_characters");
    expect(query.whereIn).toHaveBeenCalledWith("banner_id", [1, 2]);
    expect(out).toEqual([
      { id: 1, characterIds: [10, 11] },
      { id: 2, characterIds: [] },
    ]);
  });

  it("skips the character query when there are no banners", async () => {
    jest.spyOn(GachaBanner, "all").mockResolvedValue([]);
    const connection = jest.fn();
    jest.spyOn(GachaBanner, "connection", "get").mockReturnValue(connection);

    expect(await GachaBanner.allWithCharacterIds()).toEqual([]);
    expect(connection).not.toHaveBeenCalled();
  });
});
