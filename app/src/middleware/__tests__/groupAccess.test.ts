import express, { type Express, type Response } from "express";
import request from "supertest";
import { partial } from "../../../__tests__/helpers/partial";
import * as AchievementModule from "../../model/achievement/Achievement";
import * as AchievementCategoryModule from "../../model/achievement/AchievementCategory";
import * as UserAchievementModule from "../../model/achievement/UserAchievement";
import * as UserAchievementProgressModule from "../../model/achievement/UserAchievementProgress";
import * as AuthSessionServiceModule from "../../service/user/AuthSessionService";
import type { SessionProfile } from "../../util/sessionProfile";
import * as GroupAccessServiceModule from "../../service/group/GroupAccessService";
import * as GroupConfigServiceModule from "../../service/group/GroupConfigService";
import * as TopicQuery from "../../service/topic/query";
import type * as ApiModule from "../../router/api";

// Group API authorization regression test. Runs the real verifyToken (the
// global auth mock in __tests__/setup.ts lets everything through) and mocks
// GroupAccessService so each case pins the exact {member, admin} flags.
// ts-jest hoists every mock above the imports; the router loads later, in createApp.
jest.unmock("../validation");
jest.mock("../../service/user/AuthSessionService", () => {
  const actual = jest.requireActual<typeof AuthSessionServiceModule>(
    "../../service/user/AuthSessionService"
  );
  return { ...actual, getSession: jest.fn() };
});
jest.mock("../../model/system/Admin", () => ({
  getList: jest.fn().mockResolvedValue([]),
  find: jest.fn().mockResolvedValue(undefined),
}));
jest.mock("../../service/group/GroupAccessService", () => ({ resolve: jest.fn() }));

const ok = (_req: unknown, res: Response) => res.json({ ok: true });
jest.mock("../../handler/group/GroupRecordHandler", () => ({ getRankDatas: jest.fn(ok) }));
jest.mock("../../handler/command/CustomerOrderHandler", () => ({
  fetchCustomerOrders: jest.fn(ok),
  insertOrder: jest.fn(ok),
  updateOrder: jest.fn(ok),
  setCustomerOrderStatus: jest.fn(ok),
}));
jest.mock("../../handler/guildbattle/GuildBattleHandler", () => ({
  showSigninList: jest.fn(ok),
  getGuildBattleConfig: jest.fn(ok),
  updateGuildBattleConfig: jest.fn(ok),
}));
jest.mock("../../handler/group/GuildHandler", () => ({
  getGuildSummarys: jest.fn(ok),
  getGuildSummary: jest.fn(ok),
}));
jest.mock("../../service/group/GroupConfigService", () => ({
  fetchConfig: jest.fn().mockResolvedValue({ Battle: "Y" }),
  getDiscordWebhook: jest.fn().mockResolvedValue(null),
  getWelcomeMessage: jest.fn().mockResolvedValue(""),
  getSender: jest.fn().mockResolvedValue({}),
  setSender: jest.fn().mockResolvedValue(1),
  writeConfig: jest.fn().mockResolvedValue(1),
  setDiscordWebhook: jest.fn().mockResolvedValue(1),
  removeDicordWebhook: jest.fn().mockResolvedValue(1),
  setWelcomeMessage: jest.fn().mockResolvedValue(1),
}));
jest.mock("../../service/topic/query", () => ({
  topUserKeywords: jest.fn().mockResolvedValue([]),
  topGroupKeywords: jest.fn().mockResolvedValue([]),
}));
jest.mock("../../model/achievement/Achievement", () => ({ allWithCategories: jest.fn() }));
jest.mock("../../model/achievement/AchievementCategory", () => ({ all: jest.fn() }));
jest.mock("../../model/achievement/UserAchievement", () => ({
  findByUser: jest.fn(),
  getRecentByUser: jest.fn(),
  getUnlockRank: jest.fn(),
}));
jest.mock("../../model/achievement/UserAchievementProgress", () => ({
  getNearCompletion: jest.fn(),
  findByUser: jest.fn(),
}));

