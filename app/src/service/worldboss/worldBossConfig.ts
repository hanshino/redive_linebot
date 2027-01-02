import config from "config";

// The `worldboss` section of config/default.json. A value of the wrong type stops the process at
// load instead of turning into a wrong HP or payout later.

export interface HpTier {
  from_round: number;
  base_hp: number;
  per_round: number;
}

export interface SeasonRewardTier {
  min_rank: number;
  max_rank: number;
  stone: number;
  title_key: string | null;
}

function numberOf(value: unknown, name: string): number {
  if (typeof value !== "number") throw new TypeError(`config worldboss.${name} must be a number`);
  return value;
}

function listOf(name: string): Record<string, unknown>[] {
  const value = config.get<unknown>(`worldboss.${name}`);
  if (!Array.isArray(value)) throw new TypeError(`config worldboss.${name} must be a list`);
  return value.map((item: unknown) => {
    if (typeof item !== "object" || item === null) {
      throw new TypeError(`config worldboss.${name} must hold objects`);
    }
    return { ...item };
  });
}

function numberAt(name: string): number {
  return numberOf(config.get<unknown>(`worldboss.${name}`), name);
}

export const DAILY_COST_LIMIT = numberAt("daily_cost_limit");
export const ATTACK_COOLDOWN_SECONDS = numberAt("attack_cooldown_seconds");
export const PER_HIT_EXP = numberAt("per_hit_exp");
// v3. Sized for 6 players a day, from the attendance and characters of the v2 season
// (docs/plans/worldboss-v3.md); to be set again from the damage the first event really sees.
export const RAID_SCOUT_HP = numberAt("raid_scout_hp");
export const RAID_FINAL_HP = numberAt("raid_final_hp");
/** 打倒王的獎勵，當天（大王是決戰三天內）出過刀的人都有 */
export const RAID_SCOUT_REWARD = numberAt("raid_scout_reward");
export const RAID_FINAL_REWARD = numberAt("raid_final_reward");
/** 參加獎：出過刀，但王沒被打倒 */
export const RAID_SCOUT_CONSOLATION = numberAt("raid_scout_consolation");
export const RAID_FINAL_CONSOLATION = numberAt("raid_final_consolation");
/** 王重生後每多討伐一次加發的獎勵，以及最多算幾次 */
export const RAID_SCOUT_REPEAT_REWARD = numberAt("raid_scout_repeat_reward");
export const RAID_SCOUT_PAID_KILLS = numberAt("raid_scout_paid_kills");
export const RAID_FINAL_REPEAT_REWARD = numberAt("raid_final_repeat_reward");
export const RAID_FINAL_PAID_KILLS = numberAt("raid_final_paid_kills");
/** 自動開期輪替的大王（world_boss.id）；空的就是不自動開期 */
export const RAID_AUTO_BOSS_IDS: readonly number[] = config
  .get<unknown[]>("worldboss.raid_auto_boss_ids")
  .map(id => numberOf(id, "raid_auto_boss_ids"));

export const HP_TIERS: readonly HpTier[] = listOf("hp_tiers").map(tier => ({
  from_round: numberOf(tier["from_round"], "hp_tiers.from_round"),
  base_hp: numberOf(tier["base_hp"], "hp_tiers.base_hp"),
  per_round: numberOf(tier["per_round"], "hp_tiers.per_round"),
}));

export const SEASON_REWARDS: readonly SeasonRewardTier[] = listOf("season_rewards").map(tier => ({
  min_rank: numberOf(tier["min_rank"], "season_rewards.min_rank"),
  max_rank: numberOf(tier["max_rank"], "season_rewards.max_rank"),
  stone: numberOf(tier["stone"], "season_rewards.stone"),
  title_key:
    typeof tier["title_key"] === "string" && tier["title_key"] !== "" ? tier["title_key"] : null,
}));
