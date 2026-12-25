import type { Express, Request, Response } from "express";
import request from "supertest";
import { createApp } from "../helpers/createApp";

jest.mock("../../src/handler/market/TradeHandler", () => ({
  create: jest.fn((_req: Request, res: Response) => res.status(201).json({ success: true })),
  all: jest.fn((_req: Request, res: Response) => res.json({ trades: [] })),
}));

let app: Express;
beforeAll(() => {
  app = createApp();
});

describe("GET /api/trades", () => {
  it("returns 200 with trades list", async () => {
    const res = await request(app).get("/api/trades").set("Authorization", "Bearer test-token");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ trades: [] });
  });
});

describe("POST /api/trades", () => {
  it("returns 201 with success response", async () => {
    const res = await request(app)
      .post("/api/trades")
      .set("Authorization", "Bearer test-token")
      .send({ itemId: 1, targetId: "Ubbbb", charge: 100 });

    expect(res.status).toBe(201);
    expect(res.body).toEqual({ success: true });
  });
});
