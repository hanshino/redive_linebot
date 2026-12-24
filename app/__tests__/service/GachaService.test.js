// GachaService.runDailyDraw — unit tests targeting the side-effect ledger
// contract documented in .omc/plans/2026-04-18-subscriber-auto-actions.md §13.

jest.mock("../../src/model/princess/gacha", () => ({
  getDatabasePool: jest.fn(),
  getPrincessCharacterCount: jest.fn(),
}));

jest.mock("../../src/model/princess/GachaBanner", () => ({
  getActiveBannersWithCharacters: jest.fn().mockResolvedValue([]),
}));

// Transaction builder — records inserts per-table for post-hoc assertions.
const txInserts = [];
function makeTrxBuilder() {
  const trx = tableName => {
    const chain = {
      insert: jest.fn(async rows => {
        txInserts.push({ table: tableName, rows });
        // Simulate AUTO_INCREMENT: return [1] for gacha_record, [0] for others.
        return tableName === "gacha_record" ? [42] : [0];
      }),
      // Admission reads: the player's user row (lock) and today's draw count.
      where: jest.fn(() => chain),
      whereBetween: jest.fn(() => chain),
      forUpdate: jest.fn(() => chain),
      first: jest.fn(async () => ({ id: 1 })),
      count: jest.fn(async () => [{ count: 0 }]),
      // Owned characters, read under the player lock: this player owns nothing yet.
      select: jest.fn(() => chain),
      andWhereNot: jest.fn(() => chain),
      orderBy: jest.fn(async () => []),
    };
    return chain;
  };
  trx.commit = jest.fn().mockResolvedValue(undefined);
  trx.rollback = jest.fn().mockResolvedValue(undefined);
  return trx;
}
let currentTrx;

jest.mock("../../src/model/application/Inventory", () => {
  const inventory = {
    table: "inventory",
    transaction: jest.fn(async () => {
      currentTrx = makeTrxBuilder();
      return currentTrx;
    }),
  };
  return { inventory };
});

jest.mock("../../src/model/princess/GachaRecord", () => ({
  table: "gacha_record",
}));
jest.mock("../../src/model/princess/GachaRecordDetail", () => ({
  table: "gacha_record_detail",
}));
jest.mock("../../src/service/SigninService", () => ({
  recordNormal: jest.fn(),
  evaluateAchievements: jest.fn().mockResolvedValue({ unlocked: [] }),
}));

// The 帳本 has its own real-DB suite; here we only check what the draw asks of it.
jest.mock("../../src/service/StoneLedger", () => ({
  deduct: jest.fn().mockResolvedValue({ balanceBefore: 0, balanceAfter: 0 }),
  grant: jest.fn().mockResolvedValue(undefined),
  InsufficientStoneError: class InsufficientStoneError extends Error {},
}));

jest.mock("../../src/service/SubscriptionService", () => ({
  listActive: jest.fn().mockResolvedValue([]),
  parseEffects: jest.fn(effects => effects || []),
}));

jest.mock("../../src/service/AchievementEngine", () => ({
  evaluate: jest.fn().mockResolvedValue({ unlocked: [] }),
}));

