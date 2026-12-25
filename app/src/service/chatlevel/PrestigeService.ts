import { MAX_LEVEL } from "../../../seeds/ChatExpUnitSeeder";
import { getClient } from "../../lib/bot";
import * as ChatExpUnit from "../../model/chatlevel/ChatExpUnit";
import * as ChatUserData from "../../model/chatlevel/ChatUserData";
import * as PrestigeBlessing from "../../model/chatlevel/PrestigeBlessing";
import type { PrestigeBlessingRow } from "../../model/chatlevel/PrestigeBlessing";
import * as PrestigeTrial from "../../model/chatlevel/PrestigeTrial";
import type { PrestigeTrialRow } from "../../model/chatlevel/PrestigeTrial";
import * as UserBlessing from "../../model/chatlevel/UserBlessing";
import * as UserPrestigeHistory from "../../model/chatlevel/UserPrestigeHistory";
import * as UserPrestigeTrial from "../../model/chatlevel/UserPrestigeTrial";
import { transaction, type Transaction } from "../../model/queryBuilder";
import * as broadcastQueue from "../../util/broadcastQueue";
import { redis } from "../../util/redis";
import { redisKeys } from "../../util/redisKeys";
import * as AchievementEngine from "../achievement/AchievementEngine";
import * as chatUserState from "./chatUserState";
import * as TrialEnter from "./prestigeAnnouncement/TrialEnter";
import { readTrialReward, type TrialReward } from "./trialReward";

export type PrestigeErrorCode =
  | "AWAKENED"
  | "NOT_LEVEL_100"
  | "ALREADY_ACTIVE"
  | "ALREADY_PASSED"
  | "PENDING_PRESTIGE"
  | "LEVEL_GATE"
  | "INVALID_TRIAL"
  | "NO_ACTIVE_TRIAL"
  | "NO_PASSED_TRIAL"
  | "INVALID_BLESSING"
  | "BLESSING_ALREADY_OWNED";

/** The player asked for something the prestige rules do not allow. */
export class PrestigeError extends Error {
  public constructor(
    public readonly code: PrestigeErrorCode,
    message: string
  ) {
    super(message);
  }
}

export interface StartTrialResult {
  ok: true;
  trial: PrestigeTrialRow;
  groupId: string | null;
}

export interface ForfeitTrialResult {
  ok: true;
  trialId: number;
}

export type TrialCompletion =
  { completed: false } | { completed: true; trialId: number; trialStar: number };

export interface PrestigeResult {
  ok: true;
  newPrestigeCount: number;
  trialId: number;
  blessingId: number;
  awakened: boolean;
  groupId: string | null;
}

interface TrialName {
  id: number;
  star: number;
  displayName: string;
}

interface TrialDetail extends TrialName {
  slug: string;
  description: string | null;
  requiredExp: number;
  restrictionMeta: PrestigeTrialRow["restriction_meta"];
  rewardMeta: PrestigeTrialRow["reward_meta"];
}

interface BlessingDetail {
  id: number;
  slug: string;
  displayName: string;
  description: string | null;
  effectMeta: PrestigeBlessingRow["effect_meta"];
}

export interface PrestigeStatus {
  userId: string;
  prestigeCount: number;
  awakened: boolean;
  currentLevel: number;
  currentExp: number;
  levelExpStart: number;
  /** null at the level cap. */
  levelExpEnd: number | null;
  levelProgress: { current: number; needed: number; percent: number };
  maxLevel: number;
  levelCapExp: number | null;
  history: {
    prestigeCount: number;
    trialStar: number | null;
    trialName: string | null;
    blessingId: number;
    blessingName: string | null;
    prestigedAt: Date;
  }[];
  builds: string[];
  canPrestige: boolean;
  activeTrial: (TrialDetail & { progress: number; startedAt: Date; expiresAt: Date }) | null;
  availableTrials: TrialDetail[];
  availableBlessings: BlessingDetail[];
  ownedBlessings: number[];
  ownedBlessingDetails: BlessingDetail[];
  passedTrialIds: number[];
  passedTrials: (TrialName & { passedAt: Date | null })[];
  unconsumedTrialIds: number[];
  hasUnconsumedPassedTrial: boolean;
  readyTrial: TrialName | null;
}

