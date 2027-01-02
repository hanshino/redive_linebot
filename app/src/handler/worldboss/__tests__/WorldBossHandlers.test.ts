import * as CatalogServiceModule from "../../../service/worldboss/WorldBossCatalogService";
import * as SeasonServiceModule from "../../../service/worldboss/WorldBossSeasonService";
import * as BattleServiceModule from "../../../service/worldboss/WorldBossBattleService";
import * as AttackServiceModule from "../../../service/worldboss/WorldBossAttackService";
import * as WorldBossRoundEffectModule from "../../../model/worldboss/WorldBossRoundEffect";
import * as UserModelModule from "../../../model/user/User";
import express, { type IRoute, type Router } from "express";
import supertest from "supertest";
import { throughApi } from "../../../../__tests__/helpers/throughApi";
import { DefaultLogger } from "../../../util/logger";
import { toApiError } from "../worldBossApi";
import * as adminHandlers from "../WorldBossAdminHandler";
import * as publicHandlers from "../WorldBossPublicHandler";
import type * as Validation from "../../../middleware/validation";
import type { SettledReward } from "../../../model/worldboss/WorldBossSeasonReward";
import type { Boss } from "../../../model/worldboss/WorldBoss";
import type { SourceHistoryRow } from "../../../model/worldboss/WorldBossRoundEffect";
import type * as AdminRouterModule from "../../../router/admin";
import type * as ApiRouterModule from "../../../router/api";
import type * as WorldBossRouters from "../../../router/worldboss/worldBossRouter";
import type { AttackOutcome } from "../../../service/worldboss/WorldBossAttackService";
import type { BattleStatus, OpenedSeason } from "../../../service/worldboss/WorldBossSeasonService";
import { partial, stub } from "../../../../__tests__/helpers/partial";

jest.mock("../../../service/worldboss/WorldBossCatalogService", () => ({
  listBosses: jest.fn(),
  createBoss: jest.fn(),
  updateBoss: jest.fn(),
  deleteBoss: jest.fn(),
}));
jest.mock("../../../service/worldboss/WorldBossSeasonService", () => ({
  listSeasons: jest.fn(),
  createSeason: jest.fn(),
  updateSeason: jest.fn(),
  deleteSeason: jest.fn(),
  openSeason: jest.fn(),
  getBattleStatus: jest.fn(),
  getRanking: jest.fn(),
  getUserSeasonStats: jest.fn(),
  getLatestSettledResult: jest.fn(),
  getUserRank: jest.fn(),
  getRewardTiers: jest.fn(),
}));
jest.mock("../../../service/worldboss/WorldBossBattleService", () => ({
  getRemainingDailyCost: jest.fn(),
}));
jest.mock("../../../service/worldboss/WorldBossAttackService", () => ({
  attack: jest.fn(),
  getLoadout: jest.fn(),
}));
jest.mock("../../../model/worldboss/WorldBossRoundEffect", () => ({
  listSeasonHistoryBySource: jest.fn(),
  listSeasonHistoryByConsumer: jest.fn(),
}));
jest.mock("../../../model/user/User", () => ({ getDisplayNames: jest.fn() }));

const CatalogService = jest.mocked(CatalogServiceModule);
const SeasonService = jest.mocked(SeasonServiceModule);
const BattleService = jest.mocked(BattleServiceModule);
const AttackService = jest.mocked(AttackServiceModule);
const WorldBossRoundEffect = jest.mocked(WorldBossRoundEffectModule);
const UserModel = jest.mocked(UserModelModule);
const ActualCatalogService = jest.requireActual<typeof CatalogServiceModule>(
  "../../../service/worldboss/WorldBossCatalogService"
);
// The handlers throw; the router's translation and the API error handler answer.
const admin = throughApi(adminHandlers, toApiError);
const publicHandler = throughApi(publicHandlers, toApiError);

function response() {
  const res = {
    status: jest.fn(),
    json: jest.fn(),
  };
  res.status.mockReturnValue(res);
  return res;
}

function request({
  body = {},
  params = {},
  query = {},
  userId = "Uworldboss",
  displayName,
}: {
  body?: unknown;
  params?: Record<string, string>;
  query?: Record<string, string>;
  userId?: string;
  displayName?: string;
} = {}) {
  return { body, params, query, profile: { userId, displayName } };
}

function error(code: string) {
  return Object.assign(new Error(code), { code });
}

/** Stands in for a catalog write: runs the real validation, which rejects a bad input. */
const rejectInvalid = (input: unknown): Promise<number> =>
  new Promise(resolve => {
    ActualCatalogService.normalizeBossInput(input);
    resolve(1);
  });

type SeasonRows = Awaited<ReturnType<typeof SeasonServiceModule.listSeasons>>;

const bossRows = [
  {
    id: 1,
    name: "炎龍",
    hp_weight: "1.25",
    created_at: new Date("2026-07-19T01:02:03.000Z"),
    updated_at: new Date("2026-07-19T04:05:06.000Z"),
  },
  { id: 2, name: "冰狼", hp_weight: "0.75" },
];
const seasonRows = [
  {
    id: 8,
    name: "S2",
    status: "active" as const,
    start_time: new Date("2026-07-20T01:00:00.000Z"),
    end_time: new Date("2026-07-21T01:00:00.000Z"),
    settled_at: null,
    created_at: new Date("2026-07-19T00:00:00.000Z"),
    updated_at: new Date("2026-07-20T01:00:00.000Z"),
  },
  { id: 7, name: "S1", status: "settled" as const },
];
const status = {
  season: {
    id: 8,
    name: "S2",
    start_time: new Date("2026-07-20T01:00:00.000Z"),
    end_time: new Date("2026-07-21T01:00:00.000Z"),
  },
  cycleNo: 3,
  rounds: [1, 2, 3, 4, 5].map(position => ({
    id: 19 + position,
    cycle_no: 3,
    position,
    current_hp: position === 1 ? "9007199254740993" : "100",
    max_hp: position === 1 ? "9007199254740994" : "200",
    created_at: new Date("2026-07-20T01:00:00.000Z"),
    world_boss_id: position,
    name: `王${String(position)}`,
  })),
  ended: false,
};
const latestReward = {
  rewardId: 42,
  seasonId: 7,
  seasonName: "S1",
  ranking: 1,
  totalScore: "1200",
  totalDamage: "500",
  stoneAmount: 100,
  titleKey: "worldboss_annihilator",
  titleName: "殲滅之王",
  paidAt: new Date("2026-07-19T12:00:00.000Z"),
  settledAt: new Date("2026-07-19T12:00:00.000Z"),
};

// Mirrors WorldBossSeasonService.getUserSeasonStats after Lane D: score and damage are
// two separate ledgers, every BIGINT is a decimal string.
const seasonStats = {
  seasonId: "8",
  totalScore: "700",
  score: { direct: "500", assist: "150", relay: "50" },
  damage: { raw: "500", effect: "100", effective: "550", overkill: "50" },
};

