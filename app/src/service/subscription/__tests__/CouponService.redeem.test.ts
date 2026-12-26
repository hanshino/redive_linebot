// Coupon 兌換動作在真實 MySQL 交易下的行為。DB 只使用隨機 Princess_wbtest_coupon_*。
import { partial } from "../../../../__tests__/helpers/partial";
import { stones as stonesOf } from "../../../../__tests__/helpers/stones";
import type * as WorldBossFixture from "../../../../__tests__/helpers/worldBossFixture";
import type * as AchievementEngineServiceModule from "../../achievement/AchievementEngineService";
import type * as CouponServiceModule from "../CouponService";
import type * as StoneLedgerServiceModule from "../../stone/StoneLedgerService";

process.env["DOTENV_CONFIG_QUIET"] = "true";
process.env["SUPPRESS_NO_CONFIG_WARNING"] = "true";

const { SETUP_TIMEOUT_MS, createWorldBossTestDatabase } = jest.requireActual<
  typeof WorldBossFixture
>("../../../../__tests__/helpers/worldBossFixture");

const testDatabase = createWorldBossTestDatabase("coupon");
if (!testDatabase.databaseName.startsWith("Princess_wbtest_coupon_")) {
  throw new Error(`refuse: unsafe test database name (${testDatabase.databaseName})`);
}
const mysql = testDatabase.mysql;
jest.mock("../../../util/mysql", () => ({ mysql }));
jest.mock("../../achievement/AchievementEngineService", () => ({
  evaluate: jest.fn().mockResolvedValue({ unlocked: [] }),
}));

const CouponService = jest.requireActual<typeof CouponServiceModule>("../CouponService");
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

const ALICE = "U" + "d1".repeat(16);
const BOB = "U" + "d2".repeat(16);
const HOUR = 60 * 60 * 1000;

async function addCoupon(
  code: string,
  { startsIn = -HOUR, endsIn = HOUR, value = 500 } = {}
): Promise<void> {
  await mysql("coupon_code").insert({
    code,
    reward: JSON.stringify({ type: "god_stone", value }),
    start_at: new Date(Date.now() + startsIn),
    end_at: new Date(Date.now() + endsIn),
  });
}

const usedBy = (userId: string) => mysql("coupon_used_history").where({ user_id: userId });

describe("CouponService.redeem (isolated DB)", () => {
  beforeAll(() => testDatabase.setup(), SETUP_TIMEOUT_MS);
  afterAll(() => testDatabase.teardown());

  beforeEach(async () => {
    jest.clearAllMocks();
    AchievementEngineService.evaluate.mockResolvedValue({ unlocked: [] });
    await mysql("coupon_used_history").del();
    await mysql("coupon_code").del();
    await mysql("inventory").del();
    await stones.clear();
  });

  test("redeeming grants the reward and records the use", async () => {
    await addCoupon("HELLO");

    const result = await CouponService.redeem({ userId: ALICE, code: "HELLO" });

    expect(result).toMatchObject({ status: "redeemed", reward: { type: "god_stone", value: 500 } });
    await expect(StoneLedgerService.getBalance(ALICE)).resolves.toBe(500);
    await expect(usedBy(ALICE)).resolves.toHaveLength(1);
  });

  test("a second redemption by the same player is refused and grants nothing", async () => {
    await addCoupon("HELLO");
    await CouponService.redeem({ userId: ALICE, code: "HELLO" });

    await expect(CouponService.redeem({ userId: ALICE, code: "HELLO" })).resolves.toEqual({
      status: "already_used",
    });
    await expect(StoneLedgerService.getBalance(ALICE)).resolves.toBe(500);
    await expect(usedBy(ALICE)).resolves.toHaveLength(1);
  });

  test("simultaneous redemptions by one player reward once", async () => {
    await addCoupon("HELLO");

    const results = await Promise.all(
      Array.from({ length: 5 }, () => CouponService.redeem({ userId: ALICE, code: "HELLO" }))
    );

    expect(results.filter(r => r.status === "redeemed")).toHaveLength(1);
    expect(results.filter(r => r.status === "already_used")).toHaveLength(4);
    await expect(StoneLedgerService.getBalance(ALICE)).resolves.toBe(500);
    await expect(usedBy(ALICE)).resolves.toHaveLength(1);
  });

  test("different players can each redeem the same code", async () => {
    await addCoupon("HELLO");

    await CouponService.redeem({ userId: ALICE, code: "HELLO" });
    await CouponService.redeem({ userId: BOB, code: "HELLO" });

    await expect(StoneLedgerService.getBalance(ALICE)).resolves.toBe(500);
    await expect(StoneLedgerService.getBalance(BOB)).resolves.toBe(500);
  });

  test("unknown, not-yet-open and expired codes are refused", async () => {
    await addCoupon("EARLY", { startsIn: HOUR, endsIn: 2 * HOUR });
    await addCoupon("LATE", { startsIn: -2 * HOUR, endsIn: -HOUR });

    await expect(CouponService.redeem({ userId: ALICE, code: "NOPE" })).resolves.toEqual({
      status: "not_found",
    });
    await expect(CouponService.redeem({ userId: ALICE, code: "EARLY" })).resolves.toEqual({
      status: "not_yet_available",
    });
    await expect(CouponService.redeem({ userId: ALICE, code: "LATE" })).resolves.toEqual({
      status: "expired",
    });
    await expect(StoneLedgerService.getBalance(ALICE)).resolves.toBe(0);
    await expect(usedBy(ALICE)).resolves.toHaveLength(0);
  });

  test("when the reward cannot be given, the use is not recorded", async () => {
    await mysql("coupon_code").insert({
      code: "ODD",
      reward: JSON.stringify({ type: "mystery_box", value: 1 }),
      start_at: new Date(Date.now() - HOUR),
      end_at: new Date(Date.now() + HOUR),
    });

    await expect(CouponService.redeem({ userId: ALICE, code: "ODD" })).rejects.toThrow(
      /Unknown reward type/
    );
    await expect(usedBy(ALICE)).resolves.toHaveLength(0);
  });

  test("achievements are evaluated by the action and returned", async () => {
    await addCoupon("HELLO");
    AchievementEngineService.evaluate.mockResolvedValue(
      partial<AchievementEngineServiceModule.EvaluationResult>({
        unlocked: [{ key: "coupon_first" }],
      })
    );

    const result = await CouponService.redeem({ userId: ALICE, code: "HELLO" });

    expect(AchievementEngineService.evaluate).toHaveBeenCalledWith(ALICE, "coupon_redeem", {});
    expect(result.status === "redeemed" ? result.unlocked : undefined).toEqual([
      { key: "coupon_first" },
    ]);
  });
});
