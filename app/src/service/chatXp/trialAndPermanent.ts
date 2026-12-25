import type { ChatUserState } from "../chatUserState";

export function applyTrialAndPermanent(
  effective: number,
  status: Pick<ChatUserState, "active_trial_star"> & { permanent_xp_multiplier?: number | null }
): { result: number; trialMult: number; permanentMult: number } {
  let trialMult = 1.0;
  if (status.active_trial_star === 2) trialMult = 0.7;
  else if (status.active_trial_star === 5) trialMult = 0.5;

  const permanentMult = 1 + (status.permanent_xp_multiplier ?? 0);

  return {
    result: effective * trialMult * permanentMult,
    trialMult,
    permanentMult,
  };
}
