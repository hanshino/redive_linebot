/**
 * 猜拳的查詢面：個人段位、排行、懸賞榜、近期對局、賽季與每日獎勵。只讀，不結算。
 */
import * as JankenDailyRewardLog from "../model/application/JankenDailyRewardLog";
import * as JankenRating from "../model/application/JankenRating";
import * as JankenRecords from "../model/application/JankenRecords";
import * as JankenSeason from "../model/application/JankenSeason";
import * as JankenSeasonSnapshot from "../model/application/JankenSeasonSnapshot";
import { yesterdayUtc8 } from "../util/date";
import { getTiers, type RankTier } from "../util/jankenRank";

const RANKING_LIMIT = 20;
const BOUNTY_LIMIT = 12;
const RECENT_MATCH_LIMIT = 20;
const SEASON_LIMIT = 50;

const ASSET_VERSION = Date.now();
// Relative-path variant for browser-facing API responses. Same-origin in
// dev (via Vite proxy) and prod (via Caddy), so it dodges the DNS issue
// when APP_DOMAIN is a non-resolvable local hostname like `redivebot.local`.
const webJankenAsset = (name: string): string =>
  `/bot-assets/janken/${name}?v=${String(ASSET_VERSION)}`;

const RESULTS: Readonly<Record<number, string>> = { 1: "win", 2: "lose", 0: "draw" };
const CHOICES: Readonly<Record<string, string>> = { rock: "石頭", paper: "布", scissors: "剪刀" };

type DailyRewardRow = NonNullable<
  Awaited<ReturnType<typeof JankenDailyRewardLog.getByUserAndDate>>
>;

function nameOr(name: string | null, fallback: string): string {
  return name === null || name === "" ? fallback : name;
}

/** 0 以 null 表示：這場沒有這件事。 */
function nonZero(value: number | null): number | null {
  return value === 0 ? null : value;
}

async function activeSeasonId(): Promise<number | null> {
  return (await JankenSeason.getActive())?.id ?? null;
}

/**
 * The reward credited today. The daily-reward cron stores reward_date = yesterday-TPE (the play
 * day), so that is the row to read.
 */
export async function getTodayReward(userId: string): Promise<DailyRewardRow | null> {
  return (await JankenDailyRewardLog.getByUserAndDate(userId, yesterdayUtc8())) ?? null;
}

export interface PlayerRank {
  rankLabel: string;
  rankImageKey: string;
  elo: number;
  winCount: number;
  loseCount: number;
  drawCount: number;
  /** 勝率（整數百分比） */
  winRate: number;
  streak: number;
  maxStreak: number;
  bounty: number;
  /** null：已是最高段位 */
  eloToNext: number | null;
  /** null：還沒打過任何一場 */
  serverRank: number | string | null;
  maxBet: number;
  seasonId: number | null;
  lifetime: { win: number; lose: number; draw: number };
  todayReward: { type: string; amount: number } | null;
}

/** 段位卡的內容；沒打過的玩家會先建立初始積分。 */
export async function getPlayerRank(userId: string): Promise<PlayerRank> {
  const rating = await JankenRating.findOrCreate(userId);
  if (!rating) throw new Error("[Janken] rating row missing");
  const { elo, win_count: winCount, lose_count: loseCount, draw_count: drawCount } = rating;

  const nextTierElo = JankenRating.getNextTierElo(elo);
  const totalGames = winCount + loseCount + drawCount;
  const serverRank = totalGames > 0 ? await JankenRating.getServerRank(userId) : null;
  const seasonId = await activeSeasonId();
  const reward = await getTodayReward(userId);

  return {
    rankLabel: JankenRating.getRankLabel(elo),
    rankImageKey: JankenRating.getRankImageKey(elo),
    elo,
    winCount,
    loseCount,
    drawCount,
    winRate: totalGames > 0 ? Math.round((winCount / totalGames) * 100) : 0,
    streak: rating.streak,
    maxStreak: rating.max_streak,
    bounty: rating.bounty,
    eloToNext: nextTierElo === null ? null : nextTierElo - elo,
    serverRank,
    maxBet: JankenRating.getMaxBet(JankenRating.getRankTier(elo)),
    seasonId,
    lifetime: {
      win: rating.lifetime_win_count + winCount,
      lose: rating.lifetime_lose_count + loseCount,
      draw: rating.lifetime_draw_count + drawCount,
    },
    todayReward: reward && { type: reward.reward_type, amount: reward.amount },
  };
}

export interface RankingItem {
  rank: number;
  displayName: string;
  rankLabel: string;
  rankTier: string;
  rankImage: string;
  elo: number;
  winCount: number;
  loseCount: number;
  drawCount: number;
  /** 勝率（百分比，一位小數） */
  winRate: number;
  streak: number;
}

