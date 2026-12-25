// Clears out the key names from before the naming rule (docs/plans/redis-keys.md): caches are deleted
// and fill again under their new name, everything else is moved. The bot and the worker each run it
// before they start working: whichever of the two starts last does so after both old processes have
// stopped, so nothing written during a deploy is left behind. Remove this file once production holds
// no old name.
import { DefaultLogger } from "../util/Logger";
import { redis } from "../util/redis";

// Not moved: the old version may have dropped one of these after its data changed, and a move could
// bring the outdated copy back.
const CACHES: readonly RegExp[] = [
  /^adminList$/,
  /^CustomerOrder_([^_]+)_\d?$/,
  /^GlobalOrders$/,
  /^GuildConfig_(.+)$/,
  /^DiscordWebhook_(.+)$/,
  /^LINE_GROUP_MEMBER_COUNT_(.+)$/,
  /^Sender_(.+)$/,
  /^([CR][^_:]+)_count$/,
  /^([CR][^_:]+)_summary$/,
  /^GroupMemberProfile_([^_]+)_([^_]+)$/,
  /^JOB_USERDATA_(.+)$/,
  /^CHAT_USER_STATE_(.+)$/,
  /^AchievementRanking_v2$/,
  /^PrincessCharacterCount$/,
  /^daily_gacha_([^_]+)_(\d{4})$/,
  /^GachaRank_(\d+)_10_named$/,
  /^BattleConfig_(.+)$/,
  /^playerEquipment:(.+)$/,
];

const RENAMES: readonly (readonly [old: RegExp, name: string])[] = [
  [/^Postback_([^_]+)_(.+)$/, "postback:cooldown:$1:$2"],
  [/^latestGroupUser:(.+)$/, "group:speakers:$1"],
  [/^CleanUpMembers$/, "group:member-audit-queue"],
  [/^ChatBotEvent$/, "event:queue"],
  [/^REPLY_TOKEN_QUEUE_(.+)$/, "reply-token:queue:$1"],
  [/^BROADCAST_QUEUE_(.+)$/, "broadcast:queue:$1"],
  [/^BROADCAST_DRAIN_LOCK_(.+)$/, "broadcast:drain-lock:$1"],
  [/^CHAT_XP_PAUSED$/, "chat:exp-paused"],
  [/^CHAT_EXP_RECORD$/, "chat:exp-queue"],
  [/^CHAT_GLOBAL_RATE$/, "chat:exp-rate"],
  [/^CHAT_USER_LAST_GROUP_(.+)$/, "chat:last-group:$1"],
  [/^CHAT_TOUCH_TIMESTAMP_(.+)$/, "chat:last-message:$1"],
  [/^TOPIC_ANALYSIS_PAUSED$/, "topic:paused"],
  [/^TOPIC_ANALYSIS_RECORD$/, "topic:message-queue"],
  [/^GachaCoolDown_([^_]+)$/, "gacha:cooldown:$1"],
  [/^GachaCoolDown_([^_]+)_([^_]+)$/, "gacha:cooldown:$1:$2"],
  [/^FinishList_(.+)$/, "guild-battle:list-cooldown:$1"],
  [/^jankenDecide:escrow:pending$/, "janken:escrow-pending"],
  [/^jankenDecide:escrow:([^:]+):([^:]+)$/, "janken:escrow-lock:$1:$2"],
  [/^jankenDecide:resolve:([^:]+)$/, "janken:resolve-lock:$1"],
  [/^jankenDecide:([^:]+):([^:]+)$/, "janken:choice:$1:$2"],
  [/^jankenChallenge:([^:]+):([^:]+)$/, "janken:challenge:$1:$2"],
  [/^atm:(.+)$/, "stone:transfer:$1"],
  [/^worldboss-v2:(.+)$/, "world-boss:cooldown:$1"],
];

// A stake is guarded by the locks of both players together, and only the bot reads them. The worker
// leaves them alone: it can start while the old bot still serves players.
const JANKEN = "janken";

/** Whether the key is a cache under an old name. */
export function isOldCache(key: string): boolean {
  return CACHES.some(old => old.test(key));
}

/** The name to move a key to; null when there is nothing to move. */
export function currentName(key: string): string | null {
  const rename = RENAMES.find(([old]) => old.test(key));
  return rename ? key.replace(rename[0], rename[1]) : null;
}

// RENAME keeps the value and its lifetime. When the new name is already in use, its string is the
// newer one and wins, while a list or sorted set takes in the old entries. They go on the left of a
// list, the end it is filled from: a drain may be trimming the right.
const MOVE_LUA = `
if redis.call("EXISTS", KEYS[1]) == 0 then return 0 end
if redis.call("EXISTS", KEYS[2]) == 0 then
  redis.call("RENAME", KEYS[1], KEYS[2])
  return 1
end
local kind = redis.call("TYPE", KEYS[1]).ok
if kind == redis.call("TYPE", KEYS[2]).ok then
  if kind == "list" then
    local items = redis.call("LRANGE", KEYS[1], 0, -1)
    for i = #items, 1, -1 do redis.call("LPUSH", KEYS[2], items[i]) end
  elseif kind == "zset" then
    local items = redis.call("ZRANGE", KEYS[1], 0, -1, "WITHSCORES")
    for i = 1, #items, 2 do redis.call("ZADD", KEYS[2], "NX", items[i + 1], items[i]) end
  end
end
redis.call("DEL", KEYS[1])
return 1`;

/** Never throws: what could not be moved is tried again at the next start. */
export async function moveOldKeys(from: "bot" | "worker"): Promise<void> {
  let moved = 0;
  try {
    for await (const page of redis.scanIterator({ COUNT: 1000 })) {
      const moves = [page].flat().map(async key => {
        if (isOldCache(key)) {
          await redis.del(key);
          return;
        }
        const name = currentName(key);
        if (name === null || (from === "worker" && key.startsWith(JANKEN))) return;
        moved += Number(await redis.eval(MOVE_LUA, { keys: [key, name] }));
      });
      await Promise.all(moves);
    }
    DefaultLogger.info(`[RedisKeyMove] moved ${String(moved)} keys`);
  } catch (error) {
    DefaultLogger.error(`[RedisKeyMove] stopped after ${String(moved)} keys`, error);
  }
}
