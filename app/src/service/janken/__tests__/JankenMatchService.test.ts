// 猜拳對局生命週期在真實 MySQL 交易下的行為：發起、託管、出拳、結算、擂台。
// DB 只使用隨機 Princess_wbtest_janken_match_*；Redis 是這個檔案內的記憶體假件。
import config from "config";
import { partial } from "../../../../__tests__/helpers/partial";
import { stones as stonesOf } from "../../../../__tests__/helpers/stones";
import type * as WorldBossFixture from "../../../../__tests__/helpers/worldBossFixture";
import type { AchievementWithCategory } from "../../../model/achievement/Achievement";
import { redis as redisClient } from "../../../util/redis";
import * as AchievementEngineServiceModule from "../../achievement/AchievementEngineService";
import * as JankenMatchService from "../JankenMatchService";
import * as StoneLedgerService from "../../stone/StoneLedgerService";
import * as SubscriptionService from "../../subscription/SubscriptionService";

process.env["DOTENV_CONFIG_QUIET"] = "true";

// Loaded here, not imported: the knexfile behind it reads DOTENV_CONFIG_QUIET as it loads.
const { SETUP_TIMEOUT_MS, createWorldBossTestDatabase } = jest.requireActual<
  typeof WorldBossFixture
>("../../../../__tests__/helpers/worldBossFixture");

const testDatabase = createWorldBossTestDatabase("janken_match");
if (!testDatabase.databaseName.startsWith("Princess_wbtest_janken_match_")) {
  throw new Error(`refuse: unsafe test database name (${testDatabase.databaseName})`);
}
const mysql = testDatabase.mysql;
// A getter: the imports above load this mock before `mysql` exists.
jest.mock("../../../util/mysql", () => ({
  get mysql() {
    return mysql;
  },
}));
jest.mock("../../achievement/AchievementEngineService", () => ({ evaluate: jest.fn() }));

const redis = jest.mocked(redisClient);
const AchievementEngineService = jest.mocked(AchievementEngineServiceModule);
const stones = stonesOf(mysql);

jest.setTimeout(90000);

const U = (ch: string) => "U" + ch.repeat(32);
const ALICE = U("a");
const BOB = U("b");
const CAROL = U("c");
const GROUP = "C" + "1".repeat(32);
const BET = config.get<number>("minigame.janken.bet.minAmount");
const FEE = Math.floor(BET * 2 * config.get<number>("minigame.janken.bet.feeRate"));

const keys = new Map<string, string>();
const pendingEscrows = new Set<string>();

function useMemoryRedis() {
  keys.clear();
  pendingEscrows.clear();
  redis.set.mockImplementation((key, value, options) => {
    if (options?.condition === "NX" && keys.has(String(key))) return Promise.resolve(null);
    keys.set(String(key), String(value));
    return Promise.resolve("OK");
  });
  redis.get.mockImplementation(key => Promise.resolve(keys.get(String(key)) ?? null));
  redis.del.mockImplementation(key => Promise.resolve(keys.delete(String(key)) ? 1 : 0));
  redis.exists.mockImplementation(key => Promise.resolve(keys.has(String(key)) ? 1 : 0));
  redis.zAdd.mockImplementation((_key, member) => {
    pendingEscrows.add(String([member].flat()[0]?.value));
    return Promise.resolve(1);
  });
  redis.zRem.mockImplementation((_key, member) =>
    Promise.resolve(pendingEscrows.delete(String(member)) ? 1 : 0)
  );
}

const grant = (userId: string, amount: number) =>
  StoneLedgerService.grant({ userId, amount, kind: "daily_quest" });
const balance = (userId: string) => StoneLedgerService.getBalance(userId);
const duel = (matchId: string, betAmount = 0) => ({
  matchId,
  p1UserId: ALICE,
  p2UserId: BOB,
  betAmount,
  groupId: GROUP,
});

/** Starts a duel that has to start. */
async function startDuel(params: Parameters<typeof JankenMatchService.startDuel>[0]) {
  const started = await JankenMatchService.startDuel(params);
  if (started.status !== "started") throw new Error(`duel not started: ${started.status}`);
  return started;
}

