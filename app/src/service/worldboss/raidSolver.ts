import { strike, type Fighter, type Puzzle, type Team } from "./raidRules";

/** 一天的三刀，九隻角色不重複 */
export type Lineup = readonly [Team, Team, Team];

export interface Solution {
  total: number;
  lineup: Lineup;
}

export const LINEUP_SIZE = 9;

interface Candidate {
  score: number;
  team: Team;
}

const unitIds = (team: Team): number[] => team.map(({ character }) => character.unitId);

function overlaps(left: Team, right: Team): boolean {
  const ids = unitIds(left);
  return unitIds(right).some(id => ids.includes(id));
}

/** 每組三隻只留分數最高的順序，由高到低 */
function rankTeams(fighters: readonly Fighter[], score: (team: Team) => number): Candidate[] {
  const candidates: Candidate[] = [];
  fighters.forEach((a, i) => {
    fighters.slice(i + 1).forEach((b, j) => {
      for (const c of fighters.slice(i + j + 2)) {
        const orders: [Team, ...Team[]] = [
          [a, b, c],
          [a, c, b],
          [b, a, c],
          [b, c, a],
          [c, a, b],
          [c, b, a],
        ];
        let best: Candidate = { score: score(orders[0]), team: orders[0] };
        for (const team of orders.slice(1)) {
          const value = score(team);
          if (value > best.score) best = { score: value, team };
        }
        candidates.push(best);
      }
    });
  });
  return candidates.sort((left, right) => right.score - left.score);
}

/**
 * 分數總和最高的三隊。隊伍由高到低排好，剩下的隊伍再好也追不上時就停，所以結果是精確的最佳解。
 *
 * ponytail: enumerates every trio, so the time grows with the cube of the cast: fine for the
 * first 63 characters once a day, to be measured again when the cast passes about 150.
 */
export function bestLineup(
  fighters: readonly Fighter[],
  score: (team: Team) => number
): Solution | null {
  const teams = rankTeams(fighters, score);
  let best: Solution | null = null;
  for (const [i, first] of teams.entries()) {
    if (best && first.score * 3 <= best.total) break;
    for (let j = i + 1; j < teams.length; j += 1) {
      const second = teams[j];
      if (!second || (best && first.score + second.score * 2 <= best.total)) break;
      if (overlaps(first.team, second.team)) continue;
      for (let k = j + 1; k < teams.length; k += 1) {
        const third = teams[k];
        if (!third) break;
        const total: number = first.score + second.score + third.score;
        if (best && total <= best.total) break;
        if (overlaps(first.team, third.team) || overlaps(second.team, third.team)) continue;
        best = { total, lineup: [first.team, second.team, third.team] };
        break;
      }
    }
  }
  return best;
}

/** 這些角色在這一題的最佳解；不足九隻時為 null */
export function solve(fighters: readonly Fighter[], puzzle: Puzzle): Solution | null {
  return bestLineup(fighters, team => strike(team, puzzle).damage);
}
