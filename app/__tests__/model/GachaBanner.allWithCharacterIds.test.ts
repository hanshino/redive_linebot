// GachaBanner.allWithCharacterIds — one extra query attaches characterIds to every banner.
import * as GachaBanner from "../../src/model/princess/GachaBanner";
import { mysql } from "../../src/util/mysql";

const raw = jest.mocked(mysql.raw);

describe("GachaBanner.allWithCharacterIds", () => {
  beforeEach(() => raw.mockClear());

  it("groups character ids by banner and defaults to an empty list", async () => {
    raw.mockResolvedValueOnce([[{ id: 1 }, { id: 2 }]]).mockResolvedValueOnce([
      [
        { banner_id: 1, character_id: 10 },
        { banner_id: 1, character_id: 11 },
      ],
    ]);

    const out = await GachaBanner.allWithCharacterIds({
      order: [{ column: "start_at", direction: "desc" }],
    });

    expect(raw.mock.calls).toEqual([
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
    raw.mockResolvedValueOnce([[]]);

    expect(await GachaBanner.allWithCharacterIds()).toEqual([]);
    expect(mysql.raw).toHaveBeenCalledTimes(1);
    expect(mysql.raw).toHaveBeenCalledWith("select * from `gacha_banner`", []);
  });
});
