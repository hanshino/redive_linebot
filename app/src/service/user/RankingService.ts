import * as ChatUserData from "../../model/chatlevel/ChatUserData";
import * as Inventory from "../../model/inventory/Inventory";
import * as UserAchievement from "../../model/achievement/UserAchievement";
import * as StoneLedgerService from "../stone/StoneLedgerService";

// 「我在跨遊戲累積榜的第幾名」：排行榜頁 GET /api/rankings/me 用。
// 名次 = 分數嚴格比我高的人數 + 1（同分並列），排序規則跟各榜單 API 一致。
// 沒上過榜的資料（沒經驗、沒角色、沒成就）回 null，不回 0 或最後一名。

export interface Standing {
  rank: number;
  value: number;
}

export interface LevelStanding {
  rank: number;
  level: number;
  experience: number;
  prestigeCount: number;
}

export interface MyRanks {
  level: LevelStanding | null;
  gacha: Standing | null;
  godStone: Standing | null;
  achievement: Standing | null;
}

export const queries = {
  async level(userId: string): Promise<LevelStanding | null> {
    const me = await ChatUserData.findByUserId(userId);
    if (!me || me.current_exp <= 0) return null;
    return {
      rank: (await ChatUserData.countAheadOf(me)) + 1,
      level: me.current_level,
      experience: me.current_exp,
      prestigeCount: me.prestige_count,
    };
  },

  async gacha(userId: string): Promise<Standing | null> {
    const value = await Inventory.countItemsOf(userId);
    if (value === 0) return null;
    return { rank: (await Inventory.countUsersWithMoreItemsThan(value)) + 1, value };
  },

  async godStone(userId: string): Promise<Standing | null> {
    return await StoneLedgerService.rankOf(userId);
  },

  async achievement(userId: string): Promise<Standing | null> {
    const value = await UserAchievement.countByUser(userId);
    if (value === 0) return null;
    return { rank: (await UserAchievement.countUsersWithMoreThan(value)) + 1, value };
  },
};

/**
 * @param userId LINE platform_id
 * @returns 查詢失敗就整包丟錯：null 只代表「沒上榜」，不能拿來掩蓋錯誤。
 */
export async function getMyRanks(userId: string): Promise<MyRanks> {
  const [level, gacha, godStone, achievement] = await Promise.all([
    queries.level(userId),
    queries.gacha(userId),
    queries.godStone(userId),
    queries.achievement(userId),
  ]);
  return { level, gacha, godStone, achievement };
}
