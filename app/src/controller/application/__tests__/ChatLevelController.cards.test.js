// The two bot cards that show a player's chat level: both render from PrestigeService's status.
// mysql + bot mocks live in __tests__/setup.js (global setupFile).
const moment = require("moment");
const PrestigeService = require("../../../service/PrestigeService");
const PrestigeStatusTemplate = require("../../../templates/application/Prestige/Status");
const MeTemplate = require("../../../templates/application/Me");
const ChatExpDaily = require("../../../model/application/ChatExpDaily");
const GachaModel = require("../../../model/princess/gacha");
const GachaRecord = require("../../../model/princess/GachaRecord");
const StoneLedger = require("../../../service/StoneLedger");
const JankenResult = require("../../../model/application/JankenResult");
const SigninService = require("../../../service/SigninService");
const DailyQuestModel = require("../../../model/application/DailyQuest");
const UserModel = require("../../../model/application/UserModel");
const { inventory } = require("../../../model/application/Inventory");
const mysql = require("../../../util/mysql");
const ChatLevelController = require("../ChatLevelController");

const USER = "U" + "1".repeat(32);

function status(overrides = {}) {
  return {
    userId: USER,
    prestigeCount: 1,
    awakened: false,
    currentLevel: 40,
    currentExp: 4265,
    levelExpStart: 4160,
    levelExpEnd: 4370,
    levelProgress: { current: 105, needed: 210, percent: 50 },
    activeTrial: null,
    readyTrial: null,
    ownedBlessings: [],
    ownedBlessingDetails: [],
    ...overrides,
  };
}

function privateContext() {
  return {
    event: {
      source: { type: "user", userId: USER, displayName: "小明", pictureUrl: "https://p/x" },
    },
    replyFlex: jest.fn(),
    replyText: jest.fn(),
  };
}

let errorSpy;
beforeEach(() => {
  jest.clearAllMocks();
  // Both handlers swallow errors; a logged one means the card was not sent.
  errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  expect(errorSpy).not.toHaveBeenCalled();
  jest.restoreAllMocks();
});

describe("showPrestigeStatus", () => {
  let build;
  beforeEach(() => {
    build = jest
      .spyOn(PrestigeStatusTemplate, "build")
      .mockReturnValue({ altText: "轉生狀態", contents: { type: "bubble" } });
  });

  async function render(statusValue) {
    jest.spyOn(PrestigeService, "getPrestigeStatus").mockResolvedValue(statusValue);
    const context = privateContext();
    await ChatLevelController.showPrestigeStatus(context);
    expect(PrestigeService.getPrestigeStatus).toHaveBeenCalledWith(USER);
    expect(context.replyFlex).toHaveBeenCalledWith("轉生狀態", { type: "bubble" });
    return build.mock.calls[0][0];
  }

  it("shows level, progress and prestige count from the status", async () => {
    const input = await render(status());

    expect(input).toEqual(
      expect.objectContaining({
        displayName: "小明",
        prestigeCount: 1,
        awakened: false,
        level: 40,
        expCurrent: 105,
        expNext: 210,
        expRate: 50,
        activeTrial: null,
        readyTrial: null,
        ownedBlessings: [],
      })
    );
  });

  it("shows the active trial with its progress and deadline", async () => {
    const expiresAt = moment().add(10, "days").add(1, "hour").toDate();
    const input = await render(
      status({
        activeTrial: {
          id: 3,
          slug: "rhythm",
          star: 3,
          displayName: "律動",
          requiredExp: 2500,
          restrictionMeta: '{"type":"xp_multiplier","value":0.7}',
          progress: 1100,
          startedAt: moment(expiresAt).subtract(60, "days").toDate(),
          expiresAt,
        },
      })
    );

    expect(input.activeTrial).toEqual({
      id: 3,
      star: 3,
      display_name: "律動",
      required_exp: 2500,
      restriction_meta: { type: "xp_multiplier", value: 0.7 },
    });
    expect(input.activeTrialProgress).toBe(1100);
    expect(input.activeTrialRemainingDays).toBe(10);
    expect(input.activeTrialDeadlineLabel).toBe(moment(expiresAt).format("MM/DD"));
  });

  it("never shows a negative number of days for an overdue trial", async () => {
    const input = await render(
      status({
        activeTrial: {
          id: 3,
          star: 3,
          displayName: "律動",
          requiredExp: 2500,
          restrictionMeta: null,
          progress: 0,
          expiresAt: moment().subtract(2, "days").toDate(),
        },
      })
    );

    expect(input.activeTrialRemainingDays).toBe(0);
  });

  it("shows the trial that is ready to be consumed", async () => {
    const input = await render(status({ readyTrial: { id: 2, star: 2, displayName: "刻苦" } }));

    expect(input.readyTrial).toEqual({ star: 2, display_name: "刻苦" });
  });

  it("shows no ready trial to an awakened player", async () => {
    const input = await render(
      status({
        prestigeCount: 5,
        awakened: true,
        readyTrial: { id: 2, star: 2, displayName: "刻苦" },
      })
    );

    expect(input.readyTrial).toBeNull();
  });

  it("lists owned blessings in the order the status gives them", async () => {
    const input = await render(
      status({
        ownedBlessings: [4, 1],
        ownedBlessingDetails: [
          { id: 4, slug: "torrent", displayName: "奔流" },
          { id: 1, slug: "language_gift", displayName: "語言天賦" },
        ],
      })
    );

    expect(input.ownedBlessings).toEqual([
      { slug: "torrent", display_name: "奔流" },
      { slug: "language_gift", display_name: "語言天賦" },
    ]);
  });

  it("renders the real card for a player in a trial", async () => {
    build.mockRestore();
    jest.spyOn(PrestigeService, "getPrestigeStatus").mockResolvedValue(
      status({
        activeTrial: {
          id: 3,
          star: 3,
          displayName: "律動",
          requiredExp: 2500,
          restrictionMeta: null,
          progress: 1100,
          expiresAt: moment().add(10, "days").toDate(),
        },
      })
    );
    const context = privateContext();

    await ChatLevelController.showPrestigeStatus(context);

    const [, contents] = context.replyFlex.mock.calls[0];
    expect(JSON.stringify(contents)).toContain("★3 律動");
  });
});

