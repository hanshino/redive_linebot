// The season-end payout is switched off in config/default.json, so nothing else runs it. These
// tests are what says it still pays the right players the right amounts when it is switched on.
import config from "config";
import * as JankenRating from "../../src/model/application/JankenRating";
import * as JankenSeason from "../../src/model/application/JankenSeason";
import * as JankenSeasonSnapshot from "../../src/model/application/JankenSeasonSnapshot";
import * as UserModel from "../../src/model/application/UserModel";
import type { Transaction } from "../../src/model/queryBuilder";
import * as JankenRewardService from "../../src/service/JankenRewardService";
import * as JankenSeasonService from "../../src/service/JankenSeasonService";
import * as StoneLedger from "../../src/service/StoneLedger";

// config's own `get` cannot be spied on (the property is not configurable), so the module is
// replaced by one that answers from the real config unless a test says otherwise.
jest.mock("config", () => ({ get: jest.fn() }));

const FLAG = "minigame.janken.season.enableSeasonEndRewards";
const REWARDS = { top1: 50000, top2: 30000, top3: 20000, top4_10: 5000, top11_50: 1000 };

function configure(flag: boolean): void {
  const actual = jest.requireActual<typeof config>("config");
  jest.mocked(config.get).mockImplementation((key: string): unknown => {
    if (key === FLAG) return flag;
    if (key === "minigame.janken.season.endRewards") return REWARDS;
    return actual.get(key);
  });
}

// Only passed along: the model calls that would use it are mocked.
const pool: Pick<Transaction, "raw"> = { raw: jest.fn() };
const trx = pool as Transaction;

describe("JankenRewardService.payoutSeasonEnd", () => {
  beforeEach(() => {
    jest.restoreAllMocks();
    jest.spyOn(StoneLedger, "grant").mockResolvedValue({ granted: true, balanceAfter: 0 });
  });

  it("pays each rank its bucket, in the caller's transaction, and nobody past 50", async () => {
    configure(true);
    const ranks = [1, 2, 3, 4, 10, 11, 50, 51];
    const rows = ranks.map(rank => ({ user_id: `U${String(rank).padStart(2, "0")}`, rank }));

    const result = await JankenRewardService.payoutSeasonEnd(rows, 9, trx);

    const paid = new Map(
      jest.mocked(StoneLedger.grant).mock.calls.map(([grant]) => [grant.userId, grant.amount])
    );
    expect(Object.fromEntries(paid)).toEqual({
      U01: 50000,
      U02: 30000,
      U03: 20000,
      U04: 5000,
      U10: 5000,
      U11: 1000,
      U50: 1000,
    });
    for (const [grant] of jest.mocked(StoneLedger.grant).mock.calls) {
      expect(grant).toMatchObject({ kind: "janken_season_end_reward", trx });
    }
    expect(result).toEqual({ dryRun: false, paid: 112000 });
  });

  it("pays nothing while the flag is off", async () => {
    configure(false);

    await expect(
      JankenRewardService.payoutSeasonEnd([{ user_id: "U01", rank: 1 }], 9, trx)
    ).resolves.toEqual({ dryRun: true, paid: 0 });
    expect(StoneLedger.grant).not.toHaveBeenCalled();
  });
});

describe("JankenSeasonService.endCurrentAndOpenNext payout gate", () => {
  beforeEach(() => {
    jest.restoreAllMocks();
    jest
      .spyOn(JankenSeason, "getActive")
      .mockResolvedValue({ id: 9 } as Awaited<ReturnType<typeof JankenSeason.getActive>>);
    jest.spyOn(JankenRating, "getTopByElo").mockResolvedValue([
      {
        user_id: "U01",
        elo: 1700,
        rank_tier: "legend",
        win_count: 5,
        lose_count: 1,
        draw_count: 0,
        max_streak: 4,
      },
    ] as Awaited<ReturnType<typeof JankenRating.getTopByElo>>);
    jest.spyOn(UserModel, "getDisplayNames").mockResolvedValue(new Map([["U01", "One"]]));
    jest.spyOn(JankenSeasonSnapshot, "bulkInsert").mockResolvedValue(undefined);
    jest.spyOn(JankenSeason, "close").mockResolvedValue(undefined);
    jest.spyOn(JankenRating, "resetSeasonFields").mockResolvedValue(undefined);
    jest.spyOn(JankenSeason, "openNew").mockResolvedValue(10);
    jest
      .spyOn(JankenRewardService, "payoutSeasonEnd")
      .mockResolvedValue({ dryRun: false, paid: 0 });
  });

  it("pays the snapshot, after the ratings are reset, when asked to and the flag is on", async () => {
    configure(true);

    const result = await JankenSeasonService.endCurrentAndOpenNext({ payoutEnabled: true });

    expect(result).toMatchObject({ closedSeasonId: 9, newSeasonId: 10, payoutEnabled: true });
    const [rows, seasonId] = jest.mocked(JankenRewardService.payoutSeasonEnd).mock.calls[0] ?? [];
    expect(rows).toEqual([expect.objectContaining({ user_id: "U01", rank: 1 })]);
    expect(seasonId).toBe(9);
    const order = (fn: unknown): number =>
      jest.mocked(fn as jest.Mock).mock.invocationCallOrder[0] ?? Infinity;
    expect(order(JankenRewardService.payoutSeasonEnd)).toBeGreaterThan(
      order(JankenRating.resetSeasonFields)
    );
    expect(order(JankenRewardService.payoutSeasonEnd)).toBeLessThan(order(JankenSeason.openNew));
  });

  it.each([
    ["the caller did not ask", false, true],
    ["the flag is off", true, false],
  ])("does not pay when %s", async (_why, payoutEnabled, flag) => {
    configure(flag);

    const result = await JankenSeasonService.endCurrentAndOpenNext({ payoutEnabled });

    expect(result.payoutEnabled).toBe(false);
    expect(JankenRewardService.payoutSeasonEnd).not.toHaveBeenCalled();
    expect(JankenSeason.openNew).toHaveBeenCalled();
  });
});
