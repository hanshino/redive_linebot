import * as Title from "../../model/achievement/Title";
import * as UserTitle from "../../model/achievement/UserTitle";
import * as RaidBoss from "../../model/worldboss/RaidBoss";
import * as RaidDay from "../../model/worldboss/RaidDay";
import * as RaidDailyResult from "../../model/worldboss/RaidDailyResult";
import type { Board } from "../../model/worldboss/RaidDailyResult";
import { transaction, type Id, type Transaction } from "../../model/queryBuilder";
import { errorInfo } from "../../util/errorInfo";
import { DefaultLogger } from "../../util/logger";
import { addDays, taipeiDate } from "../../util/taipeiDate";
import * as AchievementEngineService from "../achievement/AchievementEngineService";
import * as StoneLedgerService from "../stone/StoneLedgerService";
import { bossStatus, faceOf, getEventRanking, puzzleOf } from "./RaidEventService";
import { DAILY_STRIKES } from "./RaidStrikeService";

const CHAMPION_TITLES: readonly (readonly [Board, string])[] = [
  ["damage", "worldboss_raid_damage"],
  ["puzzle", "worldboss_raid_puzzle"],
];

export interface RaidSettlement {
  bossId: Id;
  kills: number;
  /** 每人領到的女神石 */
  reward: number;
  rewarded: number;
}

/** 昨天的王發給玩家的獎勵 */
export interface RaidReward {
  bossName: string;
  /** 討伐了幾次；0 是沒打倒，拿參加獎 */
  kills: number;
  /** 給還開著舊版頁面的人，舊版只認得這個欄位；第一期結束後可以拿掉 */
  defeated: boolean;
  amount: number;
}

/** 兩個榜的第一名各得一個稱號，不多給女神石 */
async function crownChampions(trx: Transaction, eventId: Id): Promise<void> {
  for (const [board, key] of CHAMPION_TITLES) {
    const [champion] = await getEventRanking(board, eventId, 1, trx);
    if (!champion) continue;
    const title = await Title.findByKey(key, trx);
    if (!title) throw new Error(`the title ${key} is missing`);
    await UserTitle.grantByPlatformId(champion.user_id, title.id, trx);
  }
}

/**
 * Once the event is paid, outside its transaction: the achievement engine locks players in an order
 * of its own. The settlement stands if this fails, so the error is only logged.
 */
async function evaluateFullAttendance(eventId: Id): Promise<void> {
  try {
    for (const userId of await RaidDailyResult.listFullAttendance(eventId, DAILY_STRIKES)) {
      await AchievementEngineService.evaluate(userId, "raid_event_settled", { fullAttendance: 1 });
    }
  } catch (error) {
    DefaultLogger.error(
      `[RaidSettle] full attendance of event ${String(eventId)}: ${String(errorInfo(error).message)}`
    );
  }
}

async function settleBoss(id: Id, now: Date): Promise<RaidSettlement | null> {
  const result = await transaction(async trx => {
    const boss = await RaidBoss.findForUpdate(id, trx);
    if (boss?.settled_at !== null) return null;
    const { isFinal, kills, reward } = await bossStatus(boss, trx);
    const strikers = await RaidDailyResult.listParticipants(id, trx);
    for (const userId of StoneLedgerService.inLockOrder(strikers, user => user)) {
      await StoneLedgerService.grant({
        userId,
        amount: reward,
        kind: "worldboss_raid_reward",
        ref: id,
        trx,
      });
    }
    if (isFinal) await crownChampions(trx, boss.event_id);
    await RaidBoss.markSettled(trx, id, now);
    return {
      settlement: { bossId: id, kills, reward, rewarded: strikers.length },
      finishedEventId: isFinal ? boss.event_id : null,
    };
  });
  if (!result) return null;
  if (result.finishedEventId !== null) await evaluateFullAttendance(result.finishedEventId);
  return result.settlement;
}

/** 昨天剛結算的王發給這位玩家多少；沒出刀、還沒結算或王還在場時是 null */
export async function getYesterdayReward(
  userId: string,
  now = new Date()
): Promise<RaidReward | null> {
  const day = await RaidDay.find(addDays(taipeiDate(now), -1));
  if (!day) return null;
  const boss = await RaidBoss.find(day.boss_id);
  if (!boss?.settled_at || !(await RaidDailyResult.hasStruck(userId, boss.id))) return null;
  const { kills, reward } = await bossStatus(boss);
  return {
    bossName: (await faceOf(boss, puzzleOf(day))).name,
    kills,
    defeated: kills > 0,
    amount: reward,
  };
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
