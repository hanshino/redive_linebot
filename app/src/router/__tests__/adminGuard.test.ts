import express, { type Router } from "express";
import request from "supertest";
import { partial, stub } from "../../../__tests__/helpers/partial";
import { apiErrorHandler } from "../../middleware/apiError";
import { requireAdmin } from "../../middleware/validation";
import * as AdminModule from "../../model/system/Admin";
import * as AuthSessionServiceModule from "../../service/user/AuthSessionService";
import type { SessionProfile } from "../../util/sessionProfile";
import { router as adminRouter } from "../admin";
import { router as apiRouter } from "../api";
import { admin as couponRouter } from "../subscription/couponRouter";
import { admin as equipmentRouter } from "../inventory/equipmentRouter";
import { admin as godStoneShopRouter } from "../stone/godStoneShopRouter";
import { adminRouter as worldBossRouter } from "../worldboss/worldBossRouter";

// Every /api/admin endpoint sits behind the admin guard, with the real middleware.
jest.unmock("../../middleware/validation");
jest.mock("../../service/user/AuthSessionService", () => {
  const actual = jest.requireActual<typeof AuthSessionServiceModule>(
    "../../service/user/AuthSessionService"
  );
  return { ...actual, getSession: jest.fn() };
});
jest.mock("../../model/system/Admin", () => ({ getList: jest.fn(), find: jest.fn() }));

const AuthSessionService = jest.mocked(AuthSessionServiceModule);
const AdminModel = jest.mocked(AdminModule);

const USER = "U" + "a".repeat(32);
/** The column is text. */
const adminAt = (privilege: number) =>
  partial<AdminModule.AdminRow>({ userId: USER, privilege: String(privilege) });

type Method = "get" | "post" | "put" | "delete";
interface Route {
  method: Method;
  path: string;
}

/** What these tests read of a router's layers; Express's published types leave most of it out. */
interface Layer {
  route?: { path: string; methods: Partial<Record<Method, boolean>> };
  matchers?: ((path: string) => unknown)[];
  handle: { stack?: unknown[] };
  slash: boolean;
}
const layersOf = (router: Router): Layer[] => stub(router.stack);

/** The routes a router declares itself (not the ones of routers mounted in it). */
function routesOf(router: Router, prefix = ""): Route[] {
  return layersOf(router).flatMap(({ route }) =>
    route
      ? (Object.keys(route.methods) as Method[]).map(method => ({
          method,
          path: prefix + route.path.replace(/:\w+/g, "1"),
        }))
      : []
  );
}

const routes = [
  ...routesOf(adminRouter),
  ...routesOf(equipmentRouter),
  ...routesOf(couponRouter),
  ...routesOf(worldBossRouter),
  ...routesOf(godStoneShopRouter, "/god-stone-shop"),
];

function createApp() {
  const app = express();
  app.use(express.json());
  app.use("/api/admin", adminRouter);
  app.use("/api", apiErrorHandler);
  return app;
}

const origin = () => {
  const domain = process.env["APP_DOMAIN"] ?? "";
  return domain === "" ? "" : `https://${domain}`;
};

const call = ({ method, path }: Route) =>
  request(createApp())
    [method](`/api/admin${path}`)
    .set("Cookie", "redive_session=tok")
    .set("Origin", origin())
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

  test("no admin route is declared outside the guarded router", () => {
    const outside = routesOf(apiRouter).filter(route => route.path.startsWith("/admin"));
    const mounts = layersOf(apiRouter).filter(
      layer => !layer.route && layer.matchers?.some(match => Boolean(match("/admin/x"))) === true
    );

    expect(outside).toEqual([]);
    // Layers that match /admin/*: the path-less ones every request passes, and the admin router.
    expect(
      mounts.filter(layer => layer.handle.stack !== undefined).map(layer => layer.handle)
    ).toEqual(expect.arrayContaining([adminRouter]));
    expect(
      mounts.filter(
        layer => layer.handle.stack !== undefined && layer.handle !== adminRouter && !layer.slash
      )
    ).toEqual([]);
  });

  test("the API error handler is the /api router's last layer", () => {
    expect(apiRouter.stack.at(-1)?.handle).toBe(apiErrorHandler);
  });

  test("an admin at privilege 5 gets through the guard", async () => {
    AuthSessionService.getSession.mockResolvedValue(partial<SessionProfile>({ userId: USER }));
    AdminModel.getList.mockResolvedValue([adminAt(5)]);
    const app = express();
    const guarded = express.Router();
    guarded.use(requireAdmin(5));
    guarded.get("/ping", (req, res) => {
      res.json({ privilege: req.profile?.privilege });
    });
    app.use(guarded);

    const res = await request(app).get("/ping").set("Cookie", "redive_session=tok");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ privilege: "5" });
  });

  test.each(routes)("$method $path answers 401 without a session", async route => {
    AuthSessionService.getSession.mockResolvedValue(null);

    const res = await call(route);

    expect(res.status).toBe(401);
  });

  test.each(routes)("$method $path answers 403 to a signed-in non-admin", async route => {
    AuthSessionService.getSession.mockResolvedValue(partial<SessionProfile>({ userId: USER }));
    AdminModel.getList.mockResolvedValue([]);

    const res = await call(route);

    expect(res.status).toBe(403);
  });

  test.each(routes)("$method $path answers 403 to an admin below privilege 5", async route => {
    AuthSessionService.getSession.mockResolvedValue(partial<SessionProfile>({ userId: USER }));
    AdminModel.getList.mockResolvedValue([adminAt(4)]);

    const res = await call(route);

    expect(res.status).toBe(403);
  });

  test.each<Route>([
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
    AuthSessionService.getSession.mockResolvedValue(partial<SessionProfile>({ userId: USER }));
    AdminModel.getList.mockResolvedValue([adminAt(8)]);

    const res = await call(route);

    expect(res.status).toBe(403);
  });
});