const AuthSessionService = jest.mocked(AuthSessionServiceModule);
const GroupAccessService = jest.mocked(GroupAccessServiceModule);
const GroupConfigService = jest.mocked(GroupConfigServiceModule);
const AchievementModel = jest.mocked(AchievementModule);
const CategoryModel = jest.mocked(AchievementCategoryModule);
const UserAchievementModel = jest.mocked(UserAchievementModule);
const UserProgressModel = jest.mocked(UserAchievementProgressModule);

const USER_ID = "U" + "a".repeat(32);
const OTHER_USER_ID = "U" + "b".repeat(32);
const GROUP_ID = "C" + "c".repeat(32);
const ROOM_ID = "R" + "d".repeat(32);
const ORIGIN = "https://pudding.example";
const OLD_ENV = process.env;

const NONE = { member: false, admin: false };
const MEMBER_ONLY = { member: true, admin: false };
const ADMIN = { member: true, admin: true };
const SITE_ADMIN = { member: false, admin: true };

function createApp() {
  const app = express();
  app.use(express.json());
  app.use("/api", jest.requireActual<typeof ApiModule>("../../router/api").router);
  return app;
}

type Method = "get" | "post" | "put" | "delete";
interface Endpoint {
  method: Method;
  path: string;
  body?: object;
}

let app: Express;

function call(
  method: Method,
  path: string,
  { auth = true, body }: { auth?: boolean; body?: object | undefined } = {}
) {
  let req = request(app)[method](path).set("Origin", ORIGIN);
  if (auth) req = req.set("Cookie", "redive_session=tok");
  if (body) req = req.send(body);
  return req;
}

beforeEach(() => {
  jest.clearAllMocks();
  process.env = { ...OLD_ENV, NODE_ENV: "production", APP_DOMAIN: "pudding.example" };
  jest.spyOn(console, "error").mockReturnValue(undefined);
  AuthSessionService.getSession.mockResolvedValue(
    partial<SessionProfile>({ userId: USER_ID, displayName: "me" })
  );
  app = createApp();
});

afterEach(() => {
  jest.mocked(console.error).mockRestore();
});

afterAll(() => {
  process.env = OLD_ENV;
});

const G = `/api/groups/${GROUP_ID}`;
const MEMBER_ENDPOINTS: Endpoint[] = [
  { method: "get", path: `${G}/speak-rank` },
  { method: "get", path: `${G}/config` },
  { method: "get", path: `/api/topic/group/${GROUP_ID}` },
  { method: "get", path: `/api/guilds/${GROUP_ID}` },
  { method: "get", path: `/api/guilds/${GROUP_ID}/battle-signs/months/5` },
  { method: "get", path: `/api/guilds/${GROUP_ID}/battle-config` },
  { method: "get", path: `/api/sources/${GROUP_ID}/custom-orders` },
];
const ADMIN_ENDPOINTS: Endpoint[] = [
  { method: "put", path: `${G}/sender`, body: { name: "bot", iconUrl: "" } },
  { method: "put", path: `${G}/features/Battle/1` },
  {
    method: "post",
    path: `${G}/discord-webhook`,
    body: { webhook: "https://discord.com/api/webhooks/1/x" },
  },
  { method: "delete", path: `${G}/discord-webhook` },
  { method: "post", path: `${G}/welcome-message`, body: { message: "hi" } },
  { method: "put", path: `/api/guilds/${GROUP_ID}/battle-config`, body: { signMessage: "x" } },
  { method: "post", path: `/api/sources/${GROUP_ID}/custom-orders`, body: {} },
  { method: "put", path: `/api/sources/${GROUP_ID}/custom-orders`, body: {} },
  { method: "put", path: `/api/sources/${GROUP_ID}/custom-orders/abc/status`, body: {} },
];
const ALL_GUARDED: Endpoint[] = [
  ...MEMBER_ENDPOINTS,
  ...ADMIN_ENDPOINTS,
  { method: "get", path: `${G}/me` },
];

