// 世界王 v3 的平衡報告：`yarn balance:worldboss`。改特質、數值或加角色後重跑一次。
// 目標：固定隊伍低於 90%、沒有角色幾乎每題都在最佳解、八種特質都有人用。
import { RAID_CAST } from "../src/service/worldboss/raidCast";
import {
  powerOf,
  PUZZLES,
  recommend,
  strike,
  type Fighter,
  type Puzzle,
  type Team,
  type Trait,
} from "../src/service/worldboss/raidRules";
import { bestLineup, solve } from "../src/service/worldboss/raidSolver";

const TRIALS = 9;
const ROSTER_SIZES = [0, 5, 12, 20, 40];
const ROSTER_SAMPLES = 8;
const ANSWERS: Trait[] = ["guard", "break", "interrupt"];

/** Seeded, so two runs of the same rules print the same report. */
let state = 20261229;
function random(): number {
  state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
  return state / 2 ** 32;
}
function shuffle<T>(items: readonly T[]): T[] {
  return items
    .map(item => ({ item, at: random() }))
    .sort((left, right) => left.at - right.at)
    .map(({ item }) => item);
}

const mean = (values: number[]): number =>
  values.reduce((sum, value) => sum + value, 0) / values.length;
const percent = (value: number): string => `${(value * 100).toFixed(1)}%`;
const damageOf = (lineup: readonly Team[], puzzle: Puzzle): number =>
  lineup.reduce((sum, team) => sum + strike(team, puzzle).damage, 0);
function known<T>(value: T | null | undefined): T {
  if (value === null || value === undefined) throw new Error("the cast is too small");
  return value;
}

const cast: Fighter[] = RAID_CAST.map(character => ({ character, power: 1 }));
const days = PUZZLES.map(puzzle => ({ puzzle, best: known(solve(cast, puzzle)) }));
const share = (lineupFor: (puzzle: Puzzle) => readonly Team[]): number[] =>
  days.map(({ puzzle, best }) => damageOf(lineupFor(puzzle), puzzle) / best.total);

const fixed = known(
  bestLineup(cast, team => mean(PUZZLES.map(puzzle => strike(team, puzzle).damage)))
).lineup;
const fixedShare = share(() => fixed);
const copied = days.flatMap(({ best }, from) =>
  share(() => best.lineup).filter((_, day) => day !== from)
);
console.log(`角色 ${String(cast.length)} 隻，題目 ${String(days.length)} 種`);
console.log(`一鍵推薦      ${percent(mean(share(puzzle => known(recommend(cast, puzzle)))))}`);
console.log(
  `最強固定隊伍  ${percent(mean(fixedShare))}（單日最高 ${percent(Math.max(...fixedShare))}）`
);
console.log(`照抄別題      ${percent(mean(copied))}`);

const uses = new Map<Fighter, number>();
const blockedTeams = [0, 0, 0, 0];
for (const { puzzle, best } of days) {
  const blocked = best.lineup.filter(team => strike(team, puzzle).blocked).length;
  blockedTeams[blocked] = (blockedTeams[blocked] ?? 0) + 1;
  for (const fighter of best.lineup.flat()) uses.set(fighter, (uses.get(fighter) ?? 0) + 1);
}
const traitUses = new Map<Trait, number>();
for (const [{ character }, count] of uses) {
  traitUses.set(character.trait, (traitUses.get(character.trait) ?? 0) + count);
}
const ranked = [...uses].sort((left, right) => right[1] - left[1]);
console.log(`最佳解擋下招式的隊數 0/1/2/3：${blockedTeams.join("/")}`);
console.log(
  `最常上場：${ranked
    .slice(0, 5)
    .map(([{ character }, n]) => `${character.name} ${String(n)}`)
    .join("、")}`
);
console.log(`特質上場：${[...traitUses].map(([trait, n]) => `${trait} ${String(n)}`).join("、")}`);
const unused = cast.filter(fighter => !uses.has(fighter)).map(({ character }) => character.name);
console.log(`從未進最佳解（${String(unused.length)}）：${unused.join("、")}`);

console.log("\n擁有角色數 → 占全角色最佳解（沒有試用／加 9 隻試用）");
function trialCast(): Fighter[] {
  const pool = shuffle(cast);
  const answers = ANSWERS.map(trait =>
    known(pool.find(({ character }) => character.trait === trait))
  );
  return [...answers, ...pool.filter(fighter => !answers.includes(fighter))].slice(0, TRIALS);
}
for (const size of ROSTER_SIZES) {
  const without: number[] = [];
  const withTrial: number[] = [];
  for (let sample = 0; sample < ROSTER_SAMPLES; sample += 1) {
    const owned = shuffle(cast).slice(0, size);
    for (const { puzzle, best } of days) {
      const alone = solve(owned, puzzle);
      if (alone) without.push(alone.total / best.total);
      withTrial.push(
        known(solve([...new Set([...owned, ...trialCast()])], puzzle)).total / best.total
      );
    }
  }
  console.log(
    `${String(size).padStart(3)}  ${without.length > 0 ? percent(mean(without)) : "無法出滿"} ／ ${percent(mean(withTrial))}`
  );
}

console.log("\n固定九隻全部強化，對上沒強化的最佳解");
for (const enhance of [0, 1, 2, 3, 4, 5]) {
  const power = powerOf(5, enhance);
  const ratios = fixedShare.map(value => value * power);
  const wins = ratios.filter(value => value > 1).length;
  console.log(
    `+${String(enhance)}  ${percent(mean(ratios))}，贏 ${String(wins)}/${String(days.length)} 題`
  );
}
