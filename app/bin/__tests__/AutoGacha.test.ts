// AutoGacha cron — unit tests covering concurrency cap, per-user success /
// already_pulled / failed / expired paths, and per-mode draw selection with
// best-effort stone fallback.
import { mysql } from "../../src/util/mysql";
import type { PoolCharacter } from "../../src/model/gacha/GachaPool";
import * as GachaServiceModule from "../../src/service/gacha/GachaService";
import * as SubscriptionServiceModule from "../../src/service/subscription/SubscriptionService";
import * as StoneLedgerServiceModule from "../../src/service/stone/StoneLedgerService";
import * as GachaBannerModule from "../../src/model/gacha/GachaBanner";
import * as AutoGacha from "../AutoGacha";
import { partial } from "../../__tests__/helpers/partial";

jest.mock("config", () => {
  const store: Record<string, unknown> = {
    "autoGacha.concurrency": 2,
    "autoGacha.schedule": ["0", "50", "23", "*", "*", "*"],
    "gacha.pick_up_cost": 1500,
    "gacha.ensure_cost": 3000,
    "gacha.europe_cost": 10000,
  };
  return {
    get: jest.fn((key: string) => store[key]),
    has: jest.fn((key: string) => key in store),
    __setForTest: (k: string, v: unknown) => {
      store[k] = v;
    },
    __reset: () => {
      store["autoGacha.concurrency"] = 2;
    },
  };
});

jest.mock("../../src/service/gacha/GachaService", () => ({
  DailyQuotaExhaustedError: class DailyQuotaExhaustedError extends Error {},
  runDailyDraw: jest.fn(),
  getRemainingDailyQuota: jest.fn(),
  resolveCost: jest.fn(
    (
      pickup: boolean,
      ensure: boolean,
      europe: boolean,
      banner?: { cost: number | null } | null
    ) => {
      const bannerCost = banner?.cost ?? 0;
      if (pickup) return { amount: 1500, note: "" };
      if (ensure) return { amount: 3000, note: "" };
      if (europe) return { amount: bannerCost > 0 ? bannerCost : 10000, note: "" };
      return { amount: 0, note: "" };
    }
  ),
}));
jest.mock("../../src/service/subscription/SubscriptionService", () => ({
  hasEffect: jest.fn(),
}));
jest.mock("../../src/service/stone/StoneLedgerService", () => ({
  InsufficientStoneError: class InsufficientStoneError extends Error {},
}));
jest.mock("../../src/model/gacha/GachaBanner", () => ({
  getActiveBannersWithCharacters: jest.fn(),
}));

const config = jest.requireMock<{ __reset: () => void }>("config");
const GachaService = jest.mocked(GachaServiceModule);
const SubscriptionService = jest.mocked(SubscriptionServiceModule);
const StoneLedgerService = jest.mocked(StoneLedgerServiceModule);
const GachaBanner = jest.mocked(GachaBannerModule);

const EUROPE_BANNER = { id: 1, type: "europe", cost: 5000 };

/** The auto_gacha_job_log upsert: its SQL and its bindings. */
function loggedRun(): { sql: string | undefined; args: readonly unknown[] } {
  const [sql, bindings] = jest.mocked(mysql.raw).mock.calls[0] ?? [];
  return { sql, args: Array.isArray(bindings) ? bindings : [] };
}

function makeResult(overrides = {}) {
  return {
    rewards: new Array(10).fill({ id: 1, star: "1" }),
    rareCount: { 1: 10 },
    newCharacters: [],
    ownCharactersCount: 50,
    repeatReward: 10,
    godStoneCost: 0,
    unlocks: [],
    ...overrides,
  };
}

