// The janken ladder: which tier an Elo reaches, how it is named, and what the tier allows.
import config from "config";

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

/** The tiers from the lowest up. */
export function getTiers(): RankTiers {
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
