import type * as Bot from "../../../lib/bot";
import * as AdminServiceModule from "../../../service/system/AdminService";
import * as umamiModule from "../../../util/umami";
import * as GachaControllerModule from "../../gacha/GachaController";
import type * as CommandController from "../CommandController";
import { stub } from "../../../../__tests__/helpers/partial";

const mockBot = jest.requireMock<typeof Bot>("../../../lib/bot");
const { router, route, run, text, line, withProps } =
  jest.requireActual<typeof Bot>("../../../lib/bot");
Object.assign(mockBot, { router, route, run, text, line, withProps });

jest.mock("../../../service/system/AdminService", () => ({ isAdminFromCache: jest.fn() }));
jest.mock("../../../util/umami", () => ({ trackBot: jest.fn() }));
jest.mock("../../gacha/GachaController", () => ({ play: jest.fn(), showGachaBag: jest.fn() }));

// Loaded here, not at the top: it reads the real router and text put on the bot mock above.
const { OrderBased } = jest.requireActual<typeof CommandController>("../CommandController");
const AdminService = jest.mocked(AdminServiceModule);
const GachaController = jest.mocked(GachaControllerModule);
const umami = jest.mocked(umamiModule);

function groupText(message: string, guildConfig: { Gacha?: string } = {}) {
  return {
    platform: "line",
    event: {
      isText: true,
      text: message,
      message: { text: message },
      source: { type: "group", groupId: "Cgroup", userId: "Uplayer", displayName: "Alice" },
    },
    state: { guildConfig },
    replyText: jest.fn(),
    replyFlex: jest.fn(),
  };
}

/** Sends the message through the commands; the returned mock tells whether none of them took it. */
async function send(context: ReturnType<typeof groupText>): Promise<jest.Mock> {
  const next = jest.fn();
  let action: unknown = await OrderBased(context, { next });
  while (typeof action === "function") action = await action(context, {});
  return next;
}

beforeEach(() => {
  jest.clearAllMocks();
  AdminService.isAdminFromCache.mockResolvedValue(false);
});

describe("gacha commands", () => {
  const commands = ["#抽", "#消耗抽", "#歐洲抽", "#保證抽", "#我的包包"];

  test.each(commands)("%s is not a command in a group that turned gacha off", async command => {
    const next = await send(groupText(command, { Gacha: "N" }));

    expect(next).toHaveBeenCalledTimes(1);
    expect(GachaController.play).not.toHaveBeenCalled();
    expect(GachaController.showGachaBag).not.toHaveBeenCalled();
  });

  test.each(commands)("%s works in a group that has gacha on", async command => {
    const next = await send(groupText(command, { Gacha: "Y" }));

    expect(next).not.toHaveBeenCalled();
    const { play, showGachaBag } = GachaController;
    expect(play.mock.calls.length + showGachaBag.mock.calls.length).toBe(1);
  });
});

describe("usage tracking", () => {
  test("counts a command that ran, under its own name", async () => {
    await send(groupText("#抽", { Gacha: "Y" }));

    expect(umami.trackBot).toHaveBeenCalledTimes(1);
    expect(umami.trackBot).toHaveBeenCalledWith(
      expect.anything(),
      "gacha_play",
      expect.objectContaining({ ok: true })
    );
  });

  test("does not count a command that is turned off, nor plain chat", async () => {
    await send(groupText("#抽", { Gacha: "N" }));
    await send(groupText("今天天氣真好"));

    expect(umami.trackBot).not.toHaveBeenCalled();
  });
});

describe("/state", () => {
  test("is not a command for a player", async () => {
    const context = groupText("/state");

    expect(await send(context)).toHaveBeenCalledTimes(1);
    expect(context.replyText).not.toHaveBeenCalled();
  });

  test("shows an admin the state of the chat", async () => {
    AdminService.isAdminFromCache.mockResolvedValue(true);
    const context = groupText("/state");

    expect(await send(context)).not.toHaveBeenCalled();
    expect(context.replyText).toHaveBeenCalledWith(JSON.stringify(context.state));
  });
});

describe("a member LINE gives no user id for", () => {
  const anonymous = (message: string) => {
    const context = groupText(message);
    return {
      ...context,
      event: { ...context.event, source: { type: "group", groupId: "Cgroup" } },
    };
  };

  test.each([
    "#抽",
    "#猜拳段位",
    "#轉帳 100",
    "#賽跑下注 1 100",
    "#我的狀態",
    "#今天天氣",
    "#我的女神石",
    "#帳本",
    "#女神石帳本",
    "#新增指令 a b",
    "#三刀出完",
  ])("is told so by %s", async command => {
    const context = anonymous(command);

    expect(await send(stub(context))).not.toHaveBeenCalled();
    expect(context.replyText.mock.calls).toEqual([["message.user_unrecognized"]]);
    expect(context.replyFlex).not.toHaveBeenCalled();
    expect(GachaController.play).not.toHaveBeenCalled();
  });

  test("can still use a command that is not about a player", async () => {
    const context = anonymous("#轉生");
    await send(stub(context));

    expect(context.replyText).not.toHaveBeenCalled();
    expect(context.replyFlex).toHaveBeenCalledTimes(1);
  });
});

describe("janken commands", () => {
  test.each(["#猜拳擂台", "#猜拳大賽", "#猜拳比賽", "#hold"])(
    "%s opens an arena",
    async command => {
      const context = groupText(command);
      await send(context);

      expect(context.replyText).toHaveBeenCalledWith("message.duel.holding_manual");
      expect(context.replyFlex).toHaveBeenCalledTimes(1);
    }
  );

  test("#猜拳 is still a duel", async () => {
    const context = groupText("#猜拳");
    await send(context);

    expect(context.replyText).toHaveBeenCalledWith("message.duel.usage");
  });
});
