import type { Express, Request, Response } from "express";
import request from "supertest";
import { createApp } from "../helpers/createApp";

jest.mock("../../src/handler/market/MarketHandler", () => ({
  show: jest.fn((req: Request, res: Response) => res.json({ id: req.params["id"] })),
  transaction: jest.fn((_req: Request, res: Response) => res.status(201).json({ success: true })),
  cancel: jest.fn((_req: Request, res: Response) => res.json({ success: true })),
}));

let app: Express;
beforeAll(() => {
  app = createApp();
});

describe("GET /api/market/:id", () => {
  it("returns 200 with market item details", async () => {
    const res = await request(app).get("/api/market/42").set("Authorization", "Bearer test-token");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ id: "42" });
  });
});

describe("POST /api/market/:id/transactions", () => {
  it("returns 201 with success response", async () => {
    const res = await request(app)
      .post("/api/market/42/transactions")
      .set("Authorization", "Bearer test-token");

    expect(res.status).toBe(201);
    expect(res.body).toEqual({ success: true });
  });
});

describe("DELETE /api/market/:id/transactions", () => {
  it("returns 200 with success response", async () => {
    const res = await request(app)
      .delete("/api/market/42/transactions")
      .set("Authorization", "Bearer test-token");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true });
  });
});
