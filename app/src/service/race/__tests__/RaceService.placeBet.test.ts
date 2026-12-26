// 賽馬下注動作在真實 MySQL 交易下的行為。DB 只使用隨機 Princess_wbtest_race_bet_*。
import { partial } from "../../../../__tests__/helpers/partial";
import { stones as stonesOf } from "../../../../__tests__/helpers/stones";
import type * as WorldBossFixture from "../../../../__tests__/helpers/worldBossFixture";
import type * as RaceModule from "../../../model/race/Race";
import type * as AchievementEngineServiceModule from "../../achievement/AchievementEngineService";
import type * as RaceServiceModule from "../RaceService";
import type * as StoneLedgerServiceModule from "../../stone/StoneLedgerService";

process.env["DOTENV_CONFIG_QUIET"] = "true";
process.env["SUPPRESS_NO_CONFIG_WARNING"] = "true";

const { SETUP_TIMEOUT_MS, createWorldBossTestDatabase } = jest.requireActual<
  typeof WorldBossFixture
>("../../../../__tests__/helpers/worldBossFixture");

const testDatabase = createWorldBossTestDatabase("race_bet");
if (!testDatabase.databaseName.startsWith("Princess_wbtest_race_bet_")) {
  throw new Error(`refuse: unsafe test database name (${testDatabase.databaseName})`);
}
const mysql = testDatabase.mysql;
jest.mock("../../../util/mysql", () => ({ mysql }));
jest.mock("../../achievement/AchievementEngineService", () => ({
  evaluate: jest.fn().mockResolvedValue({ unlocked: [] }),
}));

const RaceService = jest.requireActual<typeof RaceServiceModule>("../RaceService");
const StoneLedgerService = jest.requireActual<typeof StoneLedgerServiceModule>(
  "../../stone/StoneLedgerService"
);
const AchievementEngineService = jest.mocked(
  jest.requireMock<typeof AchievementEngineServiceModule>(
    "../../achievement/AchievementEngineService"
  )
);
const stones = stonesOf(mysql);

jest.setTimeout(90000);

const ALICE = "U" + "c1".repeat(16);
let raceId: number;
let runnerId: number;
let characterId: number;

const betsOf = (userId: string) => mysql("race_bet").where({ user_id: userId });

/** Inserts one row and returns its id. */
async function insertId(table: string, row: object): Promise<number> {
  const [id] = await mysql(table).insert(row);
  return Number(id);
}

beforeAll(async () => {
  await testDatabase.setup();
  characterId = await insertId("race_character", { name: "測試馬" });
}, SETUP_TIMEOUT_MS);
afterAll(() => testDatabase.teardown());

describe("RaceService.placeBet (isolated DB)", () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    AchievementEngineService.evaluate.mockResolvedValue({ unlocked: [] });
    await mysql("race_bet").del();
    await mysql("race_runner").del();
    await mysql("race").del();
    await mysql("inventory").del();
    await stones.clear();
    raceId = await insertId("race", {
      status: "betting",
      betting_end_at: new Date(Date.now() + 60 * 60 * 1000),
    });
    runnerId = await insertId("race_runner", {
      race_id: raceId,
      character_id: characterId,
      lane: 1,
    });
  });

  test("a bet deducts the stake and records the bet", async () => {
    await StoneLedgerService.grant({ userId: ALICE, amount: 1000, kind: "daily_quest" });

    const result = await RaceService.placeBet(ALICE, raceId, runnerId, 400);

    expect(result).toMatchObject({ success: true, isAllIn: 0 });
    await expect(StoneLedgerService.getBalance(ALICE)).resolves.toBe(600);
    const bets = await betsOf(ALICE);
    expect(bets).toHaveLength(1);
    expect(bets[0]).toMatchObject({ race_id: raceId, runner_id: runnerId, amount: 400 });
  });

  test("betting the whole 餘額 is an all-in", async () => {
    await StoneLedgerService.grant({ userId: ALICE, amount: 400, kind: "daily_quest" });

    await expect(RaceService.placeBet(ALICE, raceId, runnerId, 400)).resolves.toMatchObject({
      success: true,
      isAllIn: 1,
    });
  });

  test("achievements are evaluated by the action and returned", async () => {
    await StoneLedgerService.grant({ userId: ALICE, amount: 400, kind: "daily_quest" });
    AchievementEngineService.evaluate.mockResolvedValue(
      partial<AchievementEngineServiceModule.EvaluationResult>({
        unlocked: [{ key: "race_all_in" }],
      })
    );

    const result = await RaceService.placeBet(ALICE, raceId, runnerId, 400);

    expect(AchievementEngineService.evaluate).toHaveBeenCalledWith(ALICE, "race_bet_placed", {
      isAllIn: 1,
    });
    expect(result.success ? result.unlocked : undefined).toEqual([{ key: "race_all_in" }]);
  });

  test("a bet beyond the 餘額 is refused and writes nothing", async () => {
    await StoneLedgerService.grant({ userId: ALICE, amount: 100, kind: "daily_quest" });

    const result = await RaceService.placeBet(ALICE, raceId, runnerId, 400);

    expect(result).toEqual({ success: false, error: "女神石不足，目前餘額: 100" });
    await expect(StoneLedgerService.getBalance(ALICE)).resolves.toBe(100);
    await expect(betsOf(ALICE)).resolves.toHaveLength(0);
    expect(AchievementEngineService.evaluate).not.toHaveBeenCalled();
  });

  test("simultaneous bets cannot spend the same 女神石 twice", async () => {
    await StoneLedgerService.grant({ userId: ALICE, amount: 500, kind: "daily_quest" });

    const results = await Promise.all(
      Array.from({ length: 4 }, () => RaceService.placeBet(ALICE, raceId, runnerId, 300))
    );

    expect(results.filter(r => r.success)).toHaveLength(1);
    await expect(StoneLedgerService.getBalance(ALICE)).resolves.toBe(200);
    await expect(betsOf(ALICE)).resolves.toHaveLength(1);
  });

  test.each([NaN, 0, -50, 1.5])(
    "the amount %p is refused before anything is written",
    async amount => {
      await StoneLedgerService.grant({ userId: ALICE, amount: 500, kind: "daily_quest" });

      const result = await RaceService.placeBet(ALICE, raceId, runnerId, amount);

      expect(result.success).toBe(false);
      await expect(StoneLedgerService.getBalance(ALICE)).resolves.toBe(500);
      await expect(betsOf(ALICE)).resolves.toHaveLength(0);
    }
  );

  test("betting is refused once the race has left the betting phase", async () => {
    await StoneLedgerService.grant({ userId: ALICE, amount: 500, kind: "daily_quest" });
    await mysql("race").where({ id: raceId }).update({ status: "running" });

    await expect(RaceService.placeBet(ALICE, raceId, runnerId, 100)).resolves.toMatchObject({
      success: false,
    });
    await expect(StoneLedgerService.getBalance(ALICE)).resolves.toBe(500);
  });
});

