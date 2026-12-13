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
  source: "makeup" | (string & {});
}

export interface SigninMonth {
  /** YYYY-MM */
  month: string;
  /** YYYY-MM-DD */
  today: string;
  daysInMonth: number;
  entries: SigninEntry[];
  stats?: { streak?: number };
  godStoneBalance: number;
  makeupCost: number;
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
