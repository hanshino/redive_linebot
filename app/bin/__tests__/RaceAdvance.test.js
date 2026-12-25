jest.mock("../../src/model/application/Race", () => ({
  getReadyToStart: jest.fn(),
  getNeedAdvance: jest.fn(),
  getFinishedUnsettled: jest.fn(),
  getActive: jest.fn(),
  findCreatedSince: jest.fn(),
}));
jest.mock("../../src/service/RaceService", () => ({
  startRace: jest.fn(),
  advanceRound: jest.fn(),
  settleBets: jest.fn(),
  createRace: jest.fn(),
}));

const race = require("../../src/model/application/Race");
const RaceService = require("../../src/service/RaceService");
const { DefaultLogger } = require("../../src/util/Logger");
const RaceAdvance = require("../RaceAdvance");

describe("RaceAdvance", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(DefaultLogger, "info").mockImplementation(() => {});
    jest.spyOn(DefaultLogger, "error").mockImplementation(() => {});
    race.getReadyToStart.mockResolvedValue([]);
    race.getNeedAdvance.mockResolvedValue([]);
    race.getFinishedUnsettled.mockResolvedValue([]);
    // An active race: the scheduling step has nothing to do.
    race.getActive.mockResolvedValue({ id: 99 });
    RaceService.advanceRound.mockResolvedValue({ finished: false });
    RaceService.settleBets.mockResolvedValue(undefined);
  });
  afterEach(() => jest.restoreAllMocks());

  it("settles a race when its final round is run", async () => {
    race.getNeedAdvance.mockResolvedValue([{ id: 7, round: 4 }]);
    RaceService.advanceRound.mockResolvedValue({ finished: true });

    await RaceAdvance.main();

    expect(RaceService.settleBets).toHaveBeenCalledWith(7);
  });

  it("settles finished races whose settlement did not go through", async () => {
    race.getFinishedUnsettled.mockResolvedValue([{ id: 5 }, { id: 6 }]);

    await RaceAdvance.main();

    expect(RaceService.settleBets.mock.calls).toEqual([[5], [6]]);
  });

  it("a settlement that fails does not stop the others, and is tried again next run", async () => {
    race.getNeedAdvance.mockResolvedValue([{ id: 7, round: 4 }]);
    RaceService.advanceRound.mockResolvedValue({ finished: true });
    race.getFinishedUnsettled.mockResolvedValue([{ id: 5 }, { id: 6 }]);
    RaceService.settleBets
      .mockRejectedValueOnce(Object.assign(new Error("deadlock"), { code: "ER_LOCK_DEADLOCK" }))
      .mockRejectedValueOnce(new Error("deadlock"))
      .mockResolvedValueOnce(undefined);

    await RaceAdvance.main();

    expect(RaceService.settleBets.mock.calls).toEqual([[7], [5], [6]]);
    expect(race.getActive).toHaveBeenCalled();

    race.getNeedAdvance.mockResolvedValue([]);
    race.getFinishedUnsettled.mockResolvedValue([{ id: 7 }, { id: 5 }]);
    await RaceAdvance.main();
    expect(RaceService.settleBets.mock.calls.slice(3)).toEqual([[7], [5]]);
  });
});
