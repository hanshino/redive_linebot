import * as Inventory from "../../model/inventory/Inventory";
import type { OwnedItem } from "../../model/inventory/Inventory";
import * as RaidBoss from "../../model/worldboss/RaidBoss";
import * as RaidDailyResult from "../../model/worldboss/RaidDailyResult";
import * as RaidDay from "../../model/worldboss/RaidDay";
import type { RaidDayRow } from "../../model/worldboss/RaidDay";
import * as RaidStrike from "../../model/worldboss/RaidStrike";
import { transaction } from "../../model/queryBuilder";
import { taipeiDate } from "../../util/taipeiDate";
import * as AchievementEngineService from "../achievement/AchievementEngineService";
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
  /** 這一刀打倒了王，不論第幾次 */
  defeated: boolean;
}

/** 今天可以上場的一隻角色 */
export interface RosterEntry extends Character {
  star: number;
  isTrial: boolean;
}

export interface PlayerDay {
  strikes: { strikeNo: number; damage: number; points: number; unitIds: number[] }[];
  roster: RosterEntry[];
}

export interface RaidStrikeService {
  strike: (request: StrikeRequest) => Promise<StrikeOutcome>;
  getPlayerDay: (userId: string) => Promise<PlayerDay | null>;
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

/** 試用角色一律當 5 星。卡池沒有 unit_id，首批角色與卡池的名稱完全相同。 */
function rosterEntry(
  character: Character,
  day: RaidDayRow,
  owned: readonly OwnedItem[]
): RosterEntry | null {
  const isTrial = day.trial_unit_ids.includes(character.unitId);
  const star = isTrial ? MAX_STAR : owned.find(({ name }) => name === character.name)?.star;
  return star === undefined ? null : { ...character, star, isTrial };
}

const pointsOf = (puzzleDamage: number, day: RaidDayRow): number =>
  (puzzleDamage * 100) / day.best_damage;

function mapTrio<T, U>([first, second, third]: Trio<T>, map: (item: T) => U): Trio<U> {
  return [map(first), map(second), map(third)];
}

/** After the strike is saved: evaluate() logs its own errors, so the strike stands either way. */
async function evaluateAchievements(
  userId: string,
  context: { strikeNo: number; dayPoints: number }
): Promise<void> {
  await AchievementEngineService.evaluate(userId, "boss_attack", { feature: "world_boss" });
  await AchievementEngineService.evaluate(userId, "raid_strike", context);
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
    const { outcome, dayPoints } = await transaction(async trx => {
      const made = await RaidDailyResult.lock(trx, userId, today);
      if (made >= DAILY_STRIKES) throw fail("NO_STRIKES_LEFT");
      const used = await RaidStrike.listUsedUnitIds(userId, today, trx);
      if (team.some(({ unitId }) => used.includes(unitId))) throw fail("CHARACTER_USED");

      const owned = await Inventory.listOwned(userId, trx);
      const fielded = mapTrio(team, character => {
        const entry = rosterEntry(character, day, owned);
        if (!entry) throw fail("CHARACTER_NOT_OWNED");
        return { character, star: entry.star, isTrial: entry.isTrial };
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

      const strikesToday = await RaidStrike.listByDay(userId, today, trx);

      // Last, because everyone's strikes wait for this one row.
      const row = await RaidBoss.addDamage(trx, day.boss_id, result.damage);
      const boss = await bossStatus(row, trx);
      const killsBefore = Math.floor((Number(row.damage_taken) - result.damage) / boss.maxHp);
      const first = boss.kills > 0 && boss.defeatedAt === null;
      if (first) await RaidBoss.markDefeated(trx, row.id, now);

      return {
        outcome: {
          ...result,
          strikeNo,
          points: pointsOf(puzzleDamage, day),
          boss: first ? { ...boss, defeatedAt: now } : boss,
          defeated: boss.kills > killsBefore,
        },
        dayPoints: pointsOf(
          strikesToday.reduce((sum, each) => sum + each.puzzleDamage, 0),
          day
        ),
      };
    });
    await evaluateAchievements(userId, { strikeNo: outcome.strikeNo, dayPoints });
    return outcome;
  }

  /** 玩家今天出過的刀與可用的角色；沒有開放時為 null */
  async function getPlayerDay(userId: string): Promise<PlayerDay | null> {
    const day = await RaidDay.find(taipeiDate(clock()));
    if (!day) return null;
    const [strikes, owned] = await Promise.all([
      RaidStrike.listByDay(userId, day.date),
      Inventory.listOwned(userId),
    ]);
    return {
      strikes: strikes.map(({ puzzleDamage, ...rest }) => ({
        ...rest,
        points: pointsOf(puzzleDamage, day),
      })),
      roster: RAID_CAST.flatMap(character => rosterEntry(character, day, owned) ?? []),
    };
  }

  return { strike, getPlayerDay };
}

export const { strike, getPlayerDay } = createRaidStrikeService();
