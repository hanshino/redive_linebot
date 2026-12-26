// Global test setup - mock side-effect modules and validation middleware
import express from "express";
import type * as Discord from "../src/util/discord";

// Mock Redis client (connects on require)
jest.mock("../src/util/redis", () => ({
  redis: {
    get: jest.fn().mockResolvedValue(null),
    set: jest.fn().mockResolvedValue("OK"),
    del: jest.fn().mockResolvedValue(0),
    hGet: jest.fn().mockResolvedValue(null),
    hSet: jest.fn().mockResolvedValue(0),
    hDel: jest.fn().mockResolvedValue(0),
    hGetAll: jest.fn().mockResolvedValue({}),
    exists: jest.fn().mockResolvedValue(0),
    expire: jest.fn().mockResolvedValue(1),
    lPush: jest.fn().mockResolvedValue(0),
    rPush: jest.fn().mockResolvedValue(0),
    rPop: jest.fn().mockResolvedValue(null),
    lRange: jest.fn().mockResolvedValue([]),
    lTrim: jest.fn().mockResolvedValue("OK"),
    zAdd: jest.fn().mockResolvedValue(0),
    zRangeByScore: jest.fn().mockResolvedValue([]),
    zRem: jest.fn().mockResolvedValue(0),
    zRemRangeByRank: jest.fn().mockResolvedValue(0),
    zRemRangeByScore: jest.fn().mockResolvedValue(0),
    scanIterator: jest.fn(() =>
      (async function* () {
        // yields no key
      })()
    ),
    connect: jest.fn(),
    on: jest.fn(),
    quit: jest.fn(),
    isOpen: true,
  },
}));

// Mock connection.js (creates Socket.IO on require)
jest.mock("../src/util/connection", () => ({
  server: express(),
  http: { listen: jest.fn() },
  io: {
    attach: jest.fn(),
    on: jest.fn(),
    emit: jest.fn(),
    use: jest.fn(),
    of: jest.fn().mockReturnValue({ on: jest.fn(), emit: jest.fn(), use: jest.fn() }),
  },
}));

// Mock validation middleware - bypass all auth
interface AuthedRequest {
  profile?: { userId?: string; privilege: number };
}
type Next = () => void;
const mockAdmin = (): { userId: string; privilege: number } => ({
  userId: "U" + "a".repeat(32),
  privilege: 9,
});
const mockPass = (_req: unknown, _res: unknown, next: Next): void => {
  next();
};
jest.mock("../src/middleware/validation", () => ({
  verifyToken: (req: AuthedRequest, _res: unknown, next: Next) => {
    req.profile = mockAdmin();
    next();
  },
  verifyAdmin: (req: AuthedRequest, _res: unknown, next: Next) => {
    req.profile = { ...req.profile, privilege: 9 };
    next();
  },
  requireSameOrigin: mockPass,
  verifyPrivilege: () => mockPass,
  requireAdmin: () => [
    (req: AuthedRequest, _res: unknown, next: Next) => {
      req.profile = mockAdmin();
      next();
    },
  ],
  lineSourceIdParam: () => mockPass,
  lineGroupIdParam: () => mockPass,
  lineUserIdParam: () => mockPass,
  verifySponsorshipOwner: mockPass,
  socketSetProfile: jest.fn(),
  socketVerifyAdmin: jest.fn(),
}));

// Mock MySQL/knex (prevents real DB connection)
/** A jest mock that is also a chainable knex query builder: every method is a mock on it. */
type MockQueryBuilder = jest.Mock & Record<string, unknown>;

function createMockQueryBuilder(): MockQueryBuilder {
  const qb = jest.fn() as MockQueryBuilder;
  qb.mockImplementation(() => qb);
  const chainMethods = [
    "select",
    "from",
    "where",
    "whereIn",
    "whereNot",
    "whereNull",
    "whereNotNull",
    "whereBetween",
    "andWhere",
    "orWhere",
    "join",
    "leftJoin",
    "rightJoin",
    "innerJoin",
    "orderBy",
    "groupBy",
    "having",
    "limit",
    "offset",
    "distinct",
    "column",
    "columns",
    "returning",
    "as",
    "on",
    "onIn",
    "clearSelect",
    "clearWhere",
    "clearOrder",
    "forUpdate",
  ];
  for (const method of chainMethods) qb[method] = jest.fn().mockReturnValue(qb);
  return Object.assign(qb, {
    first: jest.fn().mockResolvedValue(null),
    insert: jest.fn().mockResolvedValue([0]),
    update: jest.fn().mockResolvedValue(0),
    del: jest.fn().mockResolvedValue(0),
    delete: jest.fn().mockResolvedValue(0),
    count: jest.fn().mockResolvedValue([{ "count(*)": 0 }]),
    sum: jest.fn().mockResolvedValue([{ sum: 0 }]),
    max: jest.fn().mockResolvedValue([{ max: null }]),
    min: jest.fn().mockResolvedValue([{ min: null }]),
    avg: jest.fn().mockResolvedValue([{ avg: null }]),
    raw: jest.fn().mockResolvedValue([]),
    transactionProvider: jest.fn().mockReturnValue(jest.fn().mockResolvedValue(qb)),
    // Support both knex transaction forms: callback `transaction(async trx => ...)`
    // (runs the callback with the builder as trx) and promise `await transaction()`
    // (resolves to the builder for manual commit/rollback).
    transaction: jest.fn((work?: (trx: MockQueryBuilder) => unknown) =>
      Promise.resolve(typeof work === "function" ? work(qb) : qb)
    ),
    isCompleted: jest.fn().mockReturnValue(false),
    commit: jest.fn().mockResolvedValue(undefined),
    rollback: jest.fn().mockResolvedValue(undefined),
    // prevent Promise resolution of the builder itself
    then: undefined,
  });
}

