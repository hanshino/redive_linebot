require("dotenv").config({ path: require("path").resolve(__dirname, "../../../../.env") });
jest.unmock("../../util/mysql");
const mysql = jest.requireActual("../../util/mysql");

const StoneLedger = require("../StoneLedger");

// Players owned by this suite only; every other DB-backed suite uses a different id.
const ALICE = "U" + "e1".repeat(16);
const BOB = "U" + "e2".repeat(16);

const rowsOf = userId =>
  mysql("inventory").where({ userId, itemId: 999 }).orderBy("ID").select("itemAmount", "note");

async function reset() {
  await mysql("inventory").whereIn("userId", [ALICE, BOB]).del();
}

describe("StoneLedger (real DB)", () => {
  beforeEach(reset);
  afterAll(async () => {
    await reset();
    await mysql.destroy();
  });

  test("a player with no 分錄 has a 餘額 of 0", async () => {
    await expect(StoneLedger.getBalance(ALICE)).resolves.toBe(0);
  });

  test("grant raises the 餘額 and records the 種類", async () => {
    await StoneLedger.grant({ userId: ALICE, amount: 300, kind: "daily_quest" });
    await StoneLedger.grant({
      userId: ALICE,
      amount: 50,
      kind: "signin_makeup",
      ref: "2026-12-01",
    });

    await expect(StoneLedger.getBalance(ALICE)).resolves.toBe(350);
    expect((await rowsOf(ALICE)).map(r => r.note)).toEqual([
      "daily_quest",
      "signin_makeup:2026-12-01",
    ]);
  });

  test("deduct lowers the 餘額 and reports it before and after", async () => {
    await StoneLedger.grant({ userId: ALICE, amount: 500, kind: "daily_quest" });

    const result = await StoneLedger.deduct({ userId: ALICE, amount: 120, kind: "race_bet" });

    expect(result).toEqual({ balanceBefore: 500, balanceAfter: 380 });
    await expect(StoneLedger.getBalance(ALICE)).resolves.toBe(380);
  });

  test("deduct may empty the 餘額 exactly", async () => {
    await StoneLedger.grant({ userId: ALICE, amount: 100, kind: "daily_quest" });
    await StoneLedger.deduct({ userId: ALICE, amount: 100, kind: "race_bet" });
    await expect(StoneLedger.getBalance(ALICE)).resolves.toBe(0);
  });

  test("deduct beyond the 餘額 throws and writes nothing", async () => {
    await StoneLedger.grant({ userId: ALICE, amount: 100, kind: "daily_quest" });

    await expect(
      StoneLedger.deduct({ userId: ALICE, amount: 101, kind: "race_bet" })
    ).rejects.toMatchObject({ code: "INSUFFICIENT_STONE", balance: 100, amount: 101 });

    await expect(StoneLedger.getBalance(ALICE)).resolves.toBe(100);
    expect(await rowsOf(ALICE)).toHaveLength(1);
  });

  test("a player who never held 女神石 cannot be deducted", async () => {
    await expect(
      StoneLedger.deduct({ userId: ALICE, amount: 1, kind: "race_bet" })
    ).rejects.toBeInstanceOf(StoneLedger.InsufficientStoneError);
    await expect(StoneLedger.getBalance(ALICE)).resolves.toBe(0);
  });

  test("concurrent deductions cannot overspend", async () => {
    await StoneLedger.grant({ userId: ALICE, amount: 100, kind: "daily_quest" });

    const results = await Promise.allSettled(
      Array.from({ length: 5 }, () =>
        StoneLedger.deduct({ userId: ALICE, amount: 60, kind: "race_bet" })
      )
    );

    expect(results.filter(r => r.status === "fulfilled")).toHaveLength(1);
    for (const failed of results.filter(r => r.status === "rejected")) {
      expect(failed.reason.code).toBe("INSUFFICIENT_STONE");
    }
    await expect(StoneLedger.getBalance(ALICE)).resolves.toBe(40);
  });

  test("a 分錄 written inside a caller's transaction rolls back with it", async () => {
    await StoneLedger.grant({ userId: ALICE, amount: 100, kind: "daily_quest" });

    await expect(
      mysql.transaction(async trx => {
        await StoneLedger.deduct({ userId: ALICE, amount: 40, kind: "race_bet", trx });
        await StoneLedger.grant({ userId: BOB, amount: 40, kind: "race_payout", trx });
        throw new Error("caller failed");
      })
    ).rejects.toThrow("caller failed");

    await expect(StoneLedger.getBalance(ALICE)).resolves.toBe(100);
    await expect(StoneLedger.getBalance(BOB)).resolves.toBe(0);
  });

  test("transfer moves 女神石 between two players", async () => {
    await StoneLedger.grant({ userId: ALICE, amount: 100, kind: "daily_quest" });

    const result = await StoneLedger.transfer({ fromUserId: ALICE, toUserId: BOB, amount: 70 });

    expect(result).toEqual({ balanceBefore: 100, balanceAfter: 30 });
    await expect(StoneLedger.getBalance(ALICE)).resolves.toBe(30);
    await expect(StoneLedger.getBalance(BOB)).resolves.toBe(70);
  });

  test("transfer beyond the sender's 餘額 throws and moves nothing", async () => {
    await StoneLedger.grant({ userId: ALICE, amount: 10, kind: "daily_quest" });

    await expect(
      StoneLedger.transfer({ fromUserId: ALICE, toUserId: BOB, amount: 11 })
    ).rejects.toMatchObject({ code: "INSUFFICIENT_STONE", userId: ALICE });

    await expect(StoneLedger.getBalance(ALICE)).resolves.toBe(10);
    await expect(StoneLedger.getBalance(BOB)).resolves.toBe(0);
  });

  test("opposite transfers between the same pair both complete", async () => {
    await StoneLedger.grant({ userId: ALICE, amount: 100, kind: "daily_quest" });
    await StoneLedger.grant({ userId: BOB, amount: 100, kind: "daily_quest" });

    await Promise.all([
      StoneLedger.transfer({ fromUserId: ALICE, toUserId: BOB, amount: 30 }),
      StoneLedger.transfer({ fromUserId: BOB, toUserId: ALICE, amount: 10 }),
    ]);

    await expect(StoneLedger.getBalance(ALICE)).resolves.toBe(80);
    await expect(StoneLedger.getBalance(BOB)).resolves.toBe(120);
  });

  test("lockBalance holds off another deduction until the transaction ends", async () => {
    await StoneLedger.grant({ userId: ALICE, amount: 100, kind: "daily_quest" });
    let other;

    await mysql.transaction(async trx => {
      await expect(StoneLedger.lockBalance(ALICE, trx)).resolves.toBe(100);
      other = StoneLedger.deduct({ userId: ALICE, amount: 100, kind: "race_bet" });
      other.catch(() => {});
      await StoneLedger.deduct({ userId: ALICE, amount: 100, kind: "rank_up", trx });
    });

    await expect(other).rejects.toMatchObject({ code: "INSUFFICIENT_STONE", balance: 0 });
  });

  test.each([0, -5, 1.5, "10", NaN, null])("rejects the amount %p", async amount => {
    await expect(StoneLedger.grant({ userId: ALICE, amount, kind: "daily_quest" })).rejects.toThrow(
      /positive integer/
    );
    await expect(StoneLedger.deduct({ userId: ALICE, amount, kind: "race_bet" })).rejects.toThrow(
      /positive integer/
    );
  });

  test("rejects an unknown 種類 and a missing ref", async () => {
    await expect(
      StoneLedger.grant({ userId: ALICE, amount: 1, kind: "free_money" })
    ).rejects.toThrow(/unknown kind/);
    await expect(
      StoneLedger.grant({ userId: ALICE, amount: 1, kind: "signin_makeup" })
    ).rejects.toThrow(/requires a ref/);
    expect(await rowsOf(ALICE)).toHaveLength(0);
  });

  // Stored notes are how existing 分錄 and the income breakdown recognise a 種類; a changed
  // string would silently reclassify history.
  test.each([
    ["rank_up", undefined, "rank up"],
    ["god_stone_shop_exchange", 1234, "god_stone_shop:exchange:1234"],
    ["race_payout", undefined, "race_payout"],
    ["janken_bet_win", undefined, "janken_bet_win"],
    ["public_market_buy_order_reserve", 7, "public_market:buy_order:reserve:7"],
    ["public_market_buy_order_refund_cancel", 7, "public_market:buy_order:refund:cancel:7"],
    [
      "public_market_buy_order_refund_buyer_owned",
      7,
      "public_market:buy_order:refund:buyer_owned:7",
    ],
    ["public_market_buy_order_payout", 7, "public_market:buy_order:payout:7"],
    ["public_market_buy", 7, "public_market:buy:7"],
    ["public_market_sell", 7, "public_market:sell:7"],
    ["private_market_sell", 7, "private_market:sell:7"],
    ["achievement_reward", undefined, "成就獎勵"],
    ["coupon", "HELLO", "coupon:HELLO"],
    ["worldboss_season_reward", 3, "worldboss_season_3"],
    ["daily_ration", "month", "month daily ration"],
    ["weather_protection", "fog", "weather_protection:fog"],
  ])("種類 %s is stored as its legacy note", async (kind, ref, note) => {
    await StoneLedger.grant({ userId: ALICE, amount: 1, kind, ref });
    expect((await rowsOf(ALICE)).map(r => r.note)).toEqual([note]);
  });

  test("transfer is stored as an atm 分錄 on both sides", async () => {
    await StoneLedger.grant({ userId: ALICE, amount: 100, kind: "daily_quest" });
    await StoneLedger.transfer({ fromUserId: ALICE, toUserId: BOB, amount: 40 });
    expect((await rowsOf(BOB)).map(r => r.note)).toEqual(["atm"]);
  });

  test("income for a period is grouped by source, with betting netted", async () => {
    await StoneLedger.grant({ userId: ALICE, amount: 1000, kind: "daily_quest" });
    await StoneLedger.deduct({ userId: ALICE, amount: 300, kind: "race_bet" });
    await StoneLedger.grant({ userId: ALICE, amount: 500, kind: "race_payout" });
    await StoneLedger.deduct({ userId: ALICE, amount: 200, kind: "rank_up" });

    const range = { start: new Date(Date.now() - 60000), end: new Date(Date.now() + 60000) };
    await expect(StoneLedger.incomeBySource(ALICE, range)).resolves.toEqual({
      total: 1200,
      bySource: [
        { source: "quest", label: "每日任務", amount: 1000 },
        { source: "race", label: "賽馬", amount: 200 },
      ],
    });

    const earlier = { start: new Date(Date.now() - 120000), end: new Date(Date.now() - 60000) };
    await expect(StoneLedger.incomeBySource(ALICE, earlier)).resolves.toEqual({
      total: 0,
      bySource: [],
    });
  });

  test("a player with no 分錄 has no rank", async () => {
    await expect(StoneLedger.rankOf(ALICE)).resolves.toBeNull();
  });

  test("the richer player ranks ahead; equal 餘額 share a rank", async () => {
    await StoneLedger.grant({ userId: ALICE, amount: 900, kind: "daily_quest" });
    await StoneLedger.grant({ userId: BOB, amount: 400, kind: "daily_quest" });

    const alice = await StoneLedger.rankOf(ALICE);
    const bob = await StoneLedger.rankOf(BOB);
    expect(alice.value).toBe(900);
    expect(bob.value).toBe(400);
    expect(alice.rank).toBeLessThan(bob.rank);

    const top = await StoneLedger.topBalances({ limit: 100000 });
    const order = top.map(row => row.userId);
    expect(order.indexOf(ALICE)).toBeGreaterThanOrEqual(0);
    expect(order.indexOf(ALICE)).toBeLessThan(order.indexOf(BOB));

    await StoneLedger.grant({ userId: BOB, amount: 500, kind: "daily_quest" });
    expect((await StoneLedger.rankOf(BOB)).rank).toBe((await StoneLedger.rankOf(ALICE)).rank);
  });
});
