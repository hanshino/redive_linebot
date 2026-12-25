// AutoWorldBossAttack cron — unit tests covering target picking (lowest HP),
// quota-authoritative spending (remaining only, ignoring manual usage already made),
// skill→standard fallback, ROUND_CLEARED re-pick, DAILY_LIMIT_EXCEEDED per-user stop,
// NO_ACTIVE_SEASON batch abort, and ineligible-user skip.

import { partial } from "../../__tests__/helpers/partial";
import * as AutoWorldBossAttack from "../../bin/AutoWorldBossAttack";
import * as WorldBossRoundModule from "../../src/model/worldboss/WorldBossRound";
import type { RoundWithBoss } from "../../src/model/worldboss/WorldBossRound";
import * as SubscriptionServiceModule from "../../src/service/subscription/SubscriptionService";
import * as AttackServiceModule from "../../src/service/worldboss/WorldBossAttackService";
import type { AttackOutcome, Loadout } from "../../src/service/worldboss/WorldBossAttackService";
import type { BatchCounters } from "../../src/service/worldboss/WorldBossAutoAttackService";
import * as BattleServiceModule from "../../src/service/worldboss/WorldBossBattleService";
import type { DailyCost } from "../../src/service/worldboss/WorldBossBattleService";
import * as SeasonServiceModule from "../../src/service/worldboss/WorldBossSeasonService";
import type { BattleStatus } from "../../src/service/worldboss/WorldBossSeasonService";
import { mysql } from "../../src/util/mysql";

jest.mock("config", () => {
  const store: Record<string, unknown> = {
    "worldboss.daily_cost_limit": 100,
  };
  return { get: jest.fn((key: string) => store[key]) };
});

jest.mock("../../src/service/subscription/SubscriptionService", () => ({
  hasEffect: jest.fn(),
  listUserIdsWithEffect: jest.fn(),
}));
jest.mock("../../src/service/worldboss/WorldBossSeasonService", () => ({
  getBattleStatus: jest.fn(),
}));
jest.mock("../../src/service/worldboss/WorldBossBattleService", () => ({
  getRemainingDailyCost: jest.fn(),
}));
jest.mock("../../src/service/worldboss/WorldBossAttackService", () => ({
  autoAttack: jest.fn(),
  getLoadout: jest.fn(),
}));
jest.mock("../../src/model/worldboss/WorldBossRound", () => ({
  listCurrentCycle: jest.fn(),
}));

const SubscriptionService = jest.mocked(SubscriptionServiceModule);
const SeasonService = jest.mocked(SeasonServiceModule);
const BattleService = jest.mocked(BattleServiceModule);
const AttackService = jest.mocked(AttackServiceModule);
const WorldBossRound = jest.mocked(WorldBossRoundModule);

type CurrentCycle = Awaited<ReturnType<typeof WorldBossRound.listCurrentCycle>>;

/** The first query sent to the database. */
function firstQuery(): [sql: string, params: readonly unknown[]] {
  const [sql, params]: unknown[] = jest.mocked(mysql.raw).mock.calls[0] ?? [];
  return [String(sql), Array.isArray(params) ? params : []];
}

/** Tonight's targets: who is entitled, and the preference rows that exist for them. */
function primeTargets(userIds: string[], preferences: object[] = []): void {
  SubscriptionService.listUserIdsWithEffect.mockResolvedValue(userIds);
  jest.mocked(mysql.raw).mockResolvedValueOnce([preferences]);
}

function round(
  id: number,
  currentHp: number,
  { clearedAt = null }: { clearedAt?: Date | null } = {}
): RoundWithBoss {
  return partial<RoundWithBoss>({ id, current_hp: String(currentHp), cleared_at: clearedAt });
}

function err(code: string): Error {
  return Object.assign(new Error(code), { code });
}

// jest.clearAllMocks() only clears call history, not queued .mockResolvedValueOnce()
// implementations — a test that queues 3 "once" values but only consumes 2 leaks the
// 3rd into the next test. Every mock that any test drives with "Once" chains must be
// fully .mockReset() between tests, not just .mockClear()'d.
function resetDomainMocks(): void {
  SubscriptionService.hasEffect.mockReset();
  SubscriptionService.listUserIdsWithEffect.mockReset().mockResolvedValue([]);
  jest.mocked(mysql.raw).mockReset().mockResolvedValue([]);
  AttackService.getLoadout.mockReset();
  AttackService.autoAttack.mockReset();
  BattleService.getRemainingDailyCost.mockReset();
  WorldBossRound.listCurrentCycle.mockReset();
  SeasonService.getBattleStatus.mockReset();
}

