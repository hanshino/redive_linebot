/**
 * Race parameter simulation.
 *
 * Plays whole races through RaceService.advanceRound, the code the cron runs, with the tables
 * replaced by an in-memory race. Run it after changing any race parameter (trackLength, stamina,
 * movement, events) or the round logic: it catches stamina deadlocks and runaway durations.
 */
import { partial } from "../../../__tests__/helpers/partial";
import * as Race from "../../model/application/Race";
import type { RaceRow } from "../../model/application/Race";
import * as RaceEvent from "../../model/application/RaceEvent";
import * as RaceRunner from "../../model/application/RaceRunner";
import type { RunnerWithCharacter } from "../../model/application/RaceRunner";
import { raceConfig } from "../raceConfig";
import * as RaceService from "../RaceService";

interface SimulatedRace {
  round: number;
  eventCount: number;
  finished: boolean;
}

const MAX_ROUNDS = 500;
const RACE_ID = 1;

async function simulateRace(): Promise<SimulatedRace> {
  const runners = Array.from({ length: raceConfig.runnerCount }, (_, index) =>
    partial<RunnerWithCharacter>({
      id: index + 1,
      lane: index + 1,
      position: 0,
      stamina: raceConfig.stamina.initial,
      status: "normal",
      character_name: `runner ${String(index + 1)}`,
    })
  );
  let round = 0;

  jest
    .spyOn(Race, "find")
    .mockImplementation(() =>
      Promise.resolve(partial<RaceRow>({ id: RACE_ID, status: "running", round }))
    );
  jest.spyOn(RaceRunner, "getByRace").mockImplementation(() => Promise.resolve(runners));
  jest.spyOn(RaceRunner, "updateProgress").mockImplementation((id, progress) => {
    Object.assign(runners.find(runner => runner.id === id) ?? {}, progress);
    return Promise.resolve();
  });
  jest.spyOn(RaceEvent, "create").mockResolvedValue(undefined);
  jest.spyOn(Race, "setRound").mockImplementation((_raceId, newRound) => {
    round = newRound;
    return Promise.resolve();
  });
  jest.spyOn(Race, "finish").mockResolvedValue(undefined);

  let eventCount = 0;
  while (round < MAX_ROUNDS) {
    const result = await RaceService.advanceRound(RACE_ID);
    if (!result) throw new Error("the simulated race stopped running");
    eventCount += result.events.length;
    if (result.finished) return { round: result.round, eventCount, finished: true };
  }
  return { round, eventCount, finished: false };
}

describe("Race simulation parameter validation", () => {
  const NUM_RACES = 50;
  const results: SimulatedRace[] = [];

  beforeAll(async () => {
    for (let race = 0; race < NUM_RACES; race++) results.push(await simulateRace());
  });

  afterAll(() => {
    jest.restoreAllMocks();
  });

  test("all races finish within 500 rounds (no deadlocks)", () => {
    const unfinished = results.filter(r => !r.finished);
    expect(unfinished.length).toBe(0);
  });

  test("average race duration is between 30 and 100 rounds", () => {
    const avgRounds = results.reduce((s, r) => s + r.round, 0) / results.length;
    expect(avgRounds).toBeGreaterThanOrEqual(30);
    expect(avgRounds).toBeLessThanOrEqual(100);
  });

  test("no race finishes in fewer than 15 rounds", () => {
    const tooShort = results.filter(r => r.round < 15);
    expect(tooShort.length).toBe(0);
  });

  test("no race exceeds 300 rounds", () => {
    const tooLong = results.filter(r => r.round > 300);
    expect(tooLong.length).toBe(0);
  });

  test("average event count is between 5 and 30", () => {
    const avgEvents = results.reduce((s, r) => s + r.eventCount, 0) / results.length;
    expect(avgEvents).toBeGreaterThanOrEqual(5);
    expect(avgEvents).toBeLessThanOrEqual(30);
  });
});
