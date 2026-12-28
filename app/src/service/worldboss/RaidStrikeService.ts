import * as Inventory from "../../model/inventory/Inventory";
import * as RaidBoss from "../../model/worldboss/RaidBoss";
import * as RaidDailyResult from "../../model/worldboss/RaidDailyResult";
import * as RaidDay from "../../model/worldboss/RaidDay";
import * as RaidStrike from "../../model/worldboss/RaidStrike";
import { transaction } from "../../model/queryBuilder";
import { taipeiDate } from "../../util/taipeiDate";
import { bossStatus, puzzleOf, type BossStatus } from "./RaidEventService";
import { RAID_CAST } from "./raidCast";
import { powerOf, strike as resolve, type Character, type Strike } from "./raidRules";

export const DAILY_STRIKES = 3;
const MAX_STAR = 5;

/** Straight from a request: nothing in it is trusted before it is checked. */
export interface StrikeRequest {
  userId: string;
  /** The day the player was looking at, so a strike at midnight cannot land on another puzzle. */
  date: unknown;
  /** Three unit ids, in slot order. */
  unitIds: unknown;
}

export interface StrikeOutcome extends Strike {
  strikeNo: number;
  /** 這一刀在解題榜的分數，三刀合計最高 100 */
  points: number;
  boss: BossStatus;
  /** 這一刀打倒了王 */
  defeated: boolean;
}

export interface RaidStrikeService {
  strike: (request: StrikeRequest) => Promise<StrikeOutcome>;
}

type Trio<T> = [T, T, T];

function fail(code: string): Error & { code: string } {
  return Object.assign(new Error(code), { code });
}

function teamOf(unitIds: unknown): Trio<Character> {
  if (!Array.isArray(unitIds) || unitIds.length !== 3 || new Set(unitIds).size !== 3) {
    throw fail("INVALID_TEAM");
  }
  const [first, second, third] = unitIds.map((id: unknown) =>
    RAID_CAST.find(({ unitId }) => unitId === id)
  );
  if (!first || !second || !third) throw fail("INVALID_TEAM");
  return [first, second, third];
}

function mapTrio<T, U>([first, second, third]: Trio<T>, map: (item: T) => U): Trio<U> {
  return [map(first), map(second), map(third)];
}

export function createRaidStrikeService({
  clock = () => new Date(),
}: { clock?: () => Date } = {}): RaidStrikeService {
  /** 出一刀。所有檢查都在鎖住玩家當天的紀錄後才做，連點或多裝置同時出刀也只會算一次。 */
  async function strike({ userId, date, unitIds }: StrikeRequest): Promise<StrikeOutcome> {
    const team = teamOf(unitIds);
    const now = clock();
    const today = taipeiDate(now);
    const day = await RaidDay.find(today);
    if (!day) throw fail("RAID_CLOSED");
    if (date !== today) throw fail("RAID_DAY_CHANGED");
    const puzzle = puzzleOf(day);

    await RaidDailyResult.ensure(userId, today);
    return await transaction(async trx => {
      const made = await RaidDailyResult.lock(trx, userId, today);
      if (made >= DAILY_STRIKES) throw fail("NO_STRIKES_LEFT");
      const used = await RaidStrike.listUsedUnitIds(userId, today, trx);
      if (team.some(({ unitId }) => used.includes(unitId))) throw fail("CHARACTER_USED");

      // 卡池沒有 unit_id，首批角色與卡池的名稱完全相同。
      const owned = await Inventory.listOwned(userId, trx);
      const fielded = mapTrio(team, character => {
        const isTrial = day.trial_unit_ids.includes(character.unitId);
        const star = isTrial ? MAX_STAR : owned.find(({ name }) => name === character.name)?.star;
        if (star === undefined) throw fail("CHARACTER_NOT_OWNED");
        return { character, star, isTrial };
      });

      const result = resolve(
        mapTrio(fielded, ({ character, star }) => ({ character, power: powerOf(star) })),
        puzzle
      );
      const puzzleDamage = resolve(
        mapTrio(team, character => ({ character, power: 1 })),
        puzzle
      ).damage;

      const strikeNo = made + 1;
      await RaidStrike.insert(trx, {
        userId,
        date: today,
        strikeNo,
        damage: result.damage,
        puzzleDamage,
        at: now,
        units: fielded.map(({ character, star, isTrial }) => ({
          unitId: character.unitId,
          star,
          isTrial,
        })),
      });
      await RaidDailyResult.addStrike(trx, {
        userId,
        date: today,
        damage: result.damage,
        puzzleDamage,
        at: now,
      });

      // Last, because everyone's strikes wait for this one row.
      const row = await RaidBoss.addDamage(trx, day.boss_id, result.damage);
      const boss = await bossStatus(row, trx);
      const defeated = boss.remainingHp === 0 && boss.defeatedAt === null;
      if (defeated) await RaidBoss.markDefeated(trx, row.id, now);

      return {
        ...result,
        strikeNo,
        points: (puzzleDamage * 100) / day.best_damage,
        boss: defeated ? { ...boss, defeatedAt: now } : boss,
        defeated,
      };
    });
  }

  return { strike };
}

export const { strike } = createRaidStrikeService();