interface ProfileClient {
  getGroupMemberProfile: (groupId: string, userId: string) => Promise<unknown>;
  getUserProfile: (userId: string) => Promise<unknown>;
}

const lineClient: unknown = getClient("line");

export const PRESTIGE_CAP = 5;

const FALLBACK_NAME = "玩家";
const DAY_MS = 86_400_000;

// Blessing id → effect category mapping for awakening build combo detection.
// Ids are fixed by seeds/PrestigeBlessingsSeeder.js:
//   1 language_gift, 2 swift_tongue, 3 ember_afterglow,
//   4 whispering,    5 rhythm_spring, 6 star_guard, 7 greenhouse
export function evaluateBuildAchievementKeys(blessingIds: readonly number[]): string[] {
  const set = new Set(blessingIds);
  const keys: string[] = [];
  if (set.has(2) && set.has(3)) keys.push("blessing_breeze");
  if (set.has(4) && set.has(5)) keys.push("blessing_torrent");
  if (set.has(6) && set.has(7)) keys.push("blessing_temperature");
  if (!set.has(6)) keys.push("blessing_solitude");
  return keys;
}

async function resolveLastGroup(userId: string): Promise<string | null> {
  const groupId = await redis.get(redisKeys.chatLastGroup(userId));
  return groupId === "" ? null : groupId;
}

function canLookUpProfiles(client: unknown): client is ProfileClient {
  return (
    typeof client === "object" &&
    client !== null &&
    "getGroupMemberProfile" in client &&
    typeof client.getGroupMemberProfile === "function" &&
    "getUserProfile" in client &&
    typeof client.getUserProfile === "function"
  );
}

function displayNameOf(profile: unknown): string | null {
  if (typeof profile !== "object" || profile === null || !("displayName" in profile)) return null;
  const { displayName } = profile;
  return typeof displayName === "string" && displayName !== "" ? displayName : null;
}

async function resolveDisplayName(groupId: string | null, userId: string): Promise<string> {
  try {
    if (!canLookUpProfiles(lineClient)) return FALLBACK_NAME;
    if (groupId !== null) {
      const name = displayNameOf(await lineClient.getGroupMemberProfile(groupId, userId));
      if (name !== null) return name;
    }
    return displayNameOf(await lineClient.getUserProfile(userId)) ?? FALLBACK_NAME;
  } catch {
    return FALLBACK_NAME;
  }
}

function deadlineOf(startedAt: Date, trial: PrestigeTrialRow): Date {
  return new Date(startedAt.getTime() + (trial.duration_days || 60) * DAY_MS);
}

/**
 * Start a trial for the user. The checks and both writes share one transaction that holds the
 * player's row, so two requests cannot both start a trial.
 */
export async function startTrial(userId: string, trialId: number): Promise<StartTrialResult> {
  const { trial, now } = await transaction(trx => startTrialIn(trx, userId, trialId));

  await chatUserState.invalidate(userId);

  const groupId = await resolveLastGroup(userId);
  const displayName = await resolveDisplayName(groupId, userId);
  const deadline = deadlineOf(now, trial).toISOString().slice(0, 10);
  const flex = TrialEnter.build({
    displayName,
    slug: trial.slug,
    star: trial.star,
    trialName: trial.display_name,
    deadline,
  });
  await broadcastQueue.pushEvent(groupId, {
    type: "trial_enter",
    userId,
    flex,
    payload: { trialId: trial.id, trialStar: trial.star, trialSlug: trial.slug },
  });

  return { ok: true, trial, groupId };
}

