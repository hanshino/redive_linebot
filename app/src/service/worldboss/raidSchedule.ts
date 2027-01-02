import { addDays, weekdayOf } from "../../util/taipeiDate";
import { RAID_CAST } from "./raidCast";
import { PUZZLES, type Puzzle, type Trait } from "./raidRules";

/** 決戰：同一隻大王。之前的每一天各是一隻小王。 */
export const FINAL_DAYS = 3;
/** 至少一隻小王 */
const MIN_EVENT_DAYS = FINAL_DAYS + 1;
const MAX_EVENT_DAYS = 17;
/** 沒指定結束日時，至少辦滿一週 */
const DEFAULT_MIN_DAYS = 7;
const SUNDAY = 0;
/** 本期排名可以缺幾天：取每人最好的（總天數 − 3）天 */
const SPARE_DAYS = 3;
/** 每打倒一隻小王，大王減少的血量（百分比），以及減少的上限 */
const FINAL_HP_CUT_PERCENT = 5;
const FINAL_HP_CUT_MAX_PERCENT = 35;

export const TRIAL_SIZE = 9;
/** 留三個位子給守護、破盾、打斷 */
export const MAX_FEATURED = 6;
const ANSWERS: readonly Trait[] = ["guard", "break", "interrupt"];

export type Random = () => number;

function shuffle<T>(items: readonly T[], random: Random): T[] {
  return items
    .map(item => ({ item, at: random() }))
    .sort((left, right) => left.at - right.at)
    .map(({ item }) => item);
}

const keyOf = ({ weakness, move, slot }: Puzzle): string => `${weakness}:${move}:${String(slot)}`;

/**
 * The puzzles of the next event. The 27 are dealt like a shuffled deck: none returns before the
 * others have been used, and none twice in one event.
 * @param used every puzzle set so far, in the order they were dealt
 * @param count how many days the event has, 27 at most
 */
export function drawPuzzles(used: readonly Puzzle[], count: number, random: Random): Puzzle[] {
  const dealt = used.length % PUZZLES.length;
  const gone = new Set(used.slice(used.length - dealt).map(keyOf));
  const left = shuffle(
    PUZZLES.filter(puzzle => !gone.has(keyOf(puzzle))),
    random
  ).slice(0, count);
  const drawn = new Set(left.map(keyOf));
  const fresh = shuffle(
    PUZZLES.filter(puzzle => !drawn.has(keyOf(puzzle))),
    random
  );
  return [...left, ...fresh.slice(0, count - left.length)];
}

/** 當天的試用角色：本期新角色優先，守護、破盾、打斷至少各一。 */
export function drawTrial(featured: readonly number[], random: Random): number[] {
  const deck = shuffle(RAID_CAST, random);
  const trial = RAID_CAST.filter(({ unitId }) => featured.includes(unitId));
  for (const answer of ANSWERS) {
    if (trial.some(({ trait }) => trait === answer)) continue;
    trial.push(...deck.filter(({ trait }) => trait === answer).slice(0, 1));
  }
  const rest = deck.filter(character => !trial.includes(character));
  return [...trial, ...rest].slice(0, TRIAL_SIZE).map(({ unitId }) => unitId);
}

/** 第幾天打哪一隻：最後三天是大王，之前每天一隻小王。 */
export function positionOfDay(index: number, days: number): number {
  return Math.min(index, days - FINAL_DAYS) + 1;
}

/** 從開打日到結束日，含頭尾 */
export function datesOf(startDate: string, endDate: string): string[] {
  const dates: string[] = [];
  for (let date = startDate; date <= endDate; date = addDays(date, 1)) dates.push(date);
  return dates;
}

/** 本期排名取每人最好的幾天 */
export function countedDaysOf(startDate: string, endDate: string): number {
  return Math.max(1, datesOf(startDate, endDate).length - SPARE_DAYS);
}

/** 辦滿一週後的第一個週日。週五開打就是 10 天。 */
export function defaultEndOf(startDate: string): string {
  const earliest = addDays(startDate, DEFAULT_MIN_DAYS - 1);
  return addDays(earliest, (7 - weekdayOf(earliest)) % 7);
}

/** 決戰要落在週五到週日，所以一定在週日結束。 */
export function isValidEnd(startDate: string, endDate: string): boolean {
  return (
    weekdayOf(endDate) === SUNDAY &&
    endDate >= addDays(startDate, MIN_EVENT_DAYS - 1) &&
    endDate <= addDays(startDate, MAX_EVENT_DAYS - 1)
  );
}

/** 大王的血量上限，依已打倒的小王數減少。 */
export function finalHpOf(baseHp: number, defeatedScouts: number): number {
  const cut = Math.min(FINAL_HP_CUT_MAX_PERCENT, FINAL_HP_CUT_PERCENT * defeatedScouts);
  return Math.floor((baseHp * (100 - cut)) / 100);
}
