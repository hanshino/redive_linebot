import type { Express } from "express";
import request from "supertest";
import { createApp } from "../helpers/createApp";
import * as RankingServiceModule from "../../src/service/user/RankingService";

jest.mock("../../src/service/user/RankingService", () => ({
  getMyRanks: jest.fn(),
}));

const RankingService = jest.mocked(RankingServiceModule);

let app: Express;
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
    jest.spyOn(console, "error").mockImplementation(() => undefined);

    const res = await request(app).get("/api/rankings/me");

    expect(res.status).toBe(500);
  });
});