async function startTrialIn(
  trx: Transaction,
  userId: string,
  trialId: number
): Promise<{ trial: PrestigeTrialRow; now: Date }> {
  const row = await ChatUserData.findByUserId(userId, trx);
  if (!row || row.prestige_count >= PRESTIGE_CAP) {
    throw new PrestigeError("AWAKENED", "User is awakened or not initialized");
  }

  const trial = await PrestigeTrial.findById(trialId, trx);
  if (!trial) {
    throw new PrestigeError("INVALID_TRIAL", `Trial ${String(trialId)} does not exist`);
  }

  if (row.active_trial_id !== null) {
    throw new PrestigeError("ALREADY_ACTIVE", "An active trial already exists");
  }

  const passed = await UserPrestigeTrial.listPassedByUserId(userId, trx);
  if (passed.some(p => p.trial_id === trialId)) {
    throw new PrestigeError("ALREADY_PASSED", `Trial ${String(trialId)} already passed`);
  }

  // One-trial-per-prestige-cycle: any passed trial that hasn't been consumed
  // by a prestige() call locks out new starts until the player prestiges.
  if (passed.length > 0) {
    const consumedRows = await UserPrestigeHistory.listByUserId(userId, trx);
    const consumedSet = new Set(consumedRows.map(h => h.trial_id));
    if (passed.some(p => !consumedSet.has(p.trial_id))) {
      throw new PrestigeError("PENDING_PRESTIGE", "Must prestige before starting another trial");
    }
  }

  // Level gate: trial selection is locked until Lv.50 every cycle, including
  // the first one — keeps the milestone aligned with the Lv.50 CTA broadcast.
  if (row.current_level < 50) {
    throw new PrestigeError("LEVEL_GATE", "Must reach Lv.50 to unlock trial selection");
  }

  const now = new Date();
  await UserPrestigeTrial.create(
    {
      user_id: userId,
      trial_id: trialId,
      started_at: now,
      status: "active",
      final_exp_progress: 0,
    },
    trx
  );

  await ChatUserData.upsert(
    userId,
    { active_trial_id: trialId, active_trial_started_at: now, active_trial_exp_progress: 0 },
    trx
  );
  return { trial, now };
}

export async function forfeitTrial(userId: string): Promise<ForfeitTrialResult> {
  const trialId = await transaction(async trx => {
    const row = await ChatUserData.findByUserId(userId, trx);
    if (!row || row.active_trial_id === null) {
      throw new PrestigeError("NO_ACTIVE_TRIAL", "User has no active trial");
    }

    const active = await UserPrestigeTrial.findActiveByUserId(userId, trx);
    if (!active) {
      throw new PrestigeError("NO_ACTIVE_TRIAL", "Active trial row missing");
    }

    const progress = row.active_trial_exp_progress;
    const now = new Date();

    await UserPrestigeTrial.update(
      active.id,
      { status: "forfeited", ended_at: now, final_exp_progress: progress },
      trx
    );

    await ChatUserData.upsert(
      userId,
      { active_trial_id: null, active_trial_started_at: null, active_trial_exp_progress: 0 },
      trx
    );
    return row.active_trial_id;
  });

  await chatUserState.invalidate(userId);

  return { ok: true, trialId };
}

function formatTrialReward(reward: TrialReward | null, displayName: string): string {
  switch (reward?.type) {
    case "permanent_xp_multiplier":
      return `永久 XP +${String(Math.round(reward.value * 100))}%`;
    case "cooldown_tier_override":
      return "律動精通";
    case "group_bonus_double":
      return "群組加成翻倍";
    case "trigger_achievement":
      return reward.achievementSlug === "prestige_awakening" ? "覺醒之證" : "啟程之證";
    default:
      return displayName || "獎勵";
  }
}

