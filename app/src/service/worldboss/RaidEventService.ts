import { setImmediate } from "node:timers/promises";
import type { Board, BoardRow } from "../../model/worldboss/RaidDailyResult";
import * as RaidBoss from "../../model/worldboss/RaidBoss";
import type { RaidBossRow } from "../../model/worldboss/RaidBoss";
import * as RaidDailyResult from "../../model/worldboss/RaidDailyResult";
import * as RaidDay from "../../model/worldboss/RaidDay";
import type { RaidDayRow, StoredPuzzle } from "../../model/worldboss/RaidDay";
import * as RaidEvent from "../../model/worldboss/RaidEvent";
import * as WorldBoss from "../../model/worldboss/WorldBoss";
import { transaction, type Executor, type Id } from "../../model/queryBuilder";
import { canonicalPositiveInteger } from "../../util/decimalInteger";
import { errorInfo } from "../../util/errorInfo";
import { optionalText } from "../../util/optionalText";
import { isCalendarDate, taipeiDate, weekdayOf } from "../../util/taipeiDate";
import { RAID_CAST } from "./raidCast";
import { PUZZLES, type Puzzle } from "./raidRules";
import {
  datesOf,
  drawPuzzles,
  drawTrial,
  FINAL_POSITION,
  MAX_FEATURED,
  maxHpOf,
  positionOfDay,
  type Random,
} from "./raidSchedule";
import { solve } from "./raidSolver";
import { RAID_FINAL_HP, RAID_SCOUT_HP } from "./worldBossConfig";

const FRIDAY = 5;
/** 本期排名取每人最好的幾天 */
const COUNTED_DAYS = 7;

/** What an admin sends. Every field is validated here, not assumed. */
export interface RaidEventInput {
  name?: unknown;
  announcement?: unknown;
  /** YYYY-MM-DD, a Friday */
  start_date?: unknown;
  /** 大王 */
  boss_id?: unknown;
  /** 本期新角色 */
  featured_unit_ids?: unknown;
}

export interface BossStatus {
  position: number;
  isFinal: boolean;
  worldBossId: Id | null;
  maxHp: number;
  remainingHp: number;
  defeatedAt: Date | null;
}

export interface RaidToday {
  eventId: Id;
  date: string;
  puzzle: Puzzle;
  trialUnitIds: number[];
  boss: BossStatus;
}

export interface RaidEventServiceOptions {
  clock?: () => Date;
  random?: Random;
}

export interface RaidEventService {
  createEvent: (input: RaidEventInput) => Promise<number>;
  getToday: () => Promise<RaidToday | null>;
}

function fail(code: string): Error & { code: string } {
  return Object.assign(new Error(code), { code });
}

function nameOf(value: unknown): string {
  const name = typeof value === "string" ? value.trim() : "";
  if (name === "" || name.length > 64) throw fail("INVALID_NAME");
  return name;
}

function featuredOf(value: unknown): number[] {
  if (value === undefined || value === null) return [];
  const known = new Set<unknown>(RAID_CAST.map(({ unitId }) => unitId));
  if (
    !Array.isArray(value) ||
    value.length > MAX_FEATURED ||
    new Set(value).size !== value.length ||
    !value.every((id): id is number => known.has(id))
  ) {
    throw fail("INVALID_FEATURED_UNITS");
  }
  return value;
}

async function bossIdOf(value: unknown): Promise<string> {
  let id: string;
  try {
    id = canonicalPositiveInteger(value);
  } catch {
    throw fail("INVALID_BOSS");
  }
  const bosses = await WorldBoss.list();
  if (!bosses.some(boss => String(boss.id) === id)) throw fail("INVALID_BOSS");
  return id;
}

/** The puzzle a stored day holds. Throws when the row names one the rules do not know. */
export function puzzleOf(stored: StoredPuzzle): Puzzle {
  const puzzle = PUZZLES.find(
    ({ weakness, move, slot }) =>
      weakness === stored.weakness && move === stored.move && slot === stored.slot
  );
  if (!puzzle) throw new Error("raid_day holds an unknown puzzle");
  return puzzle;
}

export async function bossStatus(boss: RaidBossRow, trx?: Executor): Promise<BossStatus> {
  const isFinal = boss.position === FINAL_POSITION;
  const defeatedScouts = isFinal
    ? await RaidBoss.countDefeatedBefore(boss.event_id, boss.position, trx)
    : 0;
  const maxHp = maxHpOf(boss.position, Number(boss.base_hp), defeatedScouts);
  return {
    position: boss.position,
    isFinal,
    worldBossId: boss.world_boss_id,
    maxHp,
    remainingHp: Math.max(0, maxHp - Number(boss.damage_taken)),
    defeatedAt: boss.defeated_at,
  };
}

