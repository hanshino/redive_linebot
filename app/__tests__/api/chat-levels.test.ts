import type { Express, Request, Response } from "express";
import request from "supertest";
import { createApp } from "../helpers/createApp";

jest.mock("../../src/handler/chatlevel/ChatLevelHandler", () => ({
  queryRank: jest.fn((_req: Request, res: Response) => res.json({ rankings: [] })),
}));

let app: Express;
beforeAll(() => {
  app = createApp();
});

describe("GET /api/chat-levels/rankings", () => {
  it("returns 200 with rankings data", async () => {
    const res = await request(app).get("/api/chat-levels/rankings");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ rankings: [] });
  });
});
