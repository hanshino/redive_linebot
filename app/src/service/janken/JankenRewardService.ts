import config from "config";
import * as JankenDailyRewardLog from "../../model/janken/JankenDailyRewardLog";
import * as JankenRating from "../../model/janken/JankenRating";
import * as JankenRecord from "../../model/janken/JankenRecord";
import * as JankenSeason from "../../model/janken/JankenSeason";
import { transaction, type Transaction } from "../../model/queryBuilder";
import { DefaultLogger } from "../../util/logger";
import * as StoneLedgerService from "../stone/StoneLedgerService";

export type DailyBucket =
  | "top1"
  | "top2"
  | "top3"
  | "top4_10"
  | "legend"
  | "master"
  | "fighter"
  | "challenger"
  | "beginner";

export function bucketByPosition(position: number, rankTier: string): DailyBucket {
  if (position === 1) return "top1";
  if (position === 2) return "top2";
  if (position === 3) return "top3";
  if (position <= 10) return "top4_10";
  switch (rankTier) {
    case "legend":
    case "master":
    case "fighter":
    case "challenger":
      return rankTier;
    default:
      return "beginner";
  }
}

export interface DailyCandidate {
  user_id: string;
  position: number;
  rank_tier: string;
  reward_type: DailyBucket;
  amount: number;
}

export interface DailyPayout {
  dryRun: boolean;
  candidates: DailyCandidate[];
  /** null：沒有進行中的賽季 */
  season: number | null;
  credited?: number;
}

/** @param rewardDate "YYYY-MM-DD"，被獎勵的那一天（Asia/Taipei 曆日） */
export async function payoutDaily(rewardDate: string): Promise<DailyPayout> {
  const enabled = Boolean(
    config.get<unknown>("minigame.janken.daily_reward.enableDailyRankReward")
  );
  const amounts = config.get<Partial<Record<DailyBucket, number>>>(
    "minigame.janken.daily_reward.amounts"
  );
  const season = await JankenSeason.getActive();
  if (!season) {
    DefaultLogger.warn("[JankenRewardService] no active season; skipping daily payout");
    return { dryRun: !enabled, candidates: [], season: null };
  }

  const activeIds = await JankenRecord.listBettors({
    start: new Date(`${rewardDate}T00:00:00+08:00`),
    end: new Date(`${rewardDate}T23:59:59.999+08:00`),
  });

  if (activeIds.length === 0) {
    DefaultLogger.info(`[JankenRewardService] no active players for ${rewardDate}`);
    return { dryRun: !enabled, candidates: [], season: season.id };
  }

  const ranked = await JankenRating.listByUsers(activeIds);
  const candidates = ranked.map(({ user_id, rank_tier }, index): DailyCandidate => {
    const position = index + 1;
    const reward_type = bucketByPosition(position, rank_tier);
    return { user_id, position, rank_tier, reward_type, amount: amounts[reward_type] ?? 0 };
  });

  if (!enabled) {
    DefaultLogger.info(
      `[JankenRewardService] DRY RUN ${rewardDate} season=${String(season.id)} candidates=${String(candidates.length)}`
    );
    return { dryRun: true, candidates, season: season.id };
  }

  let credited = 0;
  for (const { user_id, reward_type, amount } of candidates) {
    const entry = {
      user_id,
      reward_date: rewardDate,
      season_id: season.id,
      reward_type,
      amount,
    };
    if (amount <= 0) {
      // log a 0-amount row for audit — still gated by unique key
      await JankenDailyRewardLog.tryInsert(entry);
      continue;
    }
    const paid = await transaction(async trx => {
      const inserted = await JankenDailyRewardLog.tryInsert(entry, trx);
      if (!inserted) return 0;
      await StoneLedgerService.grant({
        userId: user_id,
        amount,
        kind: "janken_daily_rank_reward",
        trx,
      });
      return amount;
    });
    credited += paid;
  }

  DefaultLogger.info(
    `[JankenRewardService] paid ${rewardDate} season=${String(season.id)} credited=${String(credited)} stones to ${String(candidates.length)} players`
  );
  return { dryRun: false, candidates, season: season.id, credited };
}

type SeasonBucket = "top1" | "top2" | "top3" | "top4_10" | "top11_50";

function seasonBucket(rank: number): SeasonBucket | null {
  if (rank === 1) return "top1";
  if (rank === 2) return "top2";
  if (rank === 3) return "top3";
  if (rank <= 10) return "top4_10";
  return rank <= 50 ? "top11_50" : null;
}

export async function payoutSeasonEnd(
  snapshotRows: readonly { user_id: string; rank: number }[],
  _seasonId: number,
  trx: Transaction
): Promise<{ dryRun: boolean; paid: number }> {
  const enabled = Boolean(config.get<unknown>("minigame.janken.season.enableSeasonEndRewards"));
  if (!enabled) {
    DefaultLogger.info("[JankenRewardService] season-end payout skipped (flag off)");
    return { dryRun: true, paid: 0 };
  }
  const rewards = config.get<Partial<Record<SeasonBucket, number>>>(
    "minigame.janken.season.endRewards"
  );
  let paid = 0;
  // Every grant joins the caller's transaction: pay in the 帳本's lock order, not rank order.
  for (const row of StoneLedgerService.inLockOrder(snapshotRows)) {
    const bucket = seasonBucket(row.rank);
    const amount = bucket === null ? 0 : (rewards[bucket] ?? 0);
    if (amount <= 0) continue;
    await StoneLedgerService.grant({
      userId: row.user_id,
      amount,
      kind: "janken_season_end_reward",
      trx,
    });
    paid += amount;
  }
  return { dryRun: false, paid };
}
