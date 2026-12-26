// Group announcements for the level milestones a batch of chat XP crossed (Lv.50 and Lv.100).
// Reads only; the XP write itself is pipeline.ts.

import * as broadcastQueue from "../../../util/broadcastQueue";
import { lookUpPlayer } from "../../user/ProfileService";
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

const PRESTIGE_LIFF_PATH = "prestige";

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

  const { displayName, pictureUrl } = await lookUpPlayer(userId, groupId);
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