describe("AutoWorldBossAttack.pickLowestHpRound", () => {
  it("picks the uncleared round with the lowest current_hp", () => {
    const rounds = [round(1, 500), round(2, 100), round(3, 300)];
    expect(AutoWorldBossAttack.pickLowestHpRound(rounds)).toEqual(round(2, 100));
  });

  it("ignores cleared rounds even if their stored current_hp is stale/nonzero", () => {
    const rounds = [round(1, 50, { clearedAt: new Date() }), round(2, 200)];
    expect(AutoWorldBossAttack.pickLowestHpRound(rounds)).toEqual(round(2, 200));
  });

  it("ignores rounds already at 0 hp", () => {
    const rounds = [round(1, 0), round(2, 400)];
    expect(AutoWorldBossAttack.pickLowestHpRound(rounds)).toEqual(round(2, 400));
  });

  it("returns null when every round is cleared or 0 hp", () => {
    const rounds = [round(1, 0), round(2, 10, { clearedAt: new Date() })];
    expect(AutoWorldBossAttack.pickLowestHpRound(rounds)).toBeNull();
  });

  it("returns null for an empty/nullish rounds list", () => {
    expect(AutoWorldBossAttack.pickLowestHpRound([])).toBeNull();
    expect(AutoWorldBossAttack.pickLowestHpRound(undefined)).toBeNull();
  });
});

