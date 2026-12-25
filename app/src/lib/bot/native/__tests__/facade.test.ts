import { execFileSync } from "node:child_process";
import { createHmac } from "node:crypto";
import path from "node:path";
import type { AxiosStatic } from "axios";
import express from "express";
import request from "supertest";
import { partial } from "../../../../../__tests__/helpers/partial";
import type * as LineWebhookModule from "../../../../middleware/lineWebhook";
import type * as GuildSessionServiceModule from "../../../../service/group/GuildSessionService";
import type * as RedisModule from "../../../../util/redis";
import type * as LineModule from "../../../line";
import type * as FacadeModule from "../../index";
import type { LineClient } from "../client";
import type { LineContext } from "../context";
import type * as NativeModule from "../index";

/** The mocked Redis client of the module registry in use. */
const mockedRedis = () =>
  jest.mocked(jest.requireMock<typeof RedisModule>("../../../../util/redis").redis);

function deferred(): { promise: Promise<void>; resolve: () => void } {
  let resolve = (): void => undefined;
  const promise = new Promise<void>(done => {
    resolve = done;
  });
  return { promise, resolve };
}

const originalEngine = process.env["BOT_ENGINE"];
afterEach(() => {
  if (originalEngine === undefined) delete process.env["BOT_ENGINE"];
  else process.env["BOT_ENGINE"] = originalEngine;
});

test.each(["invalid", "", "Native", "bottender"])(
  "invalid BOT_ENGINE %p throws on load",
  engine => {
    process.env["BOT_ENGINE"] = engine;
    jest.isolateModules(() => {
      expect(() => jest.requireActual<typeof FacadeModule>("../../index")).toThrow(
        `Unsupported BOT_ENGINE: ${engine}. Only native is supported`
      );
    });
  }
);

test.each([undefined, "native"])(
  "engine %p exports native symbols and invalidates only native state",
  async engine => {
    if (engine === undefined) delete process.env["BOT_ENGINE"];
    else process.env["BOT_ENGINE"] = engine;
    await jest.isolateModulesAsync(async () => {
      const facade = jest.requireActual<typeof FacadeModule>("../../index");
      const native = jest.requireActual<typeof NativeModule>("../index");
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
        expect(Reflect.get(facade, name)).toBe(Reflect.get(native, name));
      }
      const redis = mockedRedis();
      redis.del.mockResolvedValueOnce(7);
      expect(await facade.clearLineSession("C1")).toBe(7);
      expect(redis.del).toHaveBeenLastCalledWith("bot:native:v1:line:group:C1");
    });
  }
);

test("native selects once and does not load the removed engine, server, or Redis on import", () => {
  process.env["BOT_ENGINE"] = "native";
  jest.isolateModules(() => {
    const before = new Set(Object.keys(require.cache));
    const facade = jest.requireActual<typeof FacadeModule>("../../index");
    expect(facade.engine).toBe("native");
    expect(Reflect.get(facade, "bottender")).toBeUndefined();
    process.env["BOT_ENGINE"] = "invalid";
    expect(jest.requireActual<typeof FacadeModule>("../../index")).toBe(facade);
    const added = Object.keys(require.cache).filter(file => !before.has(file));
    expect(added.some(file => file.includes("node_modules/bottender/"))).toBe(false);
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
      cwd: path.resolve(__dirname, "../../../../.."),
      env: { ...process.env, BOT_ENGINE: "native", LINE_ACCESS_TOKEN: "test-only-token" },
      encoding: "utf8",
    }
  );
  expect(output).toContain("isolated native ok");
});

test("native invalidation shares webhook queue and cannot resurrect an in-flight session", async () => {
  process.env["BOT_ENGINE"] = "native";
  await jest.isolateModulesAsync(async () => {
    const facade = jest.requireActual<typeof FacadeModule>("../../index");
    const redis = mockedRedis();
    const data = new Map([["line:C1", "legacy untouched"]]);
    redis.get.mockImplementation(key => Promise.resolve(data.get(String(key)) ?? null));
    redis.set.mockImplementation((key, value) => {
      data.set(String(key), String(value));
      return Promise.resolve("OK");
    });
    redis.del.mockImplementation(key => Promise.resolve(Number(data.delete(String(key)))));
    const { promise: entered, resolve: started } = deferred();
    const { promise: barrier, resolve: release } = deferred();
    const server = express();
    const channelSecret = "test-only-secret";
    const { createWebhookHandler } = jest.requireActual<typeof LineWebhookModule>(
      "../../../../middleware/lineWebhook"
    );
    const handler = facade.mountWebhook(server, {
      http: createWebhookHandler,
      app: async (ctx: LineContext) => {
        started();
        await barrier;
        ctx.setState({ shouldDisappear: true });
      },
      client: partial<LineClient>({ reply: jest.fn() }),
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
    const facade = jest.mocked(jest.requireMock<typeof FacadeModule>("../../index"));
    const promise = Promise.resolve(4);
    facade.clearLineSession.mockReturnValueOnce(promise);
    const GuildSessionService = jest.requireActual<typeof GuildSessionServiceModule>(
      "../../../../service/group/GuildSessionService"
    );
    expect(GuildSessionService.clearLineSession("C1")).toBe(promise);
    expect(facade.clearLineSession).toHaveBeenCalledWith("C1");
  });
});

/** What `load` returns from a module registry of its own. */
function isolated<T>(load: () => T): T {
  const loaded: T[] = [];
  jest.isolateModules(() => {
    loaded.push(load());
  });
  return loaded[0] as T;
}

test("group cache uses axios with the shared timeout, preserving keys, shapes and EX 60", async () => {
  const { line, axios, axiosGet, redis } = isolated(() => {
    const http = jest.requireActual<{ default: AxiosStatic }>("axios").default;
    http.defaults.timeout = 5000;
    const get = jest
      .spyOn(http, "get")
      .mockResolvedValueOnce({ data: { groupId: "C1", groupName: "name" } })
      .mockResolvedValueOnce({ data: { count: 3 } });
    const client = mockedRedis();
    client.get.mockResolvedValue(null);
    const lib = jest.requireActual<typeof LineModule>("../../../line");
    return { line: lib, axios: http, axiosGet: get, redis: client };
  });
  expect(await line.getGroupSummary("C1")).toEqual({ groupId: "C1", groupName: "name" });
  expect(await line.getGroupCount("C1")).toEqual({ count: 3 });
  expect(redis.set).toHaveBeenCalledWith(
    "line:group-summary:C1",
    JSON.stringify({ groupId: "C1", groupName: "name" }),
    { expiration: { type: "EX", value: 60 } }
  );
  expect(redis.set).toHaveBeenCalledWith("line:group-count:C1", '{"count":3}', {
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
  axiosGet.mockRestore();
});
