import api from "@/lib/api";

// 群組相關端點都要登入、要是成員；403 是預期中的狀態（不在群組），不跳回首頁。
export const get = <T>(url: string, params?: object) =>
  api.get<T>(url, { params, skipForbiddenRedirect: true }).then(r => r.data);

export const GROUP_ID = /^C[a-f0-9]{32}$/;

/** 群組頁的分頁；舊網址 record / config / battle 就是分頁本身 */
export const SECTIONS = [
  { key: "record", label: "發言", admin: false },
  { key: "topics", label: "話題", admin: false },
  { key: "orders", label: "指令", admin: false },
  { key: "config", label: "設定", admin: true },
  { key: "battle", label: "戰隊", admin: true },
] as const;
export type SectionKey = (typeof SECTIONS)[number]["key"];

/** 話題的期間（後端只收 7 或 30 天） */
export const PERIODS = [
  { key: "7", label: "近 7 天" },
  { key: "30", label: "近 30 天" },
] as const;
export type Period = (typeof PERIODS)[number]["key"];

export function ago(ts: number | null | undefined, now = Date.now()) {
  if (!ts) return "";
  const min = Math.floor((now - ts) / 60_000);
  if (!Number.isFinite(min) || min < 0) return "";
  if (min < 1) return "剛剛";
  if (min < 60) return `${min} 分鐘前`;
  if (min < 24 * 60) return `${Math.floor(min / 60)} 小時前`;
  if (min < 30 * 24 * 60) return `${Math.floor(min / 1440)} 天前`;
  return new Intl.DateTimeFormat("zh-TW", { timeZone: "Asia/Taipei", dateStyle: "medium" }).format(
    new Date(ts)
  );
}

/** 表單輸入框（設定、指令編輯共用） */
export const field =
  "min-h-11 w-full rounded-xl border-2 border-caramel-soft bg-card px-3 text-base outline-none placeholder:text-muted-foreground focus-visible:border-caramel focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive";

/** 一個頁面區塊的框：2px 焦糖框、紙底 */
export const frame = "rounded-[1.25rem] border-2 border-caramel bg-card";

/** LINE 只收 https 的 jpg / png */
export const isPicture = (url: string) => /^https:\/\/\S+\.(jpe?g|png)$/i.test(url.trim());
