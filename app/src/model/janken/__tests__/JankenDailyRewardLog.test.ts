import type * as WorldBossFixture from "../../../../__tests__/helpers/worldBossFixture";
import * as JankenDailyRewardLog from "../JankenDailyRewardLog";
import type { NewDailyReward } from "../JankenDailyRewardLog";

process.env["DOTENV_CONFIG_QUIET"] = "true";

// Loaded here, not imported: the knexfile behind it reads DOTENV_CONFIG_QUIET as it loads.
const { SETUP_TIMEOUT_MS, createWorldBossTestDatabase } = jest.requireActual<
  typeof WorldBossFixture
>("../../../../__tests__/helpers/worldBossFixture");

const testDatabase = createWorldBossTestDatabase("janken_reward_log");
const mysql = testDatabase.mysql;
// A getter: the imports above load this mock before `mysql` exists.
jest.mock("../../../util/mysql", () => ({
  get mysql() {
    return mysql;
  },
}));

beforeAll(async () => {
  const databaseName = await testDatabase.setup();
  expect(databaseName).toMatch(/^Princess_wbtest_janken_reward_log_/);
}, SETUP_TIMEOUT_MS);

afterAll(() => testDatabase.teardown());

describe("JankenDailyRewardLog", () => {
  beforeEach(async () => {
    await mysql("janken_daily_reward_log").delete();
  });

  test("tryInsert returns true on first insert, false on duplicate same-day", async () => {
    const args: NewDailyReward = {
      user_id: "U1",
      reward_date: "2026-05-01",
      season_id: 1,
      reward_type: "top1",
      amount: 500,
    };
    expect(await JankenDailyRewardLog.tryInsert(args)).toBe(true);
    expect(await JankenDailyRewardLog.tryInsert(args)).toBe(false);
    const count = await mysql("janken_daily_reward_log").count({ c: "*" }).first();
    expect(Number(count?.c)).toBe(1);
  });

  test("getByUserAndDate returns the row when present", async () => {
    await JankenDailyRewardLog.tryInsert({
      user_id: "U2",
      reward_date: "2026-05-02",
      season_id: 1,
      reward_type: "challenger",
      amount: 10,
    });
    const row = await JankenDailyRewardLog.getByUserAndDate("U2", "2026-05-02");
    expect(row?.amount).toBe(10);
    expect(row?.reward_type).toBe("challenger");
  });

  test("getByUserAndDate returns undefined when missing", async () => {
    const row = await JankenDailyRewardLog.getByUserAndDate("U999", "2026-05-02");
    expect(row).toBeUndefined();
  });
});
