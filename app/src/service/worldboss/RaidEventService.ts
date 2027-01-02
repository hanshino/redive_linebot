import { setImmediate } from "node:timers/promises";
import type { Board, BoardRow } from "../../model/worldboss/RaidDailyResult";
import * as RaidBoss from "../../model/worldboss/RaidBoss";
import type { RaidBossRow } from "../../model/worldboss/RaidBoss";
import * as RaidDailyResult from "../../model/worldboss/RaidDailyResult";
import * as RaidDay from "../../model/worldboss/RaidDay";
import type { RaidDayRow, StoredPuzzle } from "../../model/worldboss/RaidDay";
import * as RaidEvent from "../../model/worldboss/RaidEvent";
import type { RaidEventRow } from "../../model/worldboss/RaidEvent";
import * as WorldBoss from "../../model/worldboss/WorldBoss";
import { transaction, type Executor, type Id } from "../../model/queryBuilder";
import { canonicalPositiveInteger } from "../../util/decimalInteger";
import { errorInfo } from "../../util/errorInfo";
import { optionalText } from "../../util/optionalText";
import { addDays, isCalendarDate, taipeiDate } from "../../util/taipeiDate";
import { RAID_CAST } from "./raidCast";
import { PUZZLES, type Puzzle } from "./raidRules";
import { scoutOf } from "./raidScouts";
import { nextRewardOf, rewardOf } from "./raidReward";
import {
  countedDaysOf,
  datesOf,
  defaultEndOf,
  drawPuzzles,
  drawTrial,
  finalHpOf,
  isValidEnd,
  MAX_FEATURED,
  positionOfDay,
  type Random,
} from "./raidSchedule";
import { solve } from "./raidSolver";
import { RAID_FINAL_HP, RAID_SCOUT_HP } from "./worldBossConfig";

/** 開打前幾天開始預告 */
const PREVIEW_DAYS = 3;

/** What an admin sends. Every field is validated here, not assumed. */
export interface RaidEventInput {
  name?: unknown;
  announcement?: unknown;
  /** YYYY-MM-DD, today at the earliest: that opens it at once */
  start_date?: unknown;
  /** YYYY-MM-DD, a Sunday. Left out, the first one after a full week. */
  end_date?: unknown;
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
  /** 這一輪剩下的血量；王倒下就重生，所以不會是 0 */
  remainingHp: number;
  /** 已討伐幾次 */
  kills: number;
  /** 出過刀的人目前各能領多少，以及再討伐一次變多少（到上限是 null） */
  reward: number;
  nextReward: number | null;
  /** 第一次打倒的時間 */
  defeatedAt: Date | null;
}

export interface EventSummary {
  id: Id;
  name: string;
  announcement: string | null;
  /** YYYY-MM-DD */
  startDate: string;
  endDate: string;
}

/** 預告中的一期與它的大王 */
export interface UpcomingEvent extends EventSummary {
  bossName: string;
  bossImage: string | null;
}

export interface RaidToday {
  eventId: Id;
  event: EventSummary;
  /** 第幾天，從 1 開始 */
  dayNo: number;
  bossName: string;
  bossImage: string | null;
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
  cancelEvent: (id: Id) => Promise<void>;
  getUpcoming: () => Promise<UpcomingEvent | null>;
  getLatest: () => Promise<EventSummary | null>;
  listEvents: () => Promise<AdminEvent[]>;
}

