import * as Inventory from "../model/application/Inventory";
import redis from "../util/redis";
import { fetchLineDisplayName } from "./ProfileService";

export interface CollectedRankRow {
  userId: string;
  cnt: number;
  displayName?: string;
}

export interface CollectedRankOptions {
  /** 0:歐洲榜（收集最多在前），其他:非洲榜 */
  type?: number;
  /** 取得資料數，0 為全部 */
  limit?: number;
  /** 顯示名字 */
  showName?: boolean;
  /** 是否寫入快取 */
  cache?: boolean;
}

const RANK_TTL_SEC = 60 * 60;
const UNKNOWN_NAME = "路人甲";

function isRank(value: unknown): value is CollectedRankRow[] {
  return (
    Array.isArray(value) &&
    value.every(
      (row: unknown) =>
        typeof row === "object" &&
        row !== null &&
        "userId" in row &&
        typeof row.userId === "string" &&
        "cnt" in row &&
        typeof row.cnt === "number"
    )
  );
}

/**
 * 取得蒐集排行榜。快取只依 `type` 區分：有快取時直接回傳，不看其他選項。
 */
export async function getCollectedRank({
  type = 0,
  limit = 10,
  showName = true,
  cache = true,
}: CollectedRankOptions = {}): Promise<CollectedRankRow[]> {
  const key = `GachaRank_${String(type)}`;
  const cached = await redis.get(key);
  if (cached !== null) {
    const rank: unknown = JSON.parse(cached);
    if (isRank(rank)) return rank;
  }

  let rank: CollectedRankRow[] = await Inventory.countItemsByUser({
    direction: type === 0 ? "desc" : "asc",
    limit,
  });
  if (showName) {
    rank = await Promise.all(
      rank.map(async row => ({
        ...row,
        displayName: (await fetchLineDisplayName(row.userId)) ?? UNKNOWN_NAME,
      }))
    );
  }

  if (cache) {
    void redis.set(key, JSON.stringify(rank), {
      expiration: { type: "EX", value: RANK_TTL_SEC },
    });
  }
  return rank;
}
