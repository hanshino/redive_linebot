import moment from "moment";
import {
  createWorldBossTestDatabase,
  SETUP_TIMEOUT_MS,
} from "../../../../__tests__/helpers/worldBossFixture";
import { stones as stonesOf } from "../../../../__tests__/helpers/stones";
import * as StoneStatementService from "../StoneStatementService";

const testDatabase = createWorldBossTestDatabase("stone_statement");
const { mysql } = testDatabase;
jest.mock("../../../util/mysql", () => ({
  get mysql() {
    return mysql;
  },
}));

const stones = stonesOf(mysql);
const ALICE = "U" + "a1".repeat(16);
const BOB = "U" + "b2".repeat(16);

type Line = [at: string, amount: number, kind: string, extra?: { ref?: string; note?: string }];

/** Writes the player's 分錄 in order, each with its 餘額. */
async function write(userId: string, lines: readonly Line[]): Promise<void> {
  let balance = 0;
  for (const [at, amount, kind, extra] of lines) {
    balance += amount;
    await mysql("stone_ledger_entry").insert({
      user_id: userId,
      amount,
      balance_after: balance,
      kind,
      created_at: at,
      ...extra,
    });
  }
  await mysql("stone_balance").insert({ user_id: userId, balance });
}

const linesOf = async (month: string, category?: StoneStatementService.Category) =>
  (
    await StoneStatementService.listEntries(ALICE, { month, ...(category && { category }) })
  ).entries.map(({ title, detail, amount, balanceAfter }) => [title, detail, amount, balanceAfter]);

beforeAll(() => testDatabase.setup(), SETUP_TIMEOUT_MS);
afterAll(() => testDatabase.teardown());
beforeEach(() => stones.clear());

describe("overview", () => {
  it("lists every month since the first 分錄, quiet ones too, with the 餘額 at its end", async () => {
    const month = (ago: number) => moment().utcOffset(8).subtract(ago, "months").format("YYYY-MM");
    await write(ALICE, [
      [`${month(2)}-01 00:00:00`, 500, "daily_quest"],
      [`${month(2)}-28 23:59:59`, -200, "race_bet"],
      [`${month(0)}-01 00:00:00`, 70, "race_payout"],
    ]);
    await write(BOB, [[`${month(1)}-05 12:00:00`, 9999, "daily_quest"]]);

    await expect(StoneStatementService.overview(ALICE)).resolves.toEqual({
      balance: 370,
      months: [
        { month: month(2), income: 500, spent: 200, balance: 300 },
        { month: month(1), income: 0, spent: 0, balance: 300 },
        { month: month(0), income: 70, spent: 0, balance: 370 },
      ],
    });
  });

  it("has no months for a player without 分錄", async () => {
    await expect(StoneStatementService.overview(ALICE)).resolves.toEqual({
      balance: 0,
      months: [],
    });
  });
});

describe("a month", () => {
  it("nets each category and leaves out the ones nothing happened in", async () => {
    await write(ALICE, [
      ["2026-03-01 00:00:00", 5000, "legacy"],
      ["2026-03-02 00:00:00", -300, "janken_bet_escrow"],
      ["2026-03-02 00:01:00", 540, "janken_bet_win"],
      ["2026-04-01 00:00:00", -40, "race_bet"],
    ]);

    await expect(StoneStatementService.categoriesOf(ALICE, "2026-03")).resolves.toEqual([
      { key: "janken", label: "猜拳", net: 240 },
      { key: "other", label: "其他", net: 5000 },
    ]);
  });

  it("lists its 分錄 newest first, names them, and skips the ones that moved nothing", async () => {
    const [pool] = await mysql("gacha_pool").insert({
      Name: "佩可",
      HeadImage_Url: "x",
      Star: "3",
      Rate: "1%",
    });
    const [listing] = await mysql("public_market").insert({
      order_type: "sell",
      seller_id: ALICE,
      item_id: pool,
      price: 100,
      fee: 5,
      status: "sold",
    });
    await write(ALICE, [
      ["2026-02-28 23:59:59", 5000, "daily_quest"],
      ["2026-03-01 00:00:00", 10, "legacy"],
      ["2026-03-01 00:00:01", 20, "legacy", { note: "成就獎勵 [backfill-2026]" }],
      ["2026-03-01 00:00:02", 0, "legacy"],
      ["2026-03-02 00:00:00", -100, "god_stone_shop_exchange", { ref: String(pool) }],
      ["2026-03-03 00:00:00", 95, "public_market_sell", { ref: String(listing) }],
      ["2026-03-04 00:00:00", -50, "signin_makeup", { ref: "2026-03-01" }],
      ["2026-03-05 00:00:00", -5, "atm_transfer"],
      ["2026-03-31 23:59:59", 6, "atm_transfer"],
      ["2026-04-01 00:00:00", 1, "daily_quest"],
    ]);

    await expect(linesOf("2026-03")).resolves.toEqual([
      ["收到轉帳", null, 6, 4976],
      ["轉帳給別人", null, -5, 4970],
      ["補簽", "3/1", -50, 4975],
      ["市場賣出", "佩可", 95, 5025],
      ["商店換角色", "佩可", -100, 4930],
      ["成就獎勵", null, 20, 5030],
      ["早期紀錄", null, 10, 5010],
    ]);
    await expect(linesOf("2026-03", "transfer")).resolves.toHaveLength(2);
    await expect(linesOf("2026-03", "other")).resolves.toHaveLength(2);
  });

  it("pages without repeating or dropping a 分錄", async () => {
    await write(
      ALICE,
      Array.from({ length: 101 }, (_, i): Line => ["2026-03-01 00:00:00", i + 1, "daily_quest"])
    );

    const seen: number[] = [];
    const sizes: number[] = [];
    let before: string | undefined;
    do {
      const page = await StoneStatementService.listEntries(ALICE, {
        month: "2026-03",
        ...(before !== undefined && { before }),
      });
      sizes.push(page.entries.length);
      seen.push(...page.entries.map(entry => entry.amount));
      before = page.next ?? undefined;
    } while (before !== undefined);

    expect(sizes).toEqual([50, 50, 1]);
    expect(seen).toEqual(Array.from({ length: 101 }, (_, i) => 101 - i));
  });
});
