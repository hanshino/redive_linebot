// The move from `inventory` rows to the 帳本's own tables, and the reconciliation that guards
// it — against a real database built from the migrations.
import type { Selectable } from "kysely";
import { stones as stonesOf } from "../../../../__tests__/helpers/stones";
import {
  createWorldBossTestDatabase,
  SETUP_TIMEOUT_MS,
} from "../../../../__tests__/helpers/worldBossFixture";
import { reconcile } from "../../../../bin/ReconcileStoneLedger";
import * as migration from "../../../../migrations/20261224210758_create_stone_ledger_tables";
import type { StoneLedgerEntry } from "../../../model/schema.generated";
import * as StoneLedger from "../StoneLedger";

const testDatabase = createWorldBossTestDatabase("stone_migrate");
const { mysql } = testDatabase;
// A getter: the imports above load this mock before `mysql` exists.
jest.mock("../../../util/mysql", () => ({
  get mysql() {
    return mysql;
  },
}));

const stones = stonesOf(mysql);

/** The player's 分錄, oldest first. */
const entriesOf = async (userId: string): Promise<Selectable<StoneLedgerEntry>[]> =>
  await stones.entries(userId);

const ALICE = "U" + "a1".repeat(16);
const BOB = "U" + "b2".repeat(16);
const CAROL = "U" + "c3".repeat(16);

const legacy = (
  userId: string,
  itemAmount: number,
  note: string | null,
  createDTM = "2026-01-02 03:04:05"
) => ({
  userId,
  itemId: 999,
  itemAmount,
  note,
  createDTM,
});

/** Puts the database back to "before the migration" with the given old rows, then migrates. */
async function migrate(rows: readonly ReturnType<typeof legacy>[]) {
  await migration.down(mysql);
  await mysql("inventory").del();
  if (rows.length > 0) await mysql("inventory").insert(rows);
  await migration.up(mysql);
}

beforeAll(() => testDatabase.setup(), SETUP_TIMEOUT_MS);
afterAll(() => testDatabase.teardown());