export interface AdminEvent extends EventSummary {
  bossName: string;
  status: "scheduled" | "active" | "ended";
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

function summaryOf(event: RaidEventRow): EventSummary {
  return {
    id: event.id,
    name: event.name,
    announcement: event.announcement,
    startDate: event.start_date,
    endDate: event.end_date,
  };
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

/** 王的名字與圖；小王看當天的題目 */
export async function faceOf(
  boss: RaidBossRow,
  puzzle: Puzzle
): Promise<{ name: string; image: string | null }> {
  if (boss.world_boss_id === null) return scoutOf(puzzle);
  const catalog = await WorldBoss.list();
  return catalog.find(({ id }) => String(id) === String(boss.world_boss_id)) ?? scoutOf(puzzle);
}

export async function bossStatus(boss: RaidBossRow, trx?: Executor): Promise<BossStatus> {
  const isFinal = boss.world_boss_id !== null;
  const baseHp = Number(boss.base_hp);
  const maxHp = isFinal
    ? finalHpOf(baseHp, await RaidBoss.countDefeatedBefore(boss.event_id, boss.position, trx))
    : baseHp;
  const damage = Number(boss.damage_taken);
  const kills = Math.floor(damage / maxHp);
  return {
    position: boss.position,
    isFinal,
    worldBossId: boss.world_boss_id,
    maxHp,
    remainingHp: maxHp - (damage % maxHp),
    kills,
    reward: rewardOf(isFinal, kills),
    nextReward: nextRewardOf(isFinal, kills),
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
   * Sets up an event: its bosses and, for each of its days, the puzzle, the trial characters
   * and the best possible answer. The puzzles stay secret until their day: no caller may show
   * more than `getToday` returns.
   * @returns the new event id
   */
  async function createEvent(input: RaidEventInput): Promise<number> {
    const name = nameOf(input.name);
    const startDate = input.start_date;
    if (!isCalendarDate(startDate) || startDate < taipeiDate(clock())) {
      throw fail("INVALID_START_DATE");
    }
    const endDate = input.end_date ?? defaultEndOf(startDate);
    if (!isCalendarDate(endDate) || !isValidEnd(startDate, endDate)) {
      throw fail("INVALID_END_DATE");
    }
    const featured = featuredOf(input.featured_unit_ids);
    const worldBossId = await bossIdOf(input.boss_id);
    const dates = datesOf(startDate, endDate);
    const finalPosition = positionOfDay(dates.length - 1, dates.length);
    if (await RaidDay.existsBetween(startDate, endDate)) throw fail("EVENT_OVERLAP");

    const puzzles = drawPuzzles((await RaidDay.listPuzzles()).map(puzzleOf), dates.length, random);
    const best = await bestDamages(puzzles);

    try {
      return await transaction(async trx => {
        const eventId = await RaidEvent.insert(trx, {
          name,
          announcement: optionalText(input.announcement),
          startDate,
          endDate,
        });
        const bossIds = new Map<number, number>();
        for (let position = 1; position <= finalPosition; position += 1) {
          const isFinal = position === finalPosition;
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
          const bossId = bossIds.get(positionOfDay(index, dates.length));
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
    const [boss, event] = await Promise.all([
      RaidBoss.find(day.boss_id),
      RaidEvent.find(day.event_id),
    ]);
    if (!boss || !event) throw new Error("raid_day has no boss or event");
    const puzzle = puzzleOf(day);
    const shown = await faceOf(boss, puzzle);
    return {
      eventId: day.event_id,
      event: summaryOf(event),
      dayNo: datesOf(event.start_date, day.date).length,
      bossName: shown.name,
      bossImage: shown.image,
      date: day.date,
      puzzle,
      trialUnitIds: day.trial_unit_ids,
      boss: await bossStatus(boss),
    };
  }

  /** Takes back an event nobody can have played yet. One that has started stays. */
  async function cancelEvent(id: Id): Promise<void> {
    await transaction(async trx => {
      const event = await RaidEvent.findForUpdate(id, trx);
      if (!event) throw fail("EVENT_NOT_FOUND");
      if (event.start_date <= taipeiDate(clock())) throw fail("EVENT_STARTED");
      await RaidDay.removeByEvent(trx, id);
      await RaidBoss.removeByEvent(trx, id);
      await RaidEvent.markCancelled(trx, id, clock());
    });
  }

  async function listEvents(): Promise<AdminEvent[]> {
    const today = taipeiDate(clock());
    const events = await RaidEvent.listWithFinalBoss();
    return events.map(event => {
      const summary = summaryOf(event);
      let status: AdminEvent["status"] = "active";
      if (summary.startDate > today) status = "scheduled";
      else if (summary.endDate < today) status = "ended";
      return { ...summary, bossName: event.boss_name, status };
    });
  }

  /** 預告期間的下一期：只有主題與大王，不含題目 */
  async function getUpcoming(): Promise<UpcomingEvent | null> {
    const today = taipeiDate(clock());
    const next = await RaidEvent.findStarting(addDays(today, 1), addDays(today, PREVIEW_DAYS));
    if (!next) return null;
    const found = (await RaidEvent.listWithFinalBoss()).find(({ id }) => id === next.id);
    return {
      ...summaryOf(next),
      bossName: found?.boss_name ?? "",
      bossImage: found?.boss_image ?? null,
    };
  }

  /** 進行中或剛結束的那一期 */
  async function getLatest(): Promise<EventSummary | null> {
    const event = await RaidEvent.findLatestStartedBy(taipeiDate(clock()));
    return event ? summaryOf(event) : null;
  }

  return { createEvent, getToday, cancelEvent, getUpcoming, getLatest, listEvents };
}

/** 可以設為本期新角色的角色 */
export function listCast(): { unitId: number; name: string }[] {
  return RAID_CAST.map(({ unitId, name }) => ({ unitId, name }));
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
  limit: number,
  trx?: Executor
): Promise<BoardRow[]> {
  const event = await RaidEvent.find(eventId, trx);
  if (!event) return [];
  const days = countedDaysOf(event.start_date, event.end_date);
  return await RaidDailyResult.eventRanking(board, eventId, { days, limit }, trx);
}

export const { createEvent, getToday, cancelEvent, getUpcoming, getLatest, listEvents } =
  createRaidEventService();