describe("JankenMatchService (isolated DB)", () => {
  beforeAll(async () => {
    await testDatabase.setup();
    await mysql("user").insert(
      [ALICE, BOB, CAROL].map(platform_id => ({ platform: "line", platform_id }))
    );
  }, SETUP_TIMEOUT_MS);

  afterAll(() => testDatabase.teardown());

  beforeEach(async () => {
    jest.clearAllMocks();
    useMemoryRedis();
    AchievementEngineService.evaluate.mockResolvedValue({ unlocked: [] });
    await mysql("inventory").del();
    await stones.clear();
    await mysql("janken_result").del();
    await mysql("janken_records").del();
    await mysql("janken_pair_stats").del();
    await mysql("janken_rating").del();
  });

  describe("bet duel", () => {
    test("stakes both players, settles once both have played, and reports the outcome", async () => {
      await grant(ALICE, 10000);
      await grant(BOB, 10000);
      AchievementEngineService.evaluate.mockImplementation((userId, event) =>
        Promise.resolve({
          unlocked: [partial<AchievementWithCategory>({ key: `${event}:${userId}` })],
        })
      );

      const started = await startDuel({
        p1UserId: ALICE,
        p2UserId: BOB,
        betAmount: BET,
      });
      expect(started).toMatchObject({ status: "started", betAmount: BET });
      expect(started.matchId).toEqual(expect.any(String));
      await expect(balance(ALICE)).resolves.toBe(10000 - BET);

      const match = duel(started.matchId, BET);
      await expect(
        JankenMatchService.playDuel({ ...match, userId: ALICE, choice: "rock" })
      ).resolves.toEqual({ status: "waiting" });
      await expect(balance(BOB)).resolves.toBe(10000);

      const outcome = await JankenMatchService.playDuel({
        ...match,
        userId: BOB,
        choice: "scissors",
      });

      expect(outcome).toMatchObject({
        status: "settled",
        p1UserId: ALICE,
        p2UserId: BOB,
        p1Choice: "rock",
        p2Choice: "scissors",
        p1Result: "win",
        winnerUserId: ALICE,
        loserUserId: BOB,
        betAmount: BET,
        betFee: FEE,
        betWinAmount: BET * 2 - FEE,
        winnerStreak: 1,
        unlocked: [
          { userId: ALICE, achievements: [{ key: `janken_win:${ALICE}` }] },
          { userId: BOB, achievements: [{ key: `janken_challenge:${BOB}` }] },
        ],
      });
      expect(AchievementEngineService.evaluate).toHaveBeenCalledWith(ALICE, "janken_win", {
        streak: 1,
        feature: "janken",
      });
      await expect(balance(ALICE)).resolves.toBe(10000 - BET + BET * 2 - FEE);
      await expect(balance(BOB)).resolves.toBe(10000 - BET);
      await expect(mysql("janken_records").where({ id: started.matchId })).resolves.toHaveLength(1);
      // Settled: nothing is left for the timeout refund to pay back.
      expect(pendingEscrows.size).toBe(0);
    });

    test("a draw refunds both stakes and evaluates no achievement", async () => {
      await grant(ALICE, 10000);
      await grant(BOB, 10000);
      const { matchId } = await startDuel({
        p1UserId: ALICE,
        p2UserId: BOB,
        betAmount: BET,
      });
      const match = duel(matchId, BET);

      await JankenMatchService.playDuel({ ...match, userId: BOB, choice: "paper" });
      const outcome = await JankenMatchService.playDuel({
        ...match,
        userId: ALICE,
        choice: "paper",
      });

      expect(outcome).toMatchObject({
        status: "settled",
        p1Result: "draw",
        winnerUserId: null,
        loserUserId: null,
        unlocked: [],
      });
      expect(AchievementEngineService.evaluate).not.toHaveBeenCalled();
      await expect(balance(ALICE)).resolves.toBe(10000);
      await expect(balance(BOB)).resolves.toBe(10000);
    });

    test("a bet outside the allowed range starts nothing", async () => {
      await grant(ALICE, 10000);

      const started = await JankenMatchService.startDuel({
        p1UserId: ALICE,
        p2UserId: BOB,
        betAmount: BET - 1,
      });

      expect(started).toMatchObject({ status: "invalid_bet", error: "message.duel.bet_too_low" });
      await expect(balance(ALICE)).resolves.toBe(10000);
      expect(pendingEscrows.size).toBe(0);
    });

    test("an initiator who cannot cover the stake starts nothing", async () => {
      await grant(ALICE, BET - 1);

      const started = await JankenMatchService.startDuel({
        p1UserId: ALICE,
        p2UserId: BOB,
        betAmount: BET,
      });

      expect(started).toEqual({ status: "insufficient_funds", balance: BET - 1 });
      await expect(balance(ALICE)).resolves.toBe(BET - 1);
    });

    test("a challenged player who cannot cover the stake has not played, however often they try", async () => {
      await grant(ALICE, 10000);
      await grant(BOB, BET - 1);
      const { matchId } = await startDuel({
        p1UserId: ALICE,
        p2UserId: BOB,
        betAmount: BET,
      });
      const match = duel(matchId, BET);
      await JankenMatchService.playDuel({ ...match, userId: ALICE, choice: "rock" });

      for (let attempt = 0; attempt < 2; attempt++) {
        await expect(
          JankenMatchService.playDuel({ ...match, userId: BOB, choice: "paper" })
        ).resolves.toEqual({ status: "insufficient_funds", balance: BET - 1 });
      }

      await expect(balance(BOB)).resolves.toBe(BET - 1);
      await expect(mysql("janken_records").where({ id: matchId })).resolves.toHaveLength(0);
    });

    test("a bet match past its playable window takes no further stake and does not settle", async () => {
      await grant(ALICE, 10000);
      await grant(BOB, 10000);
      const { matchId } = await startDuel({
        p1UserId: ALICE,
        p2UserId: BOB,
        betAmount: BET,
      });
      const match = duel(matchId, BET);
      await JankenMatchService.playDuel({ ...match, userId: ALICE, choice: "rock" });
      // The window lapsed: every key of the match expired.
      keys.clear();

      await expect(
        JankenMatchService.playDuel({ ...match, userId: BOB, choice: "paper" })
      ).resolves.toEqual({ status: "expired" });
      await expect(
        JankenMatchService.playDuel({ ...match, userId: ALICE, choice: "rock" })
      ).resolves.toEqual({ status: "expired" });

      await expect(balance(BOB)).resolves.toBe(10000);
      await expect(mysql("janken_records").where({ id: matchId })).resolves.toHaveLength(0);
    });
  });

  describe("auto-fate for the challenged player", () => {
    const optIn = async (withBet: boolean) => {
      await mysql("user_auto_preference").del();
      await mysql("user_auto_preference").insert({
        user_id: BOB,
        auto_janken_fate: 1,
        auto_janken_fate_with_bet: withBet ? 1 : 0,
      });
    };
    let hasEffect: jest.SpiedFunction<typeof SubscriptionService.hasEffect>;

    beforeEach(() => {
      hasEffect = jest.spyOn(SubscriptionService, "hasEffect").mockResolvedValue(true);
    });
    afterEach(async () => {
      hasEffect.mockRestore();
      await mysql("user_auto_preference").del();
    });

    test("an opted-in subscriber has already played when the duel starts", async () => {
      await optIn(false);
      const { matchId } = await startDuel({ p1UserId: ALICE, p2UserId: BOB });

      const outcome = await JankenMatchService.playDuel({
        ...duel(matchId),
        userId: ALICE,
        choice: "rock",
      });

      expect(outcome.status).toBe("settled");
      await expect(
        mysql("janken_auto_fate_log").where({ match_id: matchId })
      ).resolves.toHaveLength(1);
    });

    test("a bet duel stakes the subscriber only when they opted in to bets", async () => {
      await grant(ALICE, 10000);
      await grant(BOB, 10000);

      await optIn(false);
      await JankenMatchService.startDuel({ p1UserId: ALICE, p2UserId: BOB, betAmount: BET });
      await expect(balance(BOB)).resolves.toBe(10000);

      await optIn(true);
      await JankenMatchService.startDuel({ p1UserId: ALICE, p2UserId: BOB, betAmount: BET });
      await expect(balance(BOB)).resolves.toBe(10000 - BET);
    });

    test("a failing auto-fate does not stop the duel from starting", async () => {
      await optIn(false);
      hasEffect.mockRejectedValue(new Error("subscription lookup down"));

      await expect(
        JankenMatchService.startDuel({ p1UserId: ALICE, p2UserId: BOB })
      ).resolves.toMatchObject({ status: "started" });
    });
  });

  describe("duel without a bet", () => {
    test("only the two players can play, and no stones move", async () => {
      await grant(ALICE, 500);
      const { matchId } = await startDuel({ p1UserId: ALICE, p2UserId: BOB });
      const match = duel(matchId);

      await expect(
        JankenMatchService.playDuel({ ...match, userId: CAROL, choice: "rock" })
      ).resolves.toEqual({ status: "ignored" });
      await expect(
        JankenMatchService.playDuel({ ...match, matchId: undefined, userId: ALICE })
      ).resolves.toEqual({ status: "ignored" });

      await JankenMatchService.playDuel({ ...match, userId: BOB, choice: "rock" });
      const outcome = await JankenMatchService.playDuel({
        ...match,
        userId: ALICE,
        choice: "scissors",
      });

      expect(outcome).toMatchObject({
        status: "settled",
        p1Result: "lose",
        winnerUserId: BOB,
        loserUserId: ALICE,
        betAmount: 0,
        betWinAmount: 0,
      });
      await expect(balance(ALICE)).resolves.toBe(500);
      await expect(balance(BOB)).resolves.toBe(0);
    });

    test("a match that is already being settled is not settled again", async () => {
      const { matchId } = await startDuel({ p1UserId: ALICE, p2UserId: BOB });
      const match = duel(matchId);
      await JankenMatchService.playDuel({ ...match, userId: ALICE, choice: "rock" });

      const outcomes = await Promise.all([
        JankenMatchService.playDuel({ ...match, userId: BOB, choice: "paper" }),
        JankenMatchService.playDuel({ ...match, userId: BOB, choice: "paper" }),
      ]);

      expect(outcomes.map(outcome => outcome.status).sort()).toEqual(["ignored", "settled"]);
      await expect(mysql("janken_records").where({ id: matchId })).resolves.toHaveLength(1);
    });

    test("an achievement failure does not undo or hide the settled match", async () => {
      AchievementEngineService.evaluate.mockRejectedValue(new Error("achievement down"));
      const { matchId } = await startDuel({ p1UserId: ALICE, p2UserId: BOB });
      const match = duel(matchId);
      await JankenMatchService.playDuel({ ...match, userId: ALICE, choice: "rock" });

      const outcome = await JankenMatchService.playDuel({
        ...match,
        userId: BOB,
        choice: "scissors",
      });

      expect(outcome).toMatchObject({
        status: "settled",
        winnerUserId: ALICE,
        unlocked: [
          { userId: ALICE, achievements: [] },
          { userId: BOB, achievements: [] },
        ],
      });
    });
  });

  describe("arena", () => {
    const arena = (userId: string, choice: string) => ({
      groupId: GROUP,
      holderUserId: ALICE,
      userId,
      choice,
    });

    test("the holder has nobody to play until someone challenges", async () => {
      await expect(JankenMatchService.playArena(arena(ALICE, "rock"))).resolves.toEqual({
        status: "no_challenger",
      });
    });

    test("one challenger queues, may change their choice, and settles when the holder plays", async () => {
      await expect(JankenMatchService.playArena(arena(BOB, "rock"))).resolves.toEqual({
        status: "queued",
      });
      await expect(JankenMatchService.playArena(arena(CAROL, "paper"))).resolves.toEqual({
        status: "rejected",
      });
      await expect(JankenMatchService.playArena(arena(BOB, "scissors"))).resolves.toEqual({
        status: "updated",
      });

      const outcome = await JankenMatchService.playArena(arena(ALICE, "rock"));

      expect(outcome).toMatchObject({
        status: "settled",
        p1UserId: ALICE,
        p2UserId: BOB,
        p1Choice: "rock",
        p2Choice: "scissors",
        winnerUserId: ALICE,
        betAmount: 0,
        betWinAmount: 0,
      });
      expect(AchievementEngineService.evaluate).toHaveBeenCalledWith(BOB, "janken_challenge", {
        feature: "janken",
      });
      await expect(mysql("janken_records").select("source")).resolves.toEqual([
        { source: "arena" },
      ]);
      // The challenger was consumed: the holder needs a new one.
      await expect(JankenMatchService.playArena(arena(ALICE, "rock"))).resolves.toEqual({
        status: "no_challenger",
      });
    });
  });
});
