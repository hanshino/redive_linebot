import { partial, stub } from "../../__tests__/helpers/partial";
import * as raceModule from "../../src/model/application/Race";
import type { RaceRow } from "../../src/model/application/Race";
import * as RaceServiceModule from "../../src/service/RaceService";
import { DefaultLogger } from "../../src/util/Logger";
import * as RaceAdvance from "../RaceAdvance";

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

const race = jest.mocked(raceModule);
const RaceService = jest.mocked(RaceServiceModule);

describe("RaceAdvance", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(DefaultLogger, "info").mockImplementation(() => undefined);
    jest.spyOn(DefaultLogger, "error").mockImplementation(() => undefined);
    race.getReadyToStart.mockResolvedValue([]);
    race.getNeedAdvance.mockResolvedValue([]);
    race.getFinishedUnsettled.mockResolvedValue([]);
    // An active race: the scheduling step has nothing to do.
    race.getActive.mockResolvedValue(partial<RaceRow>({ id: 99 }));
    RaceService.advanceRound.mockResolvedValue(stub({ finished: false }));
    RaceService.settleBets.mockResolvedValue(undefined);
  });
  afterEach(() => jest.restoreAllMocks());

  it("settles a race when its final round is run", async () => {
    race.getNeedAdvance.mockResolvedValue([partial<RaceRow>({ id: 7, round: 4 })]);
    RaceService.advanceRound.mockResolvedValue(stub({ finished: true }));

    await RaceAdvance.main();

    expect(RaceService.settleBets).toHaveBeenCalledWith(7);
  });

  it("settles finished races whose settlement did not go through", async () => {
    race.getFinishedUnsettled.mockResolvedValue([
      partial<RaceRow>({ id: 5 }),
      partial<RaceRow>({ id: 6 }),
    ]);

    await RaceAdvance.main();

    expect(RaceService.settleBets.mock.calls).toEqual([[5], [6]]);
  });

  it("a settlement that fails does not stop the others, and is tried again next run", async () => {
    race.getNeedAdvance.mockResolvedValue([partial<RaceRow>({ id: 7, round: 4 })]);
    RaceService.advanceRound.mockResolvedValue(stub({ finished: true }));
    race.getFinishedUnsettled.mockResolvedValue([
      partial<RaceRow>({ id: 5 }),
      partial<RaceRow>({ id: 6 }),
    ]);
    RaceService.settleBets
      .mockRejectedValueOnce(Object.assign(new Error("deadlock"), { code: "ER_LOCK_DEADLOCK" }))
      .mockRejectedValueOnce(new Error("deadlock"))
      .mockResolvedValueOnce(undefined);

    await RaceAdvance.main();

    expect(RaceService.settleBets.mock.calls).toEqual([[7], [5], [6]]);
    expect(race.getActive).toHaveBeenCalled();

    race.getNeedAdvance.mockResolvedValue([]);
    race.getFinishedUnsettled.mockResolvedValue([
      partial<RaceRow>({ id: 7 }),
      partial<RaceRow>({ id: 5 }),
    ]);
    await RaceAdvance.main();
    expect(RaceService.settleBets.mock.calls.slice(3)).toEqual([[7], [5]]);
  });
});
