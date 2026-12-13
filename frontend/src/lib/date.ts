// 後端的「一天」是台北時間；前端算今天、星期都照台北，不用裝置時區。
const TZ = "Asia/Taipei";
const WEEK = "日一二三四五六";

/** YYYY-MM-DD */
export function taipeiToday() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date());
}

/** YYYY-MM-DD 是星期幾（0 = 週日）。純日期字串跟時區無關。 */
export function weekdayOf(date: string) {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** "2026-12-05" → "12月5日 週六" */
export function dayLabel(date: string) {
  const [, m, d] = date.split("-").map(Number);
  return `${m}月${d}日 週${WEEK[weekdayOf(date)]}`;
}

export const WEEKDAYS = [...WEEK];

/** ISO 時間 → 台北「2026/12/05 21:30」 */
export function dateTimeLabel(iso: string) {
  return new Intl.DateTimeFormat("zh-TW", {
    timeZone: TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(iso));
}
