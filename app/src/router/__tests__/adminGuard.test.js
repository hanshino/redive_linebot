// Every /api/admin endpoint sits behind the admin guard, with the real middleware.
jest.unmock("../../middleware/validation");
jest.mock("../../service/AuthSessionService", () => {
  const actual = jest.requireActual("../../service/AuthSessionService");
  return { ...actual, getSession: jest.fn() };
});
jest.mock("../../model/application/Admin", () => ({ getList: jest.fn(), find: jest.fn() }));

const express = require("express");
const request = require("supertest");
const AuthSessionService = require("../../service/AuthSessionService");
const AdminModel = require("../../model/application/Admin");
const adminRouter = require("../admin");
const { admin: equipmentRouter } = require("../Equipment");
const { admin: couponRouter } = require("../Coupon");
const { admin: worldBossRouter } = require("../WorldBoss");
const { api: godStoneShopApi } = require("../../controller/princess/GodStoneShop");
const { apiErrorHandler } = require("../apiError");

const USER = "U" + "a".repeat(32);

/** The routes a router declares itself (not the ones of routers mounted in it). */
function routesOf(router, prefix = "") {
  return router.stack
    .filter(layer => layer.route)
    .flatMap(layer =>
      Object.keys(layer.route.methods).map(method => ({
        method,
        path: prefix + layer.route.path.replace(/:\w+/g, "1"),
      }))
    );
}

const routes = [
  ...routesOf(adminRouter),
  ...routesOf(equipmentRouter),
  ...routesOf(couponRouter),
  ...routesOf(worldBossRouter),
  ...routesOf(godStoneShopApi.admin, "/god-stone-shop"),
];

function createApp() {
  const app = express();
  app.use(express.json());
  app.use("/api/admin", adminRouter);
  app.use("/api", apiErrorHandler);
  return app;
}

const call = ({ method, path }) =>
  request(createApp())
    [method](`/api/admin${path}`)
    .set("Cookie", "redive_session=tok")
    .set("Origin", process.env.APP_DOMAIN ? `https://${process.env.APP_DOMAIN}` : "")
    .send({});

describe("admin router guard", () => {
  const OLD_ENV = process.env;
  beforeAll(() => {
    process.env = { ...OLD_ENV, APP_DOMAIN: "pudding.example" };
  });
  afterAll(() => {
    process.env = OLD_ENV;
  });
  beforeEach(() => jest.clearAllMocks());

  test("the route list covers every admin router", () => {
    // 9 inline + god-stone-shop 3 + equipment 5 + coupon 5 + world boss 9
    expect(routes.length).toBeGreaterThanOrEqual(30);
    expect(routes).toEqual(
      expect.arrayContaining([
        { method: "get", path: "/gacha-pool" },
        { method: "post", path: "/god-stone-shop/items" },
        { method: "get", path: "/equipment" },
        { method: "get", path: "/coupons" },
        { method: "post", path: "/world-boss-seasons/1/open" },
      ])
    );
  });

  test.each(routes)("$method $path answers 401 without a session", async route => {
    AuthSessionService.getSession.mockResolvedValue(null);

    const res = await call(route);

    expect(res.status).toBe(401);
  });

  test.each(routes)("$method $path answers 403 to a signed-in non-admin", async route => {
    AuthSessionService.getSession.mockResolvedValue({ userId: USER });
    AdminModel.getList.mockResolvedValue([]);

    const res = await call(route);

    expect(res.status).toBe(403);
  });

  test.each(routes)("$method $path answers 403 to an admin below privilege 5", async route => {
    AuthSessionService.getSession.mockResolvedValue({ userId: USER });
    AdminModel.getList.mockResolvedValue([{ userId: USER, privilege: 4 }]);

    const res = await call(route);

    expect(res.status).toBe(403);
  });

  test.each([
    { method: "put", path: "/gacha-pool" },
    { method: "post", path: "/gacha-pool" },
    { method: "delete", path: "/gacha-pool/1" },
    { method: "post", path: "/gacha-banners" },
    { method: "put", path: "/gacha-banners/1" },
    { method: "delete", path: "/gacha-banners/1" },
    { method: "post", path: "/global-orders" },
    { method: "put", path: "/global-orders" },
    { method: "delete", path: "/global-orders/1" },
  ])("$method $path needs privilege 9", async route => {
    AuthSessionService.getSession.mockResolvedValue({ userId: USER });
    AdminModel.getList.mockResolvedValue([{ userId: USER, privilege: 8 }]);

    const res = await call(route);

    expect(res.status).toBe(403);
  });
});
