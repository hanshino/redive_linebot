// AutoPreference handlers and the LINE command — unit tests invoking handlers with fake req/res.

import type { Request, Response } from "express";
import * as UserAutoPreferenceModule from "../../../model/user/UserAutoPreference";
import type { UserAutoPreferenceRow } from "../../../model/user/UserAutoPreference";
import * as SubscriptionServiceModule from "../../../service/subscription/SubscriptionService";
import * as GachaServiceModule from "../../../service/gacha/GachaService";
import * as StoneLedgerModule from "../../../service/stone/StoneLedger";
import * as GachaBannerModule from "../../../model/gacha/GachaBanner";
import type { GachaBannerWithCharacters } from "../../../model/gacha/GachaBanner";
import * as WorldBossAttackServiceModule from "../../../service/worldboss/WorldBossAttackService";
import type { Loadout } from "../../../service/worldboss/WorldBossAttackService";
import * as handlers from "../../../handler/user/AutoPreferenceHandler";
import * as controller from "../AutoPreferenceController";
import * as SubscribeUser from "../../../model/subscription/SubscribeUser";
import type { SubscribeUserRow } from "../../../model/subscription/SubscribeUser";
import { mysql } from "../../../util/mysql";
import { partial, stub } from "../../../../__tests__/helpers/partial";

jest.mock("../../../model/user/UserAutoPreference", () => ({
  // The settings UPSERT runs for real, so its SQL reaches the mysql mock.
  upsertSettings: jest.requireActual<typeof UserAutoPreferenceModule>(
    "../../../model/user/UserAutoPreference"
  ).upsertSettings,
  findByUserId: jest.fn(),
  lockByUserId: jest.fn(),
  updateByUserId: jest.fn(),
  create: jest.fn(),
}));
jest.mock("../../../service/subscription/SubscriptionService", () => ({
  hasEffect: jest.fn(),
}));
jest.mock("../../../service/gacha/GachaService", () => ({
  getRemainingDailyQuota: jest.fn(),
  resolveCost: jest.fn(
    (pickup: boolean, ensure: boolean, europe: boolean, banner?: { cost: number }) => {
      if (pickup) return { amount: 1500, note: "" };
      if (ensure) return { amount: 3000, note: "" };
      if (europe) return { amount: banner && banner.cost > 0 ? banner.cost : 10000, note: "" };
      return { amount: 0, note: "" };
    }
  ),
}));
jest.mock("../../../service/stone/StoneLedger", () => ({
  getBalance: jest.fn(),
}));
jest.mock("../../../model/gacha/GachaBanner", () => ({
  getActiveBannersWithCharacters: jest.fn(),
}));
jest.mock("../../../service/worldboss/WorldBossAttackService", () => ({
  getLoadout: jest.fn(),
}));

const UserAutoPreference = jest.mocked(UserAutoPreferenceModule);
const SubscriptionService = jest.mocked(SubscriptionServiceModule);
const GachaService = jest.mocked(GachaServiceModule);
const StoneLedger = jest.mocked(StoneLedgerModule);
const GachaBanner = jest.mocked(GachaBannerModule);
const WorldBossAttackService = jest.mocked(WorldBossAttackServiceModule);

// A query reaches the mocked knex as mysql.raw(sql, params).
const raw = jest.mocked(mysql.raw);

function firstQuery(): [sql: string, params: unknown[]] {
  const [sql, params] = raw.mock.calls[0] ?? [];
  if (sql === undefined || !Array.isArray(params)) throw new Error("no query was run");
  return [sql, params];
}

function mockRes() {
  return Object.assign(partial<Response>({}), {
    status: jest.fn().mockReturnThis(),
    json: jest.fn().mockReturnThis(),
  });
}

