import type { Express, Request, Response } from "express";
import request from "supertest";
import { createApp } from "../helpers/createApp";
import * as AnnouncementHandlerModule from "../../src/handler/system/AnnouncementHandler";

jest.mock("../../src/handler/system/AnnouncementHandler", () => ({
  queryData: jest.fn((req: Request, res: Response) => {
    res.json({ data: [], page: parseInt(String(req.params["page"])) });
  }),
}));

const AnnouncementHandler = jest.mocked(AnnouncementHandlerModule);

let app: Express;
beforeAll(() => {
  app = createApp();
});

describe("GET /api/announcements/:page", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("returns 200 for page 1", async () => {
    const res = await request(app).get("/api/announcements/1");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ data: [], page: 1 });
  });

  it("passes page param to the handler", async () => {
    const res = await request(app).get("/api/announcements/5");

    expect(res.status).toBe(200);
    expect(res.body.page).toBe(5);
    expect(AnnouncementHandler.queryData).toHaveBeenCalled();
  });

  it("calls queryData handler exactly once per request", async () => {
    await request(app).get("/api/announcements/3");

    expect(AnnouncementHandler.queryData).toHaveBeenCalledTimes(1);
  });
});
