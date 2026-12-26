import moment from "moment";
import type { AchievementWithCategory } from "../../model/achievement/Achievement";
import * as SigninLedger from "../../model/user/SigninLedger";
import type { SigninSource } from "../../model/user/SigninLedger";
import { transaction, type Executor } from "../../model/queryBuilder";
import { todayUtc8 } from "../../util/date";
import { errorInfo } from "../../util/errorInfo";
import { DefaultLogger } from "../../util/logger";
import * as AchievementEngineService from "../achievement/AchievementEngineService";
import type { EvaluationResult } from "../achievement/AchievementEngineService";
import { toUnlockNoticeList, type UnlockNotice } from "../achievement/achievementPublicView";
import * as StoneLedgerService from "../stone/StoneLedgerService";

export const MAKEUP_COST = 20000;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export type MakeupErrorCode =
  "INVALID_DATE" | "NOT_CURRENT_MONTH" | "DATE_NOT_PAST" | "INSUFFICIENT_STONES" | "ALREADY_SIGNED";

export type MakeupResult =
  | {
      ok: true;
      date: string;
      cost: number;
      /** 本次補簽新解鎖的成就 */
      unlocked?: UnlockNotice<AchievementWithCategory>[];
    }
  | { ok: false; code: MakeupErrorCode; balance?: number; cost?: number };

export interface SigninSummary {
  /** YYYY-MM */
  month: string;
  /** YYYY-MM-DD */
  today: string;
  daysInMonth: number;
  streak: number;
  total: number;
  monthCount: number;
  fullMonth: boolean;
}

export interface SigninCalendar {
  month: string;
  today: string;
  daysInMonth: number;
  makeupCost: number;
  godStoneBalance: number;
  entries: { date: string; source: SigninSource; costStones: number }[];
  stats: Pick<SigninSummary, "streak" | "total" | "monthCount" | "fullMonth">;
}

class SigninError extends Error {
  public readonly code: MakeupErrorCode;

  public constructor(code: MakeupErrorCode) {
    super(code);
    this.name = "SigninError";
    this.code = code;
  }
}

const isDuplicate = (error: unknown): boolean => errorInfo(error).code === "ER_DUP_ENTRY";

function isValidDate(date: unknown): date is string {
  return (
    typeof date === "string" &&
    DATE_PATTERN.test(date) &&
    moment(date, "YYYY-MM-DD", true).isValid()
  );
}

/**
 * 從 today（今天已簽）或 yesterday（今天未簽但昨天有簽）往回數連續天數。
 * normal 與 makeup 等價 —— ledger 有列就算簽到。
 *
 * @param dates 該使用者所有簽到日期（YYYY-MM-DD，順序不拘）
 */
function computeStreak(dates: readonly string[], today: string): number {
  const set = new Set(dates);
  const yesterday = moment(today, "YYYY-MM-DD").subtract(1, "day").format("YYYY-MM-DD");

  let cursor: string;
  if (set.has(today)) cursor = today;
  else if (set.has(yesterday)) cursor = yesterday;
  else return 0;

  let streak = 0;
  const walker = moment(cursor, "YYYY-MM-DD");
  while (set.has(walker.format("YYYY-MM-DD"))) {
    streak += 1;
    walker.subtract(1, "day");
  }
  return streak;
}
export { computeStreak as _computeStreak };

/**
 * 寫入一筆「正常」簽到（每日一抽觸發）。已存在則不重複寫、不報錯。
 * 呼叫端若傳入 trx，寫入會落在該交易內（每日一抽就是這樣共用同一筆交易）。
 *
 * @param options.date YYYY-MM-DD，預設今天（UTC+8）
 */
export async function recordNormal(
  userId: string,
  options: { trx?: Executor | null; date?: string } = {}
): Promise<{ created: boolean; date: string }> {
  const { trx, date = todayUtc8() } = options;

  if (await SigninLedger.exists({ userId, date }, trx)) return { created: false, date };

  try {
    await SigninLedger.insert({ userId, date, source: "normal", costStones: 0 }, trx);
  } catch (error) {
    if (isDuplicate(error)) return { created: false, date };
    throw error;
  }

  return { created: true, date };
}

/**
 * 補簽：只允許當月、昨天（含）以前的日期，扣除女神石後補一筆 makeup ledger。
 * 錯誤以 domain code 回傳（不 throw），意料外的例外才往上拋。
 *
 * @param date YYYY-MM-DD；玩家送什麼就收什麼，這裡驗證
 */
