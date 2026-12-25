import type * as WorldBossFixture from "../../../../__tests__/helpers/worldBossFixture";
import type configModule from "config";
import { stones as stonesOf } from "../../../../__tests__/helpers/stones";
import type * as JankenRewardServiceModule from "../JankenRewardService";
import * as JankenRewardService from "../JankenRewardService";

process.env["DOTENV_CONFIG_QUIET"] = "true";

// Loaded here, not imported: the knexfile behind it reads DOTENV_CONFIG_QUIET as it loads.
const { SETUP_TIMEOUT_MS, createWorldBossTestDatabase } = jest.requireActual<
  typeof WorldBossFixture
>("../../../../__tests__/helpers/worldBossFixture");

const testDatabase = createWorldBossTestDatabase("janken_reward_svc");
const mysql = testDatabase.mysql;
// A getter: the imports above load this mock before `mysql` exists.
jest.mock("../../../util/mysql", () => ({
  get mysql() {
    return mysql;
  },
}));
const stoneDb = stonesOf(mysql);

beforeAll(async () => {
  const databaseName = await testDatabase.setup();
  expect(databaseName).toMatch(/^Princess_wbtest_janken_reward_svc_/);
}, SETUP_TIMEOUT_MS);

afterAll(() => testDatabase.teardown());

describe("JankenRewardService.payoutDaily", () => {
  beforeEach(async () => {
    await Promise.all([
      mysql("janken_daily_reward_log").delete(),
      mysql("janken_records").delete(),
      mysql("janken_rating").delete(),
      stoneDb.clear(["U_T", "U_FlagOn"]),
      mysql("janken_seasons").delete(),
    ]);
    await mysql("janken_seasons").insert({ id: 1, started_at: new Date(), status: "active" });
  });
  afterEach(() => {
    jest.dontMock("config");
    jest.resetModules();
  });

  test("dry-run when flag is false: no stones, no log rows", async () => {
    await mysql("janken_rating").insert({ user_id: "U_T", elo: 1100, rank_tier: "challenger" });
    await mysql("janken_records").insert({
      id: "rec-1",
      user_id: "U_T",
      target_user_id: "U_O",
      group_id: "G",
      bet_amount: 100,
      created_at: yesterdayLocal(),
    });
    // Compares with the count before: the run must add none.
    const before = await stoneDb.entriesOfKind("janken_daily_rank_reward");
    const result = await JankenRewardService.payoutDaily(yesterdayDateString());
    expect(result.dryRun).toBe(true);
    expect(result.candidates).toHaveLength(1);
    const stones = await stoneDb.entriesOfKind("janken_daily_rank_reward");
    expect(stones).toHaveLength(before.length);
    expect(await stoneDb.entries("U_T")).toHaveLength(0);
    const logs = await mysql("janken_daily_reward_log");
    expect(logs).toHaveLength(0);
  });

  test("flag-on: inserts log row + credits stones", async () => {
    jest.resetModules();
    jest.doMock("config", () => {
      const orig = jest.requireActual<typeof configModule>("config");
      return {
        get: jest.fn((key: string): unknown => {
          if (key === "minigame.janken.daily_reward.enableDailyRankReward") return true;
          return orig.get(key);
        }),
      };
    });
    const Service = jest.requireActual<typeof JankenRewardServiceModule>("../JankenRewardService");
    const date = yesterdayDateString();
    await mysql("janken_rating").insert({ user_id: "U_FlagOn", elo: 1700, rank_tier: "legend" });
    await mysql("janken_records").insert({
      id: "rec-flag",
      user_id: "U_FlagOn",
      target_user_id: "U_O",
      group_id: "G",
      bet_amount: 500,
      created_at: yesterdayLocal(),
    });
    const result = await Service.payoutDaily(date);
    expect(result.dryRun).toBe(false);
    const log = await mysql("janken_daily_reward_log").where({ user_id: "U_FlagOn" }).first();
    expect(log.amount).toBe(500); // top1
    const stones = await stoneDb.entries("U_FlagOn", { kind: "janken_daily_rank_reward" });
    expect(stones).toHaveLength(1);
    expect(Number(stones[0].amount)).toBe(500);
    expect(await stoneDb.balance("U_FlagOn")).toBe(500);
  });
  test("dry-run with no active players returns empty candidates", async () => {
    // No janken_records inserted. Should return empty candidates with the active season id.
    const result = await JankenRewardService.payoutDaily(yesterdayDateString());
    expect(result.candidates).toEqual([]);
    expect(result.season).toBe(1);
  });

  test("dry-run with no active season returns season:null", async () => {
    await mysql("janken_seasons").update({ status: "closed", ended_at: new Date() });
    const result = await JankenRewardService.payoutDaily(yesterdayDateString());
    expect(result.season).toBeNull();
    expect(result.candidates).toEqual([]);
  });
});

function yesterdayLocal(): Date {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  d.setHours(12, 0, 0, 0);
  return d;
}
// Local calendar date, matching yesterdayLocal(); toISOString() is UTC and lands on the
// day before between 00:00 and 08:00 in Taipei, which made these tests fail overnight.
function yesterdayDateString(): string {
  const d = yesterdayLocal();
  const pad = (n: number): string => String(n).padStart(2, "0");
  return `${String(d.getFullYear())}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
