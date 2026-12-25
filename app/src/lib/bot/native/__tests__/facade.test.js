const express = require("express");
const request = require("supertest");
const { createHmac } = require("node:crypto");
const { execFileSync } = require("node:child_process");

const originalEngine = process.env.BOT_ENGINE;
afterEach(() => {
  if (originalEngine === undefined) delete process.env.BOT_ENGINE;
  else process.env.BOT_ENGINE = originalEngine;
});

test.each(["invalid", "", "Native", "bottender"])(
  "invalid BOT_ENGINE %p throws on load",
  engine => {
    process.env.BOT_ENGINE = engine;
    jest.isolateModules(() => {
      expect(() => jest.requireActual("../../index")).toThrow(
        `Unsupported BOT_ENGINE: ${engine}. Only native is supported`
      );
    });
  }
);

test.each([undefined, "native"])(
  "engine %p exports native symbols and invalidates only native state",
  async engine => {
    if (engine === undefined) delete process.env.BOT_ENGINE;
    else process.env.BOT_ENGINE = engine;
    await jest.isolateModulesAsync(async () => {
      const facade = jest.requireActual("../../index");
      const native = require("../index");
      expect(facade.engine).toBe("native");
      for (const name of [
        "chain",
        "withProps",
        "getClient",
        "Context",
        "LineContext",
        "router",
        "route",
        "text",
        "line",
        "clearLineSession",
        "mountWebhook",
      ]) {
        expect(facade[name]).toBe(native[name]);
      }
      const { redis } = require("../../../../util/redis");
      redis.del.mockResolvedValueOnce(7);
      expect(await facade.clearLineSession("C1")).toBe(7);
      expect(redis.del).toHaveBeenLastCalledWith("bot:native:v1:line:group:C1");
    });
  }
);

