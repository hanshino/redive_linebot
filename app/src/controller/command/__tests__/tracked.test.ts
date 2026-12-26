import type * as Bot from "../../../lib/bot";
import * as umamiModule from "../../../util/umami";
import type * as Tracked from "../tracked";

const mockBot = jest.requireMock<typeof Bot>("../../../lib/bot");
const { run, text } = jest.requireActual<typeof Bot>("../../../lib/bot");
Object.assign(mockBot, { run, text });
jest.mock("../../../util/umami", () => ({ trackBot: jest.fn() }));

// Loaded here, not at the top: it reads the real run and text put on the bot mock above.
const { tracked } = jest.requireActual<typeof Tracked>("../tracked");
const umami = jest.mocked(umamiModule);

const context = { event: { source: { type: "user", userId: "Uplayer" } } };

beforeEach(() => jest.clearAllMocks());

test("runs the action with its props and records it once", async () => {
  const action = jest.fn().mockResolvedValue("done");

  await expect(run(tracked("gacha_play", action), context, { match: 1 })).resolves.toBe("done");

  expect(action.mock.calls).toEqual([[context, { match: 1 }]]);
  expect(umami.trackBot.mock.calls).toEqual([
    [context, "gacha_play", { ok: true, ms: expect.any(Number) }],
  ]);
});

test("follows an action that hands over to another one before it records", async () => {
  const last = jest.fn(() => {
    expect(umami.trackBot).not.toHaveBeenCalled();
  });

  await run(
    tracked("gacha_pickup", () => last),
    context
  );

  expect(last).toHaveBeenCalledTimes(1);
  expect(umami.trackBot).toHaveBeenCalledTimes(1);
});

test("records an action that throws as not ok, and lets the error through", async () => {
  const action = jest.fn().mockRejectedValue(new Error("boom"));

  await expect(run(tracked("race_bet", action), context)).rejects.toThrow("boom");

  expect(umami.trackBot).toHaveBeenCalledWith(context, "race_bet", {
    ok: false,
    ms: expect.any(Number),
  });
});
