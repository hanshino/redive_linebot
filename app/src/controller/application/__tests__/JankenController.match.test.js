// 猜拳 controller 只做解析與渲染：對局結果由 JankenMatchService 決定。
jest.mock("../../../service/JankenMatchService", () => ({
  startDuel: jest.fn(),
  playDuel: jest.fn(),
  playArena: jest.fn(),
}));
jest.mock("../../../service/achievementNotifier", () => ({ notifyUnlocks: jest.fn() }));
jest.mock("../../../templates/application/Janken", () => ({
  generateResultCard: jest.fn(args => ({ card: "result", args })),
  generateDuelCard: jest.fn(args => ({ card: "duel", args })),
}));

const mockLineClient = { getGroupMemberProfile: jest.fn() };
const bot = require("../../../lib/bot");
bot.getClient.mockReturnValue(mockLineClient);

const JankenMatchService = require("../../../service/JankenMatchService");
const { notifyUnlocks } = require("../../../service/achievementNotifier");
const jankenTemplate = require("../../../templates/application/Janken");
const JankenController = require("../JankenController");

const ALICE = "U" + "a".repeat(32);
const BOB = "U" + "b".repeat(32);
const GROUP = "C" + "1".repeat(32);
const names = { [ALICE]: "Alice", [BOB]: "Bob" };

const makeContext = (userId = ALICE) => ({
  event: { source: { type: "group", groupId: GROUP, userId, displayName: names[userId] } },
  replyText: jest.fn(),
  replyFlex: jest.fn(),
});

const settled = overrides => ({
  status: "settled",
  p1UserId: ALICE,
  p2UserId: BOB,
  p1Choice: "rock",
  p2Choice: "scissors",
  p1Result: "win",
  winnerUserId: ALICE,
  loserUserId: BOB,
  betAmount: 100,
  betWinAmount: 180,
  winnerStreak: 1,
  winnerBounty: 0,
  loserPreviousStreak: 0,
  loserBounty: 0,
  p1EloChange: 8,
  p2EloChange: -6,
  p1NewElo: 1008,
  p2NewElo: 994,
  unlocked: [
    { userId: ALICE, achievements: [{ key: "first_win" }] },
    { userId: BOB, achievements: [] },
  ],
  ...overrides,
});

const duelPayload = { uuid: "match-1", userId: ALICE, targetUserId: BOB, betAmount: 100 };

