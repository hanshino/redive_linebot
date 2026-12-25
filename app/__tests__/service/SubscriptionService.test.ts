// SubscriptionService — the pure rules: which cards pause which, price conversion, effect values.
// The queries (listActive, hasEffect, listUserIdsWithEffect) run against a real database in
// src/service/__tests__/SubscriptionService.entitlements.test.ts.
import * as SubscriptionService from "../../src/service/SubscriptionService";

describe("SubscriptionService.effectValue / parseEffects", () => {
  const { effectValue, parseEffects } = SubscriptionService;

  it("returns the value of a present effect and null for a missing one", () => {
    const effects = [
      { type: "gacha_times", value: 2 },
      { type: "auto_daily_gacha", value: 1 },
    ];
    expect(effectValue(effects, "gacha_times")).toBe(2);
    expect(effectValue(effects, "auto_world_boss")).toBeNull();
  });

  it("treats a falsy value as not having the effect", () => {
    expect(effectValue([{ type: "auto_daily_gacha", value: 0 }], "auto_daily_gacha")).toBeNull();
    expect(effectValue([null, { type: "auto_daily_gacha" }], "auto_daily_gacha")).toBeNull();
    expect(effectValue(undefined, "auto_daily_gacha")).toBeNull();
  });

  it("parses effects stored as an array or as a JSON string, and tolerates garbage", () => {
    const effects = [{ type: "auto_janken_fate", value: 1 }];
    expect(parseEffects(effects)).toBe(effects);
    expect(parseEffects(JSON.stringify(effects))).toEqual(effects);
    expect(parseEffects("{{{not-json")).toEqual([]);
    expect(parseEffects('{"type":"x"}')).toEqual([]);
    expect(parseEffects(null)).toEqual([]);
  });
});

describe("SubscriptionService.resolveActive", () => {
  const now = new Date("2026-09-16T12:00:00Z");
  const day = 86400000;
  const row = (key: string, startOffsetMs: number, endOffsetMs: number) => ({
    subscribe_card_key: key,
    start_at: new Date(+now + startOffsetMs),
    end_at: new Date(+now + endOffsetMs),
  });

  it("returns nothing paused when only month is active (no Plus present)", () => {
    const rows = [row("month", -day, day)];
    const result = SubscriptionService.resolveActive(rows, now);
    expect(result).toEqual([
      expect.objectContaining({
        subscribe_card_key: "month",
        paused: false,
        supersededByEndAt: null,
      }),
    ]);
  });

  it("marks month as paused when month_plus is concurrently active, and does not touch end_at", () => {
    const rows = [row("month", -day, day), row("month_plus", -1, day * 2)];
    const result = SubscriptionService.resolveActive(rows, now);
    const month = result.find(r => r.subscribe_card_key === "month");
    const plus = result.find(r => r.subscribe_card_key === "month_plus");
    expect(month?.paused).toBe(true);
    expect(month?.end_at).toEqual(new Date(+now + day)); // 倒數不受影響
    expect(month?.supersededByEndAt).toEqual(new Date(+now + day * 2));
    expect(plus?.paused).toBe(false);
  });

  it("never pauses season — season stacks with Plus per existing promise", () => {
    const rows = [row("season", -day, day), row("month_plus", -1, day)];
    const result = SubscriptionService.resolveActive(rows, now);
    const season = result.find(r => r.subscribe_card_key === "season");
    expect(season?.paused).toBe(false);
    expect(season?.supersededByEndAt).toBeNull();
  });

  it("excludes rows outside the half-open [start_at, end_at) boundary", () => {
    const rows = [
      row("month", -day, 0), // end_at === now → excluded (upper bound exclusive)
      row("season", 0, day), // start_at === now → included (lower bound inclusive)
      row("month_plus", day, day * 2), // starts in the future → excluded
    ];
    const result = SubscriptionService.resolveActive(rows, now);
    expect(result.map(r => r.subscribe_card_key)).toEqual(["season"]);
  });

  it("month is not paused once its overriding Plus has expired", () => {
    const rows = [row("month", -day, day), row("month_plus", -day * 2, -1)];
    const result = SubscriptionService.resolveActive(rows, now);
    const month = result.find(r => r.subscribe_card_key === "month");
    expect(month?.paused).toBe(false);
  });

  it("returns an empty array for an empty/nullish input", () => {
    expect(SubscriptionService.resolveActive([], now)).toEqual([]);
    expect(SubscriptionService.resolveActive(undefined, now)).toEqual([]);
  });
});

describe("SubscriptionService.convertDurationByPrice", () => {
  const day = 86400000;

  it("converts remaining month time to Plus time at the current 30/60 = 1/2 ratio", () => {
    // 月卡剩 10 天折算進 Plus：10 天 × (30/60) = 5 天。
    expect(SubscriptionService.convertDurationByPrice(10 * day, 30, 60)).toBe(5 * day);
  });

  it("converts month duration into Plus at the same ratio when Plus absorbs month", () => {
    // 月卡整段 30 天折算進 Plus：30 天 × (30/60) = 15 天。
    expect(SubscriptionService.convertDurationByPrice(30 * day, 30, 60)).toBe(15 * day);
  });

  it("is precise to the millisecond (no rounding)", () => {
    // 1 天 × (30/60) = 12 小時整；換一個不整除的例子驗證真的沒有四捨五入。
    expect(SubscriptionService.convertDurationByPrice(day, 30, 60)).toBe(12 * 60 * 60 * 1000);
    expect(SubscriptionService.convertDurationByPrice(1000, 1, 3)).toBeCloseTo(333.333, 2);
  });

  it("returns 0 when the remaining duration is zero or negative (already expired / exactly due)", () => {
    expect(SubscriptionService.convertDurationByPrice(0, 30, 60)).toBe(0);
    expect(SubscriptionService.convertDurationByPrice(-1, 30, 60)).toBe(0);
  });

  it("returns 0 when either price is missing, zero, or negative (fail closed)", () => {
    expect(SubscriptionService.convertDurationByPrice(10 * day, 0, 60)).toBe(0);
    expect(SubscriptionService.convertDurationByPrice(10 * day, 30, 0)).toBe(0);
    expect(SubscriptionService.convertDurationByPrice(10 * day, null, 60)).toBe(0);
    expect(SubscriptionService.convertDurationByPrice(10 * day, 30, undefined)).toBe(0);
    expect(SubscriptionService.convertDurationByPrice(10 * day, -30, 60)).toBe(0);
  });

  it("bulk pricing (5-pack, both at the same 8% discount) keeps the ratio unchanged", () => {
    // 五張裝：月卡 120/5=24、Plus 240/5=48 —— 比例仍是 1/2。
    expect(SubscriptionService.convertDurationByPrice(10 * day, 24, 48)).toBe(5 * day);
  });
});

describe("SubscriptionService.keysSupersededBy / supersedingKeysOf", () => {
  it("keysSupersededBy(month_plus) → [month]; season is never a value in SUPERSEDED_BY", () => {
    expect(SubscriptionService.keysSupersededBy("month_plus")).toEqual(["month"]);
    expect(SubscriptionService.keysSupersededBy("season")).toEqual([]);
  });

  it("supersedingKeysOf(month) → [month_plus]; season has no superseding key", () => {
    expect(SubscriptionService.supersedingKeysOf("month")).toEqual(["month_plus"]);
    expect(SubscriptionService.supersedingKeysOf("season")).toEqual([]);
  });
});