export async function checkTrialCompletion(
  userId: string,
  groupIdHint?: string | null
): Promise<TrialCompletion> {
  // Decided and written under the player's row lock: a trial is passed once, and a pass is never
  // left without the row that clears the active trial.
  const trial = await transaction(async trx => {
    const row = await ChatUserData.findByUserId(userId, trx);
    if (!row || row.active_trial_id === null) return null;

    const found = await PrestigeTrial.findById(row.active_trial_id, trx);
    if (!found) return null;

    const progress = row.active_trial_exp_progress;
    if (progress < found.required_exp) return null;

    const active = await UserPrestigeTrial.findActiveByUserId(userId, trx);
    if (!active) return null;

    await UserPrestigeTrial.update(
      active.id,
      { status: "passed", ended_at: new Date(), final_exp_progress: progress },
      trx
    );

    await ChatUserData.upsert(
      userId,
      { active_trial_id: null, active_trial_started_at: null, active_trial_exp_progress: 0 },
      trx
    );
    return found;
  });
  if (!trial) return { completed: false };

  await chatUserState.invalidate(userId);

  const groupId =
    typeof groupIdHint === "string" && groupIdHint !== ""
      ? groupIdHint
      : await resolveLastGroup(userId);
  const reward = readTrialReward(trial.reward_meta);
  const rewardText = formatTrialReward(reward, trial.display_name);
  const displayName = await resolveDisplayName(groupId, userId);
  await broadcastQueue.pushEvent(groupId, {
    type: "trial_pass",
    userId,
    text: `恭喜 ${displayName} 通過了 ★${String(trial.star)} 的試煉，永久解放 ${rewardText}`,
    payload: { trialId: trial.id, trialStar: trial.star, trialSlug: trial.slug },
  });

  const achievementSlug = reward?.achievementSlug ?? null;
  if (achievementSlug !== null) {
    await AchievementEngine.unlockByKey(userId, achievementSlug);
  }

  return { completed: true, trialId: trial.id, trialStar: trial.star };
}

/**
 * Prestige: one blessing, one history row and the level reset, or none of them. The player's row
 * is held from the first check to the last write, so a repeated request finds the trial consumed.
 */
export async function prestige(userId: string, blessingId: number): Promise<PrestigeResult> {
  const { blessing, ownedBlessingIds, claimed, newPrestigeCount, awakened } = await transaction(
    trx => prestigeIn(trx, userId, blessingId)
  );

  await chatUserState.invalidate(userId);

  await AchievementEngine.evaluate(userId, "prestige_complete", {
    prestigeCount: newPrestigeCount,
  }).catch(() => undefined);

  const groupId = await resolveLastGroup(userId);
  const displayName = await resolveDisplayName(groupId, userId);
  await broadcastQueue.pushEvent(groupId, {
    type: "prestige",
    userId,
    text: `恭喜 ${displayName} 完成第 ${String(newPrestigeCount)} 次轉生，選擇了祝福『${blessing.display_name}』`,
    payload: {
      prestigeCount: newPrestigeCount,
      trialId: claimed.trial_id,
      blessingId,
      blessingSlug: blessing.slug,
    },
  });

  if (awakened) {
    await broadcastQueue.pushEvent(groupId, {
      type: "awakening",
      userId,
      text: `🎊 ${displayName} 達成覺醒！`,
      payload: { prestigeCount: PRESTIGE_CAP },
    });

    // Build combo achievements: reuse the owned-blessings list we fetched
    // above and splice the freshly-chosen one in. Avoids a second
    // DB round-trip and dodges any trx-visibility ambiguity around the just-
    // inserted user_blessings row.
    const finalBlessingIds = [...ownedBlessingIds, blessingId];
    const buildKeys = evaluateBuildAchievementKeys(finalBlessingIds);
    await Promise.all(buildKeys.map(key => AchievementEngine.unlockByKey(userId, key)));
  }

  return {
    ok: true,
    newPrestigeCount,
    trialId: claimed.trial_id,
    blessingId,
    awakened,
    groupId,
  };
}

interface PrestigeWrites {
  blessing: PrestigeBlessingRow;
  ownedBlessingIds: number[];
  claimed: UserPrestigeTrial.UserPrestigeTrialRow;
  newPrestigeCount: number;
  awakened: boolean;
}