describe("AutoWorldBossAttack.attackForUser", () => {
  const SEASON_ID = 7;
  const target = { user_id: "Uworld", auto_world_boss_mode: "standard" };
  const counters = (): BatchCounters => ({
    hits: 0,
    usersAttacked: 0,
    usersSkipped: 0,
    usersFailed: 0,
  });

  beforeEach(() => {
    resetDomainMocks();
    SubscriptionService.hasEffect.mockResolvedValue(true);
    AttackService.getLoadout.mockResolvedValue(
      partial<Loadout>({
        jobKey: "adventurer",
        level: 5,
        costs: { standardCost: 10, skillCost: 8, skillName: "奮力揮擊" },
      })
    );
    WorldBossRound.listCurrentCycle.mockResolvedValue(
      partial<CurrentCycle>({ rounds: [round(1, 500), round(2, 100)] })
    );
    AttackService.autoAttack.mockResolvedValue(partial<AttackOutcome>({ result: {} }));
  });

  it("logs tonight's hits, skill hits and spent quota once the user is done", async () => {
    jest.mocked(mysql.raw).mockClear();
    AttackService.getLoadout.mockResolvedValue(
      partial<Loadout>({ costs: { standardCost: 10, skillCost: 8 } })
    );
    BattleService.getRemainingDailyCost
      .mockResolvedValueOnce(partial<DailyCost>({ remaining: 25 }))
      .mockResolvedValueOnce(partial<DailyCost>({ remaining: 17 }))
      .mockResolvedValueOnce(partial<DailyCost>({ remaining: 7 }));

    await AutoWorldBossAttack.attackForUser(
      { user_id: "Uworld", auto_world_boss_mode: "skill" },
      SEASON_ID,
      counters()
    );

    expect(mysql.raw).toHaveBeenCalledTimes(1);
    const [sql, params] = firstQuery();
    expect(sql).toContain("auto_world_boss_job_log");
    expect(params[0]).toBe("Uworld");
    expect(params.slice(2)).toEqual([2, 2, 16]);
  });

  it("writes no log row when nothing was attacked", async () => {
    jest.mocked(mysql.raw).mockClear();
    BattleService.getRemainingDailyCost.mockResolvedValue(partial<DailyCost>({ remaining: 3 }));
    await AutoWorldBossAttack.attackForUser(target, SEASON_ID, counters());
    expect(mysql.raw).not.toHaveBeenCalled();
  });

  it("skips a user who is no longer eligible when re-checked right before attacking", async () => {
    SubscriptionService.hasEffect.mockResolvedValue(false);
    const c = counters();
    const outcome = await AutoWorldBossAttack.attackForUser(target, SEASON_ID, c);
    expect(outcome).toEqual({ abortBatch: false });
    expect(AttackService.autoAttack).not.toHaveBeenCalled();
    expect(c.usersSkipped).toBe(1);
  });

  it("re-picks the lowest-hp uncleared round on every hit, spending the remaining daily quota only", async () => {
    // Remaining decreases as we go: 25 -> 15 -> 5 (below standardCost=10, stops).
    BattleService.getRemainingDailyCost
      .mockResolvedValueOnce(partial<DailyCost>({ remaining: 25 }))
      .mockResolvedValueOnce(partial<DailyCost>({ remaining: 15 }))
      .mockResolvedValueOnce(partial<DailyCost>({ remaining: 5 }));
    WorldBossRound.listCurrentCycle
      .mockResolvedValueOnce(partial<CurrentCycle>({ rounds: [round(1, 500), round(2, 100)] }))
      .mockResolvedValueOnce(partial<CurrentCycle>({ rounds: [round(1, 500), round(2, 80)] }));

    const c = counters();
    await AutoWorldBossAttack.attackForUser(target, SEASON_ID, c);

    expect(AttackService.autoAttack).toHaveBeenCalledTimes(2);
    expect(AttackService.autoAttack).toHaveBeenNthCalledWith(1, {
      userId: "Uworld",
      roundId: 2, // lowest hp round on first pick
      attackType: "standard",
    });
    expect(AttackService.autoAttack).toHaveBeenNthCalledWith(2, {
      userId: "Uworld",
      roundId: 2, // still lowest after the first hit dropped it further
      attackType: "standard",
    });
    expect(c.hits).toBe(2);
    expect(c.usersAttacked).toBe(1);
    // Only 3 quota checks: two successful hits, then the 25→15→5 check that stops the loop.
    expect(BattleService.getRemainingDailyCost).toHaveBeenCalledTimes(3);
  });

  it("stops entirely once remaining quota drops below the standard cost — ignores prior manual usage, only cares about what's left", async () => {
    // Whatever was used manually is already baked into "remaining" by BattleService —
    // this cron never reads "used", only "remaining".
    BattleService.getRemainingDailyCost.mockResolvedValueOnce(partial<DailyCost>({ remaining: 9 })); // < standardCost(10)
    const c = counters();
    await AutoWorldBossAttack.attackForUser(target, SEASON_ID, c);
    expect(AttackService.autoAttack).not.toHaveBeenCalled();
    expect(c.usersSkipped).toBe(1);
  });

  it("mode=skill uses skill attacks while quota covers the skill cost", async () => {
    const skillTarget = { user_id: "Uskill", auto_world_boss_mode: "skill" };
    AttackService.getLoadout.mockResolvedValue(
      partial<Loadout>({ costs: { standardCost: 10, skillCost: 15, skillName: "x" } })
    );
    BattleService.getRemainingDailyCost
      .mockResolvedValueOnce(partial<DailyCost>({ remaining: 20 }))
      .mockResolvedValueOnce(partial<DailyCost>({ remaining: 5 })); // < standardCost(10) too -> stop
    const c = counters();
    await AutoWorldBossAttack.attackForUser(skillTarget, SEASON_ID, c);

    expect(AttackService.autoAttack).toHaveBeenCalledTimes(1);
    expect(AttackService.autoAttack).toHaveBeenCalledWith(
      expect.objectContaining({ attackType: "skill" })
    );
  });

  it("mode=skill falls back to standard for the remaining hits once quota can't cover skill cost anymore", async () => {
    const skillTarget = { user_id: "Uskill", auto_world_boss_mode: "skill" };
    // skillCost=15, standardCost=10. remaining=20 covers skill; remaining=12 doesn't cover
    // skill but does cover standard; remaining=5 doesn't cover even standard -> stop.
    AttackService.getLoadout.mockResolvedValue(
      partial<Loadout>({ costs: { standardCost: 10, skillCost: 15, skillName: "x" } })
    );
    BattleService.getRemainingDailyCost
      .mockResolvedValueOnce(partial<DailyCost>({ remaining: 20 }))
      .mockResolvedValueOnce(partial<DailyCost>({ remaining: 12 }))
      .mockResolvedValueOnce(partial<DailyCost>({ remaining: 5 }));

    const c = counters();
    await AutoWorldBossAttack.attackForUser(skillTarget, SEASON_ID, c);

    expect(AttackService.autoAttack).toHaveBeenCalledTimes(2);
    expect(AttackService.autoAttack).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ attackType: "skill" })
    );
    expect(AttackService.autoAttack).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ attackType: "standard" })
    );
  });

  it("re-picks and retries (bounded) on ROUND_STALE / ROUND_CLEARED, then succeeds", async () => {
    BattleService.getRemainingDailyCost
      .mockResolvedValueOnce(partial<DailyCost>({ remaining: 30 }))
      .mockResolvedValueOnce(partial<DailyCost>({ remaining: 5 })); // stop after the one successful hit
    AttackService.autoAttack
      .mockRejectedValueOnce(err("ROUND_STALE"))
      .mockRejectedValueOnce(err("ROUND_CLEARED"))
      .mockResolvedValueOnce(partial<AttackOutcome>({ result: {} }));

    const c = counters();
    const outcome = await AutoWorldBossAttack.attackForUser(target, SEASON_ID, c);

    expect(outcome).toEqual({ abortBatch: false });
    expect(AttackService.autoAttack).toHaveBeenCalledTimes(3);
    expect(c.hits).toBe(1);
    expect(c.usersAttacked).toBe(1);
    expect(c.usersFailed).toBe(0);
  });

  it("gives up on this user (not the whole batch) once the retry bound is exhausted", async () => {
    BattleService.getRemainingDailyCost.mockResolvedValue(partial<DailyCost>({ remaining: 30 }));
    AttackService.autoAttack.mockRejectedValue(err("ROUND_STALE"));

    const c = counters();
    const outcome = await AutoWorldBossAttack.attackForUser(target, SEASON_ID, c);

    expect(outcome).toEqual({ abortBatch: false });
    expect(c.hits).toBe(0);
    expect(c.usersSkipped).toBe(1);
    // Bounded retry: not an infinite loop despite an infinitely-failing mock.
    expect(AttackService.autoAttack.mock.calls.length).toBeLessThanOrEqual(3);
  });

  it("DAILY_LIMIT_EXCEEDED stops this user only, batch continues (abortBatch: false)", async () => {
    BattleService.getRemainingDailyCost
      .mockResolvedValueOnce(partial<DailyCost>({ remaining: 30 }))
      .mockResolvedValueOnce(partial<DailyCost>({ remaining: 20 }));
    AttackService.autoAttack
      .mockResolvedValueOnce(partial<AttackOutcome>({ result: {} }))
      .mockRejectedValueOnce(err("DAILY_LIMIT_EXCEEDED"));

    const c = counters();
    const outcome = await AutoWorldBossAttack.attackForUser(target, SEASON_ID, c);

    expect(outcome).toEqual({ abortBatch: false });
    expect(c.hits).toBe(1);
    expect(c.usersAttacked).toBe(1);
    expect(c.usersFailed).toBe(0);
  });

  it.each(["NO_ACTIVE_SEASON", "SEASON_ENDED", "NO_ACTIVE_ROUND"])(
    "%s aborts the whole batch (abortBatch: true) instead of just skipping this user",
    async code => {
      BattleService.getRemainingDailyCost.mockResolvedValue(partial<DailyCost>({ remaining: 30 }));
      AttackService.autoAttack.mockRejectedValue(err(code));

      const c = counters();
      const outcome = await AutoWorldBossAttack.attackForUser(target, SEASON_ID, c);

      expect(outcome).toEqual({ abortBatch: true, error: code });
    }
  );

  it("no uncleared round left at all (all cleared) also aborts the batch with NO_ACTIVE_ROUND", async () => {
    BattleService.getRemainingDailyCost.mockResolvedValueOnce(
      partial<DailyCost>({ remaining: 30 })
    );
    WorldBossRound.listCurrentCycle.mockResolvedValueOnce(
      partial<CurrentCycle>({ rounds: [round(1, 0), round(2, 0, { clearedAt: new Date() })] })
    );

    const c = counters();
    const outcome = await AutoWorldBossAttack.attackForUser(target, SEASON_ID, c);

    expect(outcome).toEqual({ abortBatch: true, error: "NO_ACTIVE_ROUND" });
  });

  it("other/unclassified errors log and move on to the next user without aborting the batch", async () => {
    BattleService.getRemainingDailyCost.mockResolvedValueOnce(
      partial<DailyCost>({ remaining: 30 })
    );
    AttackService.autoAttack.mockRejectedValueOnce(new Error("mysterious failure"));

    const c = counters();
    const outcome = await AutoWorldBossAttack.attackForUser(target, SEASON_ID, c);

    expect(outcome).toEqual({ abortBatch: false });
    expect(c.usersFailed).toBe(1);
  });
});

