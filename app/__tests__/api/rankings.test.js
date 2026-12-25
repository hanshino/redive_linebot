const request = require("supertest");

jest.mock("../../src/service/RankingService", () => ({
  getMyRanks: jest.fn(),
}));

const { createApp } = require("../helpers/createApp");
const RankingService = require("../../src/service/RankingService");

let app;
beforeAll(() => {
  app = createApp();
});

describe("GET /api/rankings/me", () => {
  it("returns the logged-in user's ranks, uncached", async () => {
    const body = { level: null, gacha: { rank: 2, value: 30 }, godStone: null, achievement: null };
    RankingService.getMyRanks.mockResolvedValue(body);

    const res = await request(app).get("/api/rankings/me");

    expect(res.status).toBe(200);
    expect(res.body).toEqual(body);
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(RankingService.getMyRanks).toHaveBeenCalledWith("U" + "a".repeat(32));
  });

  it("returns 500 when a board query fails", async () => {
    RankingService.getMyRanks.mockRejectedValue(new Error("db down"));
    jest.spyOn(console, "error").mockImplementation(() => {});

    const res = await request(app).get("/api/rankings/me");

    expect(res.status).toBe(500);
  });
});
