import "../src/util/loadEnv";
import moment from "moment";
import * as JankenAutoMatchmakingService from "../src/service/janken/JankenAutoMatchmakingService";
import type { DailyRunResult } from "../src/service/janken/JankenAutoMatchmakingService";
import { toUtc8Date } from "../src/util/date";
import { errorCodeText } from "../src/util/errorInfo";
import { DefaultLogger } from "../src/util/Logger";

const TPE_OFFSET_MINUTES = 8 * 60;
const SCHEDULE_HOUR = 21;
const SCHEDULE_MINUTE = 0;

export function isScheduleWindow(now: Date): boolean {
  const taipeiNow = moment(now).utcOffset(TPE_OFFSET_MINUTES);
  return taipeiNow.hour() === SCHEDULE_HOUR && taipeiNow.minute() === SCHEDULE_MINUTE;
}

function assertFunction(value: unknown, name: string): void {
  if (typeof value !== "function") throw new Error(`${name} must be a function`);
}

export async function main({
  now = new Date(),
  clock = () => new Date(),
  rng = Math.random,
}: { now?: Date; clock?: () => Date; rng?: () => number } = {}): Promise<
  DailyRunResult | (DailyRunResult & { skipped: true; reason: string })
> {
  const eventNow = new Date(now);
  if (Number.isNaN(eventNow.getTime())) throw new Error("Invalid auto-janken run time");
  assertFunction(clock, "clock");
  assertFunction(rng, "rng");

  const runDate = toUtc8Date(eventNow);
  // The durable run_date claim prevents duplicates, while this minute-sized gate prevents an
  // operator/restarted worker from compensating a missed 21:00 tick later in the day.
  if (!isScheduleWindow(eventNow)) {
    return {
      claimed: false,
      skipped: true,
      reason: "outside_schedule_window",
      runDate,
      matches: [],
      byeUserIds: [],
      results: [],
    };
  }

  const result = await JankenAutoMatchmakingService.runDailyAutoMatch({
    runDate,
    now: eventNow,
    clock,
    rng,
  });
  DefaultLogger.info(
    `[AutoJanken] run_date=${runDate} claimed=${String(result.claimed)} ` +
      `matches=${String(result.matches.length)} byes=${String(result.byeUserIds.length)}`
  );
  return result;
}

if (require.main === module) {
  main()
    .then(() => process.exit(0))
    .catch((error: unknown) => {
      DefaultLogger.error(`[AutoJanken] fatal code=${errorCodeText(error)}`);
      process.exit(1);
    });
}
