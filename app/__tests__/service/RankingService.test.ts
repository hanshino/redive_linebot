import * as RankingService from "../../src/service/RankingService";
import { mysql } from "../../src/util/mysql";

const U = "U" + "a".repeat(32);

describe("RankingService.getMyRanks", () => {
  afterEach(() => jest.restoreAllMocks());

  it("collects the four boards keyed by name", async () => {
    const level = { rank: 3, level: 62, experience: 50000, prestigeCount: 1 };
    jest.spyOn(RankingService.queries, "level").mockResolvedValue(level);
    jest.spyOn(RankingService.queries, "gacha").mockResolvedValue({ rank: 12, value: 40 });
    jest.spyOn(RankingService.queries, "godStone").mockResolvedValue(null);
    jest.spyOn(RankingService.queries, "achievement").mockResolvedValue({ rank: 1, value: 9 });

    await expect(RankingService.getMyRanks(U)).resolves.toEqual({
      level,
      gacha: { rank: 12, value: 40 },
      godStone: null,
      achievement: { rank: 1, value: 9 },
    });
    expect(RankingService.queries.level).toHaveBeenCalledWith(U);
  });

  it("rejects instead of reporting a failed board as 'not ranked'", async () => {
    jest.spyOn(RankingService.queries, "level").mockResolvedValue(null);
    jest.spyOn(RankingService.queries, "gacha").mockRejectedValue(new Error("db down"));
    jest.spyOn(RankingService.queries, "godStone").mockResolvedValue(null);
    jest.spyOn(RankingService.queries, "achievement").mockResolvedValue(null);

    await expect(RankingService.getMyRanks(U)).rejects.toThrow("db down");
  });
});

describe("RankingService.queries (rank = strictly-ahead count + 1)", () => {
  // Every query reaches the mock as mysql.raw(sql, params), in the order it is sent.
  const answer = (...results: unknown[][]): void => {
    for (const rows of results) jest.mocked(mysql.raw).mockResolvedValueOnce([rows]);
  };

  afterEach(() => {
    jest.mocked(mysql.raw).mockReset().mockResolvedValue([]);
  });

  it("level: null when the user has never earned chat exp", async () => {
    answer([{ current_level: 1, current_exp: 0, prestige_count: 0 }]);
    await expect(RankingService.queries.level(U)).resolves.toBeNull();
  });

  it("level: ranks after everyone with more prestige or more exp", async () => {
    answer([{ current_level: 62, current_exp: 50000, prestige_count: 1 }], [{ n: 4 }]);
    await expect(RankingService.queries.level(U)).resolves.toEqual({
      rank: 5,
      level: 62,
      experience: 50000,
      prestigeCount: 1,
    });
  });

  it("gacha: null with no characters", async () => {
    answer([{ n: 0 }]);
    await expect(RankingService.queries.gacha(U)).resolves.toBeNull();
  });

  it("godStone: null when the user has no 餘額 row", async () => {
    answer([]);
    await expect(RankingService.queries.godStone(U)).resolves.toBeNull();
  });

  it("achievement: counts users with more unlocks", async () => {
    // own count, then the grouped "ahead" subquery count
    answer([{ count: 7 }], [{ n: 2 }]);
    await expect(RankingService.queries.achievement(U)).resolves.toEqual({ rank: 3, value: 7 });
  });
});
