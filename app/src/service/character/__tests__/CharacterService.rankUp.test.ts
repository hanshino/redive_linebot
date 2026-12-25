// 升星動作在真實 MySQL 交易下的行為。DB 只使用隨機 Princess_wbtest_rank_up_*。
import { stones as stonesOf } from "../../../../__tests__/helpers/stones";
import type * as WorldBossFixture from "../../../../__tests__/helpers/worldBossFixture";
import type * as CharacterServiceModule from "../CharacterService";
import type * as StoneLedgerModule from "../../stone/StoneLedger";

process.env["DOTENV_CONFIG_QUIET"] = "true";
process.env["SUPPRESS_NO_CONFIG_WARNING"] = "true";

const { SETUP_TIMEOUT_MS, createWorldBossTestDatabase } = jest.requireActual<
  typeof WorldBossFixture
>("../../../../__tests__/helpers/worldBossFixture");

const testDatabase = createWorldBossTestDatabase("rank_up");
if (!testDatabase.databaseName.startsWith("Princess_wbtest_rank_up_")) {
  throw new Error(`refuse: unsafe test database name (${testDatabase.databaseName})`);
}
const mysql = testDatabase.mysql;
jest.mock("../../../util/mysql", () => ({ mysql }));

const CharacterService = jest.requireActual<typeof CharacterServiceModule>("../CharacterService");
const StoneLedger = jest.requireActual<typeof StoneLedgerModule>("../../stone/StoneLedger");
const stones = stonesOf(mysql);

jest.setTimeout(90000);

const ALICE = "U" + "b1".repeat(16);
// config/default.json: 單次升星 = 該星數 cost × 10；1★→2★ 為 30 × 10。
const COST_1_TO_2 = 300;
// 升滿星 = 逐階單次升星費用相加；3★ 起算為 (100 + 120) × 10。
const COST_FULL_FROM_3 = 2200;
const COST_4_TO_5 = 1200;

let pecoId: number;
let kokkoroId: number;

/** Inserts one row and returns its id. */
async function insertId(table: string, row: object): Promise<number> {
  const [id] = await mysql(table).insert(row);
  return Number(id);
}

const starOf = async (itemId: number): Promise<unknown> => {
  const row = await mysql("inventory").where({ userId: ALICE, itemId }).first("attributes");
  const attributes: { key: string; value: unknown }[] =
    typeof row.attributes === "string" ? JSON.parse(row.attributes) : row.attributes;
  return attributes.find(attr => attr.key === "star")?.value;
};

async function own(itemId: number, star: number): Promise<void> {
  await mysql("inventory").insert({
    userId: ALICE,
    itemId,
    itemAmount: 1,
    attributes: JSON.stringify([{ key: "star", value: star }]),
  });
}

