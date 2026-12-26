import type { Knex } from "knex";
import * as GachaModule from "../../../model/gacha/GachaPool";
import type { PoolCharacter } from "../../../model/gacha/GachaPool";
import * as GachaBannerModule from "../../../model/gacha/GachaBanner";
import type { GachaBannerWithCharacters } from "../../../model/gacha/GachaBanner";
import * as AchievementEngineServiceModule from "../../achievement/AchievementEngineService";
import type { EvaluationResult } from "../../achievement/AchievementEngineService";
import * as GachaService from "../GachaService";
import * as SigninServiceModule from "../../user/SigninService";
import * as StoneLedgerService from "../../stone/StoneLedgerService";
import { mysql as knexMock } from "../../../util/mysql";
import { partial, stub } from "../../../../__tests__/helpers/partial";

// GachaService.runDailyDraw — unit tests targeting the side-effect ledger
// contract documented in .omc/plans/2026-04-18-subscriber-auto-actions.md §13.

jest.mock("../../../model/gacha/GachaPool", () => ({
  getDatabasePool: jest.fn(),
  getPrincessCharacterCount: jest.fn(),
}));

jest.mock("../../../model/gacha/GachaBanner", () => ({
  getActiveBannersWithCharacters: jest.fn().mockResolvedValue([]),
}));

// The transaction handed to the models. Queries reach it as raw(sql, params); inserts are
// recorded per table for post-hoc assertions.
const txInserts: { table: string; rows: Record<string, unknown>[] }[] = [];
function recordInsert(
  sql: string,
  params: unknown[]
): { affectedRows: number; insertId: number }[] {
  const [, table, columnList] = /^insert into `(\w+)` \(([^)]+)\) values/.exec(sql) ?? [];
  if (table === undefined || columnList === undefined) throw new Error(`unexpected insert: ${sql}`);
  const columns = columnList.split(", ").map(name => name.replaceAll("`", ""));
  const rows: Record<string, unknown>[] = [];
  for (let i = 0; i < params.length; i += columns.length) {
    rows.push(Object.fromEntries(columns.map((column, j) => [column, params[i + j]])));
  }
  txInserts.push({ table, rows });
  // Simulate AUTO_INCREMENT: 42 for gacha_record, none for the others.
  return [{ affectedRows: rows.length, insertId: table === "gacha_record" ? 42 : 0 }];
}
function answer(sql: string, params: unknown[]): unknown[] {
  if (sql.startsWith("insert into")) return recordInsert(sql, params);
  // Admission reads: the player's user row (lock) and today's draw count.
  if (sql.includes("from `user`")) return [[{ id: 1 }]];
  if (sql.includes("from `gacha_record`")) return [[{ count: 0 }]];
  // Owned characters, read under the player lock: this player owns nothing yet.
  if (sql.includes("from `inventory`")) return [[]];
  throw new Error(`unexpected query in the draw transaction: ${sql}`);
}
function makeTrx(): Knex.Transaction {
  // Only raw() is ever called on it.
  return stub({
    raw: jest.fn((sql: string, params: unknown[]) => Promise.resolve(answer(sql, params))),
  });
}
let currentTrx: ReturnType<typeof makeTrx>;

jest.mock("../../user/SigninService", () => ({
  recordNormal: jest.fn(),
  evaluateAchievements: jest.fn().mockResolvedValue({ unlocked: [] }),
}));

// The 帳本 has its own real-DB suite; here we only check what the draw asks of it.
jest.mock("../../stone/StoneLedgerService", () => ({
  deduct: jest.fn().mockResolvedValue({ balanceBefore: 0, balanceAfter: 0 }),
  grant: jest.fn().mockResolvedValue(undefined),
  InsufficientStoneError: class InsufficientStoneError extends Error {},
}));

jest.mock("../../subscription/SubscriptionService", () => ({
  listActive: jest.fn().mockResolvedValue([]),
  parseEffects: jest.fn((effects: unknown) => effects ?? []),
}));

jest.mock("../../achievement/AchievementEngineService", () => ({
  evaluate: jest.fn().mockResolvedValue({ unlocked: [] }),
}));

jest.mock("config", () => ({
  get: jest.fn((key: string) => {
    const values: Record<string, number> = {
      "gacha.daily_limit": 1,
      "gacha.pick_up_cost": 1500,
      "gacha.ensure_cost": 3000,
      "gacha.europe_cost": 5000,
      "gacha.silver_repeat_reward": 1,
      "gacha.gold_repeat_reward": 10,
      "gacha.rainbow_repeat_reward": 50,
    };
    return values[key];
  }),
}));

const GachaModel = jest.mocked(GachaModule);
const GachaBanner = jest.mocked(GachaBannerModule);
const mysql = jest.mocked(knexMock);
const AchievementEngineService = jest.mocked(AchievementEngineServiceModule);
const signinService = jest.mocked(SigninServiceModule);