describe("stone ledger migration", () => {
  test("copies every old row in order, with the 餘額 after each", async () => {
    await migrate([
      legacy(ALICE, 500, "daily_quest", "2026-03-01 10:00:00"),
      legacy(BOB, 40, null, "2026-03-01 10:00:01"),
      legacy(ALICE, -120, "race_bet", "2026-03-02 11:00:00"),
      legacy(ALICE, 0, "atm", "2026-03-03 12:00:00"),
      legacy(ALICE, 30, "race_payout", "2026-03-04 13:00:00"),
    ]);

    const alice = await entriesOf(ALICE);
    expect(alice.map(e => [e.amount, Number(e.balance_after), e.kind])).toEqual([
      [500, 500, "daily_quest"],
      [-120, 380, "race_bet"],
      [0, 380, "atm_transfer"],
      [30, 410, "race_payout"],
    ]);
    expect(alice.map(e => e.note)).toEqual(["daily_quest", "race_bet", "atm", "race_payout"]);
    expect(await stones.balance(ALICE)).toBe(410);
    expect(await stones.balance(BOB)).toBe(40);
  });

  test("keeps the original timestamp", async () => {
    await migrate([legacy(ALICE, 1, "daily_quest", "2024-02-29 23:59:58")]);

    const [row] = await mysql.raw(
      "SELECT DATE_FORMAT(created_at, '%Y-%m-%d %H:%i:%s') AS at FROM stone_ledger_entry"
    );
    expect(row[0].at).toBe("2024-02-29 23:59:58");
  });

  test("follows insertion order, not the timestamp, for the running 餘額", async () => {
    await migrate([
      legacy(ALICE, 100, "daily_quest", "2026-03-05 00:00:00"),
      legacy(ALICE, -100, "race_bet", "2026-03-01 00:00:00"),
    ]);

    expect((await entriesOf(ALICE)).map(e => Number(e.balance_after))).toEqual([100, 0]);
  });

  test.each([
    ["消耗抽扣除女神石", "gacha_pickup_cost", null],
    ["message.gacha.repeat_reward_note", "gacha_repeat_reward", null],
    ["重複角色女神石", "gacha_repeat_reward", null],
    ["rank up", "rank_up", null],
    ["atm", "atm_transfer", null],
    ["成就獎勵", "achievement_reward", null],
    ["janken_bet_escrow_rollback", "janken_bet_escrow_rollback", null],
    ["daily_quest_weekly", "daily_quest_weekly", null],
    ["god_stone_shop:exchange:1234", "god_stone_shop_exchange", "1234"],
    ["public_market:buy_order:reserve:7", "public_market_buy_order_reserve", "7"],
    ["public_market:buy_order:refund:cancel:7", "public_market_buy_order_refund_cancel", "7"],
    [
      "public_market:buy_order:refund:buyer_owned:7",
      "public_market_buy_order_refund_buyer_owned",
      "7",
    ],
    ["public_market:buy_order:payout:7", "public_market_buy_order_payout", "7"],
    ["public_market:buy:7", "public_market_buy", "7"],
    ["public_market:sell:7", "public_market_sell", "7"],
    ["private_market:sell:7", "private_market_sell", "7"],
    ["coupon:HELLO", "coupon", "HELLO"],
    ["worldboss_season_3", "worldboss_season_reward", "3"],
    ["weather_protection:silent_fog", "weather_protection", "silent_fog"],
    ["signin_makeup:2026-12-01", "signin_makeup", "2026-12-01"],
    ["month daily ration", "daily_ration", "month"],
    ["month_plus daily ration", "daily_ration", "month_plus"],
  ])("reads the note %p back as 種類 %s", async (note, kind, ref) => {
    await migrate([legacy(ALICE, 1, note)]);

    const [entry] = await entriesOf(ALICE);
    expect([entry?.kind, entry?.ref, entry?.note]).toEqual([kind, ref, note]);
  });

  test.each([
    [null],
    ["成就獎勵 [achievement-backfill-2026-08-02]"],
    ["donate salary"],
    ["Daily_Quest"],
    ["worldboss_season_"],
    ["public_market:buy:"],
    [" daily ration"],
    ["worldbossXseason_3"],
  ])("files the note %p under legacy and keeps it", async note => {
    await migrate([legacy(ALICE, 1, note)]);

    const [entry] = await entriesOf(ALICE);
    expect([entry?.kind, entry?.ref, entry?.note]).toEqual(["legacy", null, note]);
  });

  test("a once-only grant in the history blocks a repeat after the switch", async () => {
    await migrate([
      legacy(ALICE, 100, "worldboss_season_3"),
      legacy(ALICE, 90, "public_market:sell:7"),
      legacy(ALICE, -50, "public_market:buy:8"),
    ]);

    await expect(
      StoneLedger.grant({ userId: ALICE, amount: 100, kind: "worldboss_season_reward", ref: 3 })
    ).resolves.toEqual({ granted: false, balanceAfter: 140 });
    await expect(
      StoneLedger.grant({ userId: ALICE, amount: 90, kind: "public_market_sell", ref: 7 })
    ).resolves.toMatchObject({ granted: false });
    await expect(
      StoneLedger.grant({ userId: ALICE, amount: 100, kind: "worldboss_season_reward", ref: 4 })
    ).resolves.toEqual({ granted: true, balanceAfter: 240 });
    await expect(
      StoneLedger.grant({ userId: BOB, amount: 100, kind: "worldboss_season_reward", ref: 3 })
    ).resolves.toMatchObject({ granted: true });
  });

  test("a repeat already in the history is copied as it is", async () => {
    await migrate([
      legacy(ALICE, 100, "worldboss_season_3"),
      legacy(ALICE, 100, "worldboss_season_3"),
    ]);

    expect((await entriesOf(ALICE)).map(e => e.grant_key)).toEqual(["3", null]);
    expect(await stones.balance(ALICE)).toBe(200);
  });

  test("leaves the old rows and the 物品 alone", async () => {
    const rows = [legacy(ALICE, 500, "daily_quest"), legacy(BOB, -7, null)];
    await migrate(rows);
    await mysql("inventory").insert({ userId: CAROL, itemId: 1001, itemAmount: 1 });
    await migration.down(mysql);
    await migration.up(mysql);

    expect(await mysql("inventory").where({ itemId: 999 }).count({ n: "*" }).first()).toEqual({
      n: 2,
    });
    expect(await stones.balance(CAROL)).toBe(0);
    await expect(StoneLedger.rankOf(CAROL)).resolves.toBeNull();
    expect(await stones.balance(BOB)).toBe(-7);
  });

  test("the 帳本 carries on from the migrated 餘額", async () => {
    await migrate([legacy(ALICE, 500, "daily_quest"), legacy(ALICE, -100, "rank up")]);

    await expect(
      StoneLedger.deduct({ userId: ALICE, amount: 150, kind: "race_bet" })
    ).resolves.toEqual({ balanceBefore: 400, balanceAfter: 250 });
    await expect(
      StoneLedger.deduct({ userId: ALICE, amount: 251, kind: "race_bet" })
    ).rejects.toMatchObject({ code: "INSUFFICIENT_STONE" });
    await expect(reconcile(mysql)).resolves.toMatchObject({ ok: true });
  });

  test("an empty history migrates to an empty 帳本", async () => {
    await migrate([]);

    await expect(reconcile(mysql, { legacy: true })).resolves.toMatchObject({
      ok: true,
      players: 0,
      entries: 0,
      total: "0",
    });
  });
});

