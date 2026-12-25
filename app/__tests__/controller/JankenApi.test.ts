import type { Request, Response } from "express";
import * as JankenRatingModule from "../../src/model/application/JankenRating";
import type { JankenRatingRow } from "../../src/model/application/JankenRating";
import * as JankenSeasonModule from "../../src/model/application/JankenSeason";
import type { JankenSeasonRow } from "../../src/model/application/JankenSeason";
import * as api from "../../src/handler/Janken";
import { partial } from "../helpers/partial";

jest.mock("../../src/model/application/JankenRating", () => ({
  find: jest.fn(),
  getServerRank: jest.fn(),
  getBountyBoard: jest.fn(),
  getRankTier: jest.fn(() => "fighter"),
  getRankLabel: jest.fn((elo: number) => `label-${String(elo)}`),
}));
jest.mock("../../src/model/application/JankenSeason", () => ({ getActive: jest.fn() }));

const JankenRating = jest.mocked(JankenRatingModule);
const JankenSeason = jest.mocked(JankenSeasonModule);

function mockRes() {
  return Object.assign(partial<Response>({}), {
    status: jest.fn().mockReturnThis(),
    json: jest.fn().mockReturnThis(),
  });
}

beforeEach(() => jest.clearAllMocks());

describe("GET /api/janken/me", () => {
  it("returns tiers and rating: null for a user who never played", async () => {
    JankenSeason.getActive.mockResolvedValue(partial<JankenSeasonRow>({ id: 3 }));
    JankenRating.find.mockResolvedValue(undefined);
    const res = mockRes();
    await api.me(partial<Request>({ profile: { userId: "U1" } }), res);
    const body = res.json.mock.calls[0][0];
    expect(body.seasonId).toBe(3);
    expect(body.rating).toBeNull();
    expect(body.tiers[0]).toEqual({ key: "beginner", name: "見習者", minElo: 0 });
    expect(JankenRating.getServerRank).not.toHaveBeenCalled();
  });

  it("maps the rating row with server rank", async () => {
    JankenSeason.getActive.mockResolvedValue(undefined);
    JankenRating.find.mockResolvedValue(
      partial<JankenRatingRow>({
        elo: 1318,
        win_count: 42,
        lose_count: 30,
        draw_count: 5,
        streak: 3,
        max_streak: 6,
        bounty: 1500,
      })
    );
    JankenRating.getServerRank.mockResolvedValue(42);
    const res = mockRes();
    await api.me(partial<Request>({ profile: { userId: "U1" } }), res);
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
    await api.bounties(partial<Request>({}), res);
    expect(res.json).toHaveBeenCalledWith([
      { displayName: "神秘玩家", rankLabel: "label-1200", streak: 4, bounty: 2000 },
    ]);
  });
});