describe("JankenController match replies", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockLineClient.getGroupMemberProfile.mockImplementation(async (_groupId, userId) => ({
      displayName: names[userId],
    }));
  });

  test("decide passes the click to the match and stays silent while waiting", async () => {
    JankenMatchService.playDuel.mockResolvedValue({ status: "waiting" });
    const context = makeContext(BOB);

    await JankenController.decide(context, { payload: { ...duelPayload, type: "paper" } });

    expect(JankenMatchService.playDuel).toHaveBeenCalledWith({
      matchId: "match-1",
      p1UserId: ALICE,
      p2UserId: BOB,
      betAmount: 100,
      userId: BOB,
      choice: "paper",
      groupId: GROUP,
    });
    expect(context.replyText).not.toHaveBeenCalled();
    expect(context.replyFlex).not.toHaveBeenCalled();
  });

  test.each([
    ["expired", {}, "message.duel.match_expired"],
    ["insufficient_funds", { balance: 5 }, "message.duel.insufficient_funds"],
  ])("decide explains a %s click", async (status, extra, message) => {
    JankenMatchService.playDuel.mockResolvedValue({ status, ...extra });
    const context = makeContext(BOB);

    await JankenController.decide(context, { payload: duelPayload });

    expect(context.replyText).toHaveBeenCalledWith(message);
    expect(context.replyFlex).not.toHaveBeenCalled();
  });

  test("a settled duel replies the result card and the unlocked achievements", async () => {
    JankenMatchService.playDuel.mockResolvedValue(settled());
    const context = makeContext(BOB);

    await JankenController.decide(context, { payload: duelPayload });

    expect(jankenTemplate.generateResultCard).toHaveBeenCalledWith(
      expect.objectContaining({
        p1Name: "Alice",
        p2Name: "Bob",
        resultType: "win",
        winnerName: "Alice",
        betAmount: 100,
        betWinAmount: 180,
        p1NewElo: 1008,
      })
    );
    expect(context.replyFlex).toHaveBeenCalledWith("Alice 猜拳獲勝", expect.any(Object));
    expect(notifyUnlocks).toHaveBeenCalledWith(context, ALICE, [{ key: "first_win" }]);
    expect(notifyUnlocks).toHaveBeenCalledWith(context, BOB, []);
    expect(context.replyText).not.toHaveBeenCalled();
  });

  test("a broken streak and a continued streak are announced, naming the right players", async () => {
    JankenMatchService.playDuel.mockResolvedValue(
      settled({
        p1Result: "lose",
        winnerUserId: BOB,
        loserUserId: ALICE,
        winnerStreak: 2,
        winnerBounty: 30,
        loserPreviousStreak: 4,
        loserBounty: 90,
      })
    );
    const context = makeContext();
    const i18n = require("../../../util/i18n");

    await JankenController.decide(context, { payload: duelPayload });

    expect(context.replyFlex).toHaveBeenCalledWith("Bob 猜拳獲勝", expect.any(Object));
    expect(i18n.__).toHaveBeenCalledWith("message.duel.streak_broken", {
      breakerName: "Bob",
      holderName: "Alice",
      streak: 4,
      bounty: 90,
    });
    expect(i18n.__).toHaveBeenCalledWith("message.duel.streak_continue", {
      displayName: "Bob",
      streak: 2,
      bounty: 30,
    });
    expect(context.replyText).toHaveBeenCalledTimes(2);
  });

  test("a draw replies only the result card", async () => {
    JankenMatchService.playDuel.mockResolvedValue(
      settled({ p1Result: "draw", winnerUserId: null, loserUserId: null, unlocked: [] })
    );
    const context = makeContext();

    await JankenController.decide(context, { payload: duelPayload });

    expect(context.replyFlex).toHaveBeenCalledWith("Alice 與 Bob 猜拳平手", expect.any(Object));
    expect(notifyUnlocks).not.toHaveBeenCalled();
    expect(context.replyText).not.toHaveBeenCalled();
  });

  test("the result card is still sent when LINE cannot return a player's profile", async () => {
    JankenMatchService.playDuel.mockResolvedValue(settled());
    mockLineClient.getGroupMemberProfile.mockRejectedValue(new Error("not a member"));
    const context = makeContext();

    await JankenController.decide(context, { payload: duelPayload });

    expect(context.replyFlex).toHaveBeenCalledWith("未知玩家 猜拳獲勝", expect.any(Object));
  });

  test("a new arena challenger is announced; a rejected or updated one is not", async () => {
    const payload = { userId: ALICE, groupId: GROUP, type: "rock" };

    JankenMatchService.playArena.mockResolvedValue({ status: "queued" });
    const queued = makeContext(BOB);
    await JankenController.challenge(queued, { payload });
    expect(JankenMatchService.playArena).toHaveBeenCalledWith({
      groupId: GROUP,
      holderUserId: ALICE,
      userId: BOB,
      choice: "rock",
    });
    expect(queued.replyText).toHaveBeenCalledWith("message.duel.challenge_success");

    for (const status of ["rejected", "updated", "no_challenger", "ignored"]) {
      JankenMatchService.playArena.mockResolvedValue({ status });
      const context = makeContext(BOB);
      await JankenController.challenge(context, { payload });
      expect(context.replyText).not.toHaveBeenCalled();
      expect(context.replyFlex).not.toHaveBeenCalled();
    }
  });

  test("a settled arena match replies through the same result card", async () => {
    JankenMatchService.playArena.mockResolvedValue(settled({ betAmount: 0, betWinAmount: 0 }));
    const context = makeContext(ALICE);

    await JankenController.challenge(context, { payload: { userId: ALICE, groupId: GROUP } });

    expect(context.replyFlex).toHaveBeenCalledWith("Alice 猜拳獲勝", expect.any(Object));
    expect(notifyUnlocks).toHaveBeenCalledTimes(2);
  });
});
