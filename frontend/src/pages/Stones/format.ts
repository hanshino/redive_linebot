/** "2026-12" → "2026年12月" */
export function monthLabel(month: string) {
  const [y, m] = month.split("-").map(Number);
  return `${y}年${m}月`;
}

const TZ = "Asia/Taipei";

/** ISO 時間 → 台北的日期 YYYY-MM-DD */
export const dayOf = (iso: string) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date(iso));

/** ISO 時間 → 台北 "21:30" */
export const timeOf = (iso: string) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit" }).format(
    new Date(iso)
  );
