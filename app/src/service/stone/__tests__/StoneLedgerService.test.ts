import type * as WorldBossFixture from "../../../../__tests__/helpers/worldBossFixture";
import type { Selectable } from "kysely";
import { stub } from "../../../../__tests__/helpers/partial";
import { stones as stonesOf } from "../../../../__tests__/helpers/stones";
import type { Transaction } from "../../../model/queryBuilder";
import type { StoneLedgerEntry } from "../../../model/schema.generated";
import * as StoneLedgerService from "../StoneLedgerService";
import type { DeductResult, Ref } from "../StoneLedgerService";

process.env["DOTENV_CONFIG_QUIET"] = "true";

// Loaded here, not imported: the knexfile behind it reads DOTENV_CONFIG_QUIET as it loads.
const { SETUP_TIMEOUT_MS, createWorldBossTestDatabase } = jest.requireActual<
  typeof WorldBossFixture
>("../../../../__tests__/helpers/worldBossFixture");

const testDatabase = createWorldBossTestDatabase("stone_ledger");
const mysql = testDatabase.mysql;
// A getter: the imports above load this mock before `mysql` exists.
jest.mock("../../../util/mysql", () => ({
  get mysql() {
    return mysql;
  },
}));

const ALICE = "U" + "e1".repeat(16);
const BOB = "U" + "e2".repeat(16);

const stones = stonesOf(mysql);

type EntryRow = Pick<
  Selectable<StoneLedgerEntry>,
  "amount" | "balance_after" | "kind" | "ref" | "grant_key"
>;

const rowsOf = async (userId: string): Promise<EntryRow[]> =>
  await stones.entries(userId).select("amount", "balance_after", "kind", "ref", "grant_key");

/** The player's place on the board; they must have one. */
const placeOf = async (userId: string) => {
  const place = await StoneLedgerService.rankOf(userId);
  if (!place) throw new Error(`no rank for ${userId}`);
  return place;
};

const reset = () => stones.clear([ALICE, BOB]);

beforeAll(async () => {
  const databaseName = await testDatabase.setup();
  expect(databaseName).toMatch(/^Princess_wbtest_stone_ledger_/);
}, SETUP_TIMEOUT_MS);

afterAll(() => testDatabase.teardown());

