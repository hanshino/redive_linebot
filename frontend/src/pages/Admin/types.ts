// 後台 API 的回應形狀。只列畫面真的讀的欄位；後端是 JS，型別手寫在這裡。

/** GET /api/admin/gacha-pool：MySQL 的數字欄位可能是字串 */
export interface PoolCharacter {
  id: number;
  name: string;
  star: number | string;
  rate: number | string;
  tag: string | null;
  imageUrl: string | null;
  /** "1" = 在每日公主池 */
  isPrincess: number | string;
}

export type BannerType = "rate_up" | "europe";

/** GET /api/admin/gacha-banners（含 characterIds） */
export interface Banner {
  id: number;
  name: string;
  type: BannerType;
  rate_boost: number;
  cost: number;
  start_at: string;
  end_at: string;
  is_active: number | boolean;
  characterIds: number[];
}

/** GET /api/god-stone-shop */
export interface ShopItem {
  id: number;
  itemId: number;
  itemImage: string | null;
  price: number;
  name: string;
  headImage: string | null;
  star: number | string;
}

/** GET /api/characters/images */
export interface CharacterImage {
  unitName: string;
  fullImage: string;
  headImage: string;
}

export interface OrderReply {
  messageType: string;
  reply: string;
}

/** GET /api/admin/global-orders */
export interface GlobalOrder {
  orderKey: string;
  order: string;
  /** "1" 全符合、"2" 關鍵字 */
  touchType: string;
  senderName: string | null;
  senderIcon: string | null;
  replyDatas: OrderReply[];
}

/** GET /api/admin/coupons */
export interface Coupon {
  id: number;
  code: string;
  start_at: string;
  end_at: string;
  /** JSON 欄位：驅動不同時可能是字串 */
  reward: { type: string; value: number } | string | null;
  redeemedCount: number;
}

/** GET /api/admin/coupons/:id */
export interface CouponDetail extends Coupon {
  redemptions: { user_id: string; created_at: string }[];
  dailyRedemptions: { date: string; count: number }[];
}

export interface WorldBoss {
  id: number;
  name: string;
  hp_weight: number | string;
  image: string | null;
  description: string | null;
}

export type SeasonStatus = "draft" | "active" | "settled";

export interface WorldBossSeason {
  id: number;
  name: string;
  status: SeasonStatus;
  announcement: string | null;
  start_time: string | null;
  end_time: string;
  roster: { position: number; world_boss_id: number; name?: string }[];
}