// Mirrors the BattleService attack DTO after Lane C. `damage` / `wastedDamage` are gone;
// keeping them here is what made the old handler test green against a dead field.
const attackResult = {
  rawDamage: "500",
  effectDamage: "100",
  effectiveDamage: "400",
  overkillDamage: "200",
  scoreGained: { direct: "500", assist: "100", relay: "0" },
  consumedEffect: { id: "31", type: "seal", value: "100", sourceUserId: "Usource" },
  createdEffect: { id: "32", type: "banner", value: "125", sourceUserId: "Uworldboss" },
  cost: 15,
  cleared: true,
  cycleAdvanced: false,
  attackedCycleNo: 3,
  cycleNo: 3,
  round: { id: 21, position: 2, current_hp: "0", max_hp: "400" },
  boss: { id: 2, position: 2, name: "王2" },
  rounds: status.rounds,
  levelResult: { levelUp: true, newLevel: 9, newExp: 3 },
  seasonTotalScore: "9007199254740993",
  seasonTotalDamage: "9007199254740991",
  daily: { limit: 100, used: 35, remaining: 65 },
};

const effectHistoryRows = [
  {
    id: "31",
    round_id: "21",
    effect_type: "seal",
    value: "100",
    created_at: new Date("2026-07-20T02:00:00.000Z"),
    consumed_by_user_id: "Utaker",
    consumed_at: new Date("2026-07-20T02:05:00.000Z"),
  },
  {
    id: "30",
    round_id: "20",
    effect_type: "banner",
    value: "25",
    created_at: new Date("2026-07-20T01:30:00.000Z"),
    consumed_by_user_id: null,
    consumed_at: null,
  },
];

const rewardTiers = [
  { minRank: 1, maxRank: 1, stone: 100, titleName: "殲滅之王" },
  { minRank: 2, maxRank: 3, stone: 60, titleName: null },
];
const costs = { standardCost: 8, skillCost: 6, skillName: "奮力揮擊", skillDescription: "說明" };

const displayNames = new Map(Object.entries({ Utaker: "接棒者", Usource: "留效果的人" }));

beforeEach(() => {
  jest.clearAllMocks();
  CatalogService.listBosses.mockResolvedValue(partial<Boss[]>(bossRows));
  CatalogService.createBoss.mockResolvedValue(3);
  CatalogService.updateBoss.mockResolvedValue(1);
  CatalogService.deleteBoss.mockResolvedValue(1);
  SeasonService.listSeasons.mockResolvedValue(partial<SeasonRows>(seasonRows));
  SeasonService.createSeason.mockResolvedValue(9);
  SeasonService.updateSeason.mockResolvedValue(8);
  SeasonService.deleteSeason.mockResolvedValue(8);
  SeasonService.openSeason.mockResolvedValue(
    partial<OpenedSeason>({ seasonId: 8, cycleNo: 3, rounds: status.rounds })
  );
  SeasonService.getBattleStatus.mockResolvedValue(partial<BattleStatus>(status));
  SeasonService.getRanking.mockResolvedValue([
    { user_id: "Uone", display_name: "玩家甲", total_score: "500", ranking: 1 },
  ]);
  SeasonService.getLatestSettledResult.mockResolvedValue(stub(latestReward));
  BattleService.getRemainingDailyCost.mockResolvedValue({ limit: 100, used: 20, remaining: 80 });
  SeasonService.getUserSeasonStats.mockResolvedValue(seasonStats);
  SeasonService.getUserRank.mockResolvedValue(4);
  SeasonService.getRewardTiers.mockResolvedValue(rewardTiers);
  AttackService.getLoadout.mockResolvedValue({ jobKey: "adventurer", level: 42, costs });
  WorldBossRoundEffect.listSeasonHistoryBySource.mockResolvedValue(
    partial<SourceHistoryRow[]>(effectHistoryRows)
  );
  WorldBossRoundEffect.listSeasonHistoryByConsumer.mockResolvedValue([]);
  UserModel.getDisplayNames.mockImplementation(ids =>
    Promise.resolve(new Map([...displayNames].filter(([id]) => ids.includes(id))))
  );
  AttackService.attack.mockResolvedValue(
    partial<AttackOutcome>({
      result: attackResult,
      announcementQueued: true,
      latestReward: null,
    })
  );
});

describe("World Boss admin boss handlers", () => {
  it("lists bosses through the catalog service without reordering them", async () => {
    const res = response();

    await admin.listBosses(request(), res);

    expect(CatalogService.listBosses).toHaveBeenCalledWith();
    expect(res.json.mock.calls[0][0].map((row: { id: number }) => row.id)).toEqual([1, 2]);
    expect(res.json.mock.calls[0][0][0]).toMatchObject({
      created_at: "2026-07-19T01:02:03.000Z",
      updated_at: "2026-07-19T04:05:06.000Z",
    });
  });

  it.each([
    [{ name: "", hp_weight: 1 }, "INVALID_BOSS_NAME"],
    [{ name: "x".repeat(65), hp_weight: 1 }, "INVALID_BOSS_NAME"],
    [{ name: "炎龍", hp_weight: 0 }, "INVALID_HP_WEIGHT"],
    [{ name: "炎龍", hp_weight: "NaN" }, "INVALID_HP_WEIGHT"],
    [{ name: "炎龍", hp_weight: "Infinity" }, "INVALID_HP_WEIGHT"],
  ])("answers 400 when the catalog rejects create payload %#", async (body, code) => {
    // What a valid boss is lives in the catalog (WorldBossCatalogService.test.ts); the
    // handler only hands the body over and reports the catalog's verdict.
    CatalogService.createBoss.mockImplementation(rejectInvalid);
    const res = response();

    await admin.createBoss(request({ body }), res);

    expect(CatalogService.createBoss).toHaveBeenCalledWith(body);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({ error: code });
  });

  it("creates a boss by handing the body to the catalog", async () => {
    const res = response();

    await admin.createBoss(
      request({ body: { name: "  炎龍  ", hp_weight: "1.5", image: "a", description: "b" } }),
      res
    );

    expect(CatalogService.createBoss).toHaveBeenCalledWith({
      name: "  炎龍  ",
      hp_weight: "1.5",
      image: "a",
      description: "b",
    });
    expect(res.status).toHaveBeenCalledWith(201);
    expect(res.json).toHaveBeenCalledWith({ id: 3 });
  });

  it("maps zero affected boss updates and deletes to not found", async () => {
    CatalogService.updateBoss.mockResolvedValue(0);
    const updateRes = response();
    await admin.updateBoss(
      request({ params: { id: "404" }, body: { name: "炎龍", hp_weight: 1 } }),
      updateRes
    );
    expect(updateRes.status).toHaveBeenCalledWith(404);
    expect(updateRes.json).toHaveBeenCalledWith({ error: "BOSS_NOT_FOUND" });

    CatalogService.deleteBoss.mockResolvedValue(0);
    const deleteRes = response();
    await admin.deleteBoss(request({ params: { id: "404" } }), deleteRes);
    expect(deleteRes.status).toHaveBeenCalledWith(404);
    expect(deleteRes.json).toHaveBeenCalledWith({ error: "BOSS_NOT_FOUND" });
  });

  it("validates update and maps referenced deletes to conflict", async () => {
    const invalidRes = response();
    CatalogService.updateBoss.mockImplementationOnce((_id, input) => rejectInvalid(input));
    await admin.updateBoss(
      request({ params: { id: "2" }, body: { name: "炎龍", hp_weight: -1 } }),
      invalidRes
    );
    expect(invalidRes.status).toHaveBeenCalledWith(400);
    expect(invalidRes.json).toHaveBeenCalledWith({ error: "INVALID_HP_WEIGHT" });

    CatalogService.deleteBoss.mockRejectedValue(error("BOSS_IN_USE"));
    const conflictRes = response();
    await admin.deleteBoss(request({ params: { id: "2" } }), conflictRes);
    expect(CatalogService.deleteBoss).toHaveBeenCalledWith("2");
    expect(conflictRes.status).toHaveBeenCalledWith(409);
    expect(conflictRes.json).toHaveBeenCalledWith({ error: "BOSS_IN_USE" });
  });
});

