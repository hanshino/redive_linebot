import * as ChatUserData from "../../model/chatlevel/ChatUserData";
import * as UserPrestigeTrial from "../../model/chatlevel/UserPrestigeTrial";
import * as chatUserState from "./chatUserState";

// 60-day hardcoded limit — matches prestige_trials.duration_days for all 5
// trials in v1. If a future trial introduces a different duration, move this
// to a per-row JOIN.
const EXPIRY_DAYS = 60;

/** Fails every trial that ran past its deadline and frees its player to start another. */
export async function expireActiveTrials(): Promise<void> {
  const matched = await UserPrestigeTrial.listOverdueCurrent(EXPIRY_DAYS);
  for (const row of matched) {
    await expireOne({
      id: row.id,
      userId: row.user_id,
      progress: row.progress,
      clearChatUserData: true,
    });
  }

  // Rows still active that are no longer their player's current trial.
  const orphans = await UserPrestigeTrial.listOverdue(EXPIRY_DAYS);
  const matchedIds = new Set(matched.map(row => row.id));
  for (const row of orphans) {
    if (matchedIds.has(row.id)) continue;
    await expireOne({ id: row.id, userId: row.user_id, progress: 0, clearChatUserData: false });
  }
}

async function expireOne({
  id,
  userId,
  progress,
  clearChatUserData,
}: {
  id: number;
  userId: string;
  progress: number;
  clearChatUserData: boolean;
}): Promise<void> {
  await UserPrestigeTrial.update(id, {
    status: "failed",
    ended_at: new Date(),
    final_exp_progress: progress,
  });

  if (clearChatUserData) {
    await ChatUserData.upsert(userId, {
      active_trial_id: null,
      active_trial_started_at: null,
      active_trial_exp_progress: 0,
    });
  }

  await chatUserState.invalidate(userId);
}
