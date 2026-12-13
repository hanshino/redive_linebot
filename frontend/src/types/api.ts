// 前端用到的後端回應形狀。後端是 CommonJS JavaScript，沒有共用型別，這裡手寫、只列前端真的讀的欄位。

export interface Profile {
  userId: string;
  displayName: string;
  pictureUrl?: string;
  /** 只有管理員會有這個欄位 */
  privilege?: number | string;
  canManageSponsorship?: boolean;
}

export interface SigninEntry {
  /** YYYY-MM-DD */
  date: string;
  source: "normal" | "makeup";
  costStones: number;
}

/** GET /api/me/signins — 永遠是台北時間的當月 */
export interface SigninMonth {
  /** YYYY-MM */
  month: string;
  /** YYYY-MM-DD */
  today: string;
  daysInMonth: number;
  entries: SigninEntry[];
  stats: { streak: number; total: number; monthCount: number; fullMonth: boolean };
  godStoneBalance: number;
  makeupCost: number;
}

/** 解鎖成就通知（補簽等動作的回應裡帶回來） */
export interface UnlockedAchievement {
  id: number;
  key: string;
  name: string;
  icon: string | null;
  rarity: number;
  reward_stones: number;
  category_key: string;
}

/** POST /api/me/signins/makeup */
export interface MakeupResponse extends SigninMonth {
  ok: true;
  created: { date: string; cost: number };
  unlocked: UnlockedAchievement[];
}

export type AchievementType = "milestone" | "challenge" | "hidden" | "social";

export interface Achievement {
  id: number;
  key: string;
  name: string;
  /** DB 裡的 emoji */
  icon: string;
  type: AchievementType;
  rarity: number;
  target_value: number;
  reward_stones: number;
  order: number;
  category_key: string;
  isUnlocked: boolean;
  currentValue: number;
  unlockedAt: string | null;
  /** 只有已解鎖才有 */
  description?: string;
}

export interface AchievementCategory {
  id: number;
  key: string;
  name: string;
  icon: string;
  order: number;
  total: number;
  unlocked: number;
  achievements: Achievement[];
}

/** GET /api/achievements/user/:userId（不需登入） */
export interface AchievementSummary {
  total: number;
  unlocked: number;
  percentage: number;
  categories: AchievementCategory[];
  profile: { displayName: string; pictureUrl: string } | null;
}

/** GET /api/achievements/stats — 只有至少一人解鎖的成就才有列 */
export interface AchievementStat {
  achievement_id: number;
  unlock_count: number;
  total_users: number;
  /** 0–100 */
  unlock_rate: number;
}

/** GET /api/inventory — amount 是 SUM() 的字串；含 itemId 999（女神石） */
export interface InventoryRow {
  itemId: number;
  amount: string;
  name: string;
  headImage: string;
}

/** GET /api/inventory/pool（公開） */
export interface PoolCharacter {
  itemId: number;
  headImage: string;
  name: string;
}

export interface PrestigeStatus {
  currentLevel: number;
  currentExp: number;
  prestigeCount?: number;
  awakened?: boolean;
}

export interface WorldBossMe {
  /** 沒開季時不存在 */
  current?: { daily?: { remaining: number } };
}

export interface Announcement {
  title: string;
  content?: string;
}

/** GET /api/me/today — 首頁「今日點單」聚合；任一區塊失敗時該區塊為 null（清單欄位為空陣列） */
export interface TodayPayload {
  /** YYYY-MM-DD (Asia/Taipei) */
  date: string;
  /** ISO, server clock */
  now: string;
  me: {
    level: number;
    exp: number;
    levelExpStart: number;
    /** null at max level */
    levelExpEnd: number | null;
    maxLevel: number;
    prestigeCount: number;
    awakened: boolean;
    trial: { star: number; name: string; progress: number; endsAt: string } | null;
    godStones: number;
  } | null;
  signin: SigninMonth | null;
  xp: {
    rawExp: number;
    tier: number;
    tier1Upper: number;
    tier2Upper: number;
    msgCount: number;
  } | null;
  /** null when daily weather is disabled */
  weather: {
    name: string;
    category: "buff" | "debuff" | "neutral" | string;
    summary: string | null;
    protection: { available: boolean; price: number | null; purchased: boolean };
    purchaseEnabled: boolean;
    suggestProtection: boolean;
  } | null;
  worldBoss: {
    seasonActive: boolean;
    /** counted in standard attacks (daily cost budget / per-user standard cost) */
    remainingAttacks: number;
    maxAttacks: number;
    /** 0–100, current target boss of the cycle */
    hpPercent: number | null;
    /** cycle number */
    round: number | null;
    bossName: string | null;
  } | null;
  /** null when no active race */
  race: {
    id: number;
    status: string;
    bettingEndsAt: string | null;
    startsAt: string | null;
    hasBet: boolean;
  } | null;
  janken: {
    status: "completed" | "bye" | "failed" | "not_executed";
    reason: string | null;
    won: boolean | null;
    stonesDelta: number | null;
  } | null;
  earned: { total: number; bySource: { source: string; label: string; amount: number }[] };
  market: {
    trades: {
      listingId: number;
      orderType: "sell" | "buy";
      itemName: string;
      price: number;
      at: string;
    }[];
  };
  nearAchievements: {
    key: string;
    name: string;
    icon: string | null;
    current: number;
    target: number;
  }[];
  tomorrow: string[];
}
