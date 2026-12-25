import type { Express, Request, Response } from "express";
import request from "supertest";
import { createApp } from "../helpers/createApp";

jest.mock("../../src/handler/inventory/EquipmentAdminHandler", () => ({
  getAllEquipment: jest.fn((_req: Request, res: Response) => res.json([])),
  getEquipmentById: jest.fn((req: Request, res: Response) => res.json({ id: req.params["id"] })),
  storeEquipment: jest.fn((_req: Request, res: Response) => res.status(201).json({ id: 1 })),
  updateEquipment: jest.fn((_req: Request, res: Response) => res.json({ success: true })),
  deleteEquipment: jest.fn((_req: Request, res: Response) => res.json({ success: true })),
}));

jest.mock("../../src/handler/inventory/EquipmentPlayerHandler", () => ({
  getMyEquipment: jest.fn((_req: Request, res: Response) => res.json({ equipment: [] })),
  getAvailableEquipment: jest.fn((_req: Request, res: Response) => res.json({ equipment: [] })),
  equip: jest.fn((_req: Request, res: Response) => res.json({ success: true })),
  unequip: jest.fn((_req: Request, res: Response) => res.json({ success: true })),
}));

let app: Express;
beforeAll(() => {
  app = createApp();
});

describe("GET /api/game/equipment/me", () => {
  it("returns 200 with player equipment", async () => {
    const res = await request(app)
      .get("/api/game/equipment/me")
      .set("Authorization", "Bearer test-token");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ equipment: [] });
  });
});

describe("GET /api/game/equipment/available", () => {
  it("returns 200 with available equipment", async () => {
    const res = await request(app)
      .get("/api/game/equipment/available")
      .set("Authorization", "Bearer test-token");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ equipment: [] });
  });
});

describe("POST /api/game/equipment/equip", () => {
  it("returns 200 with success response", async () => {
    const res = await request(app)
      .post("/api/game/equipment/equip")
      .set("Authorization", "Bearer test-token")
      .send({ equipmentId: 1 });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true });
  });
});

describe("POST /api/game/equipment/unequip", () => {
  it("returns 200 with success response", async () => {
    const res = await request(app)
      .post("/api/game/equipment/unequip")
      .set("Authorization", "Bearer test-token")
      .send({ equipmentId: 1 });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true });
  });
});
