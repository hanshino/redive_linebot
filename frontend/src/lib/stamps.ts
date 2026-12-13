import type { SigninMonth } from "@/types/api";

// 集點卡的一格。群組裡 #抽 會簽到（紅「布」章），補簽蓋焦糖「補」章。
export type StampStatus = "signed" | "makeup" | "today" | "missed" | "future";

export const STAMP_LABEL: Record<StampStatus, string> = {
  signed: "已簽到",
  makeup: "已補簽",
  today: "今天，還沒簽到",
  missed: "沒簽到",
  future: "",
};

const pad = (n: number) => String(n).padStart(2, "0");
// 每格固定歪斜，像手蓋的但重繪不會跳
export const tilt = (day: number) => ((day * 37) % 25) - 12;

/** 把當月簽到資料攤成每天一格 */
export function monthCells(d: SigninMonth) {
  const bySource = new Map(d.entries.map(e => [e.date, e.source]));
  return Array.from({ length: d.daysInMonth }, (_, i) => {
    const day = i + 1;
    const date = `${d.month}-${pad(day)}`;
    const source = bySource.get(date);
    let status: StampStatus = "future";
    if (source) status = source === "makeup" ? "makeup" : "signed";
    else if (date === d.today) status = "today";
    else if (date < d.today) status = "missed";
    return { day, date, status };
  });
}
