// Group announcements for the level milestones a batch of chat XP crossed (Lv.50 and Lv.100).
// Reads only; the XP write itself is pipeline.ts.

import { getClient } from "../../../lib/bot";
import * as broadcastQueue from "../../../util/broadcastQueue";
import * as Lv100CTA from "../prestigeAnnouncement/Lv100CTA";
import * as Lv100NoTrialCTA from "../prestigeAnnouncement/Lv100NoTrialCTA";
import * as Lv50CTA from "../prestigeAnnouncement/Lv50CTA";
import * as PrestigeService from "../PrestigeService";

/** What a settled batch did to a player's level. */
export interface LevelChange {
  prevLevel: number;
  newLevel: number;
  prestigeCount: number;
  hadActiveTrial: boolean;
}

interface ProfileClient {
  getGroupMemberProfile: (groupId: string, userId: string) => Promise<unknown>;
  getUserProfile: (userId: string) => Promise<unknown>;
}

interface PlayerProfile {
  displayName: string;
  pictureUrl: string | undefined;
}

const lineClient: unknown = getClient("line");

const PRESTIGE_LIFF_PATH = "prestige";
const NO_PROFILE: PlayerProfile = { displayName: "玩家", pictureUrl: undefined };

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

function readProfile(profile: unknown): PlayerProfile {
  if (typeof profile !== "object" || profile === null) return NO_PROFILE;
  const name = "displayName" in profile ? profile.displayName : undefined;
  const picture = "pictureUrl" in profile ? profile.pictureUrl : undefined;
  return {
    displayName: typeof name === "string" && name !== "" ? name : NO_PROFILE.displayName,
    pictureUrl: typeof picture === "string" ? picture : undefined,
  };
}

function hasName(profile: unknown): boolean {
  return (
    typeof profile === "object" &&
    profile !== null &&
    "displayName" in profile &&
    Boolean(profile.displayName)
  );
}

async function resolveProfile(groupId: string, userId: string): Promise<PlayerProfile> {
  try {
    if (!canLookUpProfiles(lineClient)) return NO_PROFILE;
    if (groupId !== "") {
      const member = await lineClient.getGroupMemberProfile(groupId, userId);
      if (hasName(member)) return readProfile(member);
    }
    return readProfile(await lineClient.getUserProfile(userId));
  } catch {
    return NO_PROFILE;
  }
}

/** The name of the passed trial waiting to be consumed, or null (also when it cannot be read). */
async function readyTrialName(userId: string): Promise<string | null> {
  try {
    const status = await PrestigeService.getPrestigeStatus(userId);
    const name = status.readyTrial?.displayName ?? "";
    return name === "" ? null : name;
  } catch {
    return null;
  }
}

/**
 * Queue the announcement for each milestone the batch crossed.
 * @param groupId where the player last spoke
 */
export async function announce(
  userId: string,
  batchResult: LevelChange,
  groupId: string
): Promise<void> {
  const fireLv50 =
    batchResult.prevLevel < 50 &&
    batchResult.newLevel >= 50 &&
    batchResult.prestigeCount === 0 &&
    !batchResult.hadActiveTrial;
  const fireLv100 = batchResult.prevLevel < 100 && batchResult.newLevel >= 100;

  if (!fireLv50 && !fireLv100) return;

  const { displayName, pictureUrl } = await resolveProfile(groupId, userId);
  const liffUri = `https://liff.line.me/${String(process.env["LINE_LIFF_ID"])}/${PRESTIGE_LIFF_PATH}`;
  const { prestigeCount } = batchResult;

  if (fireLv50) {
    const flex = Lv50CTA.build({
      displayName,
      pictureUrl,
      level: batchResult.newLevel,
      prestigeCount,
      liffUri,
    });
    await broadcastQueue.pushEvent(groupId, {
      type: "lv_50_cta",
      userId,
      flex,
      payload: { level: 50 },
    });
  }
  if (fireLv100) {
    const passedTrialName = await readyTrialName(userId);
    if (passedTrialName !== null) {
      const flex = Lv100CTA.build({
        displayName,
        pictureUrl,
        prestigeCount,
        passedTrialName,
        liffUri,
      });
      await broadcastQueue.pushEvent(groupId, {
        type: "lv_100_cta",
        userId,
        flex,
        payload: { level: 100, prestigeCount, passedTrialName },
      });
    } else {
      const flex = Lv100NoTrialCTA.build({ displayName, pictureUrl, prestigeCount, liffUri });
      await broadcastQueue.pushEvent(groupId, {
        type: "lv_100_no_trial_cta",
        userId,
        flex,
        payload: { level: 100, prestigeCount },
      });
    }
  }
}