async function prestigeIn(
  trx: Transaction,
  userId: string,
  blessingId: number
): Promise<PrestigeWrites> {
  const row = await ChatUserData.findByUserId(userId, trx);
  if (!row || row.prestige_count >= PRESTIGE_CAP) {
    throw new PrestigeError("AWAKENED", "User is awakened or not initialized");
  }
  if (row.current_level < 100) {
    throw new PrestigeError("NOT_LEVEL_100", "User must be Lv.100 to prestige");
  }

  const blessing = await PrestigeBlessing.findById(blessingId, trx);
  if (!blessing) {
    throw new PrestigeError("INVALID_BLESSING", `Blessing ${String(blessingId)} does not exist`);
  }

  const ownedBlessingIds = await UserBlessing.listBlessingIdsByUserId(userId, trx);
  if (ownedBlessingIds.includes(blessingId)) {
    throw new PrestigeError(
      "BLESSING_ALREADY_OWNED",
      `Blessing ${String(blessingId)} already owned`
    );
  }

  const passedRows = await UserPrestigeTrial.listPassedByUserId(userId, trx);
  const historyRows = await UserPrestigeHistory.listByUserId(userId, trx);
  const consumedTrialIds = new Set(historyRows.map(h => h.trial_id));
  // FIFO — earliest-passed first
  const claimed = passedRows.find(p => !consumedTrialIds.has(p.trial_id));
  if (!claimed) {
    throw new PrestigeError("NO_PASSED_TRIAL", "No passed trial available to consume");
  }

  const newPrestigeCount = row.prestige_count + 1;
  const awakened = newPrestigeCount === PRESTIGE_CAP;

  // A cycle starts where the previous prestige ended; the first one, when the player's row was made.
  const latest =
    row.prestige_count === 0 ? undefined : await UserPrestigeHistory.latestByUserId(userId, trx);
  const cycleStartedAt = latest?.prestiged_at ?? row.created_at;

  const now = new Date();

  await UserBlessing.create(
    {
      user_id: userId,
      blessing_id: blessingId,
      acquired_at_prestige: newPrestigeCount,
      acquired_at: now,
    },
    trx
  );

  await UserPrestigeHistory.create(
    {
      user_id: userId,
      prestige_count_after: newPrestigeCount,
      trial_id: claimed.trial_id,
      blessing_id: blessingId,
      cycle_started_at: cycleStartedAt,
      prestiged_at: now,
    },
    trx
  );

  await ChatUserData.upsert(
    userId,
    {
      prestige_count: newPrestigeCount,
      current_level: 0,
      current_exp: 0,
      awakened_at: awakened ? now : null,
    },
    trx
  );
  return { blessing, ownedBlessingIds, claimed, newPrestigeCount, awakened };
}

function trialDetail(trial: PrestigeTrialRow): TrialDetail {
  return {
    id: trial.id,
    slug: trial.slug,
    star: trial.star,
    displayName: trial.display_name,
    description: trial.description ?? null,
    requiredExp: trial.required_exp,
    restrictionMeta: trial.restriction_meta ?? null,
    rewardMeta: trial.reward_meta ?? null,
  };
}

function blessingDetail(blessing: PrestigeBlessingRow): BlessingDetail {
  return {
    id: blessing.id,
    slug: blessing.slug,
    displayName: blessing.display_name,
    description: blessing.description ?? null,
    effectMeta: blessing.effect_meta,
  };
}

/**
 * The one read of a player's chat level and prestige state: level and progress inside it,
 * prestige count, the active trial with its deadline, passed / ready trials, blessings and
 * history. The bot cards, the LIFF API, the home page and the level-up announcements all
 * render from this.
 */
