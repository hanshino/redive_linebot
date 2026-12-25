import config from "config";
import * as JankenRating from "../model/application/JankenRating";
import * as JankenSeason from "../model/application/JankenSeason";
import * as JankenSeasonSnapshot from "../model/application/JankenSeasonSnapshot";
import * as UserModel from "../model/application/UserModel";
import { transaction } from "../model/queryBuilder";
import { DefaultLogger } from "../util/Logger";
import * as JankenRewardService from "./JankenRewardService";

export interface SeasonEndResult {
  closedSeasonId: number;
  newSeasonId: number;
  snapshotCount: number;
  payoutEnabled: boolean;
}

export async function endCurrentAndOpenNext({
  note = null,
  payoutEnabled = false,
}: { note?: string | null; payoutEnabled?: boolean } = {}): Promise<SeasonEndResult> {
  const snapshotTopN = config.get<number>("minigame.janken.season.snapshotTopN") || 50;
  const rewardsFlag = config.get<unknown>("minigame.janken.season.enableSeasonEndRewards");
  const enableSeasonEndRewards = payoutEnabled && Boolean(rewardsFlag);

  return await transaction(async trx => {
    const active = await JankenSeason.getActive(trx);
    if (!active) throw new Error("Janken: no active season to close");

    const top = await JankenRating.getTopByElo(snapshotTopN, trx);
    const nameByUid = await UserModel.getDisplayNames(
      top.map(r => r.user_id),
      trx
    );

    const snapshotRows = top.map((r, i) => ({
      rank: i + 1,
      user_id: r.user_id,
      display_name: nameByUid.get(r.user_id) ?? null,
      elo: r.elo,
      rank_tier: r.rank_tier,
      win_count: r.win_count,
      lose_count: r.lose_count,
      draw_count: r.draw_count,
      max_streak: r.max_streak,
    }));
    await JankenSeasonSnapshot.bulkInsert(active.id, snapshotRows, trx);

    // Ratings before 餘額: a match in progress holds its players' rating rows and then pays
    // them, so paying first and resetting ratings afterwards could deadlock against it and
    // cost the match its payout. The rewards below are read from the snapshot, not the ratings.
    await JankenSeason.close(active.id, trx);
    await JankenRating.resetSeasonFields(trx);

    if (enableSeasonEndRewards) {
      await JankenRewardService.payoutSeasonEnd(snapshotRows, active.id, trx);
    } else {
      DefaultLogger.info(
        `[JankenSeasonService] season-end rewards skipped (payoutEnabled=${String(payoutEnabled)}, flag=${String(rewardsFlag)})`
      );
    }

    const newSeasonId = await JankenSeason.openNew(note, trx);

    DefaultLogger.info(
      `[JankenSeasonService] season ${String(active.id)} closed, ${String(snapshotRows.length)} snapshotted, season ${String(newSeasonId)} opened`
    );

    return {
      closedSeasonId: active.id,
      newSeasonId,
      snapshotCount: snapshotRows.length,
      payoutEnabled: enableSeasonEndRewards,
    };
  });
}
