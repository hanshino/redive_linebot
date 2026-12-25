// 猜拳 controller 只做解析與渲染：對局結果由 JankenMatchService 決定。
import { partial, stub, type DeepPartial } from "../../../../__tests__/helpers/partial";
import * as bot from "../../../lib/bot";
import * as JankenMatchServiceModule from "../../../service/janken/JankenMatchService";
import type {
  DuelOutcome,
  SettledOutcome,
  StartedDuel,
} from "../../../service/janken/JankenMatchService";
import * as jankenTemplate from "../../../templates/janken/Janken";
import * as i18n from "../../../util/i18n";
import type * as JankenControllerModule from "../JankenController";
import { notifyUnlocks } from "../../achievement/unlockNotice";

jest.mock("../../../service/janken/JankenMatchService", () => ({
  startDuel: jest.fn(),
  playDuel: jest.fn(),
  playArena: jest.fn(),
}));
jest.mock("../../achievement/unlockNotice", () => ({ notifyUnlocks: jest.fn() }));
jest.mock("../../../templates/janken/Janken", () => ({
  generateResultCard: jest.fn((args: unknown) => ({ card: "result", args })),
  generateDuelCard: jest.fn((args: unknown) => ({ card: "duel", args })),
}));

const mockLineClient = { getGroupMemberProfile: jest.fn() };
jest
  .mocked(bot.getClient)
  .mockReturnValue(partial<ReturnType<typeof bot.getClient>>(mockLineClient));
// The router is built from text(pattern, handler); keep the handlers so the commands can be called.
const handlers: { pattern: unknown; handler: bot.BotAction }[] = [];
jest.mocked(bot.text).mockImplementation((pattern, handler) => {
  handlers.push({ pattern, handler });
  return { predicate: () => true, action: handler };
});

const JankenMatchService = jest.mocked(JankenMatchServiceModule);
// Loaded after the two mocks above are in place: it uses both while it loads.
const JankenController = jest.requireActual<typeof JankenControllerModule>("../JankenController");

function duel(context: ReturnType<typeof duelContext>): Promise<void> {
  const command = handlers.find(
    ({ pattern }) => pattern instanceof RegExp && pattern.test("/決鬥")
  );
  if (!command) throw new Error("no command answers /決鬥");
  return command.handler(stub(context), stub(undefined)) as Promise<void>;
}

const ALICE = "U" + "a".repeat(32);
const BOB = "U" + "b".repeat(32);
const GROUP = "C" + "1".repeat(32);
const names: Record<string, string> = { [ALICE]: "Alice", [BOB]: "Bob" };

const nameOf = (userId: string): string => names[userId] ?? "";

const makeContext = (userId = ALICE) => ({
  event: { source: { type: "group", groupId: GROUP, userId, displayName: nameOf(userId) } },
  replyText: jest.fn(),
  replyFlex: jest.fn(),
});

const settled = (overrides: DeepPartial<SettledOutcome> = {}): SettledOutcome =>
  partial<SettledOutcome>({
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

const duelContext = (text: string, mentionText = "@Bob") => {
  const context = makeContext(ALICE);
  const index = text.indexOf(mentionText);
  const message = {
    text,
    mention: { mentionees: [{ userId: BOB, index, length: mentionText.length }] },
  };
  return { ...context, event: { ...context.event, message } };
};

const duelPayload = { uuid: "match-1", userId: ALICE, targetUserId: BOB, betAmount: 100 };

describe("JankenController match replies", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockLineClient.getGroupMemberProfile.mockImplementation((_groupId: string, userId: string) =>
      Promise.resolve({ displayName: names[userId] })
    );
  });

  test("duel starts a match with the bet typed after the mention and posts the duel card", async () => {
    JankenMatchService.startDuel.mockResolvedValue({
      status: "started",
      matchId: "match-9",
      betAmount: 300,
    });
    const context = duelContext("/猜拳 @Bob 300");

    await duel(context);

    expect(JankenMatchService.startDuel).toHaveBeenCalledWith({
      p1UserId: ALICE,
      p2UserId: BOB,
      betAmount: 300,
    });
    expect(jankenTemplate.generateDuelCard).toHaveBeenCalledWith(
      expect.objectContaining({ p1Uid: ALICE, p2Uid: BOB, uuid: "match-9", betAmount: 300 })
    );
    expect(context.replyText).toHaveBeenCalledWith("message.duel.start");
    expect(context.replyFlex).toHaveBeenCalledWith("Alice 向 Bob 發起猜拳決鬥", expect.any(Object));
  });

  test("duel without a number is a match without a bet", async () => {
    JankenMatchService.startDuel.mockResolvedValue({
      status: "started",
      matchId: "match-9",
      betAmount: 0,
    });

    await duel(duelContext("/猜拳 @Bob"));

    expect(JankenMatchService.startDuel).toHaveBeenCalledWith(
      expect.objectContaining({ betAmount: 0 })
    );
  });

  test.each<[StartedDuel]>([
    [{ status: "invalid_bet", error: "message.duel.bet_too_high", errorParams: { max: 50 } }],
    [{ status: "insufficient_funds", balance: 5 }],
  ])("duel that cannot start explains why and posts no card: %j", async started => {
    JankenMatchService.startDuel.mockResolvedValue(started);
    const context = duelContext("/猜拳 @Bob 300");

    await duel(context);

    expect(context.replyText).toHaveBeenCalledTimes(1);
    expect(context.replyText).toHaveBeenCalledWith(
      "error" in started ? started.error : "message.duel.insufficient_funds"
    );
    expect(context.replyFlex).not.toHaveBeenCalled();
    expect(mockLineClient.getGroupMemberProfile).not.toHaveBeenCalled();
  });

  // The match exists by now: the stake is held and the opponent may already have auto-played.
  test("duel still posts the card when LINE cannot return the opponent's profile", async () => {
    JankenMatchService.startDuel.mockResolvedValue({
      status: "started",
      matchId: "match-9",
      betAmount: 300,
    });
    mockLineClient.getGroupMemberProfile.mockRejectedValue(new Error("429"));
    const context = duelContext("/猜拳 @Bob 300");

    await duel(context);

    expect(context.replyFlex).toHaveBeenCalledWith(
      "Alice 向 未知玩家 發起猜拳決鬥",
      expect.any(Object)
    );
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

  test.each<{ outcome: DuelOutcome; message: string }>([
    { outcome: { status: "expired" }, message: "message.duel.match_expired" },
    {
      outcome: { status: "insufficient_funds", balance: 5 },
      message: "message.duel.insufficient_funds",
    },
  ])("decide explains a $outcome.status click", async ({ outcome, message }) => {
    JankenMatchService.playDuel.mockResolvedValue(outcome);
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

    for (const status of ["rejected", "updated", "no_challenger", "ignored"] as const) {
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