describe("not logged in -> 401", () => {
  it.each(ALL_GUARDED)("$method $path", async ({ method, path, body }) => {
    const res = await call(method, path, { auth: false, body });
    expect(res.status).toBe(401);
    expect(GroupAccessService.resolve).not.toHaveBeenCalled();
  });
});

describe("member-level endpoints", () => {
  it.each(MEMBER_ENDPOINTS)("$method $path -> 403 for a non-member", async ({ method, path }) => {
    GroupAccessService.resolve.mockResolvedValue(NONE);
    const res = await call(method, path);
    expect(res.status).toBe(403);
    expect(GroupAccessService.resolve).toHaveBeenCalledWith(GROUP_ID, USER_ID);
  });

  it.each(MEMBER_ENDPOINTS)("$method $path -> 200 for a member", async ({ method, path }) => {
    GroupAccessService.resolve.mockResolvedValue(MEMBER_ONLY);
    const res = await call(method, path);
    expect(res.status).toBe(200);
  });

  it.each(MEMBER_ENDPOINTS)(
    "$method $path -> 200 for a site admin outside the group",
    async ({ method, path }) => {
      GroupAccessService.resolve.mockResolvedValue(SITE_ADMIN);
      const res = await call(method, path);
      expect(res.status).toBe(200);
    }
  );
});

describe("admin-level endpoints", () => {
  it.each(ADMIN_ENDPOINTS)(
    "$method $path -> 403 for a non-member",
    async ({ method, path, body }) => {
      GroupAccessService.resolve.mockResolvedValue(NONE);
      const res = await call(method, path, { body });
      expect(res.status).toBe(403);
    }
  );

  it.each(ADMIN_ENDPOINTS)(
    "$method $path -> 403 for a member who cannot manage the group",
    async ({ method, path, body }) => {
      GroupAccessService.resolve.mockResolvedValue(MEMBER_ONLY);
      const res = await call(method, path, { body });
      expect(res.status).toBe(403);
    }
  );

  it.each(ADMIN_ENDPOINTS)(
    "$method $path -> 200 for a group admin",
    async ({ method, path, body }) => {
      GroupAccessService.resolve.mockResolvedValue(ADMIN);
      const res = await call(method, path, { body });
      expect(res.status).toBe(200);
    }
  );

  it("a denied write never reaches the model", async () => {
    GroupAccessService.resolve.mockResolvedValue(MEMBER_ONLY);
    await call("post", `${G}/discord-webhook`, {
      body: { webhook: "https://discord.com/api/webhooks/1/x" },
    });
    expect(GroupConfigService.setDiscordWebhook).not.toHaveBeenCalled();
  });
});

describe("malformed group id -> 400 before any lookup", () => {
  it.each<[Method, string]>([
    ["get", "/api/groups/nope/me"],
    ["get", "/api/groups/nope/config"],
    ["get", "/api/groups/nope/speak-rank"],
    ["put", "/api/groups/nope/features/Battle/1"],
  ])("%s %s", async (method, path) => {
    const res = await call(method, path);
    expect(res.status).toBe(400);
    expect(GroupAccessService.resolve).not.toHaveBeenCalled();
  });
});

