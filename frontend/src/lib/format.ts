const TZ = "Asia/Taipei";

/** 女神石：◆12,345 */
export const stones = (n: number) => `◆${n.toLocaleString()}`;

/** 收支：+◆1,350 / −◆2,000 */
export const signedStones = (n: number) => `${n < 0 ? "−" : "+"}${stones(Math.abs(n))}`;

const parts = (d: Date) => {
  const p = new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ,
    year: "numeric",
    month: "numeric",
    day: "numeric",
  })
    .formatToParts(d)
    .reduce<Record<string, string>>((a, x) => ((a[x.type] = x.value), a), {});
  return { y: +p.year, m: +p.month, d: +p.day };
};

/** 今年內 12/3，跨年 2025/12/3 */
export function shortDate(t: string | number | Date, now = Date.now()) {
  const { y, m, d } = parts(new Date(t));
  return y === parts(new Date(now)).y ? `${m}/${d}` : `${y}/${m}/${d}`;
}

/** 剛剛、5 分鐘前、3 小時前、2 天前；一週以上改顯示日期 */
export function ago(t: string | number | null | undefined, now = Date.now()) {
  if (t === null || t === undefined || t === "") return "";
  const ms = new Date(t).getTime();
  const min = Math.floor((now - ms) / 60_000);
  if (!Number.isFinite(min) || min < 0) return "";
  if (min < 1) return "剛剛";
  if (min < 60) return `${min} 分鐘前`;
  if (min < 24 * 60) return `${Math.floor(min / 60)} 小時前`;
  if (min < 7 * 24 * 60) return `${Math.floor(min / 1440)} 天前`;
  return shortDate(ms, now);
}
