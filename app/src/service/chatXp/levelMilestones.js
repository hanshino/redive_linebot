"use strict";

// Group announcements for the level milestones a batch of chat XP crossed (Lv.50 and Lv.100).
// Reads only; the XP write itself is pipeline.js.

const PrestigeService = require("../PrestigeService");
const broadcastQueue = require("../../util/broadcastQueue");
const { getClient } = require("../../lib/bot");
const Lv50CTA = require("../../templates/application/Prestige/Lv50CTA");
const Lv100CTA = require("../../templates/application/Prestige/Lv100CTA");
const Lv100NoTrialCTA = require("../../templates/application/Prestige/Lv100NoTrialCTA");
const LineClient = getClient("line");

const PRESTIGE_LIFF_PATH = "prestige";

async function resolveProfile(groupId, userId) {
  try {
    if (groupId) {
      const member = await LineClient.getGroupMemberProfile(groupId, userId);
      if (member?.displayName) {
        return { displayName: member.displayName, pictureUrl: member.pictureUrl };
      }
    }
    const user = await LineClient.getUserProfile(userId);
    return { displayName: user?.displayName || "玩家", pictureUrl: user?.pictureUrl };
  } catch {
    return { displayName: "玩家", pictureUrl: undefined };
  }
}

/** The name of the passed trial waiting to be consumed, or null (also when it cannot be read). */
async function readyTrialName(userId) {
  try {
    const status = await PrestigeService.getPrestigeStatus(userId);
    return status.readyTrial?.displayName || null;
  } catch {
    return null;
  }
}

/**
 * Queue the announcement for each milestone the batch crossed.
 * @param {String} userId
 * @param {{prevLevel: Number, newLevel: Number, prestigeCount: Number, hadActiveTrial: Boolean}} batchResult
 * @param {String} groupId where the player last spoke
 */
async function announce(userId, batchResult, groupId) {
  const fireLv50 =
    batchResult.prevLevel < 50 &&
    batchResult.newLevel >= 50 &&
    batchResult.prestigeCount === 0 &&
    !batchResult.hadActiveTrial;
  const fireLv100 = batchResult.prevLevel < 100 && batchResult.newLevel >= 100;

  if (!fireLv50 && !fireLv100) return;

  const { displayName, pictureUrl } = await resolveProfile(groupId, userId);
  const liffUri = `https://liff.line.me/${process.env.LINE_LIFF_ID}/${PRESTIGE_LIFF_PATH}`;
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
    if (passedTrialName) {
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

module.exports = { announce };
