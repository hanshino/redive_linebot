// 後台的時間一律用台北時間填、台北時間顯示（台灣沒有夏令時間，固定 +8）。
// datetime-local 沒有時區：不照裝置時區解讀，免得人在國外改活動時間差好幾小時。
const OFFSET = 8 * 3600 * 1000;

/** ISO → datetime-local 的值（台北時間，到分鐘） */
export function toTaipeiInput(iso?: string | null) {
  if (!iso) return "";
  const t = new Date(iso).getTime();
  return Number.isNaN(t) ? "" : new Date(t + OFFSET).toISOString().slice(0, 16);
}

/** datetime-local 的值（台北時間）→ ISO；空白或格式錯回 null */
export function fromTaipeiInput(value: string) {
  if (!value) return null;
  const t = Date.parse(`${value}:00Z`);
  return Number.isNaN(t) ? null : new Date(t - OFFSET).toISOString();
}

const short = new Intl.DateTimeFormat("zh-TW", {
  timeZone: "Asia/Taipei",
  month: "numeric",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

/** "12/5 21:30" */
export function shortDateTime(iso?: string | null) {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "—" : short.format(d);
}

const clock = new Intl.DateTimeFormat("zh-TW", {
  timeZone: "Asia/Taipei",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
});

/** "21:30:05" */
export function clockTime(ms: number) {
  return clock.format(new Date(ms));
}

/** 現在是活動期間的哪一段 */
export function phaseOf(start: string | null | undefined, end: string | null | undefined) {
  const now = Date.now();
  if (start && now < new Date(start).getTime()) return "upcoming" as const;
  if (end && now > new Date(end).getTime()) return "ended" as const;
  return "live" as const;
}