describe("CharacterService rank-up (isolated DB)", () => {
  beforeAll(async () => {
    await testDatabase.setup();
    await mysql("gacha_pool").del();
    pecoId = await insertId("gacha_pool", {
      Name: "佩可莉姆",
      HeadImage_Url: "p.png",
      Star: "3",
      Rate: "1%",
      Is_Princess: "1",
    });
    kokkoroId = await insertId("gacha_pool", {
      Name: "可可蘿",
      HeadImage_Url: "k.png",
      Star: "1",
      Rate: "1%",
      Is_Princess: "1",
    });
  }, SETUP_TIMEOUT_MS);

  afterAll(() => testDatabase.teardown());

  beforeEach(async () => {
    await mysql("inventory").del();
    await stones.clear();
    await own(kokkoroId, 1);
  });

  test("quote reports the cost and target star without changing anything", async () => {
    await StoneLedger.grant({ userId: ALICE, amount: 1000, kind: "daily_quest" });

    const result = await CharacterService.quoteRankUp({ userId: ALICE, name: "可可蘿" });

    expect(result).toMatchObject({ status: "quote", fromStar: 1, toStar: 2, cost: COST_1_TO_2 });
    await expect(starOf(kokkoroId)).resolves.toBe(1);
    await expect(StoneLedger.getBalance(ALICE)).resolves.toBe(1000);
  });

  test("quote says so when the player cannot afford it", async () => {
    const result = await CharacterService.quoteRankUp({ userId: ALICE, name: "可可蘿" });
    expect(result.status).toBe("not_enough_stone");
  });

  test("rank-up raises the star and pays for it", async () => {
    await StoneLedger.grant({ userId: ALICE, amount: 1000, kind: "daily_quest" });

    const result = await CharacterService.rankUp({ userId: ALICE, name: "可可蘿" });

    expect(result).toMatchObject({ status: "done", fromStar: 1, toStar: 2, cost: COST_1_TO_2 });
    await expect(starOf(kokkoroId)).resolves.toBe(2);
    await expect(StoneLedger.getBalance(ALICE)).resolves.toBe(1000 - COST_1_TO_2);
  });

  test("rank-up the player cannot afford changes nothing", async () => {
    await StoneLedger.grant({ userId: ALICE, amount: COST_1_TO_2 - 1, kind: "daily_quest" });

    const result = await CharacterService.rankUp({ userId: ALICE, name: "可可蘿" });

    expect(result.status).toBe("not_enough_stone");
    await expect(starOf(kokkoroId)).resolves.toBe(1);
    await expect(StoneLedger.getBalance(ALICE)).resolves.toBe(COST_1_TO_2 - 1);
  });

  test("full rank-up goes straight to five stars", async () => {
    await own(pecoId, 3);
    await StoneLedger.grant({ userId: ALICE, amount: 20000, kind: "daily_quest" });

    const result = await CharacterService.rankUp({ userId: ALICE, name: "佩可莉姆", full: true });

    expect(result).toMatchObject({
      status: "done",
      fromStar: 3,
      toStar: 5,
      cost: COST_FULL_FROM_3,
    });
    await expect(starOf(pecoId)).resolves.toBe(5);
    await expect(StoneLedger.getBalance(ALICE)).resolves.toBe(20000 - COST_FULL_FROM_3);
  });

  test("full rank-up from four stars costs the same as the single step", async () => {
    await own(pecoId, 4);

    await expect(
      CharacterService.quoteRankUp({ userId: ALICE, name: "佩可莉姆", full: true })
    ).resolves.toMatchObject({ status: "not_enough_stone", cost: COST_4_TO_5 });
    await expect(
      CharacterService.rankUp({ userId: ALICE, name: "佩可莉姆", full: true })
    ).resolves.toMatchObject({ status: "not_enough_stone" });
    await expect(starOf(pecoId)).resolves.toBe(4);

    await StoneLedger.grant({ userId: ALICE, amount: 5000, kind: "daily_quest" });
    const result = await CharacterService.rankUp({ userId: ALICE, name: "佩可莉姆", full: true });

    expect(result).toMatchObject({ status: "done", fromStar: 4, toStar: 5, cost: COST_4_TO_5 });
    await expect(starOf(pecoId)).resolves.toBe(5);
    await expect(StoneLedger.getBalance(ALICE)).resolves.toBe(5000 - COST_4_TO_5);
  });

  test("full rank-up from one star adds up every step", async () => {
    await StoneLedger.grant({ userId: ALICE, amount: 5000, kind: "daily_quest" });

    const result = await CharacterService.rankUp({ userId: ALICE, name: "可可蘿", full: true });

    expect(result).toMatchObject({ status: "done", fromStar: 1, toStar: 5, cost: 3000 });
    await expect(StoneLedger.getBalance(ALICE)).resolves.toBe(2000);
  });

  test("a five-star character cannot rank up", async () => {
    await own(pecoId, 5);
    await StoneLedger.grant({ userId: ALICE, amount: 20000, kind: "daily_quest" });

    await expect(
      CharacterService.rankUp({ userId: ALICE, name: "佩可莉姆" })
    ).resolves.toMatchObject({ status: "rank_max" });
    await expect(StoneLedger.getBalance(ALICE)).resolves.toBe(20000);
  });

  test("an unknown name is not found; an ambiguous partial name is refused", async () => {
    await own(pecoId, 3);
    await mysql("gacha_pool").where({ ID: pecoId }).update({ Name: "可可蘿（新年）" });
    try {
      await expect(
        CharacterService.rankUp({ userId: ALICE, name: "不存在" })
      ).resolves.toMatchObject({ status: "not_found" });
      await expect(CharacterService.rankUp({ userId: ALICE, name: "可可" })).resolves.toMatchObject(
        { status: "multiple_found" }
      );
    } finally {
      await mysql("gacha_pool").where({ ID: pecoId }).update({ Name: "佩可莉姆" });
    }
  });

  test("two simultaneous rank-ups of one character are paid for once", async () => {
    await StoneLedger.grant({ userId: ALICE, amount: 5000, kind: "daily_quest" });

    const results = await Promise.all([
      CharacterService.rankUp({ userId: ALICE, name: "可可蘿" }),
      CharacterService.rankUp({ userId: ALICE, name: "可可蘿" }),
    ]);

    expect(results.map(r => r.status).sort()).toEqual(["changed", "done"]);
    await expect(starOf(kokkoroId)).resolves.toBe(2);
    await expect(StoneLedger.getBalance(ALICE)).resolves.toBe(5000 - COST_1_TO_2);
  });
});