describe("stone ledger reconciliation", () => {
  const history = [
    legacy(ALICE, 500, "daily_quest"),
    legacy(ALICE, -120, "race_bet"),
    legacy(BOB, 40, null),
    legacy(CAROL, -7, "atm"),
  ];

  beforeEach(() => migrate(history));

  test("a fresh migration reconciles with the old rows, player by player", async () => {
    await expect(reconcile(mysql, { legacy: true })).resolves.toEqual({
      ok: true,
      players: 3,
      entries: 4,
      total: "413",
      balanceMismatches: { count: 0, sample: [] },
      runningMismatches: { count: 0, sample: [] },
      legacy: { players: 3, entries: 4, total: "413", playerMismatches: 0, count: 0, sample: [] },
    });
  });

  test("without --legacy the old rows are not consulted", async () => {
    await mysql("inventory").where({ userId: BOB }).del();

    await expect(reconcile(mysql)).resolves.toMatchObject({ ok: true, legacy: null });
    await expect(reconcile(mysql, { legacy: true })).resolves.toMatchObject({ ok: false });
  });

  test("catches a 餘額 row that drifted from its 分錄", async () => {
    await mysql("stone_balance").where({ user_id: ALICE }).update({ balance: 381 });

    const report = await reconcile(mysql);
    expect(report.ok).toBe(false);
    expect(report.balanceMismatches.count).toBe(1);
    expect(report.balanceMismatches.sample[0]).toMatchObject({ userId: ALICE });
    expect(Number(report.balanceMismatches.sample[0]?.balance)).toBe(381);
    expect(Number(report.balanceMismatches.sample[0]?.entryTotal)).toBe(380);
  });

  test("catches a missing 餘額 row and a 餘額 row without 分錄", async () => {
    await mysql("stone_balance").where({ user_id: BOB }).del();
    await mysql("stone_balance").insert({ user_id: "Ughost", balance: 5 });

    const report = await reconcile(mysql);
    expect(report.balanceMismatches.count).toBe(2);
    expect(report.balanceMismatches.sample.map(row => row.userId).sort()).toEqual(
      [BOB, "Ughost"].sort()
    );
  });

  test("catches a 分錄 whose 餘額-after is wrong", async () => {
    await mysql("stone_ledger_entry")
      .where({ user_id: ALICE, kind: "race_bet" })
      .update({ balance_after: 999 });

    const report = await reconcile(mysql);
    expect(report.ok).toBe(false);
    expect(report.runningMismatches.count).toBe(1);
    expect(report.runningMismatches.sample[0]).toMatchObject({ userId: ALICE });
    expect(Number(report.runningMismatches.sample[0]?.expected)).toBe(380);
  });

  test("catches an old row the 帳本 never received", async () => {
    await mysql("inventory").insert(legacy(BOB, 1000, "late write"));

    const report = await reconcile(mysql, { legacy: true });
    expect(report.ok).toBe(false);
    expect(report.balanceMismatches.count).toBe(0);
    expect(report.legacy?.playerMismatches).toBe(1);
    expect(report.legacy?.sample[0]).toMatchObject({ userId: BOB });
    expect(Number(report.legacy?.sample[0]?.legacyBalance)).toBe(1040);
    expect(Number(report.legacy?.sample[0]?.balance)).toBe(40);
  });

  test("catches a player the 帳本 has that the old rows do not", async () => {
    await mysql("inventory").where({ userId: CAROL }).del();

    const report = await reconcile(mysql, { legacy: true });
    expect(report.ok).toBe(false);
    expect(report.legacy?.sample.map(row => row.userId)).toEqual([CAROL]);
  });

  test("lists at most `sample` offenders but counts them all", async () => {
    await mysql("stone_balance").update({ balance: 1 });

    const report = await reconcile(mysql, { sample: 2 });
    expect(report.balanceMismatches.count).toBe(3);
    expect(report.balanceMismatches.sample).toHaveLength(2);
  });
});

