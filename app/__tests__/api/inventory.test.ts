import type { Express, Request, Response } from "express";
import request from "supertest";
import { createApp } from "../helpers/createApp";

jest.mock("../../src/handler/inventory/InventoryHandler", () => ({
  all: jest.fn((_req: Request, res: Response) => res.json({ items: [] })),
  getPool: jest.fn((_req: Request, res: Response) => res.json({ pool: [] })),
  totalGodStone: jest.fn((_req: Request, res: Response) => res.json({ total: 0 })),
}));

let app: Express;
beforeAll(() => {
  app = createApp();
});

describe("GET /api/inventory", () => {
  it("returns 200 with inventory items", async () => {
    const res = await request(app).get("/api/inventory").set("Authorization", "Bearer test-token");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ items: [] });
  });
});

describe("GET /api/inventory/pool", () => {
  it("returns 200 with pool data", async () => {
    const res = await request(app).get("/api/inventory/pool");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ pool: [] });
  });
});

describe("GET /api/inventory/total-god-stone", () => {
  it("returns 200 with total god stone count", async () => {
    const res = await request(app)
      .get("/api/inventory/total-god-stone")
      .set("Authorization", "Bearer test-token");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ total: 0 });
  });
});
