import type { ChatUserState } from "../chatUserState";

export function computeGroupBonus(
  memberCount: number,
  status: Pick<ChatUserState, "active_trial_star" | "group_bonus_double"> & {
    blessings?: readonly number[] | null;
  }
): number {
  if (status.active_trial_star === 4) return 1.0;

  let slope = 0.02;
  if (status.blessings?.includes(6) === true) slope = 0.025;
  if (status.group_bonus_double) slope = Math.max(slope * 2, 0.04);

  let bonus = memberCount < 5 ? 1.0 : 1 + (memberCount - 5) * slope;

  if (memberCount < 10 && status.blessings?.includes(7) === true) {
    bonus *= 1.3;
  }

  return bonus;
}
