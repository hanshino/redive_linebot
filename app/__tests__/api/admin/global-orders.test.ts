import type { Express, Request, Response } from "express";
import request from "supertest";
import { createApp } from "../../helpers/createApp";

jest.mock("../../../src/handler/command/GlobalOrderHandler", () => ({
  showGlobalOrders: jest.fn((_req: Request, res: Response) => res.json([])),
  insertGlobalOrders: jest.fn((_req: Request, res: Response) =>
    res.status(201).json({ success: true })
  ),
  updateGlobalOrders: jest.fn((_req: Request, res: Response) => res.json({ success: true })),
  deleteGlobalOrders: jest.fn((_req: Request, res: Response) => res.json({ success: true })),
}));

let app: Express;
beforeAll(() => {
  app = createApp();
});

describe("GET /api/admin/global-orders", () => {
  it("returns 200 with global orders list", async () => {
    const res = await request(app).get("/api/admin/global-orders");

    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });
});

describe("POST /api/admin/global-orders", () => {
  it("returns 201 on successful order creation", async () => {
    const res = await request(app)
      .post("/api/admin/global-orders")
      .send({ orderKey: "test", reply: "hello" });

    expect(res.status).toBe(201);
    expect(res.body).toEqual({ success: true });
  });
});

describe("PUT /api/admin/global-orders", () => {
  it("returns 200 on successful order update", async () => {
    const res = await request(app)
      .put("/api/admin/global-orders")
      .send({ orderKey: "test", reply: "updated" });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true });
  });
});

describe("DELETE /api/admin/global-orders/:orderKey", () => {
  it("returns 200 on successful order deletion", async () => {
    const res = await request(app).delete("/api/admin/global-orders/test-key");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true });
  });
});
