import { RAID_CAST } from "../raidCast";
import { PUZZLES, recommend, strike, type Fighter, type Puzzle, type Team } from "../raidRules";
import { solve } from "../raidSolver";

const cast: Fighter[] = RAID_CAST.map(character => ({ character, power: 1 }));
const damageOf = (lineup: readonly Team[], puzzle: Puzzle): number =>
  lineup.reduce((sum, team) => sum + strike(team, puzzle).damage, 0);
const idsOf = (lineup: readonly Team[]): number[] =>
  lineup.flatMap(team => team.map(({ character }) => character.unitId));

function puzzleAt(index: number): Puzzle {
  const puzzle = PUZZLES[index];
  if (!puzzle) throw new Error("no such puzzle");
  return puzzle;
}

/** Every way to split the fighters into three ordered teams, without the solver's shortcuts. */
function bruteForce(fighters: readonly Fighter[], puzzle: Puzzle, teams = 3): number {
  if (teams === 0) return 0;
  let best = 0;
  for (const a of fighters) {
    for (const b of fighters) {
      for (const c of fighters) {
        if (a === b || a === c || b === c) continue;
        const team: Team = [a, b, c];
        const rest = fighters.filter(fighter => !team.includes(fighter));
        // Teams are interchangeable, so the first one always holds the first fighter left.
        if (fighters.length === teams * 3 && !team.includes(fighters[0] ?? a)) continue;
        best = Math.max(best, strike(team, puzzle).damage + bruteForce(rest, puzzle, teams - 1));
      }
    }
  }
  return best;
}

describe("solve", () => {
  test.each([0, 13, 26])("finds what brute force finds, puzzle %i", index => {
    const puzzle = puzzleAt(index);
    // Every seventh character: a mix of guilds, traits and attack types.
    const nine = cast.filter((_, i) => i % 7 === index % 7).slice(0, 9);
    expect(nine).toHaveLength(9);
    expect(solve(nine, puzzle)?.total).toBe(bruteForce(nine, puzzle));
  });

  test("uses nine different characters and reports the damage they really do", () => {
    const puzzle = puzzleAt(0);
    const solution = solve(cast.slice(0, 24), puzzle);
    if (!solution) throw new Error("no solution");
    expect(new Set(idsOf(solution.lineup)).size).toBe(9);
    expect(damageOf(solution.lineup, puzzle)).toBe(solution.total);
  });

  test("has no answer for fewer than nine characters", () => {
    expect(solve(cast.slice(0, 8), puzzleAt(0))).toBeNull();
  });
});

describe("recommend", () => {
  test("fields nine different characters and never beats the best answer", () => {
    const some = cast.slice(0, 20);
    for (const puzzle of PUZZLES.slice(0, 9)) {
      const lineup = recommend(some, puzzle);
      const best = solve(some, puzzle);
      if (!lineup || !best) throw new Error("no lineup");
      expect(new Set(idsOf(lineup)).size).toBe(9);
      expect(damageOf(lineup, puzzle)).toBeLessThanOrEqual(best.total);
    }
  });

  test("has nothing to recommend for fewer than nine characters", () => {
    expect(recommend(cast.slice(0, 8), puzzleAt(0))).toBeNull();
  });
});