export async function getPrestigeStatus(userId: string): Promise<PrestigeStatus> {
  const [row, allTrials, allBlessings, expRows] = await Promise.all([
    ChatUserData.findByUserId(userId),
    PrestigeTrial.all(),
    PrestigeBlessing.all(),
    ChatExpUnit.all(),
  ]);

  const prestigeCount = row?.prestige_count ?? 0;
  const currentLevel = row?.current_level ?? 0;
  const currentExp = row?.current_exp ?? 0;
  const awakened = prestigeCount >= PRESTIGE_CAP;
  const activeTrialId = row?.active_trial_id ?? null;

  const [passedRows, ownedBlessings, historyRows] = row
    ? await Promise.all([
        UserPrestigeTrial.listPassedByUserId(userId),
        UserBlessing.listBlessingIdsByUserId(userId),
        UserPrestigeHistory.listByUserId(userId),
      ])
    : [[], [], []];

  const passedTrialIds = passedRows.map(p => p.trial_id);
  const passedTrials = passedRows
    .map(p => {
      const cfg = allTrials.find(t => t.id === p.trial_id);
      if (!cfg) return null;
      return {
        id: cfg.id,
        star: cfg.star,
        displayName: cfg.display_name,
        passedAt: p.ended_at ?? null,
      };
    })
    .filter(entry => entry !== null);
  const passedSet = new Set(passedTrialIds);
  const consumedTrialIds = new Set(historyRows.map(h => h.trial_id));
  const unconsumedTrialIds = passedTrialIds.filter(id => !consumedTrialIds.has(id));

  const availableTrials = allTrials.filter(t => !passedSet.has(t.id)).map(trialDetail);

  const ownedSet = new Set(ownedBlessings);
  const availableBlessings = allBlessings.filter(b => !ownedSet.has(b.id)).map(blessingDetail);

  let activeTrial: PrestigeStatus["activeTrial"] = null;
  const activeTrialCfg = allTrials.find(t => t.id === activeTrialId);
  if (row && activeTrialCfg) {
    const startedAt = new Date(row.active_trial_started_at ?? 0);
    activeTrial = {
      ...trialDetail(activeTrialCfg),
      progress: row.active_trial_exp_progress,
      startedAt,
      expiresAt: deadlineOf(startedAt, activeTrialCfg),
    };
  }

  // The passed trial the next prestige will consume: the oldest one not consumed yet.
  const readyTrialCfg = allTrials.find(t => t.id === unconsumedTrialIds[0]);
  const readyTrial = readyTrialCfg
    ? { id: readyTrialCfg.id, star: readyTrialCfg.star, displayName: readyTrialCfg.display_name }
    : null;

  // Where current_exp sits inside the current level. There is no next level at the cap.
  const levelExpStart = ChatExpUnit.getTotalExpForLevel(currentLevel, expRows) ?? 0;
  const levelExpEnd =
    currentLevel >= MAX_LEVEL
      ? null
      : (ChatExpUnit.getTotalExpForLevel(currentLevel + 1, expRows) ?? null);
  const expIntoLevel = Math.max(0, currentExp - levelExpStart);
  const expForLevel = levelExpEnd === null ? 0 : Math.max(0, levelExpEnd - levelExpStart);

  const canPrestige =
    currentLevel >= 100 &&
    prestigeCount < PRESTIGE_CAP &&
    unconsumedTrialIds.length > 0 &&
    availableBlessings.length > 0;

  const ownedBlessingDetails = ownedBlessings
    .map(id => allBlessings.find(b => b.id === id))
    .filter(b => b !== undefined)
    .map(blessingDetail);

  // One entry per completed prestige, oldest first: which trial it consumed and which
  // blessing it took. Trials can be cleared in any star order, so floor N != star N.
  const history = historyRows.map(h => {
    const t = allTrials.find(x => x.id === h.trial_id);
    const b = allBlessings.find(x => x.id === h.blessing_id);
    return {
      prestigeCount: h.prestige_count_after,
      trialStar: t?.star ?? null,
      trialName: t?.display_name ?? null,
      blessingId: h.blessing_id,
      blessingName: b?.display_name ?? null,
      prestigedAt: h.prestiged_at,
    };
  });

  return {
    userId,
    prestigeCount,
    awakened,
    currentLevel,
    currentExp,
    levelExpStart,
    levelExpEnd,
    levelProgress: {
      current: expIntoLevel,
      needed: expForLevel,
      percent: expForLevel > 0 ? Math.round((expIntoLevel / expForLevel) * 100) : 0,
    },
    maxLevel: MAX_LEVEL,
    levelCapExp: ChatExpUnit.getTotalExpForLevel(MAX_LEVEL, expRows),
    history,
    builds: awakened ? evaluateBuildAchievementKeys(ownedBlessings) : [],
    canPrestige,
    activeTrial,
    availableTrials,
    availableBlessings,
    ownedBlessings,
    ownedBlessingDetails,
    passedTrialIds,
    passedTrials,
    unconsumedTrialIds,
    hasUnconsumedPassedTrial: unconsumedTrialIds.length > 0,
    readyTrial,
  };
}
