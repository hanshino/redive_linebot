import type { Express } from "express";
import request from "supertest";
import { createApp } from "../helpers/createApp";
import { partial } from "../helpers/partial";
import * as RaceModule from "../../src/model/application/Race";
import type { RaceRow } from "../../src/model/application/Race";
import type { RaceDetails } from "../../src/service/RaceService";
import * as RaceServiceModule from "../../src/service/RaceService";

jest.mock("../../src/model/application/Race", () => ({
  getActive: jest.fn(),
  find: jest.fn(),
  getRecentFinished: jest.fn(),
  getLastFinished: jest.fn(),
}));
jest.mock("../../src/model/application/RaceBet", () => ({}));
jest.mock("../../src/service/RaceService", () => ({
  getRaceDetails: jest.fn(),
  getSettlement: jest.fn(),
  placeBet: jest.fn(),
}));

const mockRace = jest.mocked(RaceModule);
const RaceService = jest.mocked(RaceServiceModule);

const details = partial<RaceDetails>({ runners: [{ id: 11, lane: 1 }], events: [], odds: [] });
const settled = {
  settlement: {
    totalPool: 1000,
    prizePool: 900,
    winnerPool: 300,
    feeRate: 0.1,
    multiplier: "3.00",
  },
  betStats: { totalBets: 4, totalBettors: 3, winnerBets: 1 },
};

let app: Express;
beforeAll(() => {
  app = createApp();
});

beforeEach(() => {
  jest.clearAllMocks();
  RaceService.getRaceDetails.mockResolvedValue(details);
});

describe("GET /api/race/current", () => {
  it("returns the active race with bet rules and no settlement while betting", async () => {
    const active = partial<RaceRow>({ id: 7, status: "betting" });
    mockRace.getActive.mockResolvedValue(active);
    RaceService.getSettlement.mockResolvedValue({});

    const res = await request(app).get("/api/race/current");

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      race: active,
      trackLength: 50,
      betRules: { minAmount: 10, maxAmount: 1000000, feeRate: 0.1 },
      runners: details.runners,
    });
    expect(res.body.settlement).toBeUndefined();
    expect(RaceService.getSettlement).toHaveBeenCalledWith(active);
  });

  it("falls back to the last finished race and includes its settlement", async () => {
    const finished = partial<RaceRow>({ id: 6, status: "finished", winner_runner_id: 11 });
    mockRace.getActive.mockResolvedValue(undefined);
    mockRace.getLastFinished.mockResolvedValue(finished);
    RaceService.getSettlement.mockResolvedValue(settled);

    const res = await request(app).get("/api/race/current");

    expect(res.status).toBe(200);
    expect(res.body.race).toEqual(finished);
    expect(res.body.settlement).toEqual(settled.settlement);
    expect(res.body.betStats).toEqual(settled.betStats);
  });
});

describe("GET /api/race/:raceId", () => {
  it("returns 404 for an unknown race", async () => {
    mockRace.find.mockResolvedValue(undefined);
    const res = await request(app).get("/api/race/999");
    expect(res.status).toBe(404);
  });

  it("returns details plus settlement", async () => {
    const finished = partial<RaceRow>({ id: 6, status: "finished", winner_runner_id: 11 });
    mockRace.find.mockResolvedValue(finished);
    RaceService.getSettlement.mockResolvedValue(settled);

    const res = await request(app).get("/api/race/6");

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ race: finished, trackLength: 50, ...details, ...settled });
  });
});
