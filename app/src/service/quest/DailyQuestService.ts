import config from "config";
import moment from "moment";
import * as DailyQuest from "../../model/quest/DailyQuest";
import * as DailyQuestBridgeState from "../../model/quest/DailyQuestBridgeState";
import * as DailyQuestCompletion from "../../model/quest/DailyQuestCompletion";
import * as DailyQuestJanken from "../../model/quest/DailyQuestJanken";
import type { CandidateResult, ResultCursor, TimeRange } from "../../model/quest/DailyQuestJanken";
import * as DailyQuestWeeklyClaim from "../../model/quest/DailyQuestWeeklyClaim";
import * as SigninLedger from "../../model/user/SigninLedger";
import { transaction, type Executor } from "../../model/queryBuilder";
import { toUtc8Date, todayUtc8 } from "../../util/date";
import { errorCodeText } from "../../util/errorInfo";
import { DefaultLogger } from "../../util/logger";
import * as AchievementEngineService from "../achievement/AchievementEngineService";
import * as StoneLedgerService from "../stone/StoneLedgerService";

const PAGE_SIZE = 500;

type Db = Executor | null | undefined;

export interface ActiveState {
  /** YYYY-MM-DD */
  sinceDate: string;
  activatedAt: Date;
}

export type Settlement =
  | { status: "inactive" | "ineligible" | "completed" }
  | { status: "seeded" | "rewarded"; rewarded: boolean; weeklyRewarded: boolean };

export interface RunResult {
  activated: boolean;
  processed: number;
  rewarded: number;
  weeklyRewarded: number;
  failed: number;
}

function normalizeDate(value: Date | string, label = "date"): string {
  const date = value instanceof Date ? toUtc8Date(value) : value;
  if (!moment(date, "YYYY-MM-DD", true).isValid()) throw new Error(`Invalid ${label}`);
  return date;
}

function addDays(date: string, days: number): string {
  return moment.utc(date, "YYYY-MM-DD").add(days, "days").format("YYYY-MM-DD");
}

/** The UTC+8 day: from `start` up to, not including, `end`. */
export function dateBounds(date: Date | string): TimeRange {
  const normalized = normalizeDate(date);
  const start = moment.parseZone(`${normalized}T00:00:00+08:00`);
  return { start: start.toDate(), end: start.clone().add(1, "day").toDate() };
}

/** The Sunday the week of `date` starts on. */
export function weekStartOf(date: Date | string): string {
  const day = moment.utc(normalizeDate(date), "YYYY-MM-DD");
  return day.subtract(day.day(), "days").format("YYYY-MM-DD");
}

function rewardAmount(path: string): number {
  const amount = config.get<unknown>(path);
  if (typeof amount !== "number") throw new TypeError(`config ${path} must be a number`);
  return amount;
}

export async function hasNormalSignin(db: Db, userId: string, date: string): Promise<boolean> {
  return await SigninLedger.exists({ userId, date, source: "normal" }, db);
}

export async function hasQualifyingJanken(db: Db, userId: string, date: string): Promise<boolean> {
  if (await DailyQuestJanken.hasManualResult(userId, dateBounds(date), db)) return true;
  return await DailyQuestJanken.hasAutoResult(userId, date, db);
}

export async function isEligible(db: Db, userId: string, date: string): Promise<boolean> {
  if (!(await hasNormalSignin(db, userId, date))) return false;
  return await hasQualifyingJanken(db, userId, date);
}

async function countWeek(db: Db, userId: string, date: string, sinceDate: string): Promise<number> {
  const start = weekStartOf(date);
  const week = { start, end: addDays(start, 7) };
  // The week the bridge was activated in also has quests from before there were completions.
  return start === weekStartOf(sinceDate)
    ? await DailyQuest.countDays(userId, week, db)
    : await DailyQuestCompletion.count(userId, week, db);
}

/** @returns null until an operator has activated the bridge */
export async function readActiveState(db?: Db): Promise<ActiveState | null> {
  const row = await DailyQuestBridgeState.find(db);
  if (!row?.activated_at) return null;
  return { sinceDate: normalizeDate(row.since_date, "since_date"), activatedAt: row.activated_at };
}

