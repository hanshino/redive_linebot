import config from "config";
import { sql, type Selectable, type Updateable } from "kysely";
import { queryBuilder, type Executor } from "../queryBuilder";
import type { JankenRating as JankenRatingTable } from "../schema.generated";

export type JankenRatingRow = Selectable<JankenRatingTable>;
export type JankenRatingChanges = Omit<
  Updateable<JankenRatingTable>,
  "user_id" | "created_at" | "updated_at"
>;

export interface RankTier {
  key: string;
  name: string;
  minElo: number;
}
type RankTiers = readonly [RankTier, ...RankTier[]];

const FALLBACK_TIERS: RankTiers = [
  { key: "beginner", name: "見習者", minElo: 0 },
  { key: "challenger", name: "挑戰者", minElo: 1100 },
  { key: "fighter", name: "強者", minElo: 1250 },
  { key: "master", name: "達人", minElo: 1400 },
  { key: "legend", name: "傳說", minElo: 1550 },
];

function isRankTier(value: unknown): value is RankTier {
  return (
    typeof value === "object" &&
    value !== null &&
    "key" in value &&
    typeof value.key === "string" &&
    "name" in value &&
    typeof value.name === "string" &&
    "minElo" in value &&
    typeof value.minElo === "number"
  );
}

function isRankTiers(value: unknown): value is RankTiers {
  return Array.isArray(value) && value.length > 0 && value.every(isRankTier);
}

function getTiers(): RankTiers {
  try {
    const tiers = config.get<unknown>("minigame.janken.elo.tiers");
    if (isRankTiers(tiers)) return tiers;
  } catch {
    /* config miss → fallback */
  }
  return FALLBACK_TIERS;
}

function highestReached(elo: number): RankTier | undefined {
  return getTiers().findLast(tier => elo >= tier.minElo);
}

export function getRankTier(elo: number): string {
  return highestReached(elo)?.key ?? "beginner";
}

export function getRankInfo(elo: number): RankTier {
  return highestReached(elo) ?? getTiers()[0];
}

export function getSubTier(elo: number): number {
  const tier = getRankInfo(elo);
  const initialElo = config.get<number>("minigame.janken.elo.initial");
  const base = Math.max(tier.minElo, initialElo);
  const offset = Math.max(0, elo - base);
  return 5 - Math.min(4, Math.floor(offset / 40));
}

export function getRankLabel(elo: number): string {
  return `${getRankInfo(elo).name} ${String(getSubTier(elo))}`;
}

export function getKFactor(betAmount: number): number {
  const tiers = config.get<{ minBet: number; k: number }[]>("minigame.janken.elo.kFactorTiers");
  return tiers.find(tier => betAmount >= tier.minBet)?.k ?? 2;
}

/** The Elo the next tier starts at; null in the highest tier. */
export function getNextTierElo(elo: number): number | null {
  const tiers = getTiers();
  const currentKey = getRankTier(elo);
  const index = tiers.findIndex(tier => tier.key === currentKey);
  return tiers[index + 1]?.minElo ?? null;
}

export function getRankImageKey(elo: number): string {
  return `rank_${getRankTier(elo)}`;
}

/** A tier's own limit; one that is missing or 0 falls back to the beginner's. */
function limitOf(path: string, rankTier: string): number {
  const maxByRank = config.get<Record<string, number>>(path);
  const own = maxByRank[rankTier] ?? 0;
  return own === 0 ? (maxByRank["beginner"] ?? 0) : own;
}

export function getMaxBet(rankTier: string): number {
  return limitOf("minigame.janken.bet.maxAmountByRank", rankTier);
}

export function getMaxBounty(rankTier: string): number {
  return limitOf("minigame.janken.streak.maxBountyByRank", rankTier);
}

export async function getServerRank(userId: string): Promise<number | string> {
  const row = await queryBuilder()
    .selectFrom("janken_rating")
    .select(sql<number | string>`COUNT(*) + 1`.as("rank_position"))
    .where("elo", ">", eb =>
      eb.selectFrom("janken_rating").select("elo").where("user_id", "=", userId)
    )
    .executeTakeFirst();
  return row?.rank_position ?? 1;
}

export async function find(
  userId: string,
  trx?: Executor | null
): Promise<JankenRatingRow | undefined> {
  return await queryBuilder(trx)
    .selectFrom("janken_rating")
    .selectAll()
    .where("user_id", "=", userId)
    .limit(1)
    .executeTakeFirst();
}

/** Locks the player's rating row (鎖序 ⑤) and reads it. A player without one gets none here. */
export async function lockByUserId(
  userId: string,
  trx: Executor
): Promise<JankenRatingRow | undefined> {
  return await queryBuilder(trx)
    .selectFrom("janken_rating")
    .selectAll()
    .where("user_id", "=", userId)
    .limit(1)
    .forUpdate()
    .executeTakeFirst();
}

