import * as Inventory from "../../model/inventory/Inventory";
import type { Amount } from "../../model/stone/StoneLedger";
import * as UserModel from "../../model/user/User";
import { redis } from "../../util/redis";
import { redisKeys } from "../../util/redisKeys";
import { fetchLineDisplayName } from "../user/ProfileService";
import * as StoneLedgerService from "../stone/StoneLedgerService";

interface CollectedRankRow {
  userId: string;
  cnt: number;
  displayName?: string;
}

const RANK_SIZE = 10;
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
 * 蒐集排行榜前十名
 * @param type 0:歐洲榜（收集最多在前），其他:非洲榜
 */
async function getCollectedRank(type: number): Promise<CollectedRankRow[]> {
  const key = redisKeys.gachaRank(type);
  const cached = await redis.get(key);
  if (cached !== null) {
    const rank: unknown = JSON.parse(cached);
    if (isRank(rank)) return rank;
  }

  const rows = await Inventory.countItemsByUser({
    direction: type === 0 ? "desc" : "asc",
    limit: RANK_SIZE,
  });
  const rank = await Promise.all(
    rows.map(async row => ({
      ...row,
      displayName: (await fetchLineDisplayName(row.userId)) ?? UNKNOWN_NAME,
    }))
  );

  void redis.set(key, JSON.stringify(rank), {
    expiration: { type: "EX", value: RANK_TTL_SEC },
  });
  return rank;
}

/** The collection ranking without anyone's LINE id. */
export async function getPublicCollectedRank(
  type: number
): Promise<{ displayName: string | undefined; cnt: number; pictureUrl: string | null }[]> {
  const rank = await getCollectedRank(type);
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
  const rank = await StoneLedgerService.topBalances({ limit: STONE_RANK_SIZE });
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
