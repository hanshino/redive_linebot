import * as Title from "../../model/achievement/Title";
import * as UserTitle from "../../model/achievement/UserTitle";
import * as RaidBoss from "../../model/worldboss/RaidBoss";
import * as RaidDailyResult from "../../model/worldboss/RaidDailyResult";
import type { Board } from "../../model/worldboss/RaidDailyResult";
import { transaction, type Id, type Transaction } from "../../model/queryBuilder";
import { errorInfo } from "../../util/errorInfo";
import { DefaultLogger } from "../../util/logger";
import { taipeiDate } from "../../util/taipeiDate";
import * as StoneLedgerService from "../stone/StoneLedgerService";
import { COUNTED_DAYS } from "./RaidEventService";
import { FINAL_POSITION } from "./raidSchedule";
import { RAID_FINAL_REWARD, RAID_SCOUT_REWARD } from "./worldBossConfig";

const CHAMPION_TITLES: readonly (readonly [Board, string])[] = [
  ["damage", "worldboss_raid_damage"],
  ["puzzle", "worldboss_raid_puzzle"],
];

export interface RaidSettlement {
  bossId: Id;
  defeated: boolean;
  rewarded: number;
}

/** 兩個榜的第一名各得一個稱號，不多給女神石 */
async function crownChampions(trx: Transaction, eventId: Id): Promise<void> {
  for (const [board, key] of CHAMPION_TITLES) {
    const [champion] = await RaidDailyResult.eventRanking(
      board,
      eventId,
      { days: COUNTED_DAYS, limit: 1 },
      trx
    );
    if (!champion) continue;
    const title = await Title.findByKey(key, trx);
    if (!title) throw new Error(`the title ${key} is missing`);
    await UserTitle.grantByPlatformId(champion.user_id, title.id, trx);
  }
}

async function settleBoss(id: Id, now: Date): Promise<RaidSettlement | null> {
  return await transaction(async trx => {
    const boss = await RaidBoss.findForUpdate(id, trx);
    if (boss?.settled_at !== null) return null;
    const isFinal = boss.position === FINAL_POSITION;
    const defeated = boss.defeated_at !== null;
    const winners = defeated ? await RaidDailyResult.listParticipants(id, trx) : [];
    for (const userId of StoneLedgerService.inLockOrder(winners, user => user)) {
      await StoneLedgerService.grant({
        userId,
        amount: isFinal ? RAID_FINAL_REWARD : RAID_SCOUT_REWARD,
        kind: "worldboss_raid_reward",
        ref: id,
        trx,
      });
    }
    if (isFinal) await crownChampions(trx, boss.event_id);
    await RaidBoss.markSettled(trx, id, now);
    return { bossId: id, defeated, rewarded: winners.length };
  });
}

/**
 * Pays for every boss whose last day is over. Each boss is one transaction that also marks it
 * settled, and the 帳本 pays a boss to a player once, so running it again pays nobody twice.
 * A boss that fails does not hold up the others; the first error is thrown once they are done.
 */
export async function settleFinishedBosses(now = new Date()): Promise<RaidSettlement[]> {
  const settled: RaidSettlement[] = [];
  const errors: unknown[] = [];
  for (const { id } of await RaidBoss.listSettleable(taipeiDate(now))) {
    try {
      const result = await settleBoss(id, now);
      if (result) settled.push(result);
    } catch (error) {
      DefaultLogger.error(`[RaidSettle] boss ${String(id)}: ${String(errorInfo(error).message)}`);
      errors.push(error);
    }
  }
  if (errors.length > 0) throw errors[0];
  return settled;
}