function makePool(): PoolCharacter[] {
  return partial<PoolCharacter[]>([
    { id: 1, name: "silver-1", rate: "70%", star: "1", isPrincess: "1" },
    { id: 2, name: "gold-2", rate: "25%", star: "2", isPrincess: "1" },
    { id: 3, name: "rainbow-3", rate: "5%", star: "3", isPrincess: "1" },
  ]);
}

describe("GachaService.runDailyDraw", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    txInserts.length = 0;
    // The write path now runs inside `mysql.transaction(async trx => ...)`.
    // Invoke the callback with a capturing trx so inserts land in `txInserts`.
    currentTrx = makeTrx();
    mysql.transaction.mockImplementation(async cb =>
      typeof cb === "function" ? cb(currentTrx) : currentTrx
    );
    GachaModel.getDatabasePool.mockResolvedValue(makePool());
    GachaBanner.getActiveBannersWithCharacters.mockResolvedValue([]);
    signinService.recordNormal.mockResolvedValue({ created: true, date: "2026-08-07" });
    signinService.evaluateAchievements.mockResolvedValue({ unlocked: [] });
  });

  it("returns plain-data shape with exactly the seven documented keys", async () => {
    const result = await GachaService.runDailyDraw("Utest_user_1");

    expect(result).toBeDefined();
    expect(Object.keys(result).sort()).toEqual(
      [
        "godStoneCost",
        "newCharacters",
        "ownCharactersCount",
        "rareCount",
        "repeatReward",
        "rewards",
        "unlocks",
      ].sort()
    );
    expect(Array.isArray(result.rewards)).toBe(true);
    expect(result.rewards.length).toBe(10);
    expect(typeof result.rareCount).toBe("object");
    expect(Array.isArray(result.newCharacters)).toBe(true);
    expect(typeof result.ownCharactersCount).toBe("number");
    expect(typeof result.repeatReward).toBe("number");
    expect(typeof result.godStoneCost).toBe("number");
    expect(Array.isArray(result.unlocks)).toBe(true);
  });

  it("does not return any context/reply-flavoured keys", async () => {
    const result = await GachaService.runDailyDraw("Utest_user_2");
    expect(result).not.toHaveProperty("context");
    expect(result).not.toHaveProperty("reply");
    expect(result).not.toHaveProperty("bubble");
    expect(result).not.toHaveProperty("message");
  });

  it("invokes recordNormal and AchievementEngineService.evaluate without legacy daily queue", async () => {
    await GachaService.runDailyDraw("Uabc");

    expect(signinService.recordNormal).toHaveBeenCalledTimes(1);
    expect(signinService.recordNormal).toHaveBeenCalledWith("Uabc", { trx: currentTrx });

    expect(AchievementEngineService.evaluate).toHaveBeenCalledTimes(1);
    const [userIdArg, eventArg, metaArg] = AchievementEngineService.evaluate.mock.calls[0] ?? [];
    expect(userIdArg).toBe("Uabc");
    expect(eventArg).toBe("gacha_pull");
    expect(metaArg).toHaveProperty("threeStarCount");
    expect(metaArg).toHaveProperty("uniqueCount");
    expect(metaArg).toHaveProperty("pullType");
  });

  describe("signin integration", () => {
    it("records the signin inside the same transaction as the gacha writes", async () => {
      await GachaService.runDailyDraw("Utx");

      // 同一個 trx 物件 = 同一筆交易；轉蛋回滾時簽到跟著消失。
      const [, opts] = signinService.recordNormal.mock.calls[0] ?? [];
      expect(opts?.trx).toBe(currentTrx);
      expect(txInserts.some(t => t.table === "gacha_record")).toBe(true);
    });

    it("evaluates the signin achievement only when a new ledger row was created", async () => {
      await GachaService.runDailyDraw("Ufirst");
      expect(signinService.evaluateAchievements).toHaveBeenCalledWith("Ufirst", {
        source: "normal",
        date: "2026-08-07",
      });
    });

    it("skips signin achievement evaluation when the day was already signed", async () => {
      signinService.recordNormal.mockResolvedValue({ created: false, date: "2026-08-07" });

      await GachaService.runDailyDraw("Usecond");

      expect(signinService.evaluateAchievements).not.toHaveBeenCalled();
      // 轉蛋成就仍照跑 —— 每日額度內的第二抽不該被簽到狀態影響。
      expect(AchievementEngineService.evaluate).toHaveBeenCalledTimes(1);
    });

    it("merges signin unlocks with gacha unlocks in the returned unlocks array", async () => {
      AchievementEngineService.evaluate.mockResolvedValue(
        partial<EvaluationResult>({ unlocked: [{ key: "gacha_first" }] })
      );
      signinService.evaluateAchievements.mockResolvedValue(
        partial<EvaluationResult>({
          unlocked: [{ key: "signin_secret" }],
        })
      );

      const result = await GachaService.runDailyDraw("Umerge");

      expect(result.unlocks.map(u => u.key)).toEqual(["gacha_first", "signin_secret"]);
    });

    it("still returns a result when signin achievement evaluation yields nothing", async () => {
      AchievementEngineService.evaluate.mockResolvedValue({ unlocked: [] });
      signinService.evaluateAchievements.mockResolvedValue({ unlocked: [] });
      const result = await GachaService.runDailyDraw("Uempty");
      expect(result.unlocks).toEqual([]);
    });
  });

  it("writes one GachaRecord row and one GachaRecordDetail row per pulled character", async () => {
    await GachaService.runDailyDraw("Uledger");

    const gachaRecordInserts = txInserts.filter(t => t.table === "gacha_record");
    const detailInserts = txInserts.filter(t => t.table === "gacha_record_detail");
    const details = detailInserts[0]?.rows ?? [];
    expect(gachaRecordInserts.length).toBe(1);
    expect(detailInserts.length).toBe(1);
    expect(Array.isArray(detailInserts[0]?.rows)).toBe(true);
    expect(details.length).toBe(10);
    for (const row of details) {
      expect(row["gacha_record_id"]).toBe(42);
      expect(row["user_id"]).toBe("Uledger");
      expect(typeof row["character_id"]).toBe("number");
      expect(typeof row["star"]).toBe("number");
      expect(row["is_new"] === 1 || row["is_new"] === 0).toBe(true);
    }
  });

  it("runs the write path inside a single transaction and resolves on success", async () => {
    const result = await GachaService.runDailyDraw("Ucommit");
    // knex's callback form auto-commits on resolve; we assert the path ran once
    // to completion (the gacha_record write was captured inside the trx).
    expect(mysql.transaction).toHaveBeenCalledTimes(1);
    expect(result).toBeDefined();
    expect(txInserts.some(t => t.table === "gacha_record")).toBe(true);
  });

  it("accepts only a userId (no bot context) without throwing", async () => {
    await expect(GachaService.runDailyDraw("Uonly")).resolves.toBeDefined();
  });

  it("sets godStoneCost=0 when no special draw flags are passed", async () => {
    const result = await GachaService.runDailyDraw("Ufree");
    expect(result.godStoneCost).toBe(0);
    expect(StoneLedgerService.deduct).not.toHaveBeenCalled();
  });

  describe("Mode specific tests", () => {
    it("europe: costs 5000 and all rewards are 3-star", async () => {
      const result = await GachaService.runDailyDraw("Ueuro", { europe: true });
      expect(result.godStoneCost).toBe(5000);
      expect(result.rewards.every(r => r.star == "3")).toBe(true);
      expect(result.rareCount["3"]).toBe(10);

      expect(StoneLedgerService.deduct).toHaveBeenCalledWith({
        userId: "Ueuro",
        amount: 5000,
        kind: "gacha_europe_cost",
        trx: currentTrx,
      });
    });

    it("europe: uses banner cost if active", async () => {
      GachaBanner.getActiveBannersWithCharacters.mockResolvedValue(
        partial<GachaBannerWithCharacters[]>([{ type: "europe", cost: 4444 }])
      );
      const result = await GachaService.runDailyDraw("Ubanner", { europe: true });
      expect(result.godStoneCost).toBe(4444);
    });

    it("pickup: costs 1500 and invokes pickup logic (verified via godStoneCost)", async () => {
      const result = await GachaService.runDailyDraw("Upick", { pickup: true });
      expect(result.godStoneCost).toBe(1500);
    });

    it("ensure: costs 3000 and the last reward is guaranteed 3-star", async () => {
      // Force the pool so that 1-star dominates natural draws (rate so high that 3-star's
      // 1% is statistically negligible over 10 pulls), while keeping rainbow rate > 0 so
      // the ensure-mode rainbow pool can still produce a reward via play().
      GachaModel.getDatabasePool.mockResolvedValue(
        partial<PoolCharacter[]>([
          { id: 1, name: "silver-1", rate: "10000%", star: "1", isPrincess: "1" },
          { id: 3, name: "rainbow-3", rate: "1%", star: "3", isPrincess: "1" },
        ])
      );

      const result = await GachaService.runDailyDraw("Uensure", { ensure: true });
      expect(result.godStoneCost).toBe(3000);
      expect(result.rewards.length).toBe(10);
      expect(result.rewards[9]?.star).toBe("3");
      // The other 9 should be 1-star based on our forced pool (natural rainbow chance ≈ 0.01%).
      const oneStars = result.rewards.slice(0, 9);
      expect(oneStars.every(r => r.star == "1")).toBe(true);
    });
  });
});
