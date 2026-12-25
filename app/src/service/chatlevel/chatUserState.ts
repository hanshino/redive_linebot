// What the chat XP pipeline needs to know about a player, cached in Redis for ten minutes.
import * as ChatUserData from "../../model/chatlevel/ChatUserData";
import * as PrestigeTrial from "../../model/chatlevel/PrestigeTrial";
import * as UserBlessing from "../../model/chatlevel/UserBlessing";
import * as UserPrestigeTrial from "../../model/chatlevel/UserPrestigeTrial";
import { redis } from "../../util/redis";
import { redisKeys } from "../../util/redisKeys";
// This module itself: load() calls hydrate() through it, so jest.spyOn(chatUserState, "hydrate")
// takes effect.
import * as chatUserState from "./chatUserState";
import { readTrialReward } from "./trialReward";

export const TTL_SECONDS = 600;

interface PassedTrialRewards {
  permanent_xp_multiplier: number;
  rhythm_mastery: boolean;
  group_bonus_double: boolean;
}

export interface ChatUserState extends PassedTrialRewards {
  user_id: string;
  prestige_count: number;
  current_level: number;
  current_exp: number;
  /** A Date when just read from the database, its ISO text when it comes from the cache. */
  created_at: Date | string | null;
  blessings: number[];
  active_trial_id: number | null;
  active_trial_star: number | null;
  /** Date or ISO text, like created_at. */
  active_trial_started_at: Date | string | null;
  active_trial_exp_progress: number;
}

function parseRewardMeta(raw: unknown): unknown {
  if (typeof raw !== "string") return raw;
  try {
    const parsed: unknown = JSON.parse(raw);
    return parsed;
  } catch {
    return null;
  }
}

async function loadPassedTrialRewards(userId: string): Promise<PassedTrialRewards> {
  const rows = await UserPrestigeTrial.listPassedRewards(userId);

  const rewards: PassedTrialRewards = {
    permanent_xp_multiplier: 0,
    rhythm_mastery: false,
    group_bonus_double: false,
  };
  for (const row of rows) {
    const reward = readTrialReward(parseRewardMeta(row.reward_meta));
    if (!reward) continue;
    if (reward.type === "permanent_xp_multiplier") {
      rewards.permanent_xp_multiplier += reward.value;
    } else if (reward.type === "cooldown_tier_override") {
      rewards.rhythm_mastery = true;
    } else if (reward.type === "group_bonus_double") {
      rewards.group_bonus_double = true;
    }
  }
  return rewards;
}

async function resolveTrialStar(activeTrialId: number | null): Promise<number | null> {
  if (activeTrialId === null) return null;
  const row = await PrestigeTrial.findById(activeTrialId);
  return row ? row.star : null;
}

/** Reads the state from the database. A player with no chat row gets zeros. */
export async function hydrate(userId: string): Promise<ChatUserState> {
  const [base, blessings, rewards] = await Promise.all([
    ChatUserData.findByUserId(userId),
    UserBlessing.listBlessingIdsByUserId(userId),
    loadPassedTrialRewards(userId),
  ]);

  const activeTrialId = base?.active_trial_id ?? null;
  return {
    user_id: userId,
    prestige_count: base?.prestige_count ?? 0,
    current_level: base?.current_level ?? 0,
    current_exp: base?.current_exp ?? 0,
    created_at: base?.created_at ?? null,
    blessings,
    active_trial_id: activeTrialId,
    active_trial_star: await resolveTrialStar(activeTrialId),
    active_trial_started_at: base?.active_trial_started_at ?? null,
    active_trial_exp_progress: base?.active_trial_exp_progress ?? 0,
    ...rewards,
  };
}

/** Tells a state load() cached from anything else stored under the same key. */
function isCachedState(parsed: unknown): parsed is ChatUserState {
  return (
    typeof parsed === "object" &&
    parsed !== null &&
    "user_id" in parsed &&
    typeof parsed.user_id === "string" &&
    "blessings" in parsed &&
    Array.isArray(parsed.blessings)
  );
}

export async function load(userId: string): Promise<ChatUserState> {
  const cached = await redis.get(redisKeys.chatUserState(userId));
  if (cached !== null && cached !== "") {
    try {
      const parsed: unknown = JSON.parse(cached);
      if (isCachedState(parsed)) return parsed;
    } catch {
      // corrupted cache, fall through to hydrate
    }
  }
  const state = await chatUserState.hydrate(userId);
  await redis.set(redisKeys.chatUserState(userId), JSON.stringify(state), {
    expiration: { type: "EX", value: TTL_SECONDS },
  });
  return state;
}

/** Drops the cached state. Call it after every write to what hydrate() reads. */
export async function invalidate(userId: string): Promise<number> {
  return await redis.del(redisKeys.chatUserState(userId));
}
