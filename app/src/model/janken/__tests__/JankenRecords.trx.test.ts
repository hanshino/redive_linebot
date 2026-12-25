// JankenRecords optional trx 與 `source` 預設的真實 DB 證據（KTD3 models optional trx、KTD13）。
// 用 worldBossFixture 在本機 Docker MySQL 建拋棄式 DB（Princess_wbtest_*），結束只 DROP 自己。
import path from "node:path";
import dotenv from "dotenv";
import { stub } from "../../../../__tests__/helpers/partial";
import {
  SETUP_TIMEOUT_MS,
  createWorldBossTestDatabase,
} from "../../../../__tests__/helpers/worldBossFixture";
import type * as JankenRecordsModule from "../JankenRecords";

dotenv.config({ path: path.resolve(__dirname, "../../../../../.env") });
const dbHost = process.env["DB_HOST"] ?? "";
if (!["localhost", "127.0.0.1"].includes(dbHost)) {
  throw new Error(`refuse: DB_HOST is not local (${dbHost})`);
}

const testDatabase = createWorldBossTestDatabase("ajm_records");
const mysql = testDatabase.mysql;
jest.mock("../../../util/mysql", () => ({ mysql }));

const JankenRecords = jest.requireActual<typeof JankenRecordsModule>("../JankenRecords");

const U = (ch: string) => "U" + ch.repeat(32);
const base = (id: string) => ({
  id,
  user_id: U("a"),
  target_user_id: U("b"),
  bet_amount: 0,
  bet_fee: 0,
});

describe("JankenRecords trx / source (isolated DB)", () => {
  beforeAll(() => testDatabase.setup(), SETUP_TIMEOUT_MS);
  afterAll(() => testDatabase.teardown());

  test("不帶 trx：行為不變，source 由 DB 預設 manual（含 update）", async () => {
    await JankenRecords.create(base("r-plain"));
    expect(await JankenRecords.find("r-plain")).toMatchObject({ source: "manual" });

    await JankenRecords.update("r-plain", { elo_change: 12 });
    expect(await JankenRecords.find("r-plain")).toMatchObject({ elo_change: 12, source: "manual" });
  });

  test("source 可明確寫 arena / auto；非法值被 enum 拒絕", async () => {
    await JankenRecords.create({ ...base("r-arena"), source: JankenRecords.SOURCE.ARENA });
    await JankenRecords.create({ ...base("r-auto"), source: JankenRecords.SOURCE.AUTO });
    expect(await JankenRecords.find("r-arena")).toMatchObject({ source: "arena" });
    expect(await JankenRecords.find("r-auto")).toMatchObject({ source: "auto" });
    await expect(
      JankenRecords.create({ ...base("r-bad"), source: stub("bot") })
    ).rejects.toMatchObject({
      code: expect.stringMatching(/^(WARN_DATA_TRUNCATED|ER_TRUNCATED_WRONG_VALUE_FOR_FIELD)$/),
    });
  });

  test("帶 trx：rollback 後 create 與 update 都不落地", async () => {
    await JankenRecords.create(base("r-existing"));
    await expect(
      mysql.transaction(async trx => {
        await JankenRecords.create(base("r-trx"), trx);
        await JankenRecords.update("r-existing", { bounty_won: 99 }, trx);
        // 交易內可見
        expect(await trx("janken_records").where({ id: "r-trx" }).first()).toBeDefined();
        throw new Error("simulated");
      })
    ).rejects.toThrow("simulated");

    expect(await JankenRecords.find("r-trx")).toBeUndefined();
    expect(await JankenRecords.find("r-existing")).toMatchObject({ bounty_won: null });
  });

  test("帶 trx：commit 後落地", async () => {
    await mysql.transaction(async trx => {
      await JankenRecords.create({ ...base("r-commit"), source: "auto" }, trx);
    });
    expect(await JankenRecords.find("r-commit")).toMatchObject({ source: "auto" });
  });
  test("getRecentMatches：手動與競技場的已出拳對戰，新到舊，帶雙方結果與名稱", async () => {
    await mysql("user").insert([
      { platform: "line", platform_id: U("c"), display_name: "Chika" },
      { platform: "line", platform_id: U("d"), display_name: null },
    ]);
    const match = (id: string, minutesAgo: number, fields: Record<string, unknown> = {}) => ({
      id,
      user_id: U("c"),
      target_user_id: U("d"),
      bet_amount: 30,
      bet_fee: 0,
      p1_choice: "rock",
      p2_choice: "scissors",
      created_at: new Date(Date.now() - minutesAgo * 60_000),
      ...fields,
    });
    await mysql("janken_records").insert([
      match("m-old", 30),
      match("m-arena", 20, { source: "arena", elo_change: 8 }),
      match("m-auto", 10, { source: "auto" }),
      match("m-unplayed", 5, { p1_choice: null, p2_choice: null }),
      match("m-new", 1),
    ]);
    await mysql("janken_result").insert(
      ["m-old", "m-arena", "m-auto", "m-unplayed", "m-new"].flatMap(record_id => [
        { record_id, user_id: U("c"), result: 1 },
        { record_id, user_id: U("d"), result: 2 },
      ])
    );

    const matches = await JankenRecords.getRecentMatches();

    expect(matches.map(row => row.id)).toEqual(["m-new", "m-arena", "m-old"]);
    expect(matches[1]).toMatchObject({
      p1_user_id: U("c"),
      p2_user_id: U("d"),
      p1_choice: "rock",
      p2_choice: "scissors",
      p1_result: 1,
      p2_result: 2,
      p1_display_name: "Chika",
      p2_display_name: null,
      bet_amount: 30,
      elo_change: 8,
    });
    expect((await JankenRecords.getRecentMatches(2)).map(row => row.id)).toEqual([
      "m-new",
      "m-arena",
    ]);
  });
});
