import type Axios from "axios";
import type * as Umami from "../umami";

const USER = "U" + "1".repeat(32);
const GROUP = "C" + "2".repeat(32);
const inGroup = (userId: string) => ({
  event: { source: { type: "group", userId, groupId: GROUP } },
});

interface Sent {
  payload: { id?: string; name: string; url: string; data: Record<string, unknown> };
}

const env = { ...process.env };
let post: jest.SpyInstance;
let trackBot: typeof Umami.trackBot;

function load(): void {
  jest.isolateModules(() => {
    // The copy of axios this copy of the module gets.
    const axios = jest.requireActual<{ default: typeof Axios }>("axios").default;
    post = jest.spyOn(axios, "post").mockResolvedValue({});
    ({ trackBot } = jest.requireActual<typeof Umami>("../umami"));
  });
}
const sent = (): Sent[] => post.mock.calls.map(call => call[1] as Sent);

beforeEach(() => {
  process.env["UMAMI_URL"] = "https://umami.test";
  process.env["UMAMI_WEBSITE_ID"] = "site";
  process.env["LINE_CHANNEL_SECRET"] = "secret";
  load();
});

afterEach(() => {
  post.mockRestore();
  process.env = { ...env };
});

test("tells players apart without sending a LINE id", () => {
  const other = "U" + "3".repeat(32);
  trackBot(inGroup(USER), "gacha_play", { ok: true });
  trackBot(inGroup(USER), "janken_duel");
  trackBot(inGroup(other), "gacha_play");

  const [first, second, third] = sent().map(({ payload }) => payload);
  expect(first).toMatchObject({
    name: "gacha_play",
    url: expect.stringMatching(/\/bot\/gacha_play$/),
    data: { ok: true, sourceType: "group", group: expect.stringMatching(/^[0-9a-f]{32}$/) },
  });
  expect(first?.id).toMatch(/^[0-9a-f]{32}$/);
  expect(second?.id).toBe(first?.id);
  expect(third?.id).not.toBe(first?.id);
  for (const id of [USER, other, GROUP]) expect(JSON.stringify(sent())).not.toContain(id);
});

test("an event without a user id has no session id of its own", () => {
  trackBot({ event: { source: { type: "group", groupId: GROUP } } }, "help");
  trackBot({ event: { source: null } }, "help");

  expect(sent()).toHaveLength(2);
  for (const { payload } of sent()) expect(payload.id).toBeUndefined();
});

test("does nothing without the Umami settings", () => {
  delete process.env["UMAMI_URL"];
  load();
  trackBot(inGroup(USER), "help");

  expect(post).not.toHaveBeenCalled();
});