describe("AutoWorldBossAttack.attackForUser — loadout", () => {
  it("counts the user as failed, without attacking, when their loadout cannot be read", async () => {
    resetDomainMocks();
    SubscriptionService.hasEffect.mockResolvedValue(true);
    AttackService.getLoadout.mockRejectedValue(new Error("db down"));
    const c = { hits: 0, usersAttacked: 0, usersSkipped: 0, usersFailed: 0 };

    const outcome = await AutoWorldBossAttack.attackForUser({ user_id: "Uworld" }, 7, c);

    expect(outcome).toEqual({ abortBatch: false });
    expect(c.usersFailed).toBe(1);
    expect(AttackService.getLoadout).toHaveBeenCalledWith("Uworld");
    expect(AttackService.autoAttack).not.toHaveBeenCalled();
  });
});

describe("AutoWorldBossAttack.loadTargets", () => {
  beforeEach(resetDomainMocks);

  it("asks SubscriptionService who has the auto_world_boss entitlement", async () => {
    primeTargets([]);

    expect(await AutoWorldBossAttack.loadTargets()).toEqual([]);
    expect(SubscriptionService.listUserIdsWithEffect).toHaveBeenCalledWith("auto_world_boss");
  });

  it("treats a missing preference row and a NULL switch as enabled, and drops an explicit 0", async () => {
    primeTargets(
      ["Unone", "Unull", "Uoff", "Uskill"],
      [
        { user_id: "Unull", auto_world_boss: null, auto_world_boss_mode: null },
        { user_id: "Uoff", auto_world_boss: 0, auto_world_boss_mode: "skill" },
        { user_id: "Uskill", auto_world_boss: 1, auto_world_boss_mode: "skill" },
      ]
    );

    expect(await AutoWorldBossAttack.loadTargets()).toEqual([
      { user_id: "Unone", auto_world_boss_mode: null },
      { user_id: "Unull", auto_world_boss_mode: null },
      { user_id: "Uskill", auto_world_boss_mode: "skill" },
    ]);
    expect(mysql.raw).toHaveBeenCalledTimes(1);
    const [sql, params] = firstQuery();
    expect(sql).toMatch(/from `user_auto_preference` where `user_id` in/);
    expect(params).toEqual(["Unone", "Unull", "Uoff", "Uskill"]);
  });
});

