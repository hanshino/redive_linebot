import express from "express";
import supertest from "supertest";
import { apiErrorHandler } from "../../../middleware/apiError";
import { adminRouter, raidRouter } from "../../../router/worldboss/worldBossRouter";
import * as RaidEventModule from "../../../service/worldboss/RaidEventService";
import * as RaidRankingModule from "../../../service/worldboss/RaidRankingService";
import * as RaidSettlementModule from "../../../service/worldboss/RaidSettlementService";
import * as RaidStrikeModule from "../../../service/worldboss/RaidStrikeService";
import type { StrikeOutcome } from "../../../service/worldboss/RaidStrikeService";
import { partial } from "../../../../__tests__/helpers/partial";

jest.mock("../../../service/worldboss/RaidEventService", () => ({
  getToday: jest.fn(),
  getUpcoming: jest.fn(),
  getLatest: jest.fn(),
  listEvents: jest.fn(),
  createEvent: jest.fn(),
  cancelEvent: jest.fn(),
}));
jest.mock("../../../service/worldboss/RaidRankingService", () => ({
  rankDay: jest.fn(),
  rankLatestEvent: jest.fn(),
}));
jest.mock("../../../service/worldboss/RaidSettlementService", () => ({
  getYesterdayReward: jest.fn().mockResolvedValue(null),
}));
jest.mock("../../../service/worldboss/RaidStrikeService", () => ({
  strike: jest.fn(),
  getPlayerDay: jest.fn(),
}));
const RaidEventService = jest.mocked(RaidEventModule);
const RaidRankingService = jest.mocked(RaidRankingModule);
const RaidSettlementService = jest.mocked(RaidSettlementModule);
const RaidStrikeService = jest.mocked(RaidStrikeModule);

const app = express();
app.use(express.json());
app.use((req, _res, next) => {
  req.profile = { userId: "Ume", displayName: "我", pictureUrl: null };
  next();
});
app.use("/raid", raidRouter);
app.use("/admin", adminRouter);
app.use(apiErrorHandler);
const api = supertest(app);
const error = (code: string): Error => Object.assign(new Error(code), { code });

beforeEach(() => jest.resetAllMocks());

test("a closed raid is an answer, not an error", async () => {
  RaidEventService.getToday.mockResolvedValue(null);
  RaidStrikeService.getPlayerDay.mockResolvedValue(null);
  RaidEventService.getUpcoming.mockResolvedValue(null);
  RaidEventService.getLatest.mockResolvedValue(null);
  RaidSettlementService.getYesterdayReward.mockResolvedValue(null);
  const { status, body } = await api.get("/raid");
  expect(status).toBe(200);
  expect(body).toEqual({ today: null, me: null, upcoming: null, latest: null, reward: null });
});

test("the ranking marks the caller and gives nobody's LINE id", async () => {
  RaidRankingService.rankLatestEvent.mockResolvedValue([
    { userId: "Uother", name: "阿凱", score: 20 },
    { userId: "Ume", name: null, score: 10 },
  ]);
  const { body } = await api.get("/raid/ranking?scope=event&board=puzzle");
  expect(body).toEqual([
    { rank: 1, name: "阿凱", score: 20, me: false },
    { rank: 2, name: null, score: 10, me: true },
  ]);
  expect((await api.get("/raid/ranking?board=other")).status).toBe(400);
});

test("a strike is always the caller's own", async () => {
  RaidStrikeService.strike.mockResolvedValue(partial<StrikeOutcome>({ strikeNo: 1 }));
  await api
    .post("/raid/strikes")
    .send({ userId: "Uother", date: "2027-01-01", unitIds: [1, 2, 3] })
    .expect(200);
  expect(RaidStrikeService.strike).toHaveBeenCalledWith({
    userId: "Ume",
    date: "2027-01-01",
    unitIds: [1, 2, 3],
  });
});

test.each([
  ["INVALID_TEAM", 400],
  ["RAID_CLOSED", 409],
  ["RAID_DAY_CHANGED", 409],
  ["NO_STRIKES_LEFT", 409],
  ["CHARACTER_USED", 409],
  ["CHARACTER_NOT_OWNED", 409],
])("a strike refused with %s answers %i", async (code, status) => {
  RaidStrikeService.strike.mockRejectedValue(error(code));
  const response = await api.post("/raid/strikes").send({});
  expect(response.status).toBe(status);
  expect(response.body).toEqual({ error: code });
});

test("an admin's event that cannot be cancelled says why", async () => {
  RaidEventService.cancelEvent.mockRejectedValue(error("EVENT_STARTED"));
  expect((await api.delete("/admin/raid-events/3")).status).toBe(409);
  expect((await api.delete("/admin/raid-events/x")).status).toBe(400);
});