describe("StoneLedgerService (real DB)", () => {
  beforeEach(reset);

  test("a player with no 分錄 has a 餘額 of 0", async () => {
    await expect(StoneLedgerService.getBalance(ALICE)).resolves.toBe(0);
  });

  test("grant raises the 餘額 and records the 種類", async () => {
    await StoneLedgerService.grant({ userId: ALICE, amount: 300, kind: "daily_quest" });
    await StoneLedgerService.grant({
      userId: ALICE,
      amount: 50,
      kind: "signin_makeup",
      ref: "2026-12-01",
    });

    await expect(StoneLedgerService.getBalance(ALICE)).resolves.toBe(350);
    expect((await rowsOf(ALICE)).map(r => [r.kind, r.ref])).toEqual([
      ["daily_quest", null],
      ["signin_makeup", "2026-12-01"],
    ]);
  });

  test("grant reports the 餘額 after it", async () => {
    await expect(
      StoneLedgerService.grant({ userId: ALICE, amount: 300, kind: "daily_quest" })
    ).resolves.toEqual({ granted: true, balanceAfter: 300 });
    await expect(
      StoneLedgerService.grant({ userId: ALICE, amount: 20, kind: "daily_quest" })
    ).resolves.toEqual({ granted: true, balanceAfter: 320 });
  });

  test("every 分錄 carries the 餘額 after it, passbook style", async () => {
    await StoneLedgerService.grant({ userId: ALICE, amount: 500, kind: "daily_quest" });
    await StoneLedgerService.deduct({ userId: ALICE, amount: 120, kind: "race_bet" });
    await StoneLedgerService.grant({ userId: BOB, amount: 7, kind: "daily_quest" });
    await StoneLedgerService.transfer({ fromUserId: ALICE, toUserId: BOB, amount: 80 });

    expect((await rowsOf(ALICE)).map(r => [r.amount, Number(r.balance_after)])).toEqual([
      [500, 500],
      [-120, 380],
      [-80, 300],
    ]);
    expect((await rowsOf(BOB)).map(r => [r.amount, Number(r.balance_after)])).toEqual([
      [7, 7],
      [80, 87],
    ]);
  });

  test("concurrent grants to a new player all land, in order", async () => {
    await Promise.all(
      Array.from({ length: 8 }, () =>
        StoneLedgerService.grant({ userId: ALICE, amount: 10, kind: "daily_quest" })
      )
    );

    await expect(StoneLedgerService.getBalance(ALICE)).resolves.toBe(80);
    expect((await rowsOf(ALICE)).map(r => Number(r.balance_after))).toEqual([
      10, 20, 30, 40, 50, 60, 70, 80,
    ]);
  });

  describe("once-only 種類", () => {
    const seasonReward = (ref: Ref, extra: { trx?: Transaction } = {}) =>
      StoneLedgerService.grant({
        userId: ALICE,
        amount: 100,
        kind: "worldboss_season_reward",
        ref,
        ...extra,
      });

    test("the same 種類 and ref reaches a player once", async () => {
      await expect(seasonReward(3)).resolves.toEqual({ granted: true, balanceAfter: 100 });
      await expect(seasonReward(3)).resolves.toEqual({ granted: false, balanceAfter: 100 });
      await expect(seasonReward("3")).resolves.toEqual({ granted: false, balanceAfter: 100 });

      await expect(StoneLedgerService.getBalance(ALICE)).resolves.toBe(100);
      expect(await rowsOf(ALICE)).toHaveLength(1);
    });

    test("another ref, and another player, are separate grants", async () => {
      await seasonReward(3);
      await expect(seasonReward(4)).resolves.toMatchObject({ granted: true });
      await expect(
        StoneLedgerService.grant({
          userId: BOB,
          amount: 100,
          kind: "worldboss_season_reward",
          ref: 3,
        })
      ).resolves.toMatchObject({ granted: true });

      await expect(StoneLedgerService.getBalance(ALICE)).resolves.toBe(200);
      await expect(StoneLedgerService.getBalance(BOB)).resolves.toBe(100);
    });

    test("identical grants racing each other pay once", async () => {
      const results = await Promise.all(Array.from({ length: 6 }, () => seasonReward(9)));

      expect(results.filter(r => r.granted)).toHaveLength(1);
      await expect(StoneLedgerService.getBalance(ALICE)).resolves.toBe(100);
      expect(await rowsOf(ALICE)).toHaveLength(1);
    });

    test("a grant that rolled back with its transaction can be made again", async () => {
      await expect(
        mysql.transaction(async trx => {
          await seasonReward(5, { trx });
          throw new Error("caller failed");
        })
      ).rejects.toThrow("caller failed");

      await expect(seasonReward(5)).resolves.toEqual({ granted: true, balanceAfter: 100 });
    });

    test("a repeat inside a transaction leaves the rest of it intact", async () => {
      await seasonReward(6);

      await mysql.transaction(async trx => {
        await expect(seasonReward(6, { trx })).resolves.toMatchObject({ granted: false });
        await StoneLedgerService.grant({ userId: ALICE, amount: 5, kind: "daily_quest", trx });
      });

      await expect(StoneLedgerService.getBalance(ALICE)).resolves.toBe(105);
    });

    test("a repeat is recognised even when the transaction began before the first grant", async () => {
      await StoneLedgerService.grant({ userId: BOB, amount: 1, kind: "daily_quest" });

      await mysql.transaction(async trx => {
        // The transaction's snapshot is taken here, before the grant below commits.
        await StoneLedgerService.getBalance(BOB);
        await trx("user").first("id");
        await seasonReward(7);

        await expect(seasonReward(7, { trx })).resolves.toEqual({
          granted: false,
          balanceAfter: 100,
        });
        // The refused 分錄 left the transaction usable.
        await StoneLedgerService.grant({ userId: ALICE, amount: 5, kind: "daily_quest", trx });
      });

      await expect(StoneLedgerService.getBalance(ALICE)).resolves.toBe(105);
      expect((await rowsOf(ALICE)).map(r => Number(r.balance_after))).toEqual([100, 105]);
    });

    test("other 種類 with a ref may repeat", async () => {
      const ration = () =>
        StoneLedgerService.grant({ userId: ALICE, amount: 50, kind: "daily_ration", ref: "month" });
      await ration();
      await expect(ration()).resolves.toEqual({ granted: true, balanceAfter: 100 });
    });
  });

  test("deduct lowers the 餘額 and reports it before and after", async () => {
    await StoneLedgerService.grant({ userId: ALICE, amount: 500, kind: "daily_quest" });

    const result = await StoneLedgerService.deduct({
      userId: ALICE,
      amount: 120,
      kind: "race_bet",
    });

    expect(result).toEqual({ balanceBefore: 500, balanceAfter: 380 });
    await expect(StoneLedgerService.getBalance(ALICE)).resolves.toBe(380);
  });

  test("deduct may empty the 餘額 exactly", async () => {
    await StoneLedgerService.grant({ userId: ALICE, amount: 100, kind: "daily_quest" });
    await StoneLedgerService.deduct({ userId: ALICE, amount: 100, kind: "race_bet" });
    await expect(StoneLedgerService.getBalance(ALICE)).resolves.toBe(0);
  });

  test("deduct beyond the 餘額 throws and writes nothing", async () => {
    await StoneLedgerService.grant({ userId: ALICE, amount: 100, kind: "daily_quest" });

    await expect(
      StoneLedgerService.deduct({ userId: ALICE, amount: 101, kind: "race_bet" })
    ).rejects.toMatchObject({ code: "INSUFFICIENT_STONE", balance: 100, amount: 101 });

    await expect(StoneLedgerService.getBalance(ALICE)).resolves.toBe(100);
    expect(await rowsOf(ALICE)).toHaveLength(1);
  });

  test("a player who never held 女神石 cannot be deducted", async () => {
    await expect(
      StoneLedgerService.deduct({ userId: ALICE, amount: 1, kind: "race_bet" })
    ).rejects.toBeInstanceOf(StoneLedgerService.InsufficientStoneError);
    await expect(StoneLedgerService.getBalance(ALICE)).resolves.toBe(0);
  });

  test("concurrent deductions cannot overspend", async () => {
    await StoneLedgerService.grant({ userId: ALICE, amount: 100, kind: "daily_quest" });

    const results = await Promise.allSettled(
      Array.from({ length: 5 }, () =>
        StoneLedgerService.deduct({ userId: ALICE, amount: 60, kind: "race_bet" })
      )
    );

    expect(results.filter(r => r.status === "fulfilled")).toHaveLength(1);
    for (const failed of results.filter(r => r.status === "rejected")) {
      expect(failed.reason.code).toBe("INSUFFICIENT_STONE");
    }
    await expect(StoneLedgerService.getBalance(ALICE)).resolves.toBe(40);
  });

  test("a 分錄 written inside a caller's transaction rolls back with it", async () => {
    await StoneLedgerService.grant({ userId: ALICE, amount: 100, kind: "daily_quest" });

    await expect(
      mysql.transaction(async trx => {
        await StoneLedgerService.deduct({ userId: ALICE, amount: 40, kind: "race_bet", trx });
        await StoneLedgerService.grant({ userId: BOB, amount: 40, kind: "race_payout", trx });
        throw new Error("caller failed");
      })
    ).rejects.toThrow("caller failed");

    await expect(StoneLedgerService.getBalance(ALICE)).resolves.toBe(100);
    await expect(StoneLedgerService.getBalance(BOB)).resolves.toBe(0);
  });

  test("transfer moves 女神石 between two players", async () => {
    await StoneLedgerService.grant({ userId: ALICE, amount: 100, kind: "daily_quest" });

    const result = await StoneLedgerService.transfer({
      fromUserId: ALICE,
      toUserId: BOB,
      amount: 70,
    });

    expect(result).toEqual({ balanceBefore: 100, balanceAfter: 30 });
    await expect(StoneLedgerService.getBalance(ALICE)).resolves.toBe(30);
    await expect(StoneLedgerService.getBalance(BOB)).resolves.toBe(70);
  });

  test("transfer beyond the sender's 餘額 throws and moves nothing", async () => {
    await StoneLedgerService.grant({ userId: ALICE, amount: 10, kind: "daily_quest" });

    await expect(
      StoneLedgerService.transfer({ fromUserId: ALICE, toUserId: BOB, amount: 11 })
    ).rejects.toMatchObject({ code: "INSUFFICIENT_STONE", userId: ALICE });

    await expect(StoneLedgerService.getBalance(ALICE)).resolves.toBe(10);
    await expect(StoneLedgerService.getBalance(BOB)).resolves.toBe(0);
  });

  test("opposite transfers between the same pair both complete", async () => {
    await StoneLedgerService.grant({ userId: ALICE, amount: 100, kind: "daily_quest" });
    await StoneLedgerService.grant({ userId: BOB, amount: 100, kind: "daily_quest" });

    await Promise.all([
      StoneLedgerService.transfer({ fromUserId: ALICE, toUserId: BOB, amount: 30 }),
      StoneLedgerService.transfer({ fromUserId: BOB, toUserId: ALICE, amount: 10 }),
    ]);

    await expect(StoneLedgerService.getBalance(ALICE)).resolves.toBe(80);
    await expect(StoneLedgerService.getBalance(BOB)).resolves.toBe(120);
  });

  describe("paying several players in one transaction", () => {
    const CAROL = "U" + "e3".repeat(16);
    const pause = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
    const payAll = (rows: readonly { user_id: string }[]) =>
      mysql.transaction(async trx => {
        for (const row of StoneLedgerService.inLockOrder(rows)) {
          await StoneLedgerService.grant({
            userId: row.user_id,
            amount: 1,
            kind: "race_payout",
            trx,
          });
          await pause(30);
        }
      });

    afterEach(() => stones.clear([CAROL]));

    test("inLockOrder sorts a copy by player and keeps a player's rows in order", () => {
      const rows = [
        { user_id: "Ub", n: 1 },
        { user_id: "Ua", n: 2 },
        { user_id: "Ub", n: 3 },
      ];

      expect(StoneLedgerService.inLockOrder(rows).map(r => r.n)).toEqual([2, 1, 3]);
      expect(rows.map(r => r.n)).toEqual([1, 2, 3]);
      expect(StoneLedgerService.inLockOrder(["Uc", "Ua"], id => id)).toEqual(["Ua", "Uc"]);
    });

    test("transactions handed the same players in opposite order both complete", async () => {
      const players = [{ user_id: ALICE }, { user_id: BOB }, { user_id: CAROL }];

      await Promise.all([payAll(players), payAll([...players].reverse()), payAll(players)]);

      await expect(StoneLedgerService.getBalance(ALICE)).resolves.toBe(3);
      await expect(StoneLedgerService.getBalance(BOB)).resolves.toBe(3);
      await expect(StoneLedgerService.getBalance(CAROL)).resolves.toBe(3);
    });
  });

  test("lockBalance holds off another deduction until the transaction ends", async () => {
    await StoneLedgerService.grant({ userId: ALICE, amount: 100, kind: "daily_quest" });
    let other: Promise<DeductResult> | undefined;

    await mysql.transaction(async trx => {
      await expect(StoneLedgerService.lockBalance(ALICE, trx)).resolves.toBe(100);
      other = StoneLedgerService.deduct({ userId: ALICE, amount: 100, kind: "race_bet" });
      other.catch(() => undefined);
      await StoneLedgerService.deduct({ userId: ALICE, amount: 100, kind: "rank_up", trx });
    });

    await expect(other).rejects.toMatchObject({ code: "INSUFFICIENT_STONE", balance: 0 });
  });

  test.each([0, -5, 1.5, "10", NaN, null])("rejects the amount %p", async amount => {
    await expect(
      StoneLedgerService.grant({ userId: ALICE, amount: stub(amount), kind: "daily_quest" })
    ).rejects.toThrow(/positive integer/);
    await expect(
      StoneLedgerService.deduct({ userId: ALICE, amount: stub(amount), kind: "race_bet" })
    ).rejects.toThrow(/positive integer/);
  });

  test("rejects an unknown 種類 and a missing ref", async () => {
    await expect(
      StoneLedgerService.grant({ userId: ALICE, amount: 1, kind: stub("free_money") })
    ).rejects.toThrow(/unknown kind/);
    await expect(
      StoneLedgerService.grant({ userId: ALICE, amount: 1, kind: "signin_makeup" })
    ).rejects.toThrow(/requires a ref/);
    expect(await rowsOf(ALICE)).toHaveLength(0);
  });

  test("a ref is stored as text, and an over-long one is refused", async () => {
    await StoneLedgerService.grant({
      userId: ALICE,
      amount: 1,
      kind: "god_stone_shop_exchange",
      ref: 1234,
    });
    expect((await rowsOf(ALICE)).map(r => r.ref)).toEqual(["1234"]);

    await expect(
      StoneLedgerService.grant({ userId: ALICE, amount: 1, kind: "coupon", ref: "x".repeat(192) })
    ).rejects.toThrow(/ref is too long/);
  });

  test("transfer is an atm_transfer 分錄 on both sides", async () => {
    await StoneLedgerService.grant({ userId: ALICE, amount: 100, kind: "daily_quest" });
    await StoneLedgerService.transfer({ fromUserId: ALICE, toUserId: BOB, amount: 40 });
    expect((await rowsOf(BOB)).map(r => [r.kind, r.amount])).toEqual([["atm_transfer", 40]]);
    expect((await rowsOf(ALICE)).map(r => [r.kind, r.amount])).toEqual([
      ["daily_quest", 100],
      ["atm_transfer", -40],
    ]);
  });

  test("a failed transfer leaves the receiver without a 餘額 row", async () => {
    await expect(
      StoneLedgerService.transfer({ fromUserId: ALICE, toUserId: BOB, amount: 1 })
    ).rejects.toMatchObject({ code: "INSUFFICIENT_STONE" });
    await expect(StoneLedgerService.rankOf(BOB)).resolves.toBeNull();
  });

  test("income for a period is grouped by source, with betting netted", async () => {
    await StoneLedgerService.grant({ userId: ALICE, amount: 1000, kind: "daily_quest" });
    await StoneLedgerService.deduct({ userId: ALICE, amount: 300, kind: "race_bet" });
    await StoneLedgerService.grant({ userId: ALICE, amount: 500, kind: "race_payout" });
    await StoneLedgerService.deduct({ userId: ALICE, amount: 200, kind: "rank_up" });

    const range = { start: new Date(Date.now() - 60000), end: new Date(Date.now() + 60000) };
    await expect(StoneLedgerService.incomeBySource(ALICE, range)).resolves.toEqual({
      total: 1200,
      bySource: [
        { source: "quest", label: "每日任務", amount: 1000 },
        { source: "race", label: "賽馬", amount: 200 },
      ],
    });

    const earlier = { start: new Date(Date.now() - 120000), end: new Date(Date.now() - 60000) };
    await expect(StoneLedgerService.incomeBySource(ALICE, earlier)).resolves.toEqual({
      total: 0,
      bySource: [],
    });
  });

  test("a player with no 分錄 has no rank", async () => {
    await expect(StoneLedgerService.rankOf(ALICE)).resolves.toBeNull();
  });

  test("the richer player ranks ahead; equal 餘額 share a rank", async () => {
    await StoneLedgerService.grant({ userId: ALICE, amount: 900, kind: "daily_quest" });
    await StoneLedgerService.grant({ userId: BOB, amount: 400, kind: "daily_quest" });

    const alice = await placeOf(ALICE);
    const bob = await placeOf(BOB);
    expect(alice.value).toBe(900);
    expect(bob.value).toBe(400);
    expect(alice.rank).toBeLessThan(bob.rank);

    const top = await StoneLedgerService.topBalances({ limit: 100000 });
    const order = top.map(row => row.userId);
    expect(order.indexOf(ALICE)).toBeGreaterThanOrEqual(0);
    expect(order.indexOf(ALICE)).toBeLessThan(order.indexOf(BOB));

    await StoneLedgerService.grant({ userId: BOB, amount: 500, kind: "daily_quest" });
    expect((await placeOf(BOB)).rank).toBe((await placeOf(ALICE)).rank);
  });
});
