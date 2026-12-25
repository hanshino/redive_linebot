// Producer side of the XP queue; queue.ts takes the events off it. Kept apart from the pipeline so
// that recording an event does not load it.
import * as Guild from "../../../model/group/Guild";
import { redis } from "../../../util/redis";
import { redisKeys } from "../../../util/redisKeys";
import { hasId, type BotEvent } from "../../system/botEvents/event";

const MEMBER_COUNT_SECONDS = 600;
// The TTL is determined by silence_burst's maximum threshold (24h), with 48h of headroom so long
// silences remain distinguishable from expired markers.
const TOUCH_SECONDS = 172800;
const LAST_GROUP_SECONDS = 86400;

/**
 * Emits a fat payload onto chat:exp-queue with everything the pipeline (see pipeline.ts) needs to
 * compute XP in the 5-min batch. XP, cooldown, and group bonus are NOT computed here — the pipeline
 * owns all of that. This function only captures raw inputs and updates the chat:last-message so
 * the next event can see the delta.
 */
export async function handleChatExp(event: BotEvent): Promise<void> {
  if (event.source?.type !== "group") return;
  if (event.type !== "message" || event.message?.type !== "text") return;

  // M8 kill-switch (spec / impl plan M8). Set during the T-0 migration window
  // so we keep accepting webhooks and updating GuildMembers / reply tokens
  // while XP recording is frozen — the pipeline drains whatever was already
  // queued and then idles until the flag is unset.
  const paused = await redis.get(redisKeys.chatExpPaused);
  if (paused === "1") return;

  const { userId, groupId } = event.source;
  if (!hasId(userId) || !hasId(groupId)) return;

  const ts = event.timestamp;
  const touchKey = redisKeys.chatLastMessage(userId);
  const lastTouch = Number((await redis.get(touchKey)) ?? 0);
  const timeSinceLastMsg =
    ts !== undefined && lastTouch !== 0 && Number.isFinite(lastTouch) ? ts - lastTouch : null;

  const groupCount = await getGroupMemberCount(groupId);

  await redis.set(touchKey, String(ts), { expiration: { type: "EX", value: TOUCH_SECONDS } });

  // Record the group this user was last active in. PrestigeService uses this
  // to route LIFF-originated broadcasts (trial_enter / prestige / awakening)
  // when the caller has no explicit group context.
  await redis.set(redisKeys.chatLastGroup(userId), groupId, {
    expiration: { type: "EX", value: LAST_GROUP_SECONDS },
  });

  await redis.lPush(
    redisKeys.chatExpQueue,
    JSON.stringify({ userId, groupId, ts, timeSinceLastMsg, groupCount })
  );
}

/** How many members a group has, counted at most every ten minutes; 0 when it cannot be read. */
async function getGroupMemberCount(groupId: string): Promise<number> {
  const key = redisKeys.groupMemberCount(groupId);
  const cached = await redis.get(key);
  if (cached !== null) return parseInt(cached, 10);

  try {
    const count = await Guild.countActiveMembers(groupId);
    await redis.set(key, String(count), {
      expiration: { type: "EX", value: MEMBER_COUNT_SECONDS },
    });
    return count;
  } catch {
    return 0;
  }
}
