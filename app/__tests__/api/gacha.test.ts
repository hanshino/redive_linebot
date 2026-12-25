import type { Express, Request, Response } from "express";
import request from "supertest";
import { createApp } from "../helpers/createApp";

jest.mock("../../src/handler/gacha/GachaHandler", () => ({
  showGachaPool: jest.fn((_req: Request, res: Response) => res.json([])),
  updateCharacter: jest.fn((_req: Request, res: Response) => res.json({ success: true })),
  insertCharacter: jest.fn((_req: Request, res: Response) => res.status(201).json({ id: 1 })),
  deleteCharacter: jest.fn((_req: Request, res: Response) => res.json({ success: true })),
  showGachaRank: jest.fn((req: Request, res: Response) =>
    res.json({ type: req.params["type"], rankings: [] })
  ),
  showGodStoneRank: jest.fn((_req: Request, res: Response) => res.json({ rankings: [] })),
}));

let app: Express;
beforeAll(() => {
  app = createApp();
});

describe("GET /api/gacha/rankings/:type", () => {
  it("returns 200 with rankings for the given type", async () => {
    const res = await request(app).get("/api/gacha/rankings/ssr");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ type: "ssr", rankings: [] });
  });

  it("passes the type parameter correctly", async () => {
    const res = await request(app).get("/api/gacha/rankings/collected");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ type: "collected", rankings: [] });
  });
});

describe("GET /api/god-stone/rankings", () => {
  it("returns 200 with god stone rankings", async () => {
    const res = await request(app).get("/api/god-stone/rankings");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ rankings: [] });
  });
});