jest.mock("config", () => ({
  get: jest.fn(key => {
    const values = {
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

const GachaModel = require("../../src/model/princess/gacha");
const GachaBanner = require("../../src/model/princess/GachaBanner");
const GachaService = require("../../src/service/GachaService");
const mysql = require("../../src/util/mysql");
const AchievementEngine = require("../../src/service/AchievementEngine");
const signinService = require("../../src/service/SigninService");
const StoneLedger = require("../../src/service/StoneLedger");

function makePool() {
  return [
    { id: 1, name: "silver-1", rate: "70%", star: "1", isPrincess: "1" },
    { id: 2, name: "gold-2", rate: "25%", star: "2", isPrincess: "1" },
    { id: 3, name: "rainbow-3", rate: "5%", star: "3", isPrincess: "1" },
  ];
}

describe("GachaService.runDailyDraw", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    txInserts.length = 0;
    // The write path now runs inside `mysql.transaction(async trx => ...)`.
    // Invoke the callback with a capturing trx so inserts land in `txInserts`.
    currentTrx = makeTrxBuilder();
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

  it("invokes recordNormal and AchievementEngine.evaluate without legacy daily queue", async () => {
    await GachaService.runDailyDraw("Uabc");

    expect(signinService.recordNormal).toHaveBeenCalledTimes(1);
    expect(signinService.recordNormal).toHaveBeenCalledWith("Uabc", { trx: currentTrx });

    expect(AchievementEngine.evaluate).toHaveBeenCalledTimes(1);
    const [userIdArg, eventArg, metaArg] = AchievementEngine.evaluate.mock.calls[0];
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
      const [, opts] = signinService.recordNormal.mock.calls[0];
      expect(opts.trx).toBe(currentTrx);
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
      expect(AchievementEngine.evaluate).toHaveBeenCalledTimes(1);
    });

    it("merges signin unlocks with gacha unlocks in the returned unlocks array", async () => {
      AchievementEngine.evaluate.mockResolvedValue({ unlocked: [{ key: "gacha_first" }] });
      signinService.evaluateAchievements.mockResolvedValue({
        unlocked: [{ key: "signin_secret" }],
      });

      const result = await GachaService.runDailyDraw("Umerge");

      expect(result.unlocks.map(u => u.key)).toEqual(["gacha_first", "signin_secret"]);
    });

    it("still returns a result when signin achievement evaluation yields nothing", async () => {
      AchievementEngine.evaluate.mockResolvedValue({ unlocked: [] });
      signinService.evaluateAchievements.mockResolvedValue({ unlocked: undefined });
      const result = await GachaService.runDailyDraw("Uempty");
      expect(result.unlocks).toEqual([]);
    });
  });

  it("writes one GachaRecord row and one GachaRecordDetail row per pulled character", async () => {
    await GachaService.runDailyDraw("Uledger");

    const gachaRecordInserts = txInserts.filter(t => t.table === "gacha_record");
    const detailInserts = txInserts.filter(t => t.table === "gacha_record_detail");
    expect(gachaRecordInserts.length).toBe(1);
    expect(detailInserts.length).toBe(1);
    expect(Array.isArray(detailInserts[0].rows)).toBe(true);
    expect(detailInserts[0].rows.length).toBe(10);
    for (const row of detailInserts[0].rows) {
      expect(row.gacha_record_id).toBe(42);
      expect(row.user_id).toBe("Uledger");
      expect(typeof row.character_id).toBe("number");
      expect(typeof row.star).toBe("number");
      expect(row.is_new === 1 || row.is_new === 0).toBe(true);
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
    expect(StoneLedger.deduct).not.toHaveBeenCalled();
  });

  describe("Mode specific tests", () => {
    it("europe: costs 5000 and all rewards are 3-star", async () => {
      const result = await GachaService.runDailyDraw("Ueuro", { europe: true });
      expect(result.godStoneCost).toBe(5000);
      expect(result.rewards.every(r => r.star == "3")).toBe(true);
      expect(result.rareCount["3"]).toBe(10);

      expect(StoneLedger.deduct).toHaveBeenCalledWith({
        userId: "Ueuro",
        amount: 5000,
        kind: "gacha_europe_cost",
        trx: currentTrx,
      });
    });

    it("europe: uses banner cost if active", async () => {
      GachaBanner.getActiveBannersWithCharacters.mockResolvedValue([
        { type: "europe", cost: 4444 },
      ]);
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
      GachaModel.getDatabasePool.mockResolvedValue([
        { id: 1, name: "silver-1", rate: "10000%", star: "1", isPrincess: "1" },
        { id: 3, name: "rainbow-3", rate: "1%", star: "3", isPrincess: "1" },
      ]);

      const result = await GachaService.runDailyDraw("Uensure", { ensure: true });
      expect(result.godStoneCost).toBe(3000);
      expect(result.rewards.length).toBe(10);
      expect(result.rewards[9].star).toBe("3");
      // The other 9 should be 1-star based on our forced pool (natural rainbow chance ≈ 0.01%).
      const oneStars = result.rewards.slice(0, 9);
      expect(oneStars.every(r => r.star == "1")).toBe(true);
    });
  });
});