/** 100 分的當日最佳解。讓出執行緒，算十題時機器人仍能回應。 */
async function bestDamages(puzzles: readonly Puzzle[]): Promise<number[]> {
  const cast = RAID_CAST.map(character => ({ character, power: 1 }));
  const totals: number[] = [];
  for (const puzzle of puzzles) {
    await setImmediate();
    const best = solve(cast, puzzle);
    if (!best) throw new Error("the raid cast is too small");
    totals.push(best.total);
  }
  return totals;
}

export function createRaidEventService({
  clock = () => new Date(),
  random = Math.random,
}: RaidEventServiceOptions = {}): RaidEventService {
  /**
   * Sets up an event: its bosses and, for each of its ten days, the puzzle, the trial characters
   * and the best possible answer. The puzzles stay secret until their day: no caller may show
   * more than `getToday` returns.
   * @returns the new event id
   */
  async function createEvent(input: RaidEventInput): Promise<number> {
    const name = nameOf(input.name);
    const startDate = input.start_date;
    if (
      !isCalendarDate(startDate) ||
      weekdayOf(startDate) !== FRIDAY ||
      startDate <= taipeiDate(clock())
    ) {
      throw fail("INVALID_START_DATE");
    }
    const featured = featuredOf(input.featured_unit_ids);
    const worldBossId = await bossIdOf(input.boss_id);
    const dates = datesOf(startDate);
    const lastDate = dates.at(-1) ?? startDate;
    if (await RaidDay.existsBetween(startDate, lastDate)) throw fail("EVENT_OVERLAP");

    const puzzles = drawPuzzles((await RaidDay.listPuzzles()).map(puzzleOf), random);
    const best = await bestDamages(puzzles);

    try {
      return await transaction(async trx => {
        const eventId = await RaidEvent.insert(trx, {
          name,
          announcement: optionalText(input.announcement),
          startDate,
        });
        const bossIds = new Map<number, number>();
        for (let position = 1; position <= FINAL_POSITION; position += 1) {
          const isFinal = position === FINAL_POSITION;
          const bossId = await RaidBoss.insert(trx, {
            event_id: eventId,
            position,
            world_boss_id: isFinal ? worldBossId : null,
            base_hp: isFinal ? RAID_FINAL_HP : RAID_SCOUT_HP,
          });
          bossIds.set(position, bossId);
        }
        for (const [index, date] of dates.entries()) {
          const puzzle = puzzles[index];
          const bossId = bossIds.get(positionOfDay(index));
          const bestDamage = best[index];
          if (!puzzle || bossId === undefined || bestDamage === undefined) {
            throw new Error("the raid schedule is incomplete");
          }
          await RaidDay.insert(trx, {
            ...puzzle,
            date,
            event_id: eventId,
            boss_id: bossId,
            best_damage: bestDamage,
            trial_unit_ids: drawTrial(featured, random),
          });
        }
        return eventId;
      });
    } catch (error) {
      // Two admins at once: the day is the primary key, so the second one loses here.
      if (errorInfo(error).code === "ER_DUP_ENTRY") throw fail("EVENT_OVERLAP");
      throw error;
    }
  }

  /** 今天的題目與王；沒有開放時為 null */
  async function getToday(): Promise<RaidToday | null> {
    const day: RaidDayRow | undefined = await RaidDay.find(taipeiDate(clock()));
    if (!day) return null;
    const boss = await RaidBoss.find(day.boss_id);
    if (!boss) throw new Error("raid_day has no boss");
    return {
      eventId: day.event_id,
      date: day.date,
      puzzle: puzzleOf(day),
      trialUnitIds: day.trial_unit_ids,
      boss: await bossStatus(boss),
    };
  }

  return { createEvent, getToday };
}

export async function getDailyRanking(
  board: Board,
  date: string,
  limit: number
): Promise<BoardRow[]> {
  return await RaidDailyResult.dailyRanking(board, date, limit);
}

export async function getEventRanking(
  board: Board,
  eventId: Id,
  limit: number
): Promise<BoardRow[]> {
  return await RaidDailyResult.eventRanking(board, eventId, { days: COUNTED_DAYS, limit });
}

export const { createEvent, getToday } = createRaidEventService();
