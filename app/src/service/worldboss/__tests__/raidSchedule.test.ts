import { RAID_CAST } from "../raidCast";
import { PUZZLES, type Puzzle } from "../raidRules";
import {
  countedDaysOf,
  datesOf,
  defaultEndOf,
  drawPuzzles,
  drawTrial,
  finalHpOf,
  isValidEnd,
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

test.each([10, 15])("puzzles of %i-day events run through all 27 before one returns", days => {
  const random = seeded(7);
  const used: Puzzle[] = [];
  for (let event = 0; event < 27; event += 1) {
    const drawn = drawPuzzles(used, days, random);
    expect(drawn).toHaveLength(days);
    expect(distinct(drawn)).toBe(days);
    used.push(...drawn);
  }
  for (let start = 0; start + PUZZLES.length <= used.length; start += PUZZLES.length) {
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

test.each([
  ["2027-01-29", "2027-02-07", 7], // a Friday: the usual ten days
  ["2027-01-03", "2027-01-10", 5], // a Sunday
  ["2027-01-04", "2027-01-10", 4], // a Monday: exactly a week
])("started on %s it ends on %s by default, with %i scouts first", (start, end, scouts) => {
  expect(defaultEndOf(start)).toBe(end);
  expect(isValidEnd(start, end)).toBe(true);
  const dates = datesOf(start, end);
  const positions = dates.map((_, index) => positionOfDay(index, dates.length));
  expect(positions).toEqual([
    ...Array.from({ length: scouts }, (_, index) => index + 1),
    ...Array.from({ length: 3 }, () => scouts + 1),
  ]);
});

test.each([
  ["2027-01-16", false], // a Saturday
  ["2027-01-03", false], // no day left for a scout
  ["2027-01-17", true],
  ["2027-01-24", false], // too long
])("an event from 2027-01-03 may end on %s: %s", (end, valid) => {
  expect(isValidEnd("2027-01-03", end)).toBe(valid);
});

test.each([
  ["2027-01-29", "2027-02-07", 7],
  ["2027-01-03", "2027-01-10", 5],
  ["2027-01-07", "2027-01-10", 1],
])("the ranking of %s to %s counts the best %i days", (start, end, days) => {
  expect(countedDaysOf(start, end)).toBe(days);
});

test("each defeated scout takes 5% off the final boss, 35% at most", () => {
  expect(finalHpOf(1000, 0)).toBe(1000);
  expect(finalHpOf(1000, 7)).toBe(650);
  expect(finalHpOf(1000, 12)).toBe(650);
});
