import api from "@/lib/api";
import type { InventoryRow, MarketCharacter, PoolCharacter } from "@/types/api";

export const GOD_STONE = 999;

export const stoneText = (n: number) => `◆${n.toLocaleString()}`;

export const get = <T>(url: string, params?: Record<string, unknown>) =>
  api.get<T>(url, { params, skipForbiddenRedirect: true }).then(r => r.data);

/** 價目板的一列：同一隻角色的賣單與收購單合在一起 */
export interface BoardRow {
  itemId: number;
  name: string;
  star: number;
  headImage: string;
  /** 最低售價 */
  ask: { price: number; count: number } | null;
  /** 最高收購價 */
  bid: { price: number; count: number } | null;
}

export const fetchBoard = () =>
  Promise.all([
    get<MarketCharacter[]>("/api/public-market/characters", { orderType: "sell" }),
    get<MarketCharacter[]>("/api/public-market/characters", { orderType: "buy" }),
  ]).then(([sell, buy]) => {
    const rows = new Map<number, BoardRow>();
    const row = (c: MarketCharacter) => {
      const r = rows.get(c.itemId) ?? {
        itemId: c.itemId,
        name: c.name,
        star: c.star,
        headImage: c.headImage,
        ask: null,
        bid: null,
      };
      rows.set(c.itemId, r);
      return r;
    };
    for (const c of sell) row(c).ask = { price: c.bestPrice, count: c.listingCount };
    for (const c of buy) row(c).bid = { price: c.bestPrice, count: c.listingCount };
    return [...rows.values()];
  });

/** 我擁有的角色（不含女神石） */
export const fetchOwned = () =>
  get<InventoryRow[]>("/api/inventory").then(rows =>
    rows.filter(r => r.itemId !== GOD_STONE && Number(r.amount) > 0)
  );

export const fetchPool = () =>
  get<PoolCharacter[]>("/api/inventory/pool").then(rows =>
    rows.filter(r => r.itemId !== GOD_STONE)
  );

export const posInt = (raw: string | null) => {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : null;
};

const TZ = "Asia/Taipei";

/** ISO → 台北「12/5」 */
export function shortDate(iso: string) {
  return new Intl.DateTimeFormat("zh-TW", { timeZone: TZ, month: "numeric", day: "numeric" })
    .format(new Date(iso))
    .replace(/[月]/, "/")
    .replace(/日/, "");
}

export function ago(iso: string, now = Date.now()) {
  const min = Math.floor((now - new Date(iso).getTime()) / 60_000);
  if (!Number.isFinite(min)) return "";
  if (min < 1) return "剛剛";
  if (min < 60) return `${min} 分鐘前`;
  if (min < 24 * 60) return `${Math.floor(min / 60)} 小時前`;
  if (min < 7 * 24 * 60) return `${Math.floor(min / 1440)} 天前`;
  return shortDate(iso);
}
