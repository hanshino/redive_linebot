import type { CustomOrderRow } from "@/types/api";

export type ReplyType = "text" | "image" | "sticker" | "flex";
export interface Reply {
  messageType: ReplyType;
  reply: string;
}
export interface Order {
  orderKey: string;
  order: string;
  touchType: "1" | "2";
  replies: Reply[];
  senderName: string;
  senderIcon: string;
  status: number;
  lastTouch: number | null;
}

export const MAX_REPLIES = 5;
export const TOUCH = {
  "1": { short: "整句", long: (k: string) => `訊息剛好是「${k}」時回覆` },
  "2": { short: "包含", long: (k: string) => `訊息裡有「${k}」就回覆` },
} as const;
export const REPLY_TYPES: { key: ReplyType; label: string }[] = [
  { key: "text", label: "文字" },
  { key: "image", label: "圖片" },
  { key: "sticker", label: "貼圖" },
  { key: "flex", label: "Flex" },
];

const asType = (t: string): ReplyType =>
  REPLY_TYPES.some(r => r.key === t) ? (t as ReplyType) : "text";

/** 一則回覆一列 → 一個指令一筆；觸發時間取最近的一列 */
export function groupOrders(rows: CustomOrderRow[]): Order[] {
  const map = new Map<string, Order & { _rows: CustomOrderRow[] }>();
  for (const r of rows) {
    let o = map.get(r.orderKey);
    if (!o) {
      o = {
        orderKey: r.orderKey,
        order: r.cusOrder,
        touchType: String(r.touchType) === "2" ? "2" : "1",
        replies: [],
        senderName: r.senderName ?? "",
        senderIcon: r.senderIcon ?? "",
        status: Number(r.status),
        lastTouch: null,
        _rows: [],
      };
      map.set(r.orderKey, o);
    }
    o._rows.push(r);
    const t = r.touchDTM ? new Date(r.touchDTM).getTime() : null;
    if (t && (!o.lastTouch || t > o.lastTouch)) o.lastTouch = t;
  }
  return [...map.values()].map(({ _rows, ...o }) => ({
    ...o,
    replies: _rows
      .sort((a, b) => a.no - b.no)
      .map(r => ({ messageType: asType(r.messageType), reply: r.reply ?? "" })),
  }));
}

export function parseJson<T>(raw: string): T | null {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function sticker(raw: string) {
  const p = parseJson<{ packageId?: string | number; stickerId?: string | number }>(raw);
  return { packageId: String(p?.packageId ?? ""), stickerId: String(p?.stickerId ?? "") };
}

export function flex(raw: string) {
  const p = parseJson<{ altText?: string; contents?: unknown }>(raw);
  return {
    altText: p?.altText ?? "",
    contents: p?.contents ? JSON.stringify(p.contents, null, 2) : "",
  };
}

/** 回覆一行摘要（列表、無障礙用） */
export function replySummary(r: Reply) {
  if (r.messageType === "image") return "［圖片］";
  if (r.messageType === "sticker") return "［貼圖］";
  if (r.messageType === "flex") return `［Flex］${flex(r.reply).altText}`;
  return r.reply;
}

/** 這則回覆 Bot 送得出去嗎（跟 templates/application/Order.js 的條件一致） */
export function replyError(r: Reply): string | null {
  if (r.messageType === "text") return r.reply.trim() ? null : "請填寫回覆內容";
  if (r.messageType === "image")
    return /^https:\/\/\S+\.(jpe?g|png)$/i.test(r.reply.trim())
      ? null
      : "要是 https 開頭、.jpg 或 .png 結尾的圖片網址";
  if (r.messageType === "sticker") {
    const s = sticker(r.reply);
    return /^\d+$/.test(s.packageId) && /^\d+$/.test(s.stickerId)
      ? null
      : "請填 packageId 與 stickerId（數字）";
  }
  const p = parseJson<{ altText?: string; contents?: { type?: string } }>(r.reply);
  if (!p?.contents) return "Flex 內容不是有效的 JSON";
  if (!p.altText?.trim()) return "請填替代文字";
  return null;
}

export const stickerUrl = (stickerId: string) =>
  `https://stickershop.line-scdn.net/stickershop/v1/sticker/${stickerId}/android/sticker.png`;
