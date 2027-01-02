import * as RaidBoss from "../../model/worldboss/RaidBoss";
import * as RaidDay from "../../model/worldboss/RaidDay";
import * as RaidEvent from "../../model/worldboss/RaidEvent";
import { addDays, taipeiDate, weekdayOf } from "../../util/taipeiDate";
import * as RaidEventService from "./RaidEventService";
import { EVENT_DAYS } from "./raidSchedule";
import { RAID_AUTO_BOSS_IDS } from "./worldBossConfig";

const FRIDAY = 5;
/** 提前幾天建立，留時間修改或取消 */
const LEAD_DAYS = 7;

/** 每月第一個週五。@param month YYYY-MM */
export function firstFridayOf(month: string): string {
  const first = `${month}-01`;
  return addDays(first, (FRIDAY - weekdayOf(first) + 7) % 7);
}

/** 沒當過大王的優先，其次是最久沒出場的 */
function nextBoss(pool: readonly number[], usedOldestFirst: readonly string[]): number | undefined {
  const lastUse = (id: number): number => usedOldestFirst.indexOf(String(id));
  return [...pool].sort((left, right) => lastUse(left) - lastUse(right))[0];
}

/**
 * Sets up next month's event a week ahead. Does nothing while the pool of final bosses is empty,
 * which is how it is switched off, when that month already has an event or had one an admin
 * cancelled, or when an earlier event still runs into those days.
 * @returns the new event id, or null when there was nothing to open
 */
export async function openNextEvent(
  now = new Date(),
  pool: readonly number[] = RAID_AUTO_BOSS_IDS
): Promise<number | null> {
  const today = taipeiDate(now);
  const month = addDays(today, LEAD_DAYS).slice(0, 7);
  const startDate = firstFridayOf(month);
  if (startDate <= today || startDate > addDays(today, LEAD_DAYS)) return null;
  const nextMonth = `${addDays(`${month}-01`, 31).slice(0, 7)}-01`;
  if (await RaidEvent.existsStarting(`${month}-01`, addDays(nextMonth, -1))) return null;
  if (await RaidDay.existsBetween(startDate, addDays(startDate, EVENT_DAYS - 1))) return null;
  const used = (await RaidBoss.listFinalsByLastUse()).map(String);
  const bossId = nextBoss(pool, used);
  if (bossId === undefined) return null;
  return await RaidEventService.createEvent({
    name: `${String(Number(month.slice(5)))} 月世界王`,
    start_date: startDate,
    boss_id: bossId,
  });
}
