// jest.mock is not hoisted here (transform: {}), so mocks come before the require.
jest.mock("../../src/model/application/JankenRating", () => ({
  find: jest.fn(),
  getServerRank: jest.fn(),
  getBountyBoard: jest.fn(),
  getRankTier: jest.fn(() => "fighter"),
  getRankLabel: jest.fn(elo => `label-${elo}`),
}));
jest.mock("../../src/model/application/JankenSeason", () => ({ getActive: jest.fn() }));

const JankenRating = require("../../src/model/application/JankenRating");
const JankenSeason = require("../../src/model/application/JankenSeason");
const { api } = require("../../src/controller/application/JankenController");

const mockRes = () => {
  const res = {};
  res.status = jest.fn(() => res);
  res.json = jest.fn(() => res);
  return res;
};

beforeEach(() => jest.clearAllMocks());

describe("GET /api/janken/me", () => {
  it("returns tiers and rating: null for a user who never played", async () => {
    JankenSeason.getActive.mockResolvedValue({ id: 3 });
    JankenRating.find.mockResolvedValue(undefined);
    const res = mockRes();
    await api.me({ profile: { userId: "U1" } }, res);
    const body = res.json.mock.calls[0][0];
    expect(body.seasonId).toBe(3);
    expect(body.rating).toBeNull();
    expect(body.tiers[0]).toEqual({ key: "beginner", name: "見習者", minElo: 0 });
    expect(JankenRating.getServerRank).not.toHaveBeenCalled();
  });

  it("maps the rating row with server rank", async () => {
    JankenSeason.getActive.mockResolvedValue(null);
    JankenRating.find.mockResolvedValue({
      elo: 1318,
      win_count: 42,
      lose_count: 30,
      draw_count: 5,
      streak: 3,
      max_streak: 6,
      bounty: 1500,
    });
    JankenRating.getServerRank.mockResolvedValue(42);
    const res = mockRes();
    await api.me({ profile: { userId: "U1" } }, res);
    expect(res.json.mock.calls[0][0].rating).toEqual({
      elo: 1318,
      tierKey: "fighter",
      rankLabel: "label-1318",
      serverRank: 42,
      winCount: 42,
      loseCount: 30,
      drawCount: 5,
      streak: 3,
      maxStreak: 6,
      bounty: 1500,
    });
  });
});

describe("GET /api/janken/bounties", () => {
  it("maps board rows and hides user ids", async () => {
    JankenRating.getBountyBoard.mockResolvedValue([
      { user_id: "U9", display_name: null, elo: 1200, streak: 4, bounty: 2000 },
    ]);
    const res = mockRes();
    await api.bounties({}, res);
    expect(res.json).toHaveBeenCalledWith([
      { displayName: "神秘玩家", rankLabel: "label-1200", streak: 4, bounty: 2000 },
    ]);
  });
});
