const request = require("supertest");
const { createApp } = require("../helpers/createApp");

// Authorization is covered in src/router/__tests__/groupAccess.test.js; these
// tests only check routing, so the caller is a group admin.
jest.mock("../../src/service/GroupAccessService", () => ({
  resolve: jest.fn().mockResolvedValue({ member: true, admin: true }),
}));

jest.mock("../../src/handler/CustomerOrder", () => ({
  fetchCustomerOrders: jest.fn((req, res) => res.json({ orders: [] })),
  insertOrder: jest.fn((req, res) => res.status(201).json({ success: true })),
  updateOrder: jest.fn((req, res) => res.json({ success: true })),
  setCustomerOrderStatus: jest.fn((req, res) => res.json({ success: true })),
}));

const CustomerOrderHandler = require("../../src/handler/CustomerOrder");

const sourceId = "C" + "a".repeat(32);

let app;
beforeAll(() => {
  app = createApp();
});

describe("Customer Order API endpoints", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe("GET /api/sources/:sourceId/custom-orders", () => {
    it("returns 200 with orders", async () => {
      const res = await request(app).get(`/api/sources/${sourceId}/custom-orders`);

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ orders: [] });
      expect(CustomerOrderHandler.fetchCustomerOrders).toHaveBeenCalledTimes(1);
    });
  });

  describe("POST /api/sources/:sourceId/custom-orders", () => {
    it("returns 201 on success", async () => {
      const res = await request(app)
        .post(`/api/sources/${sourceId}/custom-orders`)
        .send({ order: "test", reply: "response" });

      expect(res.status).toBe(201);
      expect(res.body).toEqual({ success: true });
      expect(CustomerOrderHandler.insertOrder).toHaveBeenCalledTimes(1);
    });
  });

  describe("PUT /api/sources/:sourceId/custom-orders", () => {
    it("returns 200 on success", async () => {
      const res = await request(app)
        .put(`/api/sources/${sourceId}/custom-orders`)
        .send({ order: "test", reply: "updated" });

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ success: true });
      expect(CustomerOrderHandler.updateOrder).toHaveBeenCalledTimes(1);
    });
  });

  describe("PUT /api/sources/:sourceId/custom-orders/:orderKey/status", () => {
    it("returns 200 on success", async () => {
      const res = await request(app).put(`/api/sources/${sourceId}/custom-orders/my-order/status`);

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ success: true });
      expect(CustomerOrderHandler.setCustomerOrderStatus).toHaveBeenCalledTimes(1);
    });
  });
});
