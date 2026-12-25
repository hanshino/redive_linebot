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
const InventoryModel = require("../../../model/application/Inventory");
const SubscriptionService = require("../../../service/SubscriptionService");
const { DefaultLogger } = require("../../../util/Logger");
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
  errorSpy = jest.spyOn(DefaultLogger, "error").mockImplementation(() => {});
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

describe("showPrestigeStatus on the real status", () => {
  const ChatUserData = require("../../../model/application/ChatUserData");
  const ChatExpUnit = require("../../../model/application/ChatExpUnit");
  const PrestigeTrial = require("../../../model/application/PrestigeTrial");
  const PrestigeBlessing = require("../../../model/application/PrestigeBlessing");
  const UserPrestigeTrial = require("../../../model/application/UserPrestigeTrial");
  const UserPrestigeHistory = require("../../../model/application/UserPrestigeHistory");
  const UserBlessing = require("../../../model/application/UserBlessing");

  it("renders level, active trial, ready trial and blessings read from the tables", async () => {
    const startedAt = moment().subtract(50, "days").subtract(1, "hour").toDate();
    jest.spyOn(ChatUserData, "findByUserId").mockResolvedValue({
      user_id: USER,
      prestige_count: 1,
      current_level: 40,
      current_exp: 4265,
      active_trial_id: 3,
      active_trial_started_at: startedAt,
      active_trial_exp_progress: 1100,
    });
    jest.spyOn(ChatExpUnit, "all").mockResolvedValue([
      { unit_level: 40, total_exp: 4160 },
      { unit_level: 41, total_exp: 4370 },
    ]);
    jest.spyOn(PrestigeTrial, "all").mockResolvedValue([
      { id: 1, slug: "departure", star: 1, display_name: "啟程", required_exp: 2000 },
      { id: 2, slug: "hardship", star: 2, display_name: "刻苦", required_exp: 3000 },
      {
        id: 3,
        slug: "rhythm",
        star: 3,
        display_name: "律動",
        required_exp: 2500,
        duration_days: 60,
        restriction_meta: '{"type":"xp_multiplier","value":0.7}',
      },
    ]);
    jest.spyOn(PrestigeBlessing, "all").mockResolvedValue([
      { id: 1, slug: "language_gift", display_name: "語言天賦", effect_meta: {} },
      { id: 4, slug: "torrent", display_name: "奔流", effect_meta: {} },
    ]);
    jest
      .spyOn(UserPrestigeTrial, "listPassedByUserId")
      .mockResolvedValue([{ trial_id: 1 }, { trial_id: 2 }]);
    jest
      .spyOn(UserPrestigeHistory, "listByUserId")
      .mockResolvedValue([{ trial_id: 1, blessing_id: 4, prestige_count_after: 1 }]);
    jest.spyOn(UserBlessing, "listBlessingIdsByUserId").mockResolvedValue([4]);
    const build = jest.spyOn(PrestigeStatusTemplate, "build");
    const context = privateContext();

    await ChatLevelController.showPrestigeStatus(context);

    expect(context.replyFlex).toHaveBeenCalledTimes(1);
    expect(build.mock.calls[0][0]).toEqual(
      expect.objectContaining({
        prestigeCount: 1,
        awakened: false,
        level: 40,
        expCurrent: 105,
        expNext: 210,
        expRate: 50,
        activeTrial: {
          id: 3,
          star: 3,
          display_name: "律動",
          required_exp: 2500,
          restriction_meta: { type: "xp_multiplier", value: 0.7 },
        },
        activeTrialProgress: 1100,
        activeTrialRemainingDays: 9,
        activeTrialDeadlineLabel: moment(startedAt).add(60, "days").format("MM/DD"),
        readyTrial: { star: 2, display_name: "刻苦" },
        ownedBlessings: [{ slug: "torrent", display_name: "奔流" }],
      })
    );
  });

  it("reads blessing ids in the order they were acquired", async () => {
    const { mysql } = require("../../../util/mysql");
    mysql.raw.mockResolvedValueOnce([[{ blessing_id: 4 }, { blessing_id: 1 }]]);

    expect(await UserBlessing.listBlessingIdsByUserId(USER)).toEqual([4, 1]);
    expect(mysql.raw).toHaveBeenLastCalledWith(
      "select `blessing_id` from `user_blessings` where `user_id` = ? order by `acquired_at_prestige` asc",
      [USER]
    );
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
    jest.spyOn(GachaRecord, "findLatestRainbow").mockResolvedValue(undefined);
    jest.spyOn(GachaRecord, "findLatestWithNew").mockResolvedValue(undefined);
    jest.spyOn(GachaRecord, "countBetween").mockResolvedValue(0);
    jest.spyOn(UserModel, "getId").mockResolvedValue(null);
    jest.spyOn(InventoryModel, "getAllUserOwnCharacters").mockResolvedValue([]);
    jest.spyOn(SubscriptionService, "listActive").mockResolvedValue([]);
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

  it("shows the player's active subscriptions, with a superseded card marked as paused", async () => {
    const day = 86400000;
    const now = Date.now();
    SubscriptionService.listActive.mockResolvedValue([
      {
        key: "month",
        subscribe_card_key: "month",
        start_at: new Date(now - day),
        end_at: new Date(now + 20 * day),
        effects: [{ type: "gacha_times", value: 1 }],
        paused: true,
        supersededByEndAt: new Date(now + 10 * day),
      },
      {
        key: "month_plus",
        subscribe_card_key: "month_plus",
        start_at: new Date(now - day),
        end_at: new Date(now + 10 * day),
        effects: [{ type: "auto_janken_match", value: 1 }],
        paused: false,
        supersededByEndAt: null,
      },
    ]);

    const input = await render(status());

    expect(SubscriptionService.listActive).toHaveBeenCalledWith(USER);
    expect(input.subscriptionCards.map(card => [card.key, card.paused])).toEqual([
      ["month_plus", null],
      ["month", "resume"],
    ]);
    expect(input.subscriptionCards[0].effects).toEqual([
      expect.objectContaining({ exclusive: true }),
    ]);
  });

  it("derives the daily XP tiers from the blessings in the status", async () => {
    const { resolveTierUppers } = require("../../../service/chatXp/diminishTier");
    const input = await render(status({ ownedBlessings: [4, 5] }));

    expect({ tier1Upper: input.tier1Upper, tier2Upper: input.tier2Upper }).toEqual(
      resolveTierUppers([4, 5])
    );
  });
});
