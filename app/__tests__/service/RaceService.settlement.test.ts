import type { RaceRow } from "../../src/model/application/Race";
import * as RaceBetModule from "../../src/model/application/RaceBet";
import type { BetStats } from "../../src/model/application/RaceBet";
import * as RaceService from "../../src/service/RaceService";
import { partial, stub } from "../helpers/partial";

jest.mock("../../src/model/application/RaceBet", () => ({
  getTotalPool: jest.fn(),
  getRunnerPool: jest.fn(),
  getBetStats: jest.fn(),
}));
jest.mock("../../src/util/mysql", () => ({ mysql: {} }));
jest.mock("../../src/service/AchievementEngine", () => ({ evaluate: jest.fn() }));

const mockBet = jest.mocked(RaceBetModule);

function mockQueries({ winnerPool, stats }: { winnerPool: string | null; stats: BetStats }) {
  mockBet.getRunnerPool.mockResolvedValue(winnerPool);
  mockBet.getBetStats.mockResolvedValue(stats);
}

describe("RaceService.getSettlement", () => {
  beforeEach(() => jest.clearAllMocks());

  it("returns an empty object for unfinished races", async () => {
    expect(await RaceService.getSettlement(partial<RaceRow>({ id: 1, status: "running" }))).toEqual(
      {}
    );
    expect(await RaceService.getSettlement(null)).toEqual({});
    expect(mockBet.getTotalPool).not.toHaveBeenCalled();
  });

  it("computes the prize pool after fee and the winner multiplier", async () => {
    mockBet.getTotalPool.mockResolvedValue(1000);
    mockQueries({
      winnerPool: "300",
      stats: { totalBets: "5", totalBettors: "3", winnerBets: "2" },
    });

    const out = await RaceService.getSettlement({ id: 2, status: "finished", winner_runner_id: 9 });

    expect(out).toEqual({
      settlement: {
        totalPool: 1000,
        prizePool: 900,
        winnerPool: 300,
        feeRate: 0.1,
        multiplier: "3.00",
      },
      betStats: { totalBets: 5, totalBettors: 3, winnerBets: 2 },
    });
  });

  it("has no multiplier when nobody backed the winner", async () => {
    mockBet.getTotalPool.mockResolvedValue(500);
    mockQueries({
      winnerPool: null,
      stats: { totalBets: 2, totalBettors: 2, winnerBets: stub(0) },
    });

    const out = await RaceService.getSettlement({ id: 3, status: "finished", winner_runner_id: 4 });

    expect(out.settlement.multiplier).toBeNull();
    expect(out.settlement.winnerPool).toBe(0);
  });
});