export async function settleUserDay(
  userId: string,
  date: Date | string,
  sinceDate: Date | string
): Promise<Settlement> {
  const questDate = normalizeDate(date);
  const fixedSinceDate = normalizeDate(sinceDate, "since_date");
  if (questDate < fixedSinceDate) throw new Error("quest date precedes since_date");
  const state = await readActiveState();
  if (state?.sinceDate !== fixedSinceDate) return { status: "inactive" };

  // U6 contract: ensure is autocommit and must happen before opening the effect transaction.
  await AchievementEngineService.ensureUserLock(userId);
  return await transaction<Settlement>(async trx => {
    await AchievementEngineService.lockUserInTransaction(trx, userId);
    if (!(await isEligible(trx, userId, questDate))) return { status: "ineligible" };

    if (await DailyQuestCompletion.exists(userId, questDate, trx)) return { status: "completed" };

    const alreadyPaid = await DailyQuest.existsOn(userId, questDate, trx);

    await DailyQuestCompletion.insert(userId, questDate, trx);
    if (!alreadyPaid) {
      await DailyQuest.insert(userId, questDate, trx);
      await StoneLedgerService.grant({
        userId,
        amount: rewardAmount("daily_quest.reward.itemAmount"),
        kind: "daily_quest",
        trx,
      });
    }

    const weekStart = weekStartOf(questDate);
    let weeklyRewarded = false;
    if ((await countWeek(trx, userId, questDate, fixedSinceDate)) >= 7) {
      if (!(await DailyQuestWeeklyClaim.exists(userId, weekStart, trx))) {
        await DailyQuestWeeklyClaim.insert(userId, weekStart, trx);
        await StoneLedgerService.grant({
          userId,
          amount: rewardAmount("daily_quest.weekly_reward.itemAmount"),
          kind: "daily_quest_weekly",
          trx,
        });
        weeklyRewarded = true;
      }
    }
    return {
      status: alreadyPaid ? "seeded" : "rewarded",
      rewarded: !alreadyPaid,
      weeklyRewarded,
    };
  });
}

/** Every player on the pages `nextPage` returns, read until one is not full. */
async function scanUsers(
  nextPage: (cursor: ResultCursor) => Promise<CandidateResult[]>,
  initialCursor: ResultCursor
): Promise<Set<string>> {
  const users = new Set<string>();
  let cursor = initialCursor;
  let rows: CandidateResult[];
  do {
    rows = await nextPage(cursor);
    for (const row of rows) users.add(row.user_id);
    const last = rows.at(-1);
    if (last) cursor = { createdAt: last.created_at, id: last.id };
  } while (rows.length >= PAGE_SIZE);
  return users;
}

async function candidateUsersForDate(date: string): Promise<Set<string>> {
  const range = dateBounds(date);
  const manual = await scanUsers(
    cursor => DailyQuestJanken.listManualCandidates({ date, range, cursor, limit: PAGE_SIZE }),
    { createdAt: range.start, id: 0 }
  );
  const auto = await scanUsers(
    cursor => DailyQuestJanken.listAutoCandidates({ date, cursor, limit: PAGE_SIZE }),
    { createdAt: new Date(0), id: 0 }
  );
  return new Set([...manual, ...auto]);
}

/** Settles every day from since_date to `today` for every player who qualifies and is not done. */
export async function run({
  today = todayUtc8(),
}: { today?: Date | string } = {}): Promise<RunResult> {
  const result: RunResult = {
    activated: false,
    processed: 0,
    rewarded: 0,
    weeklyRewarded: 0,
    failed: 0,
  };
  const state = await readActiveState();
  if (!state) return result;
  result.activated = true;

  const endDate = normalizeDate(today, "today");
  for (let date = state.sinceDate; date <= endDate; date = addDays(date, 1)) {
    const users = await candidateUsersForDate(date);
    for (const userId of users) {
      try {
        const settled = await settleUserDay(userId, date, state.sinceDate);
        if (!("rewarded" in settled)) continue;
        result.processed += 1;
        if (settled.rewarded) result.rewarded += 1;
        if (settled.weeklyRewarded) result.weeklyRewarded += 1;
      } catch (error) {
        result.failed += 1;
        DefaultLogger.warn(`[DailyQuest] settlement failed code=${errorCodeText(error)}`);
      }
    }
  }
  return result;
}
