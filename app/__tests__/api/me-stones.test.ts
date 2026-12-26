import type { Express } from "express";
import request from "supertest";
import * as StoneStatementServiceModule from "../../src/service/stone/StoneStatementService";
import { createApp } from "../helpers/createApp";

jest.mock("../../src/service/stone/StoneStatementService", () => ({
  ...jest.requireActual<typeof StoneStatementServiceModule>(
    "../../src/service/stone/StoneStatementService"
  ),
  overview: jest.fn(),
  categoriesOf: jest.fn(),
  listEntries: jest.fn(),
}));

const StoneStatementService = jest.mocked(StoneStatementServiceModule);
const USER_ID = "U" + "a".repeat(32);

let app: Express;
beforeAll(() => {
  app = createApp();
});
beforeEach(() => jest.clearAllMocks());

const get = (path: string) =>
  request(app).get(`/api/me/stones${path}`).set("Authorization", "Bearer t");

describe("GET /api/me/stones", () => {
  it("reads the caller's own 帳本", async () => {
    StoneStatementService.overview.mockResolvedValue({ balance: 0, months: [] });
    StoneStatementService.categoriesOf.mockResolvedValue([]);
    StoneStatementService.listEntries.mockResolvedValue({ entries: [], next: null });

    expect((await get("")).body).toEqual({ balance: 0, months: [] });
    expect((await get("/2026-03/categories")).status).toBe(200);
    expect((await get("/2026-03/entries?category=race&before=12")).status).toBe(200);

    expect(StoneStatementService.overview).toHaveBeenCalledWith(USER_ID);
    expect(StoneStatementService.categoriesOf).toHaveBeenCalledWith(USER_ID, "2026-03");
    expect(StoneStatementService.listEntries).toHaveBeenCalledWith(USER_ID, {
      month: "2026-03",
      category: "race",
      before: "12",
    });
  });

  it.each([
    "/2026-13/entries",
    "/2026-3/categories",
    "/2026-03/entries?category=toString",
    "/2026-03/entries?before=abc",
    "/2026-03/entries?before=1&before=2",
  ])("refuses %s", async path => {
    expect((await get(path)).status).toBe(400);
    expect(StoneStatementService.listEntries).not.toHaveBeenCalled();
    expect(StoneStatementService.categoriesOf).not.toHaveBeenCalled();
  });
});