describe("RaceService.settleBets (isolated DB)", () => {
  const BOB = "U" + "b0".repeat(16);
  const CAROL = "U" + "a0".repeat(16);
  let loserId: number;

  async function finishRace(
    bets: [userId: string, runner: "winner" | "loser", amount: number][]
  ): Promise<void> {
    loserId = await insertId("race_runner", {
      race_id: raceId,
      character_id: characterId,
      lane: 2,
    });
    for (const [userId, runner, amount] of bets) {
      await mysql("race_bet").insert({
        race_id: raceId,
        user_id: userId,
        runner_id: runner === "winner" ? runnerId : loserId,
        amount,
      });
    }
    await mysql("race")
      .where({ id: raceId })
      .update({ status: "finished", winner_runner_id: runnerId, finished_at: new Date() });
  }

  beforeEach(async () => {
    jest.clearAllMocks();
    AchievementEngineService.evaluate.mockResolvedValue({ unlocked: [] });
    await mysql("race_bet").del();
    await mysql("race_runner").del();
    await mysql("race").del();
    await stones.clear();
    raceId = await insertId("race", {
      status: "betting",
      betting_end_at: new Date(Date.now() + 60 * 60 * 1000),
    });
    runnerId = await insertId("race_runner", {
      race_id: raceId,
      character_id: characterId,
      lane: 1,
    });
  });

  test("winners are paid from the pool, in the 帳本's lock order", async () => {
    await finishRace([
      [BOB, "winner", 100],
      [ALICE, "loser", 200],
      [CAROL, "winner", 100],
    ]);

    await RaceService.settleBets(raceId);

    const paid: { user_id: string }[] = await stones.entriesOfKind("race_payout");
    expect(paid.map(entry => entry.user_id)).toEqual([CAROL, BOB]);
    expect(await stones.balance(BOB)).toBe(await stones.balance(CAROL));
    expect(await stones.balance(BOB)).toBeGreaterThan(100);
    expect(await stones.balance(ALICE)).toBe(0);
    await expect(betsOf(ALICE)).resolves.toEqual([expect.objectContaining({ payout: 0 })]);
  });

  test("everyone is refunded, in lock order, when nobody backed the winner", async () => {
    await finishRace([
      [BOB, "loser", 100],
      [CAROL, "loser", 40],
    ]);

    await expect(RaceService.settleBets(raceId)).resolves.toEqual({ refunded: true, total: 140 });

    const refunds: { user_id: string; amount: number }[] =
      await stones.entriesOfKind("race_refund");
    expect(refunds.map(entry => [entry.user_id, entry.amount])).toEqual([
      [CAROL, 40],
      [BOB, 100],
    ]);
  });

  test("a finished race is listed as unsettled until its bets are settled", async () => {
    const race = jest.requireActual<typeof RaceModule>("../../../model/race/Race");
    await finishRace([[BOB, "winner", 100]]);

    expect((await race.getFinishedUnsettled()).map(r => r.id)).toEqual([raceId]);

    await RaceService.settleBets(raceId);

    await expect(race.getFinishedUnsettled()).resolves.toEqual([]);
  });

  test("a race that finished long ago is not picked up again", async () => {
    const race = jest.requireActual<typeof RaceModule>("../../../model/race/Race");
    await finishRace([[BOB, "winner", 100]]);
    await mysql("race")
      .where({ id: raceId })
      .update({ finished_at: new Date(Date.now() - 25 * 60 * 60 * 1000) });

    await expect(race.getFinishedUnsettled()).resolves.toEqual([]);
  });

  test("a race with no bets, or one still running, is not listed", async () => {
    const race = jest.requireActual<typeof RaceModule>("../../../model/race/Race");
    await finishRace([]);
    await expect(race.getFinishedUnsettled()).resolves.toEqual([]);

    await mysql("race_bet").insert({
      race_id: raceId,
      user_id: BOB,
      runner_id: runnerId,
      amount: 10,
    });
    await mysql("race").where({ id: raceId }).update({ status: "running" });
    await expect(race.getFinishedUnsettled()).resolves.toEqual([]);
  });

  test("settling twice pays once", async () => {
    await finishRace([[BOB, "winner", 100]]);

    await RaceService.settleBets(raceId);
    await RaceService.settleBets(raceId);

    expect(await stones.entriesOfKind("race_payout")).toHaveLength(1);
  });
});
