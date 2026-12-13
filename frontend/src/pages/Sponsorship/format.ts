import { apiError } from "@/lib/errors";
import api from "@/lib/api";

export const BASE = "/owner/sponsorships";

export const get = <T>(url: string, params?: object) =>
  api.get<T>(`/api${BASE}${url}`, { params }).then(r => r.data);

/** 金額字串加千分位；整數元不顯示 .00。純字串處理，不經浮點。 */
export function fmtAmount(v: string | null | undefined) {
  if (v === null || v === undefined || v === "") return "0";
  const [int, dec = ""] = String(v).split(".");
  const intFmt = (int.replace(/^0+(?=\d)/, "") || "0").replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const d = (dec + "00").slice(0, 2);
  return d === "00" ? intFmt : `${intFmt}.${d}`;
}

/** 本機時間的 datetime-local 值（表單預設＝現在） */
export function localInputNow(date = new Date()) {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

/** ISO → 台北「2026年12月」，帳本分月用 */
export function monthLabel(iso: string) {
  const [y, m] = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Taipei",
    year: "numeric",
    month: "2-digit",
  })
    .format(new Date(iso))
    .split("-");
  return `${y}年${Number(m)}月`;
}

export const playerName = (p: { displayName: string | null; id: number } | null | undefined) =>
  p ? (p.displayName ?? `玩家 #${p.id}`) : "未綁定";

const CODES: Record<string, string> = {
  USER_NOT_FOUND: "找不到這位玩家。",
  USER_REQUIRED: "新贊助要先選玩家。",
  INVALID_AMOUNT: "金額格式不對。",
  INVALID_RECEIVED_AT: "入帳時間格式不對。",
  INVALID_CARD_KEY: "卡種不對。",
  INVALID_CARD_COUNT: "張數超出範圍。",
  ALREADY_BOUND_OTHER: "這筆已經綁給別人了。",
  NOT_HISTORY_TYPE: "只有歷史補登可以補綁。",
  SPONSORSHIP_NOT_FOUND: "找不到這筆紀錄。",
  CONFLICT: "這個識別碼送過不同的內容。",
};

/** 可以顯示給擁有者的錯誤文字。503 = 伺服器沒設定擁有者。 */
export function errorMessage(err: unknown, fallback = "沒成功，請稍後再試。") {
  const { status, code, message } = apiError(err);
  if (status === 503) return "贊助帳本還沒啟用：伺服器沒設定擁有者。";
  if (status === undefined) return "連線失敗或逾時。";
  return (code && CODES[code]) || message || fallback;
}
