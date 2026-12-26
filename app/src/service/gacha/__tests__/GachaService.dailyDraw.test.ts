// 每日一抽的入場規則（額度、女神石）在真實 MySQL 交易下的行為。
// DB 只使用隨機 Princess_wbtest_daily_draw_*；Redis 維持 Jest mock（只當負快取，不是權威）。
import type configModule from "config";
import { stones as stonesOf } from "../../../../__tests__/helpers/stones";
import type * as WorldBossFixture from "../../../../__tests__/helpers/worldBossFixture";
import type * as GachaServiceModule from "../GachaService";
import type * as StoneLedgerServiceModule from "../../stone/StoneLedgerService";

process.env["DOTENV_CONFIG_QUIET"] = "true";
process.env["SUPPRESS_NO_CONFIG_WARNING"] = "true";
// Several draws a day, so draws by one player can genuinely overlap.
const previousNodeConfig = process.env["NODE_CONFIG"];
process.env["NODE_CONFIG"] = JSON.stringify({ gacha: { daily_limit: 3 } });

const { SETUP_TIMEOUT_MS, createWorldBossTestDatabase } = jest.requireActual<
  typeof WorldBossFixture
>("../../../../__tests__/helpers/worldBossFixture");

const testDatabase = createWorldBossTestDatabase("daily_draw");
if (!testDatabase.databaseName.startsWith("Princess_wbtest_daily_draw_")) {
  throw new Error(`refuse: unsafe test database name (${testDatabase.databaseName})`);
}
const mysql = testDatabase.mysql;
jest.mock("../../../util/mysql", () => ({ mysql }));
jest.mock("../../achievement/AchievementEngineService", () => ({
  evaluate: jest.fn().mockResolvedValue({ unlocked: [] }),
}));

const config = jest.requireActual<typeof configModule>("config");
const GachaService = jest.requireActual<typeof GachaServiceModule>("../GachaService");
const StoneLedgerService = jest.requireActual<typeof StoneLedgerServiceModule>(
  "../../stone/StoneLedgerService"
);
const stones = stonesOf(mysql);

jest.setTimeout(90000);

const ALICE = "U" + "a1".repeat(16);
const GHOST = "U" + "a9".repeat(16);
const DAILY_LIMIT = config.get<number>("gacha.daily_limit");
const PICKUP_COST = config.get<number>("gacha.pick_up_cost");

const drawCount = (userId: string): Promise<number> =>
  mysql("gacha_record")
    .where({ user_id: userId })
    .count({ n: "*" })
    .then(rows => Number(rows[0]?.n));

async function useUpQuota(userId: string): Promise<void> {
  for (let i = 0; i < DAILY_LIMIT; i++) await GachaService.runDailyDraw(userId);
}

describe("GachaService.runDailyDraw admission (isolated DB)", () => {
  beforeAll(async () => {
    const databaseName = await testDatabase.setup();
    expect(databaseName).toMatch(/^Princess_wbtest_daily_draw_/);
    await mysql("gacha_pool").del();
    await mysql("gacha_pool").insert([
      { Name: "silver", HeadImage_Url: "s.png", Star: "1", Rate: "70%", Is_Princess: "1" },
      { Name: "gold", HeadImage_Url: "g.png", Star: "2", Rate: "25%", Is_Princess: "1" },
      { Name: "rainbow", HeadImage_Url: "r.png", Star: "3", Rate: "5%", Is_Princess: "1" },
    ]);
  }, SETUP_TIMEOUT_MS);

  afterAll(async () => {
    if (previousNodeConfig === undefined) delete process.env["NODE_CONFIG"];
    else process.env["NODE_CONFIG"] = previousNodeConfig;
    await testDatabase.teardown();
  });

  beforeEach(async () => {
    await mysql("gacha_record_detail").del();
    await mysql("gacha_record").del();
    await mysql("inventory").del();
    await stones.clear();
    await mysql("signin_ledger").del();
    await mysql("user").del();
    await mysql("user").insert({ platform: "line", platform_id: ALICE });
  });

  test("a draw within today's quota is recorded", async () => {
    const result = await GachaService.runDailyDraw(ALICE);

    expect(result.rewards).toHaveLength(10);
    expect(result.godStoneCost).toBe(0);
    await expect(drawCount(ALICE)).resolves.toBe(1);
  });

  test("once the quota is used up, the next draw is refused and writes nothing", async () => {
    await useUpQuota(ALICE);

    await expect(GachaService.runDailyDraw(ALICE)).rejects.toBeInstanceOf(
      GachaService.DailyQuotaExhaustedError
    );
    await expect(drawCount(ALICE)).resolves.toBe(DAILY_LIMIT);
  });

  test("concurrent draws never exceed the quota", async () => {
    const results = await Promise.allSettled(
      Array.from({ length: DAILY_LIMIT + 4 }, () => GachaService.runDailyDraw(ALICE))
    );

    expect(results.filter(r => r.status === "fulfilled")).toHaveLength(DAILY_LIMIT);
    for (const refused of results.filter(r => r.status === "rejected")) {
      expect(refused.reason).toBeInstanceOf(GachaService.DailyQuotaExhaustedError);
    }
    await expect(drawCount(ALICE)).resolves.toBe(DAILY_LIMIT);
  });

  test("overlapping draws never give the player the same character twice", async () => {
    expect(DAILY_LIMIT).toBeGreaterThan(1);

    const results = await Promise.all(
      Array.from({ length: DAILY_LIMIT }, () => GachaService.runDailyDraw(ALICE))
    );

    const owned = await mysql("inventory").where({ userId: ALICE }).select("itemId");
    const ownedIds: number[] = owned.map(row => row.itemId);
    expect(ownedIds).toHaveLength(new Set(ownedIds).size);
    // Every character reported as new was new exactly once across the draws.
    const reportedNew = results.flatMap(r => r.newCharacters.map(c => c.id));
    const ascending = (a: number, b: number): number => a - b;
    expect(reportedNew.sort(ascending)).toEqual([...ownedIds].sort(ascending));
  });

  test("a paid draw the player cannot afford is refused, writes nothing, and keeps the quota", async () => {
    await StoneLedgerService.grant({ userId: ALICE, amount: PICKUP_COST - 1, kind: "daily_quest" });

    await expect(GachaService.runDailyDraw(ALICE, { pickup: true })).rejects.toBeInstanceOf(
      StoneLedgerService.InsufficientStoneError
    );

    await expect(drawCount(ALICE)).resolves.toBe(0);
    await expect(StoneLedgerService.getBalance(ALICE)).resolves.toBe(PICKUP_COST - 1);
    await expect(mysql("signin_ledger").where({ user_id: ALICE })).resolves.toHaveLength(0);
    await expect(mysql("inventory").where({ userId: ALICE })).resolves.toHaveLength(0);
    // The refused draw did not consume today's slot.
    await expect(GachaService.runDailyDraw(ALICE)).resolves.toBeDefined();
  });

  test("a paid draw deducts its cost from the 餘額", async () => {
    await StoneLedgerService.grant({
      userId: ALICE,
      amount: PICKUP_COST + 100,
      kind: "daily_quest",
    });

    const result = await GachaService.runDailyDraw(ALICE, { pickup: true });

    expect(result.godStoneCost).toBe(PICKUP_COST);
    await expect(StoneLedgerService.getBalance(ALICE)).resolves.toBe(100 + result.repeatReward);
  });

  test("a player without a user row cannot draw", async () => {
    await expect(GachaService.runDailyDraw(GHOST)).rejects.toThrow(/no user row/);
    await expect(drawCount(GHOST)).resolves.toBe(0);
  });
});