describe("AutoWorldBossAttack.main — batch orchestration", () => {
  beforeEach(() => {
    resetDomainMocks();
    SeasonService.getBattleStatus.mockResolvedValue(
      partial<BattleStatus>({ ended: false, season: { id: 1 } })
    );
    SubscriptionService.hasEffect.mockResolvedValue(true);
    AttackService.getLoadout.mockResolvedValue(
      partial<Loadout>({ costs: { standardCost: 10, skillCost: 8, skillName: "x" } })
    );
    BattleService.getRemainingDailyCost.mockResolvedValue(partial<DailyCost>({ remaining: 5 })); // no hits, fast path
    WorldBossRound.listCurrentCycle.mockResolvedValue(partial<CurrentCycle>({ rounds: [] }));
  });

  it("aborts the batch immediately (no target processing) when there is no active season", async () => {
    SeasonService.getBattleStatus.mockResolvedValueOnce(null);
    primeTargets(["Ua"]);

    await AutoWorldBossAttack.main();

    expect(AttackService.autoAttack).not.toHaveBeenCalled();
  });

  it("aborts the batch immediately when the active season has already ended", async () => {
    SeasonService.getBattleStatus.mockResolvedValueOnce(
      partial<BattleStatus>({ ended: true, season: { id: 1 } })
    );
    primeTargets(["Ua"]);

    await AutoWorldBossAttack.main();

    expect(AttackService.autoAttack).not.toHaveBeenCalled();
  });

  it("processes users sequentially and stops the whole run when a user hits an abort-batch error", async () => {
    primeTargets(
      ["Ufirst", "Usecond"],
      [
        { user_id: "Ufirst", auto_world_boss: 1, auto_world_boss_mode: "standard" },
        { user_id: "Usecond", auto_world_boss: 1, auto_world_boss_mode: "standard" },
      ]
    );
    BattleService.getRemainingDailyCost.mockResolvedValue(partial<DailyCost>({ remaining: 30 }));
    WorldBossRound.listCurrentCycle.mockResolvedValue(
      partial<CurrentCycle>({ rounds: [round(1, 100)] })
    );
    AttackService.autoAttack.mockRejectedValue(err("NO_ACTIVE_SEASON"));

    await AutoWorldBossAttack.main();

    // First user's attack triggers the abort; the second user must never be reached.
    expect(AttackService.autoAttack).toHaveBeenCalledTimes(1);
  });

  it("a second concurrent invocation while one run is in-flight is a no-op (running guard)", async () => {
    const gate = Promise.withResolvers<BattleStatus | null>();
    SeasonService.getBattleStatus.mockImplementationOnce(() => gate.promise);
    primeTargets([]);

    const first = AutoWorldBossAttack.main();
    const second = AutoWorldBossAttack.main(); // should return immediately, no-op
    gate.resolve(partial<BattleStatus>({ ended: false, season: { id: 1 } }));
    await Promise.all([first, second]);

    expect(SeasonService.getBattleStatus).toHaveBeenCalledTimes(1);
  });
});
