import * as Statistics from "../model/application/Statistics";
import { redis } from "../util/redis";
import { getPeopleData, type PeopleCount } from "../util/traffic";
import * as GachaRankService from "./GachaRankService";

const CACHE_TTL_SEC = 3600;
const CACHE_AN_HOUR = { expiration: { type: "EX", value: CACHE_TTL_SEC } } as const;

export interface BotStatistics extends Partial<PeopleCount> {
  GuildCount: number;
  UserCount: number;
  CustomerOrderCount: number;
  TotalSpeakTimes: number;
}

export interface GuildData {
  /** A SUM, so a decimal string; 0 when the player is in no group. */
  times: string | 0;
  cnt: number;
}

export interface UserStatistics {
  GuildData: GuildData;
  /** Rank 0 means the player is not on the board. */
  GachaData: { Rank: number; CollectedCount: number };
}

/** Counts are cached per day of the month. */
async function cachedCount(
  name: string,
  count: () => Promise<number>,
  options?: typeof CACHE_AN_HOUR
): Promise<number> {
  const key = `${name}_${String(new Date().getDate())}`;
  const cached = await redis.get(key);
  if (cached !== null) return Number(cached);

  const value = await count();
  void redis.set(key, value, options);
  return value;
}

/** 目前所有說話次數總和 */
async function countSpeakTimes(): Promise<number> {
  const current = Number(await Statistics.sumSpeakTimes());
  const history = Number(await Statistics.sumTextEvents());
  return current + history;
}

/** 布丁使用數據 */
export async function getBotStatistics(): Promise<BotStatistics> {
  const [GuildCount, UserCount, CustomerOrderCount, TotalSpeakTimes, people] = await Promise.all([
    cachedCount("GuildCount", Statistics.countGuilds, CACHE_AN_HOUR),
    // Has never been given an expiry: a day's count stays until that day's key is deleted.
    cachedCount("UserCount", Statistics.countUsers),
    cachedCount("CustomerOrder", Statistics.countCustomerOrders, CACHE_AN_HOUR),
    cachedCount("SpeakTimes", countSpeakTimes, CACHE_AN_HOUR),
    getPeopleData(),
  ]);
  // The last full minute; the current one is still being counted.
  return { GuildCount, UserCount, CustomerOrderCount, TotalSpeakTimes, ...people[1] };
}

function isGuildData(value: unknown): value is GuildData {
  return (
    typeof value === "object" &&
    value !== null &&
    "times" in value &&
    (typeof value.times === "string" || value.times === 0) &&
    "cnt" in value &&
    typeof value.cnt === "number"
  );
}

/** 單一用戶群組數據 */
async function getGuildData(userId: string): Promise<GuildData> {
  const key = `GuildData_${userId}`;
  const cached = await redis.get(key);
  if (cached !== null) {
    const stored: unknown = JSON.parse(cached);
    if (isGuildData(stored)) return stored;
  }

  const { times, cnt } = await Statistics.getMembershipTotals(userId);
  const guildData: GuildData = { times: times ?? 0, cnt };
  void redis.set(key, JSON.stringify(guildData), CACHE_AN_HOUR);
  return guildData;
}

async function getGachaData(userId: string): Promise<UserStatistics["GachaData"]> {
  const board = await GachaRankService.getCollectedRank({
    type: 0,
    limit: 0,
    showName: false,
    cache: false,
  });
  const index = board.findIndex(row => row.userId === userId);
  return { Rank: index + 1, CollectedCount: board[index]?.cnt ?? 0 };
}

/** 個人用戶使用數據 */
export async function getUserStatistics(userId: string): Promise<UserStatistics> {
  const GuildData = await getGuildData(userId);
  const GachaData = await getGachaData(userId);
  return { GuildData, GachaData };
}
