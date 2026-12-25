/** The fields of a trial's `reward_meta` the code acts on. */
export interface TrialReward {
  type: unknown;
  /** 0 when the reward has no numeric value. */
  value: number;
  achievementSlug: string | null;
}

/** Reads `prestige_trials.reward_meta`; null when it is not an object. */
export function readTrialReward(meta: unknown): TrialReward | null {
  if (typeof meta !== "object" || meta === null) return null;
  const value = "value" in meta ? meta.value : undefined;
  const slug = "achievement_slug" in meta ? meta.achievement_slug : undefined;
  return {
    type: "type" in meta ? meta.type : undefined,
    value: typeof value === "number" ? value : 0,
    achievementSlug: typeof slug === "string" && slug !== "" ? slug : null,
  };
}