/** 本季積分排行（公開，不含 LINE userId） */
export async function getRankings(): Promise<{ seasonId: number | null; items: RankingItem[] }> {
  const ratings = await JankenRating.getTopRankings(RANKING_LIMIT);
  const seasonId = await activeSeasonId();

  const items = ratings.map((row, index): RankingItem => {
    const total = row.win_count + row.lose_count + row.draw_count;
    return {
      rank: index + 1,
      displayName: nameOr(row.display_name, `玩家${String(index + 1)}`),
      rankLabel: JankenRating.getRankLabel(row.elo),
      rankTier: row.rank_tier,
      rankImage: webJankenAsset(`${JankenRating.getRankImageKey(row.elo)}.png`),
      elo: row.elo,
      winCount: row.win_count,
      loseCount: row.lose_count,
      drawCount: row.draw_count,
      winRate: total > 0 ? Math.round((row.win_count / total) * 1000) / 10 : 0,
      streak: row.streak,
    };
  });
  return { seasonId, items };
}

export interface MyRating {
  elo: number;
  tierKey: string;
  rankLabel: string;
  serverRank: number | string;
  winCount: number;
  loseCount: number;
  drawCount: number;
  streak: number;
  maxStreak: number;
  bounty: number;
}

export interface MyStanding {
  seasonId: number | null;
  tiers: RankTier[];
  /** null：還沒打過 */
  rating: MyRating | null;
}

/** 網頁上自己的段位。只讀：沒打過的玩家不會因此建立積分。 */
export async function getMyStanding(userId: string): Promise<MyStanding> {
  const [rating, seasonId] = await Promise.all([JankenRating.find(userId), activeSeasonId()]);
  const tiers = getTiers().map(({ key, name, minElo }) => ({ key, name, minElo }));
  if (!rating) return { seasonId, tiers, rating: null };

  return {
    seasonId,
    tiers,
    rating: {
      elo: rating.elo,
      tierKey: JankenRating.getRankTier(rating.elo),
      rankLabel: JankenRating.getRankLabel(rating.elo),
      serverRank: await JankenRating.getServerRank(userId),
      winCount: rating.win_count,
      loseCount: rating.lose_count,
      drawCount: rating.draw_count,
      streak: rating.streak,
      maxStreak: rating.max_streak,
      bounty: rating.bounty,
    },
  };
}

export interface Bounty {
  displayName: string;
  rankLabel: string;
  streak: number;
  bounty: number;
}

/** 懸賞榜（公開，不含 LINE userId） */
export async function getBounties(): Promise<Bounty[]> {
  const rows = await JankenRating.getBountyBoard(BOUNTY_LIMIT);
  return rows.map(row => ({
    displayName: nameOr(row.display_name, "神秘玩家"),
    rankLabel: JankenRating.getRankLabel(row.elo),
    streak: row.streak,
    bounty: row.bounty,
  }));
}

interface MatchSide {
  displayName: string;
  choice: string | null;
  result: string;
}

export interface RecentMatchItem {
  id: string;
  player1: MatchSide;
  player2: MatchSide;
  betAmount: number;
  eloChange: number;
  streakBroken: number | null;
  bountyWon: number | null;
  createdAt: Date;
}

function matchSide(name: string | null, choice: string | null, result: number): MatchSide {
  return {
    displayName: nameOr(name, "未知玩家"),
    choice: CHOICES[choice ?? ""] ?? choice,
    result: RESULTS[result] ?? "draw",
  };
}

export async function getRecentMatches(): Promise<RecentMatchItem[]> {
  const matches = await JankenRecords.getRecentMatches(RECENT_MATCH_LIMIT);
  return matches.map(match => ({
    id: match.id,
    player1: matchSide(match.p1_display_name, match.p1_choice, match.p1_result),
    player2: matchSide(match.p2_display_name, match.p2_choice, match.p2_result),
    betAmount: match.bet_amount,
    eloChange: match.elo_change ?? 0,
    streakBroken: nonZero(match.streak_broken),
    bountyWon: nonZero(match.bounty_won),
    createdAt: match.created_at,
  }));
}

export async function getSeasons(): Promise<JankenSeason.JankenSeasonRow[]> {
  return await JankenSeason.list(SEASON_LIMIT);
}

/** 一個賽季的最終名次 */
export async function getSeasonTop(
  seasonId: number
): Promise<JankenSeasonSnapshot.JankenSeasonSnapshotRow[]> {
  return await JankenSeasonSnapshot.getBySeason(seasonId);
}