export async function makeup(userId: string, date: unknown): Promise<MakeupResult> {
  if (!isValidDate(date)) return { ok: false, code: "INVALID_DATE" };

  const today = todayUtc8();
  if (date.slice(0, 7) !== today.slice(0, 7)) return { ok: false, code: "NOT_CURRENT_MONTH" };
  // 字串比較在同格式的 YYYY-MM-DD 上等價於日期比較；今天與未來都不可補。
  if (date >= today) return { ok: false, code: "DATE_NOT_PAST" };

  let balance = 0;
  try {
    await transaction(async trx => {
      // per-user 鎖：SELECT ... FOR UPDATE 鎖住這位使用者的女神石帳列，
      // 讓同一人的補簽序列化 —— 餘額讀取與扣款落在同一把鎖內，
      // 兩筆併發不會各自通過餘額檢查後重複扣。
      // 沒有任何帳列 = 餘額 0，必然被 INSUFFICIENT_STONES 擋下，不需另外鎖。
      balance = await StoneLedgerService.lockBalance(userId, trx);

      // 先看有沒有簽過：已簽的人該拿到 ALREADY_SIGNED，不該被餘額不足蓋掉。
      if (await SigninLedger.exists({ userId, date }, trx)) throw new SigninError("ALREADY_SIGNED");

      if (balance < MAKEUP_COST) throw new SigninError("INSUFFICIENT_STONES");

      // ledger 先寫：unique(user_id, signin_date) 撞車會讓整筆交易回滾，
      // 扣款那列跟著不存在 —— 重複補簽絕不會重複扣女神石。
      await SigninLedger.insert({ userId, date, source: "makeup", costStones: MAKEUP_COST }, trx);

      await StoneLedgerService.deduct({
        userId,
        amount: MAKEUP_COST,
        kind: "signin_makeup",
        ref: date,
        trx,
      });
    });
  } catch (error) {
    if (isDuplicate(error)) return { ok: false, code: "ALREADY_SIGNED" };
    if (error instanceof SigninError) {
      return error.code === "INSUFFICIENT_STONES"
        ? { ok: false, code: error.code, balance, cost: MAKEUP_COST }
        : { ok: false, code: error.code };
    }
    throw error;
  }

  // evaluateAchievements 自己吞例外並回 { unlocked: [] }，補簽本身已經 commit，
  // 成就掛掉不該讓呼叫端以為補簽失敗。
  // 這裡是給前端的出口，投影成 unlock notice —— 不得帶出 condition / notify_message。
  const { unlocked } = await evaluateAchievements(userId, { source: "makeup", date });

  return { ok: true, date, cost: MAKEUP_COST, unlocked: toUnlockNoticeList(unlocked) };
}

/**
 * 簽到統計。streak 跨月連續計算，total 為 ledger 全部筆數，
 * fullMonth 僅在當月每一天都有 ledger 時為 true。
 */
export async function getSummary(
  userId: string,
  options: { trx?: Executor | null } = {}
): Promise<SigninSummary> {
  const today = todayUtc8();
  const month = today.slice(0, 7);
  const daysInMonth = moment(today, "YYYY-MM-DD").daysInMonth();

  const dates = await SigninLedger.listDates(userId, options.trx);
  const monthCount = dates.filter(d => d.startsWith(month)).length;

  return {
    month,
    today,
    daysInMonth,
    streak: computeStreak(dates, today),
    total: dates.length,
    monthCount,
    // unique(user_id, signin_date) 保證一天最多一列，所以列數就等於天數。
    fullMonth: monthCount >= daysInMonth,
  };
}

/** 當月月曆 payload（GET /api/me/signins 的回應本體）。 */
export async function getCalendar(userId: string): Promise<SigninCalendar> {
  const summary = await getSummary(userId);
  const start = `${summary.month}-01`;
  const end = `${summary.month}-${String(summary.daysInMonth).padStart(2, "0")}`;

  const [rows, godStoneBalance] = await Promise.all([
    SigninLedger.listBetween(userId, { start, end }),
    StoneLedgerService.getBalance(userId),
  ]);

  return {
    month: summary.month,
    today: summary.today,
    daysInMonth: summary.daysInMonth,
    makeupCost: MAKEUP_COST,
    godStoneBalance,
    entries: rows.map(row => ({
      date: row.signin_date,
      source: row.source,
      costStones: row.cost_stones,
    })),
    stats: {
      streak: summary.streak,
      total: summary.total,
      monthCount: summary.monthCount,
      fullMonth: summary.fullMonth,
    },
  };
}

/**
 * 簽到成就評估。只在「真的新增了一筆 ledger」之後、交易 commit 完才呼叫，
 * 否則 streak/total 會讀到未提交的狀態。失敗只記錄，不影響簽到本身。
 */
export async function evaluateAchievements(
  userId: string,
  meta: { source: SigninSource; date: string }
): Promise<EvaluationResult> {
  try {
    const summary = await getSummary(userId);
    return await AchievementEngineService.evaluate(userId, "signin", {
      source: meta.source,
      date: meta.date,
      // 當前月份（UTC+8 的 YYYY-MM）—— 讓 definition 能用 condition.month 綁定
      // 特定月份的全勤成就。不從 meta.date 推導：補簽的是過去某天，
      // 但 fullMonth 講的一律是「現在這個月」，兩者混用會在跨月時給錯月份。
      month: summary.month,
      streak: summary.streak,
      total: summary.total,
      monthCount: summary.monthCount,
      daysInMonth: summary.daysInMonth,
      fullMonth: summary.fullMonth,
    });
  } catch (error) {
    DefaultLogger.warn(
      `SigninService.evaluateAchievements failed user=${userId}: ${String(errorInfo(error).message)}`
    );
    return { unlocked: [] };
  }
}
