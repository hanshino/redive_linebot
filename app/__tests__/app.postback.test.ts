import * as JankenControllerModule from "../src/controller/janken/JankenController";
import * as JobControllerModule from "../src/controller/job/JobController";
import type * as PostbackController from "../src/controller/command/PostbackController";
import type * as Bot from "../src/lib/bot";
import { DefaultLogger } from "../src/util/Logger";
import { stub } from "./helpers/partial";

const mockBot = jest.requireMock<typeof Bot>("../src/lib/bot");
const { router, route, run, text, line, withProps } =
  jest.requireActual<typeof Bot>("../src/lib/bot");
Object.assign(mockBot, { router, route, run, text, line, withProps });

jest.mock("../src/controller/job/JobController", () => ({
  startSwordmanJobMission: jest.fn(),
  swordmanAttackTarget: jest.fn(),
  startMageChangeJobMission: jest.fn(),
  mageUseElement: jest.fn(),
  startThiefChangeJobMission: jest.fn(),
  thiefSteal: jest.fn(),
}));
jest.mock("../src/controller/janken/JankenController", () => ({
  decide: jest.fn(),
  challenge: jest.fn(),
}));
jest.mock("../src/controller/ai/OpenaiController", () => ({ recordSession: jest.fn() }));

// Loaded here, not at the top: it reads the real router and withProps put on the bot mock above.
const { HandlePostback } = jest.requireActual<typeof PostbackController>(
  "../src/controller/command/PostbackController"
);
const JobController = jest.mocked(JobControllerModule);
const JankenController = jest.mocked(JankenControllerModule);

const jobActions = [
  ["startSwordmanChangeJobMission", "startSwordmanJobMission"],
  ["swordmanChangeJobMission", "swordmanAttackTarget"],
  ["startMageChangeJobMission", "startMageChangeJobMission"],
  ["mageChangeJobMission", "mageUseElement"],
  ["startThiefChangeJobMission", "startThiefChangeJobMission"],
  ["thiefChangeJobMission", "thiefSteal"],
] as const;

function context(type: string, payload: object) {
  return {
    event: {
      isPayload: true,
      payload: JSON.stringify(payload),
      source: { type, userId: "Ujob" },
    },
    state: { changeJobMission: { job: "swordman", count: 1 } },
    setState: jest.fn(),
    replyText: jest.fn(),
    replyFlex: jest.fn(),
  };
}

async function runPostback(ctx: ReturnType<typeof context>, next: jest.Mock) {
  let action: unknown = await HandlePostback(ctx, { next });
  while (typeof action === "function") action = await action(ctx, {});
  expect(DefaultLogger.error).not.toHaveBeenCalled();
}

beforeEach(() => jest.clearAllMocks());

test("a postback without a user id is passed on", async () => {
  const ctx = context("group", { action: "janken" });
  const next = jest.fn();

  await runPostback(
    { ...ctx, event: { ...ctx.event, source: stub({ type: "group", groupId: "Cgroup" }) } },
    next
  );

  expect(next).toHaveBeenCalledTimes(1);
  expect(JankenController.decide).not.toHaveBeenCalled();
});

describe.each(["user", "group", "room"])("job postbacks in %s sources", type => {
  test.each(jobActions)("%s dispatches only in private chats", async (action, handler) => {
    const payload = { action, element: "fire", id: "target" };
    const ctx = context(type, payload);
    const initialState = JSON.parse(JSON.stringify(ctx.state));
    const next = jest.fn();

    await runPostback(ctx, next);

    for (const [, name] of jobActions) {
      if (type === "user" && name === handler) {
        expect(JobController[name]).toHaveBeenCalledTimes(1);
        expect(JobController[name].mock.calls[0]?.slice(0, 2)).toEqual([ctx, { payload }]);
      } else {
        expect(JobController[name]).not.toHaveBeenCalled();
      }
    }
    if (type === "user") {
      expect(next).not.toHaveBeenCalled();
    } else {
      expect(next).toHaveBeenCalledTimes(1);
      expect(next.mock.calls[0].slice(0, 2)).toEqual([ctx, {}]);
    }
    expect(ctx.state).toEqual(initialState);
    expect(ctx.setState).not.toHaveBeenCalled();
    expect(ctx.replyText).not.toHaveBeenCalled();
    expect(ctx.replyFlex).not.toHaveBeenCalled();
  });

  test("unmatched postbacks still fall through", async () => {
    const ctx = context(type, { action: "unknown" });
    const next = jest.fn();

    await runPostback(ctx, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(next.mock.calls[0].slice(0, 2)).toEqual([ctx, {}]);
    expect(ctx.replyText).not.toHaveBeenCalled();
    expect(ctx.replyFlex).not.toHaveBeenCalled();
  });

  test("non-job postbacks remain available", async () => {
    const payload = { action: "janken" };
    const ctx = context(type, payload);
    const next = jest.fn();

    await runPostback(ctx, next);

    expect(JankenController.decide).toHaveBeenCalledTimes(1);
    expect(JankenController.decide.mock.calls[0]?.slice(0, 2)).toEqual([ctx, { payload }]);
    expect(next).not.toHaveBeenCalled();
  });
});