/**
 * Inside a transaction the row can still be missing from the answer: when another transaction
 * created it after this one took its snapshot.
 */
export async function findOrCreate(
  userId: string,
  trx?: Executor | null
): Promise<JankenRatingRow | undefined> {
  const rating = await find(userId, trx);
  if (rating) return rating;
  await queryBuilder(trx)
    .insertInto("janken_rating")
    .values({ user_id: userId })
    .onDuplicateKeyUpdate({ user_id: sql<string>`user_id` })
    .execute();
  return await find(userId, trx);
}

export async function update(
  userId: string,
  changes: JankenRatingChanges,
  trx?: Executor | null
): Promise<void> {
  await queryBuilder(trx)
    .updateTable("janken_rating")
    .set(changes)
    .where("user_id", "=", userId)
    .execute();
}

/** Writes the player's new Elo and counts the win or loss it came from. */
export async function recordDecisive(
  userId: string,
  { elo, rankTier, result }: { elo: number; rankTier: string; result: "win" | "lose" },
  trx: Executor
): Promise<void> {
  await queryBuilder(trx)
    .updateTable("janken_rating")
    .set({
      elo,
      rank_tier: rankTier,
      ...(result === "win"
        ? { win_count: sql<number>`win_count + 1` }
        : { lose_count: sql<number>`lose_count + 1` }),
    })
    .where("user_id", "=", userId)
    .execute();
}

export async function recordDraw(userId: string, trx: Executor): Promise<void> {
  await queryBuilder(trx)
    .updateTable("janken_rating")
    .set({ draw_count: sql<number>`draw_count + 1` })
    .where("user_id", "=", userId)
    .execute();
}

/** One name per LINE id, joined as `u`: `user` can hold an id more than once. */
function displayNames() {
  return queryBuilder()
    .selectFrom("user")
    .select(({ fn }) => ["platform_id", fn.max("display_name").as("display_name")])
    .groupBy("platform_id")
    .as("u");
}

export type RankingRow = JankenRatingRow & { display_name: string | null };

export async function getTopRankings(limit = 20): Promise<RankingRow[]> {
  return await queryBuilder()
    .selectFrom("janken_rating")
    .leftJoin(displayNames(), "u.platform_id", "janken_rating.user_id")
    .selectAll("janken_rating")
    .select("u.display_name")
    .orderBy("elo", "desc")
    .limit(limit)
    .execute();
}

export type BountyRow = Pick<RankingRow, "user_id" | "elo" | "streak" | "bounty" | "display_name">;

export async function getBountyBoard(limit = 12): Promise<BountyRow[]> {
  return await queryBuilder()
    .selectFrom("janken_rating")
    .leftJoin(displayNames(), "u.platform_id", "janken_rating.user_id")
    .select([
      "janken_rating.user_id",
      "janken_rating.elo",
      "janken_rating.streak",
      "janken_rating.bounty",
      "u.display_name",
    ])
    .where("bounty", ">", 0)
    .orderBy("bounty", "desc")
    .orderBy("streak", "desc")
    .limit(limit)
    .execute();
}

export async function getTopByElo(limit = 50, trx?: Executor | null): Promise<JankenRatingRow[]> {
  return await queryBuilder(trx)
    .selectFrom("janken_rating")
    .selectAll()
    .orderBy("elo", "desc")
    .orderBy("win_count", "desc")
    .limit(limit)
    .execute();
}

/** These players' ratings, best first. A player without one is left out. */
export async function listByUsers(
  userIds: readonly string[],
  trx?: Executor | null
): Promise<JankenRatingRow[]> {
  if (userIds.length === 0) return [];
  return await queryBuilder(trx)
    .selectFrom("janken_rating")
    .selectAll()
    .where("user_id", "in", userIds)
    .orderBy("elo", "desc")
    .orderBy("win_count", "desc")
    .execute();
}

/**
 * Starts every player's season over, keeping its counts in the lifetime columns. MySQL assigns
 * left to right, so the lifetime columns must come before the counts they add are zeroed.
 */
export async function resetSeasonFields(trx?: Executor | null): Promise<void> {
  await queryBuilder(trx)
    .updateTable("janken_rating")
    .set({
      lifetime_win_count: sql<number>`lifetime_win_count + win_count`,
      lifetime_lose_count: sql<number>`lifetime_lose_count + lose_count`,
      lifetime_draw_count: sql<number>`lifetime_draw_count + draw_count`,
      elo: 1000,
      rank_tier: "beginner",
      win_count: 0,
      lose_count: 0,
      draw_count: 0,
      streak: 0,
      bounty: 0,
    })
    .execute();
}
