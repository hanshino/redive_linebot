// GachaBanner.allWithCharacterIds — one extra query attaches characterIds to every banner.

const { mysql } = require("../../src/util/mysql");
const GachaBanner = require("../../src/model/princess/GachaBanner");

describe("GachaBanner.allWithCharacterIds", () => {
  beforeEach(() => mysql.raw.mockClear());

  it("groups character ids by banner and defaults to an empty list", async () => {
    mysql.raw.mockResolvedValueOnce([[{ id: 1 }, { id: 2 }]]).mockResolvedValueOnce([
      [
        { banner_id: 1, character_id: 10 },
        { banner_id: 1, character_id: 11 },
      ],
    ]);

    const out = await GachaBanner.allWithCharacterIds({
      order: [{ column: "start_at", direction: "desc" }],
    });

    expect(mysql.raw.mock.calls).toEqual([
      ["select * from `gacha_banner` order by `start_at` desc", []],
      [
        "select `banner_id`, `character_id` from `gacha_banner_characters` where `banner_id` in (?, ?)",
        [1, 2],
      ],
    ]);
    expect(out).toEqual([
      { id: 1, characterIds: [10, 11] },
      { id: 2, characterIds: [] },
    ]);
  });

  it("skips the character query when there are no banners", async () => {
    mysql.raw.mockResolvedValueOnce([[]]);

    expect(await GachaBanner.allWithCharacterIds()).toEqual([]);
    expect(mysql.raw).toHaveBeenCalledTimes(1);
    expect(mysql.raw).toHaveBeenCalledWith("select * from `gacha_banner`", []);
  });
});