describe("Plus-only match preferences (mocked IO, real eligibility)", () => {
  const now = new Date("2026-09-16T12:00:00Z");
  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers().setSystemTime(now);
    raw.mockResolvedValue([[{ id: 1 }]]); // the user row lock
    UserAutoPreference.lockByUserId.mockResolvedValue(
      partial<UserAutoPreferenceRow>({
        auto_match_enabled: 1,
        auto_match_bet_enabled: 1,
      })
    );
    jest.spyOn(SubscribeUser, "lockAllByUser").mockResolvedValue([]);
    jest.spyOn(SubscribeUser, "findAllByUser").mockResolvedValue([]);
  });
  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  test.each(["setMatchPreference", "setMatchBetPreference"] as const)(
    "%s gates both independent opt-ins",
    async handler => {
      for (const key of ["month", "season", "month_plus"]) {
        jest.mocked(SubscribeUser.lockAllByUser).mockResolvedValue(
          partial<SubscribeUserRow[]>([
            {
              subscribe_card_key: key,
              start_at: now,
              end_at: new Date(now.getTime() + 1),
            },
          ])
        );
        UserAutoPreference.updateByUserId.mockClear();
        const res = mockRes();
        await handlers[handler](
          partial<Request>({
            profile: { userId: "Uabc" },
            body: { enabled: true, acknowledged: true },
          }),
          res
        );
        if (key === "month_plus") {
          expect(res.status).not.toHaveBeenCalled();
          expect(UserAutoPreference.updateByUserId).toHaveBeenCalledTimes(1);
          expect(Object.keys(UserAutoPreference.updateByUserId.mock.calls[0]?.[1] ?? {})).toEqual(
            handler === "setMatchPreference"
              ? ["auto_match_enabled", "auto_match_generation"]
              : ["auto_match_bet_enabled", "auto_match_bet_generation"]
          );
        } else {
          expect(res.status).toHaveBeenCalledWith(403);
          expect(UserAutoPreference.updateByUserId).not.toHaveBeenCalled();
        }
      }
    }
  );

  test.each(["setMatchPreference", "setMatchBetPreference"] as const)(
    "%s allows ineligible opt-out",
    async handler => {
      const res = mockRes();
      await handlers[handler](
        partial<Request>({ profile: { userId: "Uabc" }, body: { enabled: false } }),
        res
      );
      expect(res.status).not.toHaveBeenCalled();
      expect(UserAutoPreference.updateByUserId).toHaveBeenCalledTimes(1);
    }
  );

  test("expired Plus retains preference but is ineffective", async () => {
    jest
      .mocked(SubscribeUser.findAllByUser)
      .mockResolvedValue(
        partial<SubscribeUserRow[]>([
          { subscribe_card_key: "month_plus", start_at: new Date(now.getTime() - 1), end_at: now },
        ])
      );
    UserAutoPreference.findByUserId.mockResolvedValue(
      partial<UserAutoPreferenceRow>({ auto_match_enabled: 1 })
    );
    const res = mockRes();
    await handlers.getMatchPreference(partial<Request>({ profile: { userId: "Uabc" } }), res);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ enabled: true, eligible: false, effective: false })
    );
  });
});

