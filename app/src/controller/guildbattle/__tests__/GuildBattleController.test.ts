import * as GuildBattleServiceModule from "../../../service/guildbattle/GuildBattleService";
import { flexAsset } from "../../../util/flexAsset";
import { reportFinish } from "../GuildBattleController";

jest.mock("../../../service/guildbattle/GuildBattleService", () => ({
  setFinishBattle: jest.fn(),
}));

const GuildBattleService = jest.mocked(GuildBattleServiceModule);

function makeContext() {
  return {
    event: { source: { groupId: "Gtest", userId: "Utest" } },
    state: { userDatas: { Utest: { displayName: "TestUser" } } },
    replyText: jest.fn().mockResolvedValue(undefined),
    replyFlex: jest.fn(),
  };
}

describe("battle.reportFinish", () => {
  let context: ReturnType<typeof makeContext>;

  beforeEach(() => {
    jest.resetAllMocks();
    GuildBattleService.setFinishBattle.mockResolvedValue(undefined);
    context = makeContext();
  });

  it("enqueues the unchanged reply after the DB completes and before the handler resolves", async () => {
    const { promise, resolve: finishDb } = Promise.withResolvers<undefined>();
    GuildBattleService.setFinishBattle.mockReturnValue(promise);

    const handler = reportFinish(context);
    expect(handler).toBeInstanceOf(Promise);
    expect(GuildBattleService.setFinishBattle).toHaveBeenCalledWith("Gtest", "Utest");
    expect(context.replyText).not.toHaveBeenCalled();

    finishDb(undefined);
    await handler;

    expect(context.replyText).toHaveBeenCalledTimes(1);
    expect(context.replyText).toHaveBeenCalledWith("恭喜TestUser今日已成為成功人士(出完三刀)！", {
      sender: { name: "戰隊秘書", iconUrl: flexAsset("secretary.jpg") },
    });
  });

  it("waits for the reply promise before resolving", async () => {
    const { promise, resolve: finishReply } = Promise.withResolvers<undefined>();
    context.replyText.mockReturnValue(promise);
    let resolved = false;
    const handler = reportFinish(context).then(() => {
      resolved = true;
    });

    await Promise.resolve();
    await Promise.resolve();
    expect(context.replyText).toHaveBeenCalledTimes(1);
    expect(resolved).toBe(false);

    finishReply(undefined);
    await handler;
    expect(resolved).toBe(true);
  });

  it("rejects the handler on DB failure without replying or detaching the rejection", async () => {
    const error = new Error("DB failed");
    GuildBattleService.setFinishBattle.mockRejectedValue(error);

    await expect(reportFinish(context)).rejects.toBe(error);
    expect(context.replyText).not.toHaveBeenCalled();
  });

  it("rejects the handler on reply failure", async () => {
    const error = new Error("Reply failed");
    context.replyText.mockRejectedValue(error);

    await expect(reportFinish(context)).rejects.toBe(error);
  });
});
