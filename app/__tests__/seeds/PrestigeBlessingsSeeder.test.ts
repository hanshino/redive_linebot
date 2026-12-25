import * as Seeder from "../../seeds/PrestigeBlessingsSeeder";

const rowsById = () => new Map(Seeder.buildRows().map(r => [r.id, r] as const));

describe("PrestigeBlessingsSeeder", () => {
  it("produces exactly 7 blessings with ids 1-7", () => {
    const rows = Seeder.buildRows();
    expect(rows).toHaveLength(7);
    expect(rows.map(r => r.id)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it("has expected slugs", () => {
    const rows = Seeder.buildRows();
    expect(rows.map(r => r.slug)).toEqual([
      "language_gift",
      "swift_tongue",
      "ember_afterglow",
      "whispering",
      "rhythm_spring",
      "star_guard",
      "greenhouse",
    ]);
  });

  it("encodes effect_meta as JSON string per spec", () => {
    const byId = rowsById();

    expect(JSON.parse(byId.get(1)?.effect_meta ?? "null")).toEqual({
      type: "per_msg_xp_multiplier",
      value: 0.08,
    });
    expect(JSON.parse(byId.get(2)?.effect_meta ?? "null")).toEqual({
      type: "cooldown_threshold_shift",
      from: 6,
      to: 5,
    });
    expect(JSON.parse(byId.get(3)?.effect_meta ?? "null")).toEqual({
      type: "cooldown_tier_override",
      tiers: { "0-1": 0.1, "1-2": 0.3 },
    });
    expect(JSON.parse(byId.get(4)?.effect_meta ?? "null")).toEqual({
      type: "diminish_tier_expand",
      tier: "0-400",
      to: 600,
    });
    expect(JSON.parse(byId.get(5)?.effect_meta ?? "null")).toEqual({
      type: "diminish_tier_expand",
      tier: "400-1000",
      to: 1200,
    });
    expect(JSON.parse(byId.get(6)?.effect_meta ?? "null")).toEqual({
      type: "group_bonus_slope",
      value: 0.025,
    });
    expect(JSON.parse(byId.get(7)?.effect_meta ?? "null")).toEqual({
      type: "small_group_multiplier",
      threshold: 10,
      value: 1.3,
    });
  });
});