describe("showStatus", () => {
  let buildBubbles;
  beforeEach(() => {
    buildBubbles = jest.spyOn(MeTemplate, "buildBubbles").mockReturnValue([{ type: "bubble" }]);
    jest.spyOn(ChatExpDaily, "findByUserDate").mockResolvedValue({ raw_exp: 123 });
    jest.spyOn(GachaModel, "getUserCollectedCharacterCount").mockResolvedValue(10);
    jest.spyOn(GachaModel, "getPrincessCharacterCount").mockResolvedValue(100);
    jest.spyOn(StoneLedger, "getBalance").mockResolvedValue(5000);
    jest.spyOn(JankenResult, "findUserGrade").mockResolvedValue([]);
    jest.spyOn(JankenResult, "all").mockResolvedValue([]);
    jest.spyOn(SigninService, "getSummary").mockResolvedValue({ streak: 2 });
    jest.spyOn(DailyQuestModel, "all").mockResolvedValue([]);
    jest
      .spyOn(GachaRecord, "first")
      .mockReturnValue(Object.assign(Promise.resolve(null), { andWhereBetween: async () => null }));
    jest.spyOn(UserModel, "getId").mockResolvedValue(null);
    jest.spyOn(inventory, "getAllUserOwnCharacters").mockResolvedValue([]);
    // The subscription lookup ends in join().
    mysql.join.mockResolvedValueOnce([]);
  });

  async function render(statusValue) {
    jest.spyOn(PrestigeService, "getPrestigeStatus").mockResolvedValue(statusValue);
    const context = privateContext();
    await ChatLevelController.showStatus(context);
    expect(PrestigeService.getPrestigeStatus).toHaveBeenCalledWith(USER);
    expect(context.replyFlex).toHaveBeenCalledTimes(1);
    return buildBubbles.mock.calls[0][0];
  }

  it("shows level and progress from the status", async () => {
    const input = await render(status());

    expect(input).toEqual(
      expect.objectContaining({
        displayName: "小明",
        level: 40,
        expCurrent: 105,
        expNext: 210,
        expRate: 50,
        flags: ["★ 轉生 1 次"],
        dailyRaw: 123,
        godStone: 5000,
      })
    );
  });

  it("flags the active trial by its star", async () => {
    const input = await render(
      status({ prestigeCount: 0, activeTrial: { id: 3, star: 3, displayName: "律動" } })
    );

    expect(input.flags).toEqual(["⚔️ ★3 試煉中", "🌱 蜜月 +20% XP"]);
  });

  it("flags an awakened player only as awakened", async () => {
    const input = await render(
      status({ prestigeCount: 5, awakened: true, activeTrial: { id: 5, star: 5 } })
    );

    expect(input.flags).toEqual(["✨ 覺醒者"]);
  });

  it("derives the daily XP tiers from the blessings in the status", async () => {
    const { resolveTierUppers } = require("../../../service/chatXp/diminishTier");
    const input = await render(status({ ownedBlessings: [4, 5] }));

    expect({ tier1Upper: input.tier1Upper, tier2Upper: input.tier2Upper }).toEqual(
      resolveTierUppers([4, 5])
    );
  });
});