describe("World Boss admin season handlers", () => {
  it("lists seasons through the season service without reordering them", async () => {
    const res = response();

    await admin.listSeasons(request(), res);

    expect(SeasonService.listSeasons).toHaveBeenCalledWith();
    expect(res.json.mock.calls[0][0].map((row: { id: number }) => row.id)).toEqual([8, 7]);
    expect(res.json.mock.calls[0][0][0]).toMatchObject({
      start_time: "2026-07-20T01:00:00.000Z",
      end_time: "2026-07-21T01:00:00.000Z",
      settled_at: null,
      created_at: "2026-07-19T00:00:00.000Z",
      updated_at: "2026-07-20T01:00:00.000Z",
    });
  });

  it.each([
    [{ name: "", end_time: "2098-01-01T00:00:00.000Z" }, "INVALID_NAME"],
    [{ name: "S", end_time: "not-a-date" }, "INVALID_END_TIME"],
    [{ name: "S", end_time: "2026-01-01T00:00:00.000Z" }, "INVALID_END_TIME"],
    [{ name: "S", end_time: "2098-01-01" }, "INVALID_END_TIME"],
    [{ name: "S", end_time: "2098-02-31T00:00:00.000Z" }, "INVALID_END_TIME"],
  ])("rejects invalid season create payload %# before service", async (body, code) => {
    const res = response();

    await admin.createSeason(request({ body }), res);

    expect(SeasonService.createSeason).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({ error: code });
  });

  it("creates a draft with an exact UTC end time and ignores client start time", async () => {
    const res = response();

    await admin.createSeason(
      request({
        body: {
          name: "  S3  ",
          announcement: "公告",
          end_time: "2098-01-01T00:00:00.000Z",
          boss_ids: ["1", "2", "3", "4", "5"],
          start_time: "2099-01-01T00:00:00.000Z",
        },
      }),
      res
    );

    expect(SeasonService.createSeason).toHaveBeenCalledWith({
      name: "S3",
      announcement: "公告",
      end_time: new Date("2098-01-01T00:00:00.000Z"),
      boss_ids: ["1", "2", "3", "4", "5"],
    });
    expect(res.status).toHaveBeenCalledWith(201);
    expect(res.json).toHaveBeenCalledWith({ id: 9 });
  });

  it.each([
    [{ end_time: "invalid" }, "INVALID_END_TIME"],
    [{ end_time: "2098-01-01" }, "INVALID_END_TIME"],
    [{ end_time: "2098-02-31T00:00:00.000Z" }, "INVALID_END_TIME"],
  ])("rejects invalid season update payload %# before service", async (body, code) => {
    const res = response();

    await admin.updateSeason(request({ params: { id: "8" }, body }), res);

    expect(SeasonService.updateSeason).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({ error: code });
  });

  it("ignores client start time on draft update", async () => {
    const res = response();

    await admin.updateSeason(
      request({
        params: { id: "8" },
        body: { announcement: "updated", start_time: "2099-01-01T00:00:00.000Z" },
      }),
      res
    );

    expect(SeasonService.updateSeason).toHaveBeenCalledWith("8", { announcement: "updated" });
    expect(res.json).toHaveBeenCalledWith({});
  });

  it("passes boss_ids through on draft update", async () => {
    const res = response();
    await admin.updateSeason(
      request({ params: { id: "8" }, body: { boss_ids: ["5", "4", "3", "2", "1"] } }),
      res
    );
    expect(SeasonService.updateSeason).toHaveBeenCalledWith("8", {
      boss_ids: ["5", "4", "3", "2", "1"],
    });
  });

  it("passes canonical BIGINT path ids without Number coercion", async () => {
    const id = "9007199254740993";
    const res = response();

    await admin.updateSeason(request({ params: { id }, body: { announcement: "updated" } }), res);

    expect(SeasonService.updateSeason).toHaveBeenCalledWith(id, { announcement: "updated" });
    expect(res.json).toHaveBeenCalledWith({});
  });

  it("maps active update/delete to conflict and malformed service input to bad request", async () => {
    SeasonService.updateSeason.mockRejectedValue(error("SEASON_NOT_DRAFT"));
    const updateRes = response();
    await admin.updateSeason(
      request({ params: { id: "8" }, body: { announcement: "x" } }),
      updateRes
    );
    expect(updateRes.status).toHaveBeenCalledWith(409);
    expect(updateRes.json).toHaveBeenCalledWith({ error: "SEASON_NOT_DRAFT" });

    SeasonService.deleteSeason.mockRejectedValue(error("SEASON_NOT_DRAFT"));
    const deleteRes = response();
    await admin.deleteSeason(request({ params: { id: "8" } }), deleteRes);
    expect(deleteRes.status).toHaveBeenCalledWith(409);

    SeasonService.updateSeason.mockRejectedValue(error("INVALID_END_TIME"));
    const badRes = response();
    await admin.updateSeason(request({ params: { id: "8" }, body: { announcement: "x" } }), badRes);
    expect(badRes.status).toHaveBeenCalledWith(400);
  });

  it.each([
    ["updateBoss", "1.5", "updateBoss"],
    ["deleteBoss", "0", "deleteBoss"],
    ["updateSeason", "01", "updateSeason"],
    ["deleteSeason", "NaN", "deleteSeason"],
    ["openSeason", "-1", "openSeason"],
  ] as const)(
    "rejects invalid path ids for %s before service",
    async (handler, id, serviceMethod) => {
      const res = response();
      const body = handler === "updateBoss" ? { name: "炎龍", hp_weight: 1 } : {};

      await admin[handler](request({ params: { id }, body }), res);

      const called =
        serviceMethod === "updateBoss" || serviceMethod === "deleteBoss"
          ? CatalogService[serviceMethod]
          : SeasonService[serviceMethod];
      expect(called).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({ error: "INVALID_ID" });
    }
  );

  it("opens immediately without passing any client time", async () => {
    const res = response();

    await admin.openSeason(
      request({
        params: { id: "8" },
        body: { start_time: "2099-01-01T00:00:00.000Z", end_time: "2099-02-01T00:00:00.000Z" },
      }),
      res
    );

    expect(SeasonService.openSeason).toHaveBeenCalledWith("8");
    expect(res.json.mock.calls[0][0]).toMatchObject({ seasonId: 8 });
    expect(res.json.mock.calls[0][0].rounds).toHaveLength(5);
  });

  it.each([
    ["ANOTHER_SEASON_ACTIVE", 409],
    ["SEASON_NOT_DRAFT", 409],
    ["SEASON_NOT_FOUND", 404],
    ["INVALID_END_TIME", 400],
    ["NO_WORLD_BOSS", 422],
    ["INVALID_MAX_HP", 422],
    ["WORLD_BOSS_NOT_FOUND", 422],
  ])("maps %s to HTTP %i", async (code, statusCode) => {
    SeasonService.openSeason.mockRejectedValue(error(code));
    const res = response();

    await admin.openSeason(request({ params: { id: "8" } }), res);

    expect(res.status).toHaveBeenCalledWith(statusCode);
    expect(res.json).toHaveBeenCalledWith({ error: code });
  });
});