describe("stone ledger migration run again", () => {
  test("clears the empty tables a killed run left behind", async () => {
    await migrate([]);
    await mysql("inventory").insert(legacy(ALICE, 5, "daily_quest"));

    await migration.up(mysql);

    expect(await stones.balance(ALICE)).toBe(5);
  });

  test("redoes a copy that was killed before the 餘額 rows were built", async () => {
    await migrate([legacy(ALICE, 5, "daily_quest"), legacy(BOB, 9, null)]);
    await mysql("stone_balance").del();

    await migration.up(mysql);

    expect(await entriesOf(ALICE)).toHaveLength(1);
    expect(await stones.balance(ALICE)).toBe(5);
    expect(await stones.balance(BOB)).toBe(9);
    await expect(reconcile(mysql, { legacy: true })).resolves.toMatchObject({ ok: true });
  });

  test("redoes a complete copy that was never recorded", async () => {
    await migrate([legacy(ALICE, 5, "daily_quest")]);

    await migration.up(mysql);

    await expect(reconcile(mysql, { legacy: true })).resolves.toMatchObject({
      ok: true,
      entries: 1,
    });
  });

  test("refuses to touch a 帳本 that has taken a 分錄 of its own", async () => {
    await migrate([legacy(ALICE, 5, "daily_quest")]);
    await StoneLedger.grant({ userId: ALICE, amount: 1, kind: "daily_quest" });

    await expect(migration.up(mysql)).rejects.toThrow(/in use/);
    expect(await stones.balance(ALICE)).toBe(6);
    expect(await entriesOf(ALICE)).toHaveLength(2);
  });
});

describe("stone ledger migration that does not reconcile", () => {
  test("refuses to finish and leaves no half-built 帳本", async () => {
    await migration.down(mysql);
    await mysql("inventory").del();
    // An amount the 分錄 column cannot hold makes the copy fail half way.
    await mysql.raw("ALTER TABLE inventory MODIFY itemAmount BIGINT NOT NULL DEFAULT 1");
    try {
      await mysql("inventory").insert(legacy(ALICE, 3000000000, "daily_quest"));

      await expect(migration.up(mysql)).rejects.toThrow();
      await expect(mysql.schema.hasTable("stone_ledger_entry")).resolves.toBe(false);
      await expect(mysql.schema.hasTable("stone_balance")).resolves.toBe(false);
    } finally {
      await mysql("inventory").del();
      await mysql.raw("ALTER TABLE inventory MODIFY itemAmount INT NOT NULL DEFAULT 1");
      await migration.up(mysql);
    }
  });
});