describe("AutoGacha cron", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    config.__reset();
    SubscriptionService.hasEffect.mockResolvedValue(true);
    jest.mocked(mysql.first).mockResolvedValue(null);
    GachaService.getRemainingDailyQuota.mockResolvedValue({ total: 1, used: 0, remaining: 1 });
    GachaService.runDailyDraw.mockResolvedValue(makeResult());
    GachaBanner.getActiveBannersWithCharacters.mockResolvedValue([]);
  });

  afterAll(() => {
    jest.restoreAllMocks();
  });

  it("runBatched respects the concurrency cap", async () => {
    let inFlight = 0;
    let maxInFlight = 0;
    const worker = jest.fn(async () => {
      inFlight++;
      if (inFlight > maxInFlight) maxInFlight = inFlight;
      await new Promise(r => setTimeout(r, 5));
      inFlight--;
    });
    const items = Array.from({ length: 10 }, (_, i) => ({ user_id: `U${String(i)}` }));
    await AutoGacha.runBatched(items, 3, worker);
    expect(worker).toHaveBeenCalledTimes(10);
    expect(maxInFlight).toBeLessThanOrEqual(3);
  });

  it("drawForUser logs a success row with reward_summary when GachaService resolves", async () => {
    const counters = { success: 0, failed: 0, skipped: 0 };
    await AutoGacha.drawForUser({ user_id: "Usucc" }, "2026-04-18", counters);
    expect(counters.success).toBe(1);
    expect(mysql.raw).toHaveBeenCalledTimes(1);
    const { sql, args } = loggedRun();
    expect(sql).toMatch(/insert into `auto_gacha_job_log`/);
    expect(sql).toMatch(/on duplicate key update/);
    expect(args[0]).toBe("Usucc");
    expect(args[1]).toBe("2026-04-18");
    expect(args[2]).toBe("success");
    expect(args[3]).toBe(10);
    expect(typeof args[6]).toBe("string");
    const summary = JSON.parse(String(args[6]));
    expect(summary.rareCount).toEqual({ 1: 10 });
    expect(summary.repeatReward).toBe(10);
    expect(summary.rounds).toBe(1);
  });

  it("drawForUser loops runDailyDraw once per remaining quota slot (month-card = 2 rounds)", async () => {
    GachaService.getRemainingDailyQuota.mockResolvedValueOnce({ total: 2, used: 0, remaining: 2 });
    const counters = { success: 0, failed: 0, skipped: 0 };
    await AutoGacha.drawForUser({ user_id: "Umonth" }, "2026-04-18", counters);
    expect(GachaService.runDailyDraw).toHaveBeenCalledTimes(2);
    expect(counters.success).toBe(1);
    const { args } = loggedRun();
    expect(args[2]).toBe("success");
    expect(args[3]).toBe(20);
    const summary = JSON.parse(String(args[6]));
    expect(summary.rareCount).toEqual({ 1: 20 });
    expect(summary.repeatReward).toBe(20);
    expect(summary.rounds).toBe(2);
    expect(summary.quota_total).toBe(2);
  });

  it("drawForUser logs skipped / already_pulled when quota is exhausted", async () => {
    GachaService.getRemainingDailyQuota.mockResolvedValueOnce({ total: 1, used: 1, remaining: 0 });
    const counters = { success: 0, failed: 0, skipped: 0 };
    await AutoGacha.drawForUser({ user_id: "Upulled" }, "2026-04-18", counters);
    expect(counters.skipped).toBe(1);
    expect(GachaService.runDailyDraw).not.toHaveBeenCalled();
    const { args } = loggedRun();
    expect(args[2]).toBe("skipped");
    expect(args[4]).toBe("already_pulled");
  });

  it("drawForUser logs skipped when subscription expired between load and draw", async () => {
    SubscriptionService.hasEffect.mockResolvedValueOnce(false);
    const counters = { success: 0, failed: 0, skipped: 0 };
    await AutoGacha.drawForUser({ user_id: "Uexp" }, "2026-04-18", counters);
    expect(counters.skipped).toBe(1);
    expect(GachaService.runDailyDraw).not.toHaveBeenCalled();
    const { args } = loggedRun();
    expect(args[2]).toBe("skipped");
    expect(args[4]).toBe("subscription_expired_between_load_and_draw");
  });

  it("drawForUser logs failed with truncated error when GachaService throws", async () => {
    const longMsg = "x".repeat(400);
    GachaService.runDailyDraw.mockRejectedValueOnce(new Error(longMsg));
    const counters = { success: 0, failed: 0, skipped: 0 };
    await AutoGacha.drawForUser({ user_id: "Ufail" }, "2026-04-18", counters);
    expect(counters.failed).toBe(1);
    const { args } = loggedRun();
    expect(args[2]).toBe("failed");
    expect(String(args[4]).length).toBe(255);
    expect(args[4]).toBe("x".repeat(255));
  });

  it("summarizeRewards normalizes a single GachaService result into a reward summary shape", () => {
    const out = AutoGacha.summarizeRewards({
      rareCount: { 1: 7, 2: 2, 3: 1 },
      newCharacters: [partial<PoolCharacter>({ id: 1 }), partial<PoolCharacter>({ id: 2 })],
      godStoneCost: 1500,
      repeatReward: 50,
    });
    expect(out).toMatchObject({
      rareCount: { 1: 7, 2: 2, 3: 1 },
      newCharactersCount: 2,
      godStoneCost: 1500,
      repeatReward: 50,
      rounds: 1,
    });
  });

  describe("mode selection", () => {
    it("mode=normal calls runDailyDraw with empty opts", async () => {
      const counters = { success: 0, failed: 0, skipped: 0 };
      await AutoGacha.drawForUser(
        { user_id: "Unorm", auto_daily_gacha_mode: "normal" },
        "2026-04-18",
        counters
      );
      expect(GachaService.runDailyDraw).toHaveBeenCalledTimes(1);
      expect(GachaService.runDailyDraw).toHaveBeenCalledWith("Unorm", {});
      const summary = JSON.parse(String(loggedRun().args[6]));
      expect(summary.mode_requested).toBe("normal");
      expect(summary.mode_breakdown).toEqual({ normal: 1, pickup: 0, ensure: 0, europe: 0 });
      expect(summary.fallback_reason).toBeNull();
    });

    it("mode=ensure with abundant stones runs every round in ensure mode", async () => {
      GachaService.getRemainingDailyQuota.mockResolvedValueOnce({
        total: 2,
        used: 0,
        remaining: 2,
      });
      const counters = { success: 0, failed: 0, skipped: 0 };
      await AutoGacha.drawForUser(
        { user_id: "Uens", auto_daily_gacha_mode: "ensure" },
        "2026-04-18",
        counters
      );
      expect(GachaService.runDailyDraw).toHaveBeenCalledTimes(2);
      expect(GachaService.runDailyDraw).toHaveBeenNthCalledWith(1, "Uens", { ensure: true });
      expect(GachaService.runDailyDraw).toHaveBeenNthCalledWith(2, "Uens", { ensure: true });
      const summary = JSON.parse(String(loggedRun().args[6]));
      expect(summary.mode_requested).toBe("ensure");
      expect(summary.mode_breakdown).toEqual({ normal: 0, pickup: 0, ensure: 2, europe: 0 });
      expect(summary.fallback_reason).toBeNull();
    });

    it("mode=ensure redoes round 2 as a normal draw when the player can no longer pay", async () => {
      GachaService.getRemainingDailyQuota.mockResolvedValueOnce({
        total: 2,
        used: 0,
        remaining: 2,
      });
      // Round 1 pays for ensure. Round 2 is refused by the draw action, then redone for free.
      GachaService.runDailyDraw
        .mockResolvedValueOnce(makeResult())
        .mockRejectedValueOnce(
          new StoneLedgerService.InsufficientStoneError({
            userId: "Umix",
            balance: 0,
            amount: 3000,
          })
        )
        .mockResolvedValueOnce(makeResult());
      const counters = { success: 0, failed: 0, skipped: 0 };
      await AutoGacha.drawForUser(
        { user_id: "Umix", auto_daily_gacha_mode: "ensure" },
        "2026-04-18",
        counters
      );
      expect(GachaService.runDailyDraw).toHaveBeenCalledTimes(3);
      expect(GachaService.runDailyDraw).toHaveBeenNthCalledWith(1, "Umix", { ensure: true });
      expect(GachaService.runDailyDraw).toHaveBeenNthCalledWith(2, "Umix", { ensure: true });
      expect(GachaService.runDailyDraw).toHaveBeenNthCalledWith(3, "Umix", {});
      const summary = JSON.parse(String(loggedRun().args[6]));
      expect(summary.mode_breakdown).toEqual({ normal: 1, pickup: 0, ensure: 1, europe: 0 });
      expect(summary.fallback_reason).toBe("insufficient_stone");
    });

    it("mode=europe with no active europe banner falls back to normal for the whole day", async () => {
      GachaService.getRemainingDailyQuota.mockResolvedValueOnce({
        total: 2,
        used: 0,
        remaining: 2,
      });
      const counters = { success: 0, failed: 0, skipped: 0 };
      await AutoGacha.drawForUser(
        { user_id: "Ueuro", auto_daily_gacha_mode: "europe" },
        "2026-04-18",
        counters,
        { activeEuropeBanner: null }
      );
      expect(GachaService.runDailyDraw).toHaveBeenCalledTimes(2);
      expect(GachaService.runDailyDraw).toHaveBeenNthCalledWith(1, "Ueuro", {});
      expect(GachaService.runDailyDraw).toHaveBeenNthCalledWith(2, "Ueuro", {});
      const summary = JSON.parse(String(loggedRun().args[6]));
      expect(summary.mode_requested).toBe("europe");
      expect(summary.mode_breakdown).toEqual({ normal: 2, pickup: 0, ensure: 0, europe: 0 });
      expect(summary.fallback_reason).toBe("europe_unavailable");
    });

    it("mode=europe with active banner draws in europe mode", async () => {
      GachaService.getRemainingDailyQuota.mockResolvedValueOnce({
        total: 1,
        used: 0,
        remaining: 1,
      });
      const counters = { success: 0, failed: 0, skipped: 0 };
      await AutoGacha.drawForUser(
        { user_id: "Ubanner", auto_daily_gacha_mode: "europe" },
        "2026-04-18",
        counters,
        { activeEuropeBanner: EUROPE_BANNER }
      );
      expect(GachaService.runDailyDraw).toHaveBeenCalledWith("Ubanner", { europe: true });
      const summary = JSON.parse(String(loggedRun().args[6]));
      expect(summary.mode_breakdown.europe).toBe(1);
      expect(summary.fallback_reason).toBeNull();
    });

    it("mode=europe with active banner but insufficient stones falls back per round with insufficient_stone", async () => {
      GachaService.getRemainingDailyQuota.mockResolvedValueOnce({
        total: 1,
        used: 0,
        remaining: 1,
      });
      GachaService.runDailyDraw.mockRejectedValueOnce(
        new StoneLedgerService.InsufficientStoneError({ userId: "Upoor", balance: 0, amount: 5000 })
      );
      const counters = { success: 0, failed: 0, skipped: 0 };
      await AutoGacha.drawForUser(
        { user_id: "Upoor", auto_daily_gacha_mode: "europe" },
        "2026-04-18",
        counters,
        { activeEuropeBanner: EUROPE_BANNER }
      );
      expect(GachaService.runDailyDraw).toHaveBeenCalledWith("Upoor", {});
      const summary = JSON.parse(String(loggedRun().args[6]));
      expect(summary.mode_requested).toBe("europe");
      expect(summary.mode_breakdown.europe).toBe(0);
      expect(summary.mode_breakdown.normal).toBe(1);
      expect(summary.fallback_reason).toBe("insufficient_stone");
    });

    it("stops quietly when a manual draw uses up the quota mid-run", async () => {
      GachaService.getRemainingDailyQuota.mockResolvedValueOnce({
        total: 2,
        used: 0,
        remaining: 2,
      });
      GachaService.runDailyDraw
        .mockResolvedValueOnce(makeResult())
        .mockRejectedValueOnce(new GachaService.DailyQuotaExhaustedError("Urace"));
      const counters = { success: 0, failed: 0, skipped: 0 };
      await AutoGacha.drawForUser(
        { user_id: "Urace", auto_daily_gacha_mode: "normal" },
        "2026-04-18",
        counters
      );
      expect(counters).toEqual({ success: 1, failed: 0, skipped: 0 });
      const { args } = loggedRun();
      expect(args[2]).toBe("success");
      expect(args[3]).toBe(10);
    });

    it("logs already_pulled when the quota was gone before the first round", async () => {
      GachaService.runDailyDraw.mockRejectedValueOnce(
        new GachaService.DailyQuotaExhaustedError("Ulate")
      );
      const counters = { success: 0, failed: 0, skipped: 0 };
      await AutoGacha.drawForUser(
        { user_id: "Ulate", auto_daily_gacha_mode: "normal" },
        "2026-04-18",
        counters
      );
      expect(counters).toEqual({ success: 0, failed: 0, skipped: 1 });
      const { args } = loggedRun();
      expect(args[2]).toBe("skipped");
      expect(args[4]).toBe("already_pulled");
    });

    it("unknown / missing stored mode is coerced to 'normal'", async () => {
      const counters = { success: 0, failed: 0, skipped: 0 };
      await AutoGacha.drawForUser(
        { user_id: "Ugarbage", auto_daily_gacha_mode: "legendary" },
        "2026-04-18",
        counters
      );
      expect(GachaService.runDailyDraw).toHaveBeenCalledWith("Ugarbage", {});
      const summary = JSON.parse(String(loggedRun().args[6]));
      expect(summary.mode_requested).toBe("normal");
    });

    it("costForMode honours banner.cost precedence over config default", () => {
      expect(AutoGacha.costForMode("normal", null)).toBe(0);
      expect(AutoGacha.costForMode("pickup", null)).toBe(1500);
      expect(AutoGacha.costForMode("ensure", null)).toBe(3000);
      expect(AutoGacha.costForMode("europe", null)).toBe(10000);
      expect(AutoGacha.costForMode("europe", { cost: 0 })).toBe(10000);
      expect(AutoGacha.costForMode("europe", { cost: 7777 })).toBe(7777);
    });
  });
});