describe("World Boss public handlers", () => {
  it("returns status with all nested datetimes serialized as UTC ISO strings", async () => {
    const res = response();

    await publicHandler.status(request(), res);

    expect(SeasonService.getBattleStatus).toHaveBeenCalledWith();
    expect(res.json.mock.calls[0][0]).toMatchObject({
      season: {
        start_time: "2026-07-20T01:00:00.000Z",
        end_time: "2026-07-21T01:00:00.000Z",
      },
      rounds: expect.any(Array),
    });
    expect(res.json.mock.calls[0][0].rounds[0].current_hp).toBe("9007199254740993");
  });

  it.each([
    [undefined, 50],
    ["1", 1],
    ["100", 100],
  ])("accepts leaderboard limit %s as %i", async (limit, expected) => {
    const res = response();
    const query = limit === undefined ? {} : { limit };

    await publicHandler.leaderboard(request({ query }), res);

    expect(SeasonService.getBattleStatus).toHaveBeenCalledWith();
    expect(SeasonService.getRanking).toHaveBeenCalledWith("8", expected);
    expect(res.json).toHaveBeenCalledWith({
      seasonId: "8",
      rows: [{ user_id: "Uone", display_name: "玩家甲", total_score: "500", ranking: 1 }],
      tiers: rewardTiers,
    });
  });

  it("ranks the leaderboard by total_score and never exposes total_damage", async () => {
    // Guards the exact false-green Lane D found: the service stopped producing
    // `total_damage`, but the handler forwarded rows verbatim, so the test stayed green
    // while the board rendered blanks. A stray damage column must not survive the DTO.
    SeasonService.getRanking.mockResolvedValue(
      stub([
        {
          user_id: "Uone",
          display_name: "玩家甲",
          total_score: "900",
          ranking: 1,
          total_damage: "7",
        },
      ])
    );
    const res = response();

    await publicHandler.leaderboard(request(), res);

    const [payload] = res.json.mock.calls[0];
    expect(payload.rows).toEqual([
      { user_id: "Uone", display_name: "玩家甲", total_score: "900", ranking: 1 },
    ]);
    expect(Object.keys(payload.rows[0])).not.toContain("total_damage");
  });

  it("defaults a missing leaderboard display_name to null", async () => {
    SeasonService.getRanking.mockResolvedValue([
      { user_id: "Uone", display_name: null, total_score: "500", ranking: 1 },
    ]);
    const res = response();

    await publicHandler.leaderboard(request(), res);

    expect(res.json).toHaveBeenCalledWith({
      seasonId: "8",
      rows: [{ user_id: "Uone", display_name: null, total_score: "500", ranking: 1 }],
      tiers: rewardTiers,
    });
  });

  it.each(["0", "101", "1.5", "NaN", "Infinity", "", " 1"])(
    "rejects leaderboard limit %p without calling ranking",
    async limit => {
      const res = response();

      await publicHandler.leaderboard(request({ query: { limit } }), res);

      expect(SeasonService.getRanking).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({ error: "INVALID_RANKING_LIMIT" });
    }
  );

  it("returns an empty ranking without an active season", async () => {
    SeasonService.getBattleStatus.mockResolvedValue(null);
    const res = response();

    await publicHandler.leaderboard(request(), res);

    expect(SeasonService.getRanking).not.toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledWith({ seasonId: null, rows: [], tiers: rewardTiers });
  });

  it("returns latest reward even when there is no active season", async () => {
    SeasonService.getBattleStatus.mockResolvedValue(null);
    const res = response();

    await publicHandler.me(request({ userId: "Ume" }), res);

    expect(SeasonService.getLatestSettledResult).toHaveBeenCalledWith("Ume");
    expect(SeasonService.getUserSeasonStats).not.toHaveBeenCalled();
    expect(BattleService.getRemainingDailyCost).not.toHaveBeenCalled();
    expect(WorldBossRoundEffect.listSeasonHistoryBySource).not.toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledWith({
      current: null,
      latestReward: {
        ...latestReward,
        paidAt: "2026-07-19T12:00:00.000Z",
        settledAt: "2026-07-19T12:00:00.000Z",
      },
    });
  });

  it("keeps an ended-but-unsettled active season available to leaderboard and me", async () => {
    SeasonService.getBattleStatus.mockResolvedValue(
      partial<BattleStatus>({ ...status, ended: true })
    );
    const leaderboardRes = response();
    await publicHandler.leaderboard(request(), leaderboardRes);
    expect(SeasonService.getRanking).toHaveBeenCalledWith("8", 50);
    expect(leaderboardRes.json).toHaveBeenCalledWith({
      seasonId: "8",
      rows: [{ user_id: "Uone", display_name: "玩家甲", total_score: "500", ranking: 1 }],
      tiers: rewardTiers,
    });

    const meRes = response();
    await publicHandler.me(request({ userId: "Ume" }), meRes);
    expect(SeasonService.getUserSeasonStats).toHaveBeenCalledWith("8", "Ume");
    expect(meRes.json.mock.calls[0][0].current).toMatchObject({
      seasonId: "8",
      totalScore: "700",
    });
  });

  it("adds the caller's rank, equipment-aware attack costs and the cooldown to me", async () => {
    const res = response();

    await publicHandler.me(request({ userId: "Ume" }), res);

    expect(SeasonService.getUserRank).toHaveBeenCalledWith("8", "700");
    expect(AttackService.getLoadout).toHaveBeenCalledWith("Ume");
    expect(res.json.mock.calls[0][0].current).toMatchObject({
      ranking: 4,
      jobKey: "adventurer",
      level: 42,
      costs,
      cooldownSeconds: 5,
    });
  });

  it("keeps a null rank for a new player", async () => {
    AttackService.getLoadout.mockResolvedValue({ jobKey: "adventurer", level: 1, costs });
    SeasonService.getUserRank.mockResolvedValue(null);
    const res = response();

    await publicHandler.me(request({ userId: "Ume" }), res);

    expect(res.json.mock.calls[0][0].current).toMatchObject({ jobKey: "adventurer", level: 1 });
    expect(res.json.mock.calls[0][0].current.ranking).toBeNull();
  });

  it("returns the full score breakdown and damage stats for the caller", async () => {
    const res = response();

    await publicHandler.me(request({ userId: "Ume" }), res);

    expect(SeasonService.getRanking).not.toHaveBeenCalled();
    expect(SeasonService.getUserSeasonStats).toHaveBeenCalledWith("8", "Ume");
    expect(BattleService.getRemainingDailyCost).toHaveBeenCalledWith("Ume");
    expect(res.json.mock.calls[0][0].current).toEqual({
      seasonId: "8",
      totalScore: "700",
      score: { direct: "500", assist: "150", relay: "50" },
      damage: { raw: "500", effect: "100", effective: "550", overkill: "50" },
      daily: { limit: 100, used: 20, remaining: 80 },
      jobKey: "adventurer",
      level: 42,
      ranking: 4,
      costs,
      cooldownSeconds: 5,
      effects: {
        left: [
          {
            effectId: "31",
            type: "seal",
            value: "100",
            roundId: "21",
            createdAt: "2026-07-20T02:00:00.000Z",
            consumedAt: "2026-07-20T02:05:00.000Z",
            consumedBy: { userId: "Utaker", displayName: "接棒者" },
            expired: false,
          },
          {
            effectId: "30",
            type: "banner",
            value: "25",
            roundId: "20",
            createdAt: "2026-07-20T01:30:00.000Z",
            consumedAt: null,
            consumedBy: null,
            expired: false,
          },
        ],
        taken: [],
      },
    });
    expect(res.json.mock.calls[0][0].latestReward).toMatchObject({
      totalScore: "1200",
      totalDamage: "500",
    });
  });

  it("reads its subject only from the authenticated profile", async () => {
    const res = response();

    // Every possible way to name a different subject: body, params and query.
    await publicHandler.me(
      {
        body: { userId: "Uvictim" },
        params: { userId: "Uvictim" },
        query: { userId: "Uvictim", user_id: "Uvictim" },
        profile: { userId: "Ureal" },
      },
      res
    );

    expect(SeasonService.getLatestSettledResult).toHaveBeenCalledWith("Ureal");
    expect(SeasonService.getUserSeasonStats).toHaveBeenCalledWith("8", "Ureal");
    expect(BattleService.getRemainingDailyCost).toHaveBeenCalledWith("Ureal");
    expect(WorldBossRoundEffect.listSeasonHistoryBySource).toHaveBeenCalledWith({
      seasonId: "8",
      userId: "Ureal",
      limit: 50,
    });
    for (const call of [
      ...SeasonService.getUserSeasonStats.mock.calls,
      ...SeasonService.getLatestSettledResult.mock.calls,
      ...WorldBossRoundEffect.listSeasonHistoryBySource.mock.calls,
    ]) {
      expect(JSON.stringify(call)).not.toContain("Uvictim");
    }
  });

  it("tolerates a v1 latestReward whose totalScore is null", async () => {
    SeasonService.getLatestSettledResult.mockResolvedValue(
      stub({ ...latestReward, totalScore: null })
    );
    const res = response();

    await publicHandler.me(request({ userId: "Ume" }), res);

    expect(res.status).not.toHaveBeenCalled();
    expect(res.json.mock.calls[0][0].latestReward).toMatchObject({
      totalScore: null,
      totalDamage: "500",
    });
    expect(() => JSON.stringify(res.json.mock.calls[0][0])).not.toThrow();
  });

  it("caps effect history at the newest 50 rows and never queries names per row", async () => {
    const rows = Array.from({ length: 50 }, (_, index) => ({
      id: String(500 - index),
      round_id: "21",
      effect_type: index % 2 ? "banner" : "seal",
      value: "10",
      created_at: new Date("2026-07-20T02:00:00.000Z"),
      consumed_by_user_id: index % 2 ? "Utaker" : null,
      consumed_at: index % 2 ? new Date("2026-07-20T02:05:00.000Z") : null,
    }));
    WorldBossRoundEffect.listSeasonHistoryBySource.mockResolvedValue(
      partial<SourceHistoryRow[]>(rows)
    );
    const res = response();

    await publicHandler.me(request({ userId: "Ume" }), res);

    expect(WorldBossRoundEffect.listSeasonHistoryBySource).toHaveBeenCalledTimes(1);
    expect(WorldBossRoundEffect.listSeasonHistoryBySource).toHaveBeenCalledWith({
      seasonId: "8",
      userId: "Ume",
      limit: 50,
    });
    // One batched name lookup for 25 consumers — not one per row.
    expect(UserModel.getDisplayNames).toHaveBeenCalledTimes(1);
    expect(UserModel.getDisplayNames).toHaveBeenCalledWith(new Array(25).fill("Utaker"));
    const { effects } = res.json.mock.calls[0][0].current;
    expect(effects.left).toHaveLength(50);
    expect(effects.left.map((row: { effectId: string }) => row.effectId)).toEqual(
      rows.map(row => row.id)
    );
    expect(effects.left[0].effectId).toBe("500");
    expect(effects.left.at(-1).effectId).toBe("451");
  });

  it("returns an empty effect history without any name lookup", async () => {
    WorldBossRoundEffect.listSeasonHistoryBySource.mockResolvedValue([]);
    const res = response();

    await publicHandler.me(request({ userId: "Ume" }), res);

    expect(res.json.mock.calls[0][0].current.effects).toEqual({ left: [], taken: [] });
    expect(UserModel.getDisplayNames).toHaveBeenCalledWith([]);
    expect(UserModel.getDisplayNames).toHaveBeenCalledTimes(1);
  });

  it("keeps consumedBy.displayName null when the consumer has no stored profile", async () => {
    WorldBossRoundEffect.listSeasonHistoryBySource.mockResolvedValue(
      partial<SourceHistoryRow[]>([
        {
          id: "31",
          round_id: "21",
          effect_type: "banner",
          value: "25",
          created_at: new Date("2026-07-20T02:00:00.000Z"),
          consumed_by_user_id: "Unameless",
          consumed_at: new Date("2026-07-20T02:05:00.000Z"),
        },
      ])
    );
    const res = response();

    await publicHandler.me(request({ userId: "Ume" }), res);

    expect(res.json.mock.calls[0][0].current.effects.left[0].consumedBy).toEqual({
      userId: "Unameless",
      displayName: null,
    });
  });

  it("returns effects taken by the caller with the source name", async () => {
    WorldBossRoundEffect.listSeasonHistoryByConsumer.mockResolvedValue([
      {
        id: "127",
        round_id: "103",
        effect_type: "seal",
        value: "11692",
        source_user_id: "Usource",
        taken_at: new Date("2026-09-01T02:09:42.000Z"),
      },
    ]);
    const res = response();

    await publicHandler.me(request({ userId: "Utaker" }), res);

    expect(res.json.mock.calls[0][0].current.effects.taken).toEqual([
      {
        effectId: "127",
        type: "seal",
        value: "11692",
        roundId: "103",
        takenAt: "2026-09-01T02:09:42.000Z",
        source: { userId: "Usource", displayName: "留效果的人" },
      },
    ]);
    expect(UserModel.getDisplayNames).toHaveBeenCalledWith(["Utaker", "Usource"]);
  });

  it("returns the loadout's job and taken effects for a job without left effects", async () => {
    AttackService.getLoadout.mockResolvedValue({ jobKey: "adventurer", level: 1, costs });
    WorldBossRoundEffect.listSeasonHistoryBySource.mockResolvedValue([]);
    WorldBossRoundEffect.listSeasonHistoryByConsumer.mockResolvedValue([
      {
        id: "127",
        round_id: "103",
        effect_type: "seal",
        value: "11692",
        source_user_id: "Usource",
        taken_at: new Date("2026-09-01T02:09:42.000Z"),
      },
    ]);
    const res = response();

    await publicHandler.me(request({ userId: "Uswordman" }), res);

    expect(res.json.mock.calls[0][0].current.jobKey).toBe("adventurer");
    expect(res.json.mock.calls[0][0].current.effects.left).toEqual([]);
    expect(res.json.mock.calls[0][0].current.effects.taken).toHaveLength(1);
  });

  it("preserves an exact active season ID through leaderboard and me", async () => {
    const exactSeasonId = "9007199254740993";
    SeasonService.getBattleStatus.mockResolvedValue(
      partial<BattleStatus>({
        ...status,
        season: { ...status.season, id: exactSeasonId },
      })
    );
    SeasonService.getUserSeasonStats.mockResolvedValue({
      ...seasonStats,
      seasonId: exactSeasonId,
    });
    const leaderboardRes = response();

    await publicHandler.leaderboard(request(), leaderboardRes);
    expect(SeasonService.getRanking).toHaveBeenCalledWith(exactSeasonId, 50);
    expect(leaderboardRes.json).toHaveBeenCalledWith({
      seasonId: exactSeasonId,
      rows: [{ user_id: "Uone", display_name: "玩家甲", total_score: "500", ranking: 1 }],
      tiers: rewardTiers,
    });

    const meRes = response();
    await publicHandler.me(request({ userId: "Uexact" }), meRes);
    expect(SeasonService.getUserSeasonStats).toHaveBeenCalledWith(exactSeasonId, "Uexact");
    expect(meRes.json.mock.calls[0][0].current).toMatchObject({ seasonId: exactSeasonId });
  });

  it("serializes exact ids, scores and damage as strings without JSON BigInt", async () => {
    const seasonId = "9007199254740993";
    SeasonService.getBattleStatus.mockResolvedValue(
      partial<BattleStatus>({
        ...status,
        season: { ...status.season, id: seasonId },
      })
    );
    SeasonService.getRanking.mockResolvedValue([
      { user_id: "Uexact", display_name: null, total_score: "9007199254740993", ranking: 1 },
      { user_id: "Ulower", display_name: null, total_score: "9007199254740992", ranking: 2 },
    ]);
    SeasonService.getUserSeasonStats.mockResolvedValue({
      seasonId,
      totalScore: "9007199254740993",
      score: { direct: "9007199254740991", assist: "1", relay: "1" },
      damage: {
        raw: "9007199254740993",
        effect: "9007199254740994",
        effective: "9007199254740995",
        overkill: "9007199254740992",
      },
    });
    SeasonService.getLatestSettledResult.mockResolvedValue(
      stub({
        ...latestReward,
        seasonId,
        totalScore: "9007199254740993",
        totalDamage: "9007199254740991",
      })
    );

    const leaderboardRes = response();
    await publicHandler.leaderboard(request(), leaderboardRes);
    expect(SeasonService.getRanking).toHaveBeenCalledWith(seasonId, 50);
    expect(leaderboardRes.json).toHaveBeenCalledWith({
      seasonId,
      rows: [
        { user_id: "Uexact", display_name: null, total_score: "9007199254740993", ranking: 1 },
        { user_id: "Ulower", display_name: null, total_score: "9007199254740992", ranking: 2 },
      ],
      tiers: rewardTiers,
    });

    const meRes = response();
    await publicHandler.me(request({ userId: "Uexact" }), meRes);
    const [payload] = meRes.json.mock.calls[0];
    expect(payload).toMatchObject({
      current: {
        seasonId,
        totalScore: "9007199254740993",
        damage: { effective: "9007199254740995" },
      },
      latestReward: { seasonId, totalScore: "9007199254740993", totalDamage: "9007199254740991" },
    });
    // Every BIGINT-bearing field must be a string, or JSON.parse would round it.
    for (const value of [
      payload.current.totalScore,
      ...Object.values(payload.current.score),
      ...Object.values(payload.current.damage),
      payload.latestReward.totalScore,
      payload.latestReward.totalDamage,
      ...leaderboardRes.json.mock.calls[0][0].rows.map(
        (row: { total_score: string }) => row.total_score
      ),
    ]) {
      expect(typeof value).toBe("string");
    }
    expect(() => JSON.stringify(payload)).not.toThrow();
  });

  it("maps service validation errors and unexpected failures centrally", async () => {
    SeasonService.getRanking.mockRejectedValueOnce(error("INVALID_RANKING_LIMIT"));
    const badRes = response();
    await publicHandler.leaderboard(request(), badRes);
    expect(badRes.status).toHaveBeenCalledWith(400);

    const databaseError = new Error("database unavailable");
    const loggedError = jest.spyOn(DefaultLogger, "error").mockImplementation(() => undefined);
    SeasonService.getBattleStatus.mockRejectedValueOnce(databaseError);
    const failedRes = response();
    await publicHandler.status(request(), failedRes);
    expect(failedRes.status).toHaveBeenCalledWith(500);
    expect(failedRes.json).toHaveBeenCalledWith({
      error: "internal_error",
      message: "系統忙碌中，請稍後再試",
    });
    expect(loggedError).toHaveBeenCalledWith(expect.stringContaining("[api]"), databaseError);
    loggedError.mockRestore();
  });
});

