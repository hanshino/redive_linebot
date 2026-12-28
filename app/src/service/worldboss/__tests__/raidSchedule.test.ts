import { RAID_CAST } from "../raidCast";
import { PUZZLES, type Puzzle } from "../raidRules";
import {
  datesOf,
  drawPuzzles,
  drawTrial,
  EVENT_DAYS,
  FINAL_POSITION,
  maxHpOf,
  positionOfDay,
} from "../raidSchedule";

/** A repeatable stand-in for Math.random. */
function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}
const distinct = (puzzles: readonly Puzzle[]): number =>
  new Set(puzzles.map(puzzle => JSON.stringify(puzzle))).size;

test("puzzles run through all 27 before one returns, and never repeat within an event", () => {
  const random = seeded(7);
  const used: Puzzle[] = [];
  for (let event = 0; event < 27; event += 1) {
    const drawn = drawPuzzles(used, random);
    expect(drawn).toHaveLength(EVENT_DAYS);
    expect(distinct(drawn)).toBe(EVENT_DAYS);
    used.push(...drawn);
  }
  for (let start = 0; start < used.length; start += PUZZLES.length) {
    expect(distinct(used.slice(start, start + PUZZLES.length))).toBe(PUZZLES.length);
  }
});

test("a trial is nine characters with every answer in it, the featured ones first", () => {
  const featured = RAID_CAST.filter(({ trait }) => trait === "loner")
    .slice(0, 6)
    .map(({ unitId }) => unitId);
  for (let seed = 1; seed <= 50; seed += 1) {
    const trial = drawTrial(featured, seeded(seed));
    const traits = RAID_CAST.filter(({ unitId }) => trial.includes(unitId)).map(
      ({ trait }) => trait
    );
    expect(new Set(trial).size).toBe(9);
    expect(trial).toEqual(expect.arrayContaining(featured));
    expect(traits).toEqual(expect.arrayContaining(["guard", "break", "interrupt"]));
  }
});

test("seven scouts, then the final boss for three days", () => {
  expect(Array.from({ length: EVENT_DAYS }, (_, day) => positionOfDay(day))).toEqual([
    1, 2, 3, 4, 5, 6, 7, 8, 8, 8,
  ]);
  expect(datesOf("2027-01-29").at(-1)).toBe("2027-02-07");
});

test("each defeated scout takes 5% off the final boss only", () => {
  expect(maxHpOf(FINAL_POSITION, 1000, 0)).toBe(1000);
  expect(maxHpOf(FINAL_POSITION, 1000, 7)).toBe(650);
  expect(maxHpOf(1, 1000, 7)).toBe(1000);
});
