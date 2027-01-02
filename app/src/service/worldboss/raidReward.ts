import {
  RAID_FINAL_CONSOLATION,
  RAID_FINAL_PAID_KILLS,
  RAID_FINAL_REPEAT_REWARD,
  RAID_FINAL_REWARD,
  RAID_SCOUT_CONSOLATION,
  RAID_SCOUT_PAID_KILLS,
  RAID_SCOUT_REPEAT_REWARD,
  RAID_SCOUT_REWARD,
} from "./worldBossConfig";

const SCOUT = {
  standing: RAID_SCOUT_CONSOLATION,
  first: RAID_SCOUT_REWARD,
  repeat: RAID_SCOUT_REPEAT_REWARD,
  paidKills: RAID_SCOUT_PAID_KILLS,
};
const FINAL = {
  standing: RAID_FINAL_CONSOLATION,
  first: RAID_FINAL_REWARD,
  repeat: RAID_FINAL_REPEAT_REWARD,
  paidKills: RAID_FINAL_PAID_KILLS,
};

/** 王被討伐 `kills` 次時，每個出過刀的人各領多少女神石 */
export function rewardOf(isFinal: boolean, kills: number): number {
  const { standing, first, repeat, paidKills } = isFinal ? FINAL : SCOUT;
  return kills === 0 ? standing : first + repeat * (Math.min(kills, paidKills) - 1);
}

/** 再討伐一次會變成多少；已到上限是 null */
export function nextRewardOf(isFinal: boolean, kills: number): number | null {
  const next = rewardOf(isFinal, kills + 1);
  return next > rewardOf(isFinal, kills) ? next : null;
}
