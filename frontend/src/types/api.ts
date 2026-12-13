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
