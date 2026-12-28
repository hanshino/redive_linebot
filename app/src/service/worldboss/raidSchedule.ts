import { addDays } from "../../util/taipeiDate";
import { RAID_CAST } from "./raidCast";
import { PUZZLES, type Puzzle, type Trait } from "./raidRules";

/** 前哨戰：每天一隻小王 */
export const SCOUT_DAYS = 7;
/** 決戰：同一隻大王 */
export const FINAL_DAYS = 3;
export const EVENT_DAYS = SCOUT_DAYS + FINAL_DAYS;
export const FINAL_POSITION = SCOUT_DAYS + 1;
/** 每打倒一隻小王，大王減少的血量（百分比） */
const FINAL_HP_CUT_PERCENT = 5;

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
 */
export function drawPuzzles(used: readonly Puzzle[], random: Random): Puzzle[] {
  const dealt = used.length % PUZZLES.length;
  const gone = new Set(used.slice(used.length - dealt).map(keyOf));
  const left = shuffle(
    PUZZLES.filter(puzzle => !gone.has(keyOf(puzzle))),
    random
  ).slice(0, EVENT_DAYS);
  const drawn = new Set(left.map(keyOf));
  const fresh = shuffle(
    PUZZLES.filter(puzzle => !drawn.has(keyOf(puzzle))),
    random
  );
  return [...left, ...fresh.slice(0, EVENT_DAYS - left.length)];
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

/** 第幾天打哪一隻：1–7 是小王，之後都是大王。 */
export function positionOfDay(index: number): number {
  return Math.min(index + 1, FINAL_POSITION);
}

export function datesOf(startDate: string): string[] {
  return Array.from({ length: EVENT_DAYS }, (_, index) => addDays(startDate, index));
}

/** 王的血量上限；大王依已打倒的小王數減少。 */
export function maxHpOf(position: number, baseHp: number, defeatedScouts: number): number {
  if (position !== FINAL_POSITION) return baseHp;
  return Math.floor((baseHp * (100 - FINAL_HP_CUT_PERCENT * defeatedScouts)) / 100);
}