describe("World Boss attack handler", () => {
  const body = { roundId: 21, attackType: "standard" };

  it("acts as the authenticated user and ignores a spoofed body userId", async () => {
    const res = response();

    await publicHandler.attack(
      request({
        body: { ...body, userId: "Uvictim", user_id: "Uvictim", profile: { userId: "Uvictim" } },
        userId: "Ureal",
        displayName: "真實玩家",
      }),
      res
    );

    expect(AttackService.attack).toHaveBeenCalledWith({
      userId: "Ureal",
      roundId: 21,
      attackType: "standard",
      groupId: null,
      displayName: "真實玩家",
    });
    expect(res.status).not.toHaveBeenCalled();
  });

  // The round id and attack type are validated once, by the attack service (see
  // WorldBossAttackService.test.ts "input validation"); the handler forwards them as sent.
  it.each([
    [undefined, { roundId: undefined, attackType: undefined }],
    [{}, { roundId: undefined, attackType: undefined }],
    [
      { roundId: "abc", attackType: "standard" },
      { roundId: "abc", attackType: "standard" },
    ],
    [
      { roundId: 21, attackType: "ultimate" },
      { roundId: 21, attackType: "ultimate" },
    ],
  ])("forwards body %p for the attack service to validate", async (payload, forwarded) => {
    AttackService.attack.mockRejectedValue(error("INVALID_ROUND_ID"));
    const res = response();

    await publicHandler.attack(request({ body: payload }), res);

    expect(AttackService.attack).toHaveBeenCalledWith(expect.objectContaining(forwarded));
  });

  it.each(["INVALID_ROUND_ID", "INVALID_ATTACK_TYPE"])(
    "answers 400 when the attack service rejects the input with %s",
    async code => {
      AttackService.attack.mockRejectedValue(error(code));
      const res = response();

      await publicHandler.attack(request({ body: { roundId: "abc", attackType: "x" } }), res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({ error: code });
    }
  );

  it.each([
    [{ roundId: 21, attackType: "standard", groupId: "nope" }, "INVALID_GROUP_ID"],
    [{ roundId: 21, attackType: "standard", groupId: `U${"a".repeat(32)}` }, "INVALID_GROUP_ID"],
    [{ roundId: 21, attackType: "standard", groupId: `R${"f".repeat(32)}` }, "INVALID_GROUP_ID"],
    [{ roundId: 21, attackType: "standard", groupId: `C${"A".repeat(32)}` }, "INVALID_GROUP_ID"],
    [{ roundId: 21, attackType: "standard", groupId: 12345 }, "INVALID_GROUP_ID"],
    [{ roundId: 21, attackType: "standard", groupId: "" }, "INVALID_GROUP_ID"],
  ])("rejects body %p with 400 %s before calling the service", async (payload, code) => {
    const res = response();

    await publicHandler.attack(request({ body: payload }), res);

    expect(AttackService.attack).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({ error: code });
  });

  it.each([undefined, null])("treats groupId %p as absent, not invalid", async groupId => {
    const res = response();

    await publicHandler.attack(request({ body: { ...body, groupId } }), res);

    expect(AttackService.attack).toHaveBeenCalledWith(expect.objectContaining({ groupId: null }));
    expect(res.status).not.toHaveBeenCalled();
  });

  it.each([`C${"a".repeat(32)}`, `C${"0".repeat(32)}`])(
    "forwards a well-formed group id %s for server-side verification",
    async groupId => {
      const res = response();

      await publicHandler.attack(request({ body: { ...body, groupId } }), res);

      expect(AttackService.attack).toHaveBeenCalledWith(expect.objectContaining({ groupId }));
    }
  );

  it.each([21, "21"])("answers the round id %p as a canonical string", async roundId => {
    AttackService.attack.mockResolvedValue(
      partial<AttackOutcome>({ result: attackResult, announcementQueued: false })
    );
    const res = response();

    await publicHandler.attack(request({ body: { ...body, roundId } }), res);

    expect(res.json.mock.calls[0][0].attack.roundId).toBe("21");
  });

  it("returns the private success DTO with exact big integers and the announcement flag", async () => {
    const reward: SettledReward = stub({
      rewardId: 42,
      paidAt: new Date("2026-07-19T12:00:00.000Z"),
    });
    AttackService.attack.mockResolvedValue(
      partial<AttackOutcome>({
        result: attackResult,
        announcementQueued: true,
        latestReward: reward,
      })
    );
    const res = response();

    await publicHandler.attack(request({ body: { ...body, roundId: "21" } }), res);

    expect(res.status).not.toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledWith({
      attack: {
        roundId: "21",
        attackType: "standard",
        rawDamage: "500",
        effectDamage: "100",
        effectiveDamage: "400",
        overkillDamage: "200",
        scoreGained: { direct: "500", assist: "100", relay: "0" },
        consumedEffect: {
          id: "31",
          type: "seal",
          value: "100",
          sourceUserId: "Usource",
          sourceDisplayName: "留效果的人",
        },
        createdEffect: { id: "32", type: "banner", value: "125", sourceUserId: "Uworldboss" },
        cost: 15,
        cleared: true,
        cycleAdvanced: false,
        attackedCycleNo: 3,
        cycleNo: 3,
        round: { id: 21, position: 2, current_hp: "0", max_hp: "400" },
        boss: { id: 2, position: 2, name: "王2" },
        rounds: expect.any(Array),
        levelResult: { levelUp: true, newLevel: 9, newExp: 3 },
        seasonTotalScore: "9007199254740993",
        seasonTotalDamage: "9007199254740991",
        daily: { limit: 100, used: 35, remaining: 65 },
      },
      announcementQueued: true,
      latestReward: { rewardId: 42, paidAt: "2026-07-19T12:00:00.000Z" },
      status: expect.objectContaining({ season: expect.any(Object) }),
    });
    expect(() => JSON.stringify(res.json.mock.calls[0][0])).not.toThrow();
  });

  it("keeps the three damage layers consistent and BIGINT-exact as strings", async () => {
    // raw + effect - effective === overkill, at magnitudes a JS number would round.
    AttackService.attack.mockResolvedValue(
      partial<AttackOutcome>({
        result: {
          ...attackResult,
          rawDamage: "9007199254740993",
          effectDamage: "9007199254740993",
          effectiveDamage: "9007199254740991",
          overkillDamage: "9007199254740995",
          seasonTotalScore: "18014398509481986",
          seasonTotalDamage: "9007199254740991",
        },
        announcementQueued: false,
        latestReward: null,
      })
    );
    const res = response();

    await publicHandler.attack(request({ body }), res);

    const { attack } = res.json.mock.calls[0][0];
    for (const field of [
      "rawDamage",
      "effectDamage",
      "effectiveDamage",
      "overkillDamage",
      "seasonTotalScore",
      "seasonTotalDamage",
    ]) {
      expect(typeof attack[field]).toBe("string");
    }
    expect(
      BigInt(attack.rawDamage) + BigInt(attack.effectDamage) - BigInt(attack.effectiveDamage)
    ).toBe(BigInt(attack.overkillDamage));
    expect(JSON.parse(JSON.stringify(attack)).seasonTotalScore).toBe("18014398509481986");
  });

  it("forwards each scoreGained kind and each effect slot verbatim when null", async () => {
    AttackService.attack.mockResolvedValue(
      partial<AttackOutcome>({
        result: {
          ...attackResult,
          scoreGained: { direct: "300", assist: "0", relay: "0" },
          consumedEffect: null,
          createdEffect: null,
        },
        announcementQueued: false,
        latestReward: null,
      })
    );
    const res = response();

    await publicHandler.attack(request({ body }), res);

    const { attack } = res.json.mock.calls[0][0];
    expect(attack.scoreGained).toEqual({ direct: "300", assist: "0", relay: "0" });
    expect(attack.consumedEffect).toBeNull();
    expect(attack.createdEffect).toBeNull();
    // No consumed effect means no name lookup at all.
    expect(UserModel.getDisplayNames).not.toHaveBeenCalled();
  });

  it("resolves a banner relay's assist and consumed effect source name in one lookup", async () => {
    AttackService.attack.mockResolvedValue(
      partial<AttackOutcome>({
        result: {
          ...attackResult,
          scoreGained: { direct: "200", assist: "7", relay: "7" },
          consumedEffect: { id: "9", type: "banner", value: "7", sourceUserId: "Usource" },
        },
        announcementQueued: false,
        latestReward: null,
      })
    );
    const res = response();

    await publicHandler.attack(request({ body }), res);

    const { attack } = res.json.mock.calls[0][0];
    expect(attack.scoreGained).toEqual({ direct: "200", assist: "7", relay: "7" });
    expect(attack.consumedEffect).toEqual({
      id: "9",
      type: "banner",
      value: "7",
      sourceUserId: "Usource",
      sourceDisplayName: "留效果的人",
    });
    expect(UserModel.getDisplayNames).toHaveBeenCalledTimes(1);
    expect(UserModel.getDisplayNames).toHaveBeenCalledWith(["Usource"]);
  });

  it("degrades a consumed effect to a null display name when the profile read fails", async () => {
    UserModel.getDisplayNames.mockRejectedValue(new Error("db down"));
    const res = response();

    await publicHandler.attack(request({ body }), res);

    expect(res.status).not.toHaveBeenCalled();
    expect(res.json.mock.calls[0][0].attack.consumedEffect).toMatchObject({
      sourceUserId: "Usource",
      sourceDisplayName: null,
    });
  });

  it("never exposes the removed damage / wastedDamage aliases", async () => {
    const res = response();

    await publicHandler.attack(request({ body }), res);

    const { attack } = res.json.mock.calls[0][0];
    expect(Object.keys(attack)).not.toContain("damage");
    expect(Object.keys(attack)).not.toContain("wastedDamage");
  });

  it("still returns 200 with announcementQueued false when nothing was enqueued", async () => {
    AttackService.attack.mockResolvedValue(
      partial<AttackOutcome>({
        result: attackResult,
        announcementQueued: false,
        latestReward: null,
      })
    );
    const res = response();

    await publicHandler.attack(request({ body }), res);

    expect(res.status).not.toHaveBeenCalled();
    expect(res.json.mock.calls[0][0].announcementQueued).toBe(false);
  });

  it("returns a usable response even when the follow-up status read fails", async () => {
    SeasonService.getBattleStatus.mockRejectedValue(new Error("db down"));
    const res = response();

    await publicHandler.attack(request({ body }), res);

    expect(res.status).not.toHaveBeenCalled();
    expect(res.json.mock.calls[0][0].status).toBeNull();
    expect(res.json.mock.calls[0][0].attack.effectiveDamage).toBe("400");
  });

  it.each([
    ["ROUND_NOT_FOUND", 409],
    ["ROUND_STALE", 409],
    ["ROUND_CLEARED", 409],
    ["NO_ACTIVE_SEASON", 409],
    ["SEASON_ENDED", 409],
    ["NO_ACTIVE_ROUND", 409],
    ["DAILY_LIMIT_EXCEEDED", 422],
    ["INVALID_ROUND_ID", 400],
    ["INVALID_ATTACK_TYPE", 400],
    ["INVALID_USER", 400],
    ["ATTACK_COOLDOWN", 429],
  ])("maps service failure %s to HTTP %i as stable JSON, never 500", async (code, statusCode) => {
    AttackService.attack.mockRejectedValue(error(code));
    const res = response();

    await publicHandler.attack(request({ body }), res);

    expect(res.status).toHaveBeenCalledWith(statusCode);
    expect(res.json).toHaveBeenCalledWith({ error: code });
  });

  it("maps an unexpected failure to 500 without leaking the message", async () => {
    const loggedError = jest.spyOn(DefaultLogger, "error").mockImplementation(() => undefined);
    AttackService.attack.mockRejectedValue(new Error("secret cookie=abc"));
    const res = response();

    await publicHandler.attack(request({ body }), res);

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith({
      error: "internal_error",
      message: "系統忙碌中，請稍後再試",
    });
    loggedError.mockRestore();
  });
});

/** What `load` returns when every module it loads is a fresh copy. */
function isolated<T>(load: () => T): T {
  const loaded: T[] = [];
  jest.isolateModules(() => {
    loaded.push(load());
  });
  const [result] = loaded;
  if (result === undefined) throw new Error("the isolated modules did not load");
  return result;
}

/** `methods` is on every express route but missing from its types. */
const methodsOf = (route: IRoute) =>
  (route as IRoute & { methods: Record<string, boolean> }).methods;

function loadRouters() {
  return {
    validation: jest.requireMock<typeof Validation>("../../../middleware/validation"),
    worldBossRouters: jest.requireActual<typeof WorldBossRouters>(
      "../../../router/worldboss/worldBossRouter"
    ),
    api: jest.requireActual<typeof ApiRouterModule>("../../../router/api").router,
  };
}

/** The paths and methods a router answers, in the order they were registered. */
const routesOf = (router: Router) =>
  router.stack.flatMap(({ route }) =>
    route ? [{ path: route.path, methods: Object.keys(methodsOf(route)) }] : []
  );

describe("World Boss router auth wiring", () => {
  // What the admin guard rejects is covered with the real middleware in
  // router/__tests__/adminGuard.test.ts; this checks where the two routers are mounted.
  it("mounts the public router behind a session and the admin router inside the guarded admin router", async () => {
    const { api, app, validation, worldBossRouters, adminRouter } = isolated(() => {
      const routers = loadRouters();
      const server = express();
      server.use(express.json());
      server.use("/api", routers.api);
      return {
        ...routers,
        app: server,
        adminRouter: jest.requireActual<typeof AdminRouterModule>("../../../router/admin").router,
      };
    });

    await supertest(app).get("/api/world-boss/status").expect(200);
    await supertest(app).get("/api/admin/world-bosses").expect(200);

    const publicIndex = api.stack.findIndex(
      layer => layer.handle === worldBossRouters.publicRouter
    );
    const publicTokenIndex = api.stack
      .slice(0, publicIndex)
      .findLastIndex(layer => layer.handle === validation.verifyToken);
    expect(publicTokenIndex).toBeGreaterThanOrEqual(0);
    expect(publicIndex).toBeGreaterThan(publicTokenIndex);

    expect(api.stack.some(layer => layer.handle === adminRouter)).toBe(true);
    expect(api.stack.some(layer => layer.handle === worldBossRouters.adminRouter)).toBe(false);
    // The guard is the admin router's first layer; every router mounted in it comes after.
    const firstMounted = adminRouter.stack.findIndex(layer => "stack" in layer.handle);
    const worldBossIndex = adminRouter.stack.findIndex(
      layer => layer.handle === worldBossRouters.adminRouter
    );
    expect(firstMounted).toBeGreaterThan(0);
    expect(worldBossIndex).toBeGreaterThanOrEqual(firstMounted);
    expect(adminRouter.stack.slice(0, firstMounted).every(layer => !layer.route)).toBe(true);
    // Loads the whole /api router, every handler behind it included, into a fresh registry.
  }, 30000);

  it("registers the required public and admin route handlers", () => {
    const { adminRouter: AdminRouter, publicRouter: PublicRouter } = jest.requireActual<
      typeof WorldBossRouters
    >("../../../router/worldboss/worldBossRouter");
    const adminRoutes = routesOf(AdminRouter);
    const publicRoutes = routesOf(PublicRouter);

    expect(adminRoutes).toEqual([
      { path: "/world-bosses", methods: ["get"] },
      { path: "/world-bosses", methods: ["post"] },
      { path: "/world-bosses/:id", methods: ["put"] },
      { path: "/world-bosses/:id", methods: ["delete"] },
      { path: "/world-boss-seasons", methods: ["get"] },
      { path: "/world-boss-seasons", methods: ["post"] },
      { path: "/world-boss-seasons/:id", methods: ["put"] },
      { path: "/world-boss-seasons/:id", methods: ["delete"] },
      { path: "/world-boss-seasons/:id/open", methods: ["post"] },
      { path: "/raid-events", methods: ["get"] },
      { path: "/raid-cast", methods: ["get"] },
      { path: "/raid-events", methods: ["post"] },
      { path: "/raid-events/:id", methods: ["delete"] },
    ]);
    expect(publicRoutes).toEqual([
      { path: "/status", methods: ["get"] },
      { path: "/leaderboard", methods: ["get"] },
      { path: "/me", methods: ["get"] },
      { path: "/attack", methods: ["post"] },
    ]);
  });

  it("puts the attack route behind verifyToken like the rest of the public router", () => {
    const { api, validation, worldBossRouters } = isolated(() => {
      Object.assign(jest.requireMock<typeof Validation>("../../../middleware/validation"), {
        verifyPrivilege: jest.fn(() => (_req: unknown, _res: unknown, next: () => void) => {
          next();
        }),
      });
      return loadRouters();
    });
    const publicIndex = api.stack.findIndex(
      layer => layer.handle === worldBossRouters.publicRouter
    );
    const tokenIndex = api.stack
      .slice(0, publicIndex)
      .findLastIndex(layer => layer.handle === validation.verifyToken);

    expect(tokenIndex).toBeGreaterThanOrEqual(0);
    expect(publicIndex).toBeGreaterThan(tokenIndex);
    // Attack lives on that same guarded router, so it inherits the same gate.
    expect(
      worldBossRouters.publicRouter.stack.some(
        layer => layer.route?.path === "/attack" && methodsOf(layer.route)["post"] === true
      )
    ).toBe(true);
  });
});