const mockKnex = createMockQueryBuilder();
jest.mock("../src/util/mysql", () => ({ mysql: mockKnex }));

// Mock the bot facade (prevents LINE client initialization)
jest.mock("../src/lib/bot", () => ({
  engine: "native",
  clearLineSession: jest.fn().mockResolvedValue(1),
  mountWebhook: jest.fn(),
  getClient: jest.fn(() => ({
    getGroupMemberProfile: jest.fn().mockResolvedValue({ displayName: "TestUser" }),
    getProfile: jest.fn().mockResolvedValue({ displayName: "TestUser", userId: "Utest" }),
    getUserProfile: jest.fn().mockResolvedValue({ displayName: "TestUser", userId: "Utest" }),
    getRoomMemberProfile: jest.fn().mockResolvedValue({ displayName: "TestUser" }),
    getMessageContent: jest.fn().mockResolvedValue(Buffer.alloc(0)),
    getGroupCount: jest.fn().mockResolvedValue({ count: 0 }),
    replyMessage: jest.fn().mockResolvedValue({}),
    reply: jest.fn().mockResolvedValue({}),
    getGroupMembersCount: jest.fn().mockResolvedValue(0),
    getGroupSummary: jest.fn().mockResolvedValue({ groupName: "TestGroup" }),
  })),
  chain: jest.fn((...fns) => fns),
  withProps: jest.fn(fn => fn),
  run: (action: (...args: unknown[]) => unknown, context: unknown, props: unknown) =>
    action(context, props),
  Context: jest.fn(),
  LineContext: jest.fn(),
  router: jest.fn(routes => routes),
  route: jest.fn(),
  text: jest.fn(() => jest.fn()),
  line: {
    message: jest.fn(),
    follow: jest.fn(),
    unfollow: jest.fn(),
    join: jest.fn(),
    leave: jest.fn(),
    memberJoined: jest.fn(),
    memberLeft: jest.fn(),
  },
}));

// Mock imgur (prevents external API client creation)
jest.mock("imgur", () => ({
  ImgurClient: jest.fn().mockImplementation(() => ({
    upload: jest.fn().mockResolvedValue({ data: { link: "https://i.imgur.com/test.jpg" } }),
  })),
}));

// Mock SQLite utility (prevents real SQLite file access)
const mockSqliteKnex = createMockQueryBuilder();
jest.mock("../src/util/sqlite", () => ({ openSqlite: () => mockSqliteKnex }));

// Mock i18n (prevents locale file loading)
jest.mock("../src/util/i18n", () => ({
  __: jest.fn(key => key),
  __n: jest.fn(key => key),
  setLocale: jest.fn(),
  getLocale: jest.fn().mockReturnValue("zh_tw"),
  configure: jest.fn(),
}));

// Mock Logger (prevents log file creation)
jest.mock("../src/util/Logger", () => ({
  getLogger: jest.fn().mockReturnValue({
    info: jest.fn(),
    error: jest.fn(),
    warn: jest.fn(),
    debug: jest.fn(),
  }),
  DefaultLogger: {
    info: jest.fn(),
    error: jest.fn(),
    warn: jest.fn(),
    debug: jest.fn(),
  },
  info: jest.fn(),
  error: jest.fn(),
  warn: jest.fn(),
  debug: jest.fn(),
}));

// Mock discord util (prevents external HTTP calls)
jest.mock("../src/util/discord", () => ({
  webhook: {
    test: jest.fn().mockResolvedValue(true),
    send: jest.fn().mockResolvedValue(true),
    isValid: (url: unknown) =>
      jest.requireActual<typeof Discord>("../src/util/discord").webhook.isValid(url),
  },
}));
