import * as Inventory from "../model/application/Inventory";
import type { Amount } from "../model/application/StoneLedger";
import * as UserModel from "../model/application/UserModel";
import { redis } from "../util/redis";
import { redisKeys } from "../util/redisKeys";
import { fetchLineDisplayName } from "./ProfileService";
import * as StoneLedger from "./StoneLedger";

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
  /** 是否使用快取（讀與寫）；false 時每次都重新統計 */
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
 * 取得蒐集排行榜。快取依所有會改變結果的選項區分，所以要全部名次的呼叫不會拿到前十名的快取。
 */
export async function getCollectedRank({
  type = 0,
  limit = 10,
  showName = true,
  cache = true,
}: CollectedRankOptions = {}): Promise<CollectedRankRow[]> {
  const key = redisKeys.gachaRank(type, limit, showName ? "named" : "ids");
  const cached = cache ? await redis.get(key) : null;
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

/** The collection ranking without anyone's LINE id. */
export async function getPublicCollectedRank(
  type: number
): Promise<{ displayName: string | undefined; cnt: number; pictureUrl: string | null }[]> {
  const rank = await getCollectedRank({ type });
  // 名字沿用排行的快取；頭像從 user 表補（一次查詢）
  const profiles = await UserModel.getProfiles(rank.map(row => row.userId));
  return rank.map(row => ({
    displayName: row.displayName,
    cnt: row.cnt,
    pictureUrl: profiles.get(row.userId)?.pictureUrl ?? null,
  }));
}

const STONE_RANK_SIZE = 10;

/** The richest players without anyone's LINE id. */
export async function getPublicStoneRank(): Promise<
  { amount: Amount; displayName: string; pictureUrl: string | null }[]
> {
  const rank = await StoneLedger.topBalances({ limit: STONE_RANK_SIZE });
  // Batch-resolve displayName once (DB-backed cache, no LINE call) instead of
  // one LINE profile fetch per ranked user.
  const profiles = await UserModel.getProfiles(rank.map(row => row.userId));
  return rank.map(({ userId, amount }, index) => {
    const profile = profiles.get(userId);
    const name = profile?.displayName ?? "";
    return {
      amount,
      displayName: name === "" ? `未知${String(index + 1)}` : name,
      pictureUrl: profile?.pictureUrl ?? null,
    };
  });
}