test("native selects once and does not load the removed engine, server, or Redis on import", () => {
  process.env.BOT_ENGINE = "native";
  jest.isolateModules(() => {
    const before = new Set(Object.keys(require.cache));
    const facade = jest.requireActual("../../index");
    expect(facade.engine).toBe("native");
    expect(facade.bottender).toBeUndefined();
    process.env.BOT_ENGINE = "invalid";
    expect(jest.requireActual("../../index")).toBe(facade);
    const added = Object.keys(require.cache).filter(path => !before.has(path));
    expect(added.some(path => /node_modules\/bottender\//.test(path))).toBe(false);
  });
  // Jest's isolated registry does not expose every module through require.cache.
  // Verify the real Node loader too, including the worker's getClient-only path.
  const output = execFileSync(
    process.execPath,
    [
      "--import",
      "tsx",
      "-e",
      `
    const assert = require('node:assert/strict');
    const bot = require('./src/lib/bot');
    assert.equal(bot.engine, 'native');
    assert.equal(bot.getClient('line'), bot.getClient('line'));
    const loaded = Object.keys(require.cache).map(p => p.split('?')[0]);
    assert(loaded.some(p => /\\/native\\/client\\.[jt]s$/.test(p)));
    assert(!loaded.some(p => p.includes('/node_modules/bottender/')));
    assert(!loaded.some(p => /\\/(native\\/(server|state-store)|util\\/redis)\\.[jt]s$/.test(p)));
    console.log('isolated native ok');
  `,
    ],
    {
      cwd: require("node:path").resolve(__dirname, "../../../../.."),
      env: { ...process.env, BOT_ENGINE: "native", LINE_ACCESS_TOKEN: "test-only-token" },
      encoding: "utf8",
    }
  );
  expect(output).toContain("isolated native ok");
});

test("native invalidation shares webhook queue and cannot resurrect an in-flight session", async () => {
  process.env.BOT_ENGINE = "native";
  await jest.isolateModulesAsync(async () => {
    const facade = jest.requireActual("../../index");
    const { redis } = require("../../../../util/redis");
    const data = new Map([["line:C1", "legacy untouched"]]);
    redis.get.mockImplementation(async key => data.get(key) ?? null);
    redis.set.mockImplementation(async (key, value) => data.set(key, value));
    redis.del.mockImplementation(async key => Number(data.delete(key)));
    let release;
    let started;
    const entered = new Promise(resolve => {
      started = resolve;
    });
    const barrier = new Promise(resolve => {
      release = resolve;
    });
    const server = express();
    const channelSecret = "test-only-secret";
    const { createWebhookHandler } = require("../../../../middleware/lineWebhook");
    const handler = facade.mountWebhook(server, {
      http: createWebhookHandler,
      app: async ctx => {
        started();
        await barrier;
        ctx.setState({ shouldDisappear: true });
      },
      client: { reply: jest.fn() },
      channelSecret,
      initialState: {},
    });
    const body = JSON.stringify({
      events: [{ type: "follow", source: { type: "group", groupId: "C1" } }],
    });
    await request(server)
      .post("/webhooks/line")
      .set("Content-Type", "application/json")
      .set("x-line-signature", createHmac("sha256", channelSecret).update(body).digest("base64"))
      .send(body)
      .expect(200);
    await entered;
    const invalidating = facade.clearLineSession("C1");
    expect(redis.del).not.toHaveBeenCalledWith("bot:native:v1:line:group:C1");
    release();
    expect(await invalidating).toBe(1);
    await handler.drain();
    expect(data.has("bot:native:v1:line:group:C1")).toBe(false);
    expect(data.get("line:C1")).toBe("legacy untouched");
  });
});

test("GuildSessionService delegates and preserves the facade return value", () => {
  jest.isolateModules(() => {
    const facade = require("../../index");
    const promise = Promise.resolve(4);
    facade.clearLineSession.mockReturnValueOnce(promise);
    const GuildSessionService = require("../../../../service/GuildSessionService");
    expect(GuildSessionService.clearLineSession("C1")).toBe(promise);
    expect(facade.clearLineSession).toHaveBeenCalledWith("C1");
  });
});

test("group cache uses axios with the shared timeout, preserving keys, shapes and EX 60", async () => {
  let line;
  let axios;
  let redis;
  jest.isolateModules(() => {
    axios = jest.requireActual("axios").default;
    axios.defaults.timeout = 5000;
    jest
      .spyOn(axios, "get")
      .mockResolvedValueOnce({ data: { groupId: "C1", groupName: "name" } })
      .mockResolvedValueOnce({ data: { count: 3 } });
    redis = require("../../../../util/redis").redis;
    redis.get.mockResolvedValue(null);
    line = require("../../../line");
  });
  expect(await line.getGroupSummary("C1")).toEqual({ groupId: "C1", groupName: "name" });
  expect(await line.getGroupCount("C1")).toEqual({ count: 3 });
  expect(redis.set).toHaveBeenCalledWith(
    "C1_summary",
    JSON.stringify({ groupId: "C1", groupName: "name" }),
    { expiration: { type: "EX", value: 60 } }
  );
  expect(redis.set).toHaveBeenCalledWith("C1_count", '{"count":3}', {
    expiration: { type: "EX", value: 60 },
  });
  redis.get.mockResolvedValueOnce('{"groupName":"cached"}').mockResolvedValueOnce('{"count":9}');
  expect(await line.getGroupSummary("C1")).toEqual({ groupName: "cached" });
  expect(await line.getGroupCount("C1")).toEqual({ count: 9 });
  expect(axios.get).toHaveBeenCalledTimes(2);
  expect(axios.get).toHaveBeenNthCalledWith(1, "https://api.line.me/v2/bot/group/C1/summary", {
    headers: { Authorization: expect.any(String) },
  });
  expect(axios.get).toHaveBeenNthCalledWith(
    2,
    "https://api.line.me/v2/bot/group/C1/members/count",
    {
      headers: { Authorization: expect.any(String) },
    }
  );
  expect(axios.defaults.timeout).toBe(5000);
  axios.get.mockRestore();
});
