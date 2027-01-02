import moment from "moment";
import * as AutoWorldBossJobLog from "../../model/worldboss/AutoWorldBossJobLog";
import { errorInfo } from "../../util/errorInfo";
import { DefaultLogger } from "../../util/logger";
import * as SubscriptionService from "../subscription/SubscriptionService";
import { getToday, type RaidToday } from "./RaidEventService";
import { DAILY_STRIKES, getPlayerDay, strike } from "./RaidStrikeService";
import { powerOf, recommend } from "./raidRules";
import { loadTargets } from "./WorldBossAutoAttackService";

/** 這兩種錯誤對每位玩家都一樣，整批停止 */
const CLOSED_CODES: ReadonlySet<unknown> = new Set(["RAID_CLOSED", "RAID_DAY_CHANGED"]);

/** 用推薦隊伍出完玩家剩下的刀。@returns 出了幾刀 */
async function strikeFor(userId: string, { date, puzzle }: RaidToday): Promise<number> {
  const day = await getPlayerDay(userId);
  if (!day) return 0;
  const used = new Set(day.strikes.flatMap(({ unitIds }) => unitIds));
  const fighters = day.roster
    .filter(({ unitId }) => !used.has(unitId))
    .map(character => ({ character, power: powerOf(character.star) }));
  const teams = recommend(fighters, puzzle, DAILY_STRIKES - day.strikes.length) ?? [];
  let made = 0;
  try {
    for (const team of teams) {
      await strike({ userId, date, unitIds: team.map(({ character }) => character.unitId) });
      made += 1;
    }
  } finally {
    if (made > 0) {
      await AutoWorldBossJobLog.addRun({
        userId,
        runDate: moment().format("YYYY-MM-DD"),
        hits: made,
        skillHits: 0,
        costSpent: 0,
      });
    }
  }
  return made;
}

/** The nightly run for the players whose subscription includes it, one at a time. */
export async function runNightlyStrikes(): Promise<void> {
  const today = await getToday();
  if (!today) return;
  const targets = await loadTargets();
  let strikes = 0;
  let failed = 0;
  for (const { user_id: userId } of targets) {
    try {
      if (!(await SubscriptionService.hasEffect(userId, "auto_world_boss"))) continue;
      strikes += await strikeFor(userId, today);
    } catch (error) {
      const { code, message } = errorInfo(error);
      if (CLOSED_CODES.has(code)) break;
      failed += 1;
      DefaultLogger.error(`[RaidAutoStrike] failed for ${userId}: ${String(message)}`);
    }
  }
  DefaultLogger.info(
    `cron.raid_auto_strike.complete targets=${String(targets.length)} strikes=${String(strikes)} failed=${String(failed)}`
  );
}