describe("GET /api/groups/:groupId/me", () => {
  it.each([NONE, MEMBER_ONLY, ADMIN, SITE_ADMIN])("returns the resolved flags %o", async flags => {
    GroupAccessService.resolve.mockResolvedValue(flags);
    const res = await call("get", `${G}/me`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual(flags);
    expect(GroupAccessService.resolve).toHaveBeenCalledWith(GROUP_ID, USER_ID);
  });
});

describe("GET /api/groups/:groupId/config webhook masking", () => {
  const WEBHOOK = "https://discord.com/api/webhooks/123456789/s3cr3t-token";

  beforeEach(() => {
    GroupConfigService.getDiscordWebhook.mockResolvedValue(WEBHOOK);
  });

  it("masks the webhook token for a member who cannot manage the group", async () => {
    GroupAccessService.resolve.mockResolvedValue(MEMBER_ONLY);
    const res = await call("get", `${G}/config`);
    expect(res.status).toBe(200);
    expect(res.body.DiscordWebhook).toBe("https://discord.com/api/webhooks/123456789/****");
    expect(JSON.stringify(res.body)).not.toContain("s3cr3t-token");
  });

  it("returns the real webhook to a group admin", async () => {
    GroupAccessService.resolve.mockResolvedValue(ADMIN);
    const res = await call("get", `${G}/config`);
    expect(res.body.DiscordWebhook).toBe(WEBHOOK);
  });

  it("keeps an unset webhook as-is", async () => {
    GroupConfigService.getDiscordWebhook.mockResolvedValue(null);
    GroupAccessService.resolve.mockResolvedValue(MEMBER_ONLY);
    const res = await call("get", `${G}/config`);
    expect(res.body.DiscordWebhook).toBeNull();
  });
});

describe("topic/group passes the verified group through", () => {
  it("queries the group's keywords only after the member check", async () => {
    GroupAccessService.resolve.mockResolvedValue(MEMBER_ONLY);
    await call("get", `/api/topic/group/${GROUP_ID}?days=7`);
    expect(TopicQuery.topGroupKeywords).toHaveBeenCalledWith(GROUP_ID, { days: 7 });
  });

  it("does not query for a non-member", async () => {
    GroupAccessService.resolve.mockResolvedValue(NONE);
    await call("get", `/api/topic/group/${GROUP_ID}`);
    expect(TopicQuery.topGroupKeywords).not.toHaveBeenCalled();
  });
});

describe("custom orders on non-group sources", () => {
  it.each(["get", "post", "put"] as const)("%s own user source -> 200", async method => {
    const res = await call(method, `/api/sources/${USER_ID}/custom-orders`, { body: {} });
    expect(res.status).toBe(200);
    expect(GroupAccessService.resolve).not.toHaveBeenCalled();
  });

  it.each(["get", "post", "put"] as const)("%s another user's source -> 403", async method => {
    const res = await call(method, `/api/sources/${OTHER_USER_ID}/custom-orders`, { body: {} });
    expect(res.status).toBe(403);
  });

  it.each(["get", "post", "put"] as const)("%s room source -> 403", async method => {
    const res = await call(method, `/api/sources/${ROOM_ID}/custom-orders`, { body: {} });
    expect(res.status).toBe(403);
  });
});

describe("GET /api/achievements/user/:userId stays public but projected", () => {
  beforeEach(() => {
    CategoryModel.all.mockResolvedValue([
      partial<AchievementCategoryModule.AchievementCategoryRow>({ key: "chat", name: "Chat" }),
    ]);
    UserAchievementModel.findByUser.mockResolvedValue([]);
    UserAchievementModel.getRecentByUser.mockResolvedValue([]);
    UserProgressModel.getNearCompletion.mockResolvedValue([]);
    UserProgressModel.findByUser.mockResolvedValue([]);
  });

  it("works without login and leaks no private achievement fields", async () => {
    AchievementModel.allWithCategories.mockResolvedValue([
      partial<AchievementModule.AchievementWithCategory>({
        id: 1,
        key: "chat_100",
        name: "Chatter",
        category_key: "chat",
        target_value: 100,
        description: "say 100 things",
        condition: { threshold: 100 },
        notify_message: "spoiler",
        notify_on_unlock: 1,
      }),
    ]);
    const res = await call("get", `/api/achievements/user/${OTHER_USER_ID}`, { auth: false });
    expect(res.status).toBe(200);
    const body = JSON.stringify(res.body);
    expect(body).toContain("Chatter");
    expect(body).not.toContain("condition");
    expect(body).not.toContain("notify_message");
    expect(body).not.toContain("spoiler");
    // locked achievement: criteria stay hidden
    expect(body).not.toContain("say 100 things");
  });

  it("rejects a malformed user id", async () => {
    const res = await call("get", "/api/achievements/user/not-a-user", { auth: false });
    expect(res.status).toBe(400);
  });
});
