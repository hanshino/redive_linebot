const RankingService = require("../../src/service/RankingService");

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
  const mysql = require("../../src/util/mysql");
  // the shared knex mock has no havingRaw; it chains like the rest
  beforeAll(() => {
    mysql.havingRaw = jest.fn(() => mysql);
  });

  afterEach(() => {
    mysql.first.mockReset().mockResolvedValue(null);
    mysql.count.mockReset().mockResolvedValue([{ "count(*)": 0 }]);
    mysql.sum.mockReset().mockResolvedValue([{ sum: 0 }]);
  });

  it("level: null when the user has never earned chat exp", async () => {
    mysql.first.mockResolvedValueOnce({ current_level: 1, current_exp: 0, prestige_count: 0 });
    await expect(RankingService.queries.level(U)).resolves.toBeNull();
  });

  it("level: ranks after everyone with more prestige or more exp", async () => {
    mysql.first.mockResolvedValueOnce({ current_level: 62, current_exp: 50000, prestige_count: 1 });
    mysql.count.mockReturnValueOnce(mysql);
    mysql.andWhere.mockImplementationOnce(() => Promise.resolve([{ n: 4 }]));
    await expect(RankingService.queries.level(U)).resolves.toEqual({
      rank: 5,
      level: 62,
      experience: 50000,
      prestigeCount: 1,
    });
  });

  it("gacha: null with no characters", async () => {
    mysql.count.mockReturnValueOnce(mysql);
    mysql.andWhere.mockImplementationOnce(() => Promise.resolve([{ n: 0 }]));
    await expect(RankingService.queries.gacha(U)).resolves.toBeNull();
  });

  it("godStone: null when the user has no stone rows at all", async () => {
    mysql.sum.mockReturnValueOnce(mysql);
    mysql.where.mockImplementationOnce(() => Promise.resolve([{ amount: null }]));
    await expect(RankingService.queries.godStone(U)).resolves.toBeNull();
  });

  it("achievement: counts users with more unlocks", async () => {
    // own count, then the grouped "ahead" subquery count
    mysql.count.mockReturnValueOnce(mysql);
    mysql.where.mockImplementationOnce(() => Promise.resolve([{ n: 7 }]));
    mysql.count.mockReturnValueOnce({ from: () => Promise.resolve([{ n: 2 }]) });
    await expect(RankingService.queries.achievement(U)).resolves.toEqual({ rank: 3, value: 7 });
  });
});