describe("AutoPreferenceController", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    raw.mockResolvedValue([]);
    // Defaults for the newly-added gacha_context lookup — each test may override.
    GachaService.getRemainingDailyQuota.mockResolvedValue({ total: 2, used: 0, remaining: 2 });
    StoneLedger.getBalance.mockResolvedValue(5000);
    GachaBanner.getActiveBannersWithCharacters.mockResolvedValue([]);
    // Defaults for the newly-added world_boss_context lookup.
    WorldBossAttackService.getLoadout.mockResolvedValue(
      partial<Loadout>({
        jobKey: "adventurer",
        level: 1,
        costs: { standardCost: 10, skillCost: 8, skillName: "奮力揮擊" },
      })
    );
  });

  describe("GET /api/auto-preference", () => {
    it("returns 401 when profile is missing", async () => {
      const res = mockRes();
      await handlers.getPreference(partial<Request>({}), res);
      expect(res.status).toHaveBeenCalledWith(401);
      expect(res.json).toHaveBeenCalledWith({ error: "unauthenticated" });
    });

    it("returns preference + entitlement flags + gacha_context", async () => {
      UserAutoPreference.findByUserId.mockResolvedValue(
        partial<UserAutoPreferenceRow>({
          user_id: "Uabc",
          auto_daily_gacha: 1,
          auto_daily_gacha_mode: "ensure",
          auto_janken_fate: 0,
        })
      );
      SubscriptionService.hasEffect.mockImplementation((_userId, effect) =>
        Promise.resolve(effect === "auto_daily_gacha")
      );

      const res = mockRes();
      await handlers.getPreference(partial<Request>({ profile: { userId: "Uabc" } }), res);

      expect(res.json).toHaveBeenCalledWith({
        auto_daily_gacha: 1,
        auto_daily_gacha_mode: "ensure",
        auto_janken_fate: 0,
        auto_janken_fate_with_bet: 0,
        auto_world_boss: 1,
        auto_world_boss_mode: "standard",
        entitlements: {
          auto_daily_gacha: true,
          auto_janken_fate: false,
          auto_janken_fate_with_bet: false,
          auto_world_boss: false,
        },
        gacha_context: {
          stone_balance: 5000,
          daily_quota: { total: 2, used: 0, remaining: 2 },
          costs: { normal: 0, pickup: 1500, ensure: 3000, europe: 10000 },
          europe_banner_active: false,
        },
        world_boss_context: {
          daily_cost_limit: 100,
          standard_cost: 10,
          skill_cost: 8,
          skill_name: "奮力揮擊",
        },
      });
    });

    it("returns zeros + mode='normal' + false entitlements when user has no preference row", async () => {
      UserAutoPreference.findByUserId.mockResolvedValue(undefined);
      SubscriptionService.hasEffect.mockResolvedValue(false);

      const res = mockRes();
      await handlers.getPreference(partial<Request>({ profile: { userId: "Unew" } }), res);

      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          auto_daily_gacha: 0,
          auto_daily_gacha_mode: "normal",
          auto_janken_fate: 0,
          auto_janken_fate_with_bet: 0,
          auto_world_boss: 1,
          auto_world_boss_mode: "standard",
          entitlements: {
            auto_daily_gacha: false,
            auto_janken_fate: false,
            auto_janken_fate_with_bet: false,
            auto_world_boss: false,
          },
        })
      );
    });

    it("reports europe_banner_active=true and uses banner.cost when active europe banner has cost > 0", async () => {
      UserAutoPreference.findByUserId.mockResolvedValue(undefined);
      SubscriptionService.hasEffect.mockResolvedValue(false);
      GachaBanner.getActiveBannersWithCharacters.mockResolvedValue(
        partial<GachaBannerWithCharacters[]>([
          { id: 1, type: "europe", cost: 7777, characterIds: [] },
        ])
      );

      const res = mockRes();
      await handlers.getPreference(partial<Request>({ profile: { userId: "Uabc" } }), res);

      const payload = res.json.mock.calls[0][0];
      expect(payload.gacha_context.europe_banner_active).toBe(true);
      expect(payload.gacha_context.costs.europe).toBe(7777);
    });

    it("falls back to config europe_cost when banner cost is 0/missing", async () => {
      UserAutoPreference.findByUserId.mockResolvedValue(undefined);
      SubscriptionService.hasEffect.mockResolvedValue(false);
      GachaBanner.getActiveBannersWithCharacters.mockResolvedValue(
        partial<GachaBannerWithCharacters[]>([{ id: 1, type: "europe", cost: 0, characterIds: [] }])
      );

      const res = mockRes();
      await handlers.getPreference(partial<Request>({ profile: { userId: "Uabc" } }), res);

      const payload = res.json.mock.calls[0][0];
      expect(payload.gacha_context.europe_banner_active).toBe(true);
      expect(payload.gacha_context.costs.europe).toBe(10000);
    });

    it("coerces invalid stored mode value back to 'normal'", async () => {
      UserAutoPreference.findByUserId.mockResolvedValue(
        partial<UserAutoPreferenceRow>({
          user_id: "Uabc",
          auto_daily_gacha: 1,
          auto_daily_gacha_mode: stub("garbage"),
          auto_janken_fate: 0,
        })
      );
      SubscriptionService.hasEffect.mockResolvedValue(true);

      const res = mockRes();
      await handlers.getPreference(partial<Request>({ profile: { userId: "Uabc" } }), res);

      const payload = res.json.mock.calls[0][0];
      expect(payload.auto_daily_gacha_mode).toBe("normal");
    });
  });

  describe("PUT /api/auto-preference", () => {
    beforeEach(() => {
      UserAutoPreference.findByUserId.mockResolvedValue(
        partial<UserAutoPreferenceRow>({
          user_id: "Uabc",
          auto_daily_gacha: 0,
          auto_daily_gacha_mode: "normal",
          auto_janken_fate: 0,
        })
      );
    });

    it("rejects flipping a flag to 1 without entitlement (returns 403)", async () => {
      SubscriptionService.hasEffect.mockResolvedValue(false);
      const res = mockRes();
      await handlers.setPreference(
        partial<Request>({ profile: { userId: "Uabc" }, body: { auto_daily_gacha: 1 } }),
        res
      );
      expect(res.status).toHaveBeenCalledWith(403);
      expect(res.json).toHaveBeenCalledWith({
        error: "entitlement_missing",
        field: "auto_daily_gacha",
      });
      expect(raw).not.toHaveBeenCalled();
    });

    it("flipping to 0 is always allowed (opt-out no entitlement required)", async () => {
      SubscriptionService.hasEffect.mockResolvedValue(false);
      const res = mockRes();
      await handlers.setPreference(
        partial<Request>({ profile: { userId: "Uabc" }, body: { auto_daily_gacha: 0 } }),
        res
      );
      expect(raw).toHaveBeenCalledTimes(1);
      expect(res.status).not.toHaveBeenCalledWith(403);
    });

    it("happy path: entitled + flag=1 → UPSERT with body args, token userId used", async () => {
      SubscriptionService.hasEffect.mockResolvedValue(true);
      UserAutoPreference.findByUserId.mockResolvedValue(
        partial<UserAutoPreferenceRow>({
          user_id: "Uabc",
          auto_daily_gacha: 1,
          auto_daily_gacha_mode: "normal",
          auto_janken_fate: 0,
        })
      );
      const res = mockRes();
      await handlers.setPreference(
        partial<Request>({
          profile: { userId: "Uabc" },
          body: { auto_daily_gacha: 1, user_id: "Udifferent" }, // body user_id ignored
        }),
        res
      );
      expect(raw).toHaveBeenCalledTimes(1);
      const [sql, args] = firstQuery();
      expect(sql).toMatch(/insert into `user_auto_preference`/);
      expect(args[0]).toBe("Uabc"); // NOT "Udifferent"
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({ auto_daily_gacha: 1, auto_janken_fate: 0 })
      );
    });

    it("empty body returns current preference without UPSERT", async () => {
      SubscriptionService.hasEffect.mockResolvedValue(true);
      const res = mockRes();
      await handlers.setPreference(
        partial<Request>({ profile: { userId: "Uabc" }, body: {} }),
        res
      );
      expect(raw).not.toHaveBeenCalled();
      expect(res.json).toHaveBeenCalled();
    });

    it("accepts valid auto_daily_gacha_mode and persists it via UPSERT", async () => {
      SubscriptionService.hasEffect.mockResolvedValue(true);
      UserAutoPreference.findByUserId.mockResolvedValue(
        partial<UserAutoPreferenceRow>({
          user_id: "Uabc",
          auto_daily_gacha: 0,
          auto_daily_gacha_mode: "ensure",
          auto_janken_fate: 0,
        })
      );
      const res = mockRes();
      await handlers.setPreference(
        partial<Request>({
          profile: { userId: "Uabc" },
          body: { auto_daily_gacha_mode: "ensure" },
        }),
        res
      );
      expect(raw).toHaveBeenCalledTimes(1);
      const [sql, args] = firstQuery();
      // Column order in INSERT is fixed: user_id, auto_daily_gacha, mode, janken, with_bet,
      // auto_world_boss, auto_world_boss_mode.
      expect(sql).toMatch(/auto_daily_gacha_mode/);
      expect(args[2]).toBe("ensure");
      // COALESCE slot for mode should also carry the new value (not null)
      expect(args[8]).toBe("ensure");
      const payload = res.json.mock.calls[0][0];
      expect(payload.auto_daily_gacha_mode).toBe("ensure");
    });

    it("rejects unknown mode with 400 invalid_mode", async () => {
      SubscriptionService.hasEffect.mockResolvedValue(true);
      const res = mockRes();
      await handlers.setPreference(
        partial<Request>({
          profile: { userId: "Uabc" },
          body: { auto_daily_gacha_mode: "legendary" },
        }),
        res
      );
      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({
        error: "invalid_mode",
        field: "auto_daily_gacha_mode",
      });
      expect(raw).not.toHaveBeenCalled();
    });

    it("mode change does NOT require auto_daily_gacha entitlement (toggle gate already covers it)", async () => {
      // User dropped their subscription but still sends a mode change while the toggle is 0.
      SubscriptionService.hasEffect.mockResolvedValue(false);
      const res = mockRes();
      await handlers.setPreference(
        partial<Request>({
          profile: { userId: "Uabc" },
          body: { auto_daily_gacha_mode: "pickup" },
        }),
        res
      );
      expect(res.status).not.toHaveBeenCalledWith(403);
      expect(raw).toHaveBeenCalledTimes(1);
    });

    it("sending only mode (no flags) still triggers UPSERT and keeps other flags via COALESCE null", async () => {
      SubscriptionService.hasEffect.mockResolvedValue(true);
      const res = mockRes();
      await handlers.setPreference(
        partial<Request>({
          profile: { userId: "Uabc" },
          body: { auto_daily_gacha_mode: "europe" },
        }),
        res
      );
      const args = firstQuery()[1];
      // COALESCE null for flags → keep existing values. Column order:
      // [0]user_id [1]gacha [2]mode [3]janken [4]with_bet [5]world_boss [6]world_boss_mode
      // [7]COALESCE(gacha) [8]COALESCE(mode) [9]COALESCE(janken) [10]COALESCE(with_bet)
      // [11]COALESCE(world_boss) [12]COALESCE(world_boss_mode)
      expect(args[7]).toBeNull(); // auto_daily_gacha COALESCE slot
      expect(args[9]).toBeNull(); // auto_janken_fate COALESCE slot
      expect(args[10]).toBeNull(); // auto_janken_fate_with_bet COALESCE slot
      expect(args[11]).toBeNull(); // auto_world_boss COALESCE slot
      expect(args[12]).toBeNull(); // auto_world_boss_mode COALESCE slot
      // Mode COALESCE slot must carry the new value
      expect(args[8]).toBe("europe");
    });
  });

  describe("auto_world_boss（Plus 專屬，預設開啟）", () => {
    it("no preference row at all → auto_world_boss defaults to 1, mode defaults to standard", async () => {
      UserAutoPreference.findByUserId.mockResolvedValue(undefined);
      SubscriptionService.hasEffect.mockResolvedValue(false);
      const res = mockRes();
      await handlers.getPreference(partial<Request>({ profile: { userId: "Ufresh" } }), res);
      const payload = res.json.mock.calls[0][0];
      expect(payload.auto_world_boss).toBe(1);
      expect(payload.auto_world_boss_mode).toBe("standard");
    });

    it("a pre-existing row from before this feature (auto_world_boss undefined) also defaults to 1", async () => {
      // Simulates a row inserted before the migration's DEFAULT took effect on this column
      // in application code — the row exists but the field is missing/undefined, not 0.
      UserAutoPreference.findByUserId.mockResolvedValue(
        partial<UserAutoPreferenceRow>({
          user_id: "Uold",
          auto_daily_gacha: 0,
          auto_daily_gacha_mode: "normal",
          auto_janken_fate: 0,
          auto_janken_fate_with_bet: 0,
        })
      );
      SubscriptionService.hasEffect.mockResolvedValue(false);
      const res = mockRes();
      await handlers.getPreference(partial<Request>({ profile: { userId: "Uold" } }), res);
      const payload = res.json.mock.calls[0][0];
      expect(payload.auto_world_boss).toBe(1);
    });

    it("only an explicit auto_world_boss=0 row is reported as disabled", async () => {
      UserAutoPreference.findByUserId.mockResolvedValue(
        partial<UserAutoPreferenceRow>({
          user_id: "Uoff",
          auto_world_boss: 0,
          auto_world_boss_mode: "skill",
        })
      );
      SubscriptionService.hasEffect.mockResolvedValue(true);
      const res = mockRes();
      await handlers.getPreference(partial<Request>({ profile: { userId: "Uoff" } }), res);
      const payload = res.json.mock.calls[0][0];
      expect(payload.auto_world_boss).toBe(0);
      expect(payload.auto_world_boss_mode).toBe("skill");
    });

    it("entitlements.auto_world_boss reflects SubscriptionService.hasEffect('auto_world_boss')", async () => {
      SubscriptionService.hasEffect.mockImplementation((_userId, effect) =>
        Promise.resolve(effect === "auto_world_boss")
      );
      const res = mockRes();
      await handlers.getPreference(partial<Request>({ profile: { userId: "Uabc" } }), res);
      const payload = res.json.mock.calls[0][0];
      expect(payload.entitlements.auto_world_boss).toBe(true);
      expect(payload.entitlements.auto_daily_gacha).toBe(false);
    });

    it("world_boss_context surfaces per-user standard/skill cost from the player's loadout", async () => {
      WorldBossAttackService.getLoadout.mockResolvedValue(
        partial<Loadout>({
          jobKey: "swordman",
          level: 8,
          costs: { standardCost: 7, skillCost: 7, skillName: "震地斬擊" },
        })
      );

      const res = mockRes();
      await handlers.getPreference(partial<Request>({ profile: { userId: "Uabc" } }), res);

      expect(WorldBossAttackService.getLoadout).toHaveBeenCalledWith("Uabc");
      const payload = res.json.mock.calls[0][0];
      expect(payload.world_boss_context).toEqual({
        daily_cost_limit: 100,
        standard_cost: 7,
        skill_cost: 7,
        skill_name: "震地斬擊",
      });
    });

    it("world_boss_context degrades to null (not a thrown error) when the lookup fails", async () => {
      WorldBossAttackService.getLoadout.mockRejectedValue(new Error("db down"));
      const res = mockRes();
      await handlers.getPreference(partial<Request>({ profile: { userId: "Uabc" } }), res);
      const payload = res.json.mock.calls[0][0];
      expect(payload.world_boss_context).toBeNull();
      expect(res.status).not.toHaveBeenCalledWith(500);
    });

    it("setPreference rejects auto_world_boss=1 without entitlement (403 entitlement_missing)", async () => {
      SubscriptionService.hasEffect.mockResolvedValue(false);
      const res = mockRes();
      await handlers.setPreference(
        partial<Request>({ profile: { userId: "Uabc" }, body: { auto_world_boss: 1 } }),
        res
      );
      expect(res.status).toHaveBeenCalledWith(403);
      expect(res.json).toHaveBeenCalledWith({
        error: "entitlement_missing",
        field: "auto_world_boss",
      });
      expect(raw).not.toHaveBeenCalled();
    });

    it("setPreference allows turning auto_world_boss off without entitlement", async () => {
      SubscriptionService.hasEffect.mockResolvedValue(false);
      const res = mockRes();
      await handlers.setPreference(
        partial<Request>({ profile: { userId: "Uabc" }, body: { auto_world_boss: 0 } }),
        res
      );
      expect(res.status).not.toHaveBeenCalledWith(403);
      expect(raw).toHaveBeenCalledTimes(1);
    });

    it("setPreference accepts auto_world_boss_mode='skill' and persists it", async () => {
      SubscriptionService.hasEffect.mockResolvedValue(true);
      const res = mockRes();
      await handlers.setPreference(
        partial<Request>({ profile: { userId: "Uabc" }, body: { auto_world_boss_mode: "skill" } }),
        res
      );
      expect(raw).toHaveBeenCalledTimes(1);
      const args = firstQuery()[1];
      expect(args[6]).toBe("skill"); // VALUES slot for auto_world_boss_mode
      expect(args[12]).toBe("skill"); // COALESCE slot for auto_world_boss_mode
    });

    it("setPreference rejects an unknown auto_world_boss_mode with 400 invalid_mode", async () => {
      SubscriptionService.hasEffect.mockResolvedValue(true);
      const res = mockRes();
      await handlers.setPreference(
        partial<Request>({
          profile: { userId: "Uabc" },
          body: { auto_world_boss_mode: "ultimate" },
        }),
        res
      );
      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({
        error: "invalid_mode",
        field: "auto_world_boss_mode",
      });
      expect(raw).not.toHaveBeenCalled();
    });

    it("new row created via UPSERT defaults auto_world_boss=1 / mode='standard' when unspecified", async () => {
      SubscriptionService.hasEffect.mockResolvedValue(true);
      const res = mockRes();
      await handlers.setPreference(
        partial<Request>({ profile: { userId: "Uabc" }, body: { auto_daily_gacha: 1 } }),
        res
      );
      const args = firstQuery()[1];
      expect(args[5]).toBe(1); // VALUES slot for auto_world_boss
      expect(args[6]).toBe("standard"); // VALUES slot for auto_world_boss_mode
    });
  });

  describe("GET /api/auto-history", () => {
    const historyQueries = () => raw.mock.calls.map(([sql]) => sql);
    const readsFrom = (table: string): unknown => expect.stringContaining(`from \`${table}\``);
    const limitOf = ([sql, params]: (typeof raw.mock.calls)[number]): unknown => {
      expect(sql).toMatch(/limit \?$/);
      return Array.isArray(params) ? params.at(-1) : params;
    };

    it("returns 401 when profile is missing", async () => {
      const res = mockRes();
      await handlers.getHistory(partial<Request>({ query: {} }), res);
      expect(res.status).toHaveBeenCalledWith(401);
    });

    it("caps limit at 100 even when query.limit is 500", async () => {
      const res = mockRes();
      await handlers.getHistory(
        partial<Request>({ profile: { userId: "Uabc" }, query: { limit: "500", type: "gacha" } }),
        res
      );
      expect(raw.mock.calls.map(limitOf)).toEqual([100]);
    });

    it("defaults to limit=30 when query.limit is missing", async () => {
      const res = mockRes();
      await handlers.getHistory(
        partial<Request>({ profile: { userId: "Uabc" }, query: { type: "gacha" } }),
        res
      );
      expect(raw.mock.calls.map(limitOf)).toEqual([30]);
    });

    it("type=gacha queries only auto_gacha_job_log", async () => {
      const res = mockRes();
      await handlers.getHistory(
        partial<Request>({ profile: { userId: "Uabc" }, query: { type: "gacha" } }),
        res
      );
      const calls = historyQueries();
      expect(calls).toContainEqual(readsFrom("auto_gacha_job_log"));
      expect(calls).not.toContainEqual(readsFrom("janken_auto_fate_log"));
    });

    it("type=janken queries only janken_auto_fate_log", async () => {
      const res = mockRes();
      await handlers.getHistory(
        partial<Request>({ profile: { userId: "Uabc" }, query: { type: "janken" } }),
        res
      );
      const calls = historyQueries();
      expect(calls).toContainEqual(readsFrom("janken_auto_fate_log"));
      expect(calls).not.toContainEqual(readsFrom("auto_gacha_job_log"));
    });

    it("type=worldboss reads auto_world_boss_job_log and maps each night", async () => {
      raw.mockResolvedValueOnce([
        [
          {
            run_date: "2026-12-12",
            hits: 5,
            skill_hits: 2,
            cost_spent: 96,
            created_at: "2026-12-12T15:30:00Z",
          },
        ],
      ]);
      const res = mockRes();
      await handlers.getHistory(
        partial<Request>({ profile: { userId: "Uabc" }, query: { type: "worldboss" } }),
        res
      );
      const calls = historyQueries();
      expect(calls).toContainEqual(readsFrom("auto_world_boss_job_log"));
      expect(calls).not.toContainEqual(readsFrom("auto_gacha_job_log"));
      expect(res.json.mock.calls[0][0].items).toEqual([
        {
          type: "worldboss",
          occurred_at: "2026-12-12T15:30:00Z",
          status: "success",
          summary: { run_date: "2026-12-12", hits: 5, skill_hits: 2, cost_spent: 96 },
        },
      ]);
    });
  });

  describe("showAutoSettings (LINE command)", () => {
    it("replies a Flex bubble with URI action pointing at /auto/settings", async () => {
      process.env["LINE_LIFF_TALL_ID"] = "1234567890-abc";
      const context = { replyFlex: jest.fn().mockResolvedValue(undefined) };
      await controller.showAutoSettings(context);
      expect(context.replyFlex).toHaveBeenCalledTimes(1);
      const [altText, bubble] = context.replyFlex.mock.calls[0];
      expect(altText).toBe("自動設定");
      expect(bubble.type).toBe("bubble");
      expect(bubble.body.action.type).toBe("uri");
      expect(bubble.body.action.uri).toContain("/auto/settings");
    });
  });
});
