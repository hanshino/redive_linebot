import type { createClient } from "redis";
import { currentName, isOldCache, moveOldKeys } from "../../src/service/RedisKeyMove";
import { redis } from "../../src/util/redis";
import { redisKeys } from "../../src/util/redisKeys";

const MOVED = [
  ["BROADCAST_DRAIN_LOCK_C1", "broadcast:drain-lock:C1"],
  ["BROADCAST_QUEUE_C1", "broadcast:queue:C1"],
  ["CHAT_XP_PAUSED", "chat:exp-paused"],
  ["CHAT_EXP_RECORD", "chat:exp-queue"],
  ["CHAT_GLOBAL_RATE", "chat:exp-rate"],
  ["CHAT_USER_LAST_GROUP_U1", "chat:last-group:U1"],
  ["CHAT_TOUCH_TIMESTAMP_U1", "chat:last-message:U1"],
  ["ChatBotEvent", "event:queue"],
  ["GachaCoolDown_U1_C1", "gacha:cooldown:U1:C1"],
  ["latestGroupUser:C1", "group:speakers:C1"],
  ["FinishList_C1", "guild-battle:list-cooldown:C1"],
  ["jankenChallenge:C1:U1", "janken:challenge:C1:U1"],
  ["jankenDecide:m1:U1", "janken:choice:m1:U1"],
  ["jankenDecide:escrow:m1:U1", "janken:escrow-lock:m1:U1"],
  ["jankenDecide:escrow:pending", "janken:escrow-pending"],
  ["jankenDecide:resolve:m1", "janken:resolve-lock:m1"],
  ["CleanUpMembers", "group:member-audit-queue"],
  ["Postback_U1_a", "postback:cooldown:U1:a"],
  ["REPLY_TOKEN_QUEUE_C1", "reply-token:queue:C1"],
  ["atm:t1", "stone:transfer:t1"],
  ["TOPIC_ANALYSIS_PAUSED", "topic:paused"],
  ["TOPIC_ANALYSIS_RECORD", "topic:message-queue"],
  ["worldboss-v2:U1", "world-boss:cooldown:U1"],
  ["GachaCoolDown_U1", "gacha:cooldown:U1"],
] as const;

const CACHES = [
  ["AchievementRanking_v2", "achievement:ranking:v2"],
  ["adminList", "admin:list"],
  ["CHAT_USER_STATE_U1", "chat:user-state:U1"],
  ["CustomerOrder_C1_1", "custom-command:list:C1:1"],
  ["JOB_USERDATA_U1", "event:user:U1"],
  ["PrincessCharacterCount", "gacha:princess-count"],
  ["daily_gacha_U1_1226", "gacha:quota-used:U1:1226"],
  ["GachaRank_0_10_named", "gacha:rank:0"],
  ["GlobalOrders", "global-command:list"],
  ["GuildConfig_C1", "group:config:C1"],
  ["DiscordWebhook_C1", "group:discord-webhook:C1"],
  ["LINE_GROUP_MEMBER_COUNT_C1", "group:member-count:C1"],
  ["Sender_C1", "group:sender:C1"],
  ["BattleConfig_C1", "guild-battle:config:C1"],
  ["C1_count", "line:group-count:C1"],
  ["C1_summary", "line:group-summary:C1"],
  ["GroupMemberProfile_C1_U1", "line:member-profile:C1:U1"],
  ["playerEquipment:U1", "equipment:player:U1"],
  ["CustomerOrder_C1_", "custom-command:list:C1:all"],
] as const;

describe("currentName", () => {
  it.each(MOVED)("%s is now %s", (old, name) => {
    expect(currentName(old)).toBe(name);
    expect(currentName(name)).toBeNull();
    expect(isOldCache(old)).toBe(false);
    expect(isOldCache(name)).toBe(false);
  });

  it.each(CACHES)("%s is a cache, now %s", (old, name) => {
    expect(isOldCache(old)).toBe(true);
    expect(isOldCache(name)).toBe(false);
    expect(currentName(old)).toBeNull();
  });

  it.each([
    redisKeys.alias("GuildConfig_x"),
    redisKeys.authSession("0f"),
    redisKeys.botState("group", "C1"),
    redisKeys.conversation("C1"),
    redisKeys.lineProfile("U1"),
    redisKeys.userRowId("U1"),
    redisKeys.achievementTracked("U1", 7),
    "someone-elses_summary",
  ])("leaves %s alone", key => {
    expect(currentName(key)).toBeNull();
    expect(isOldCache(key)).toBe(false);
  });
});

// Needs a Redis of its own: it moves every key it finds.
//   docker run --rm -p 6399:6379 redis:7-alpine
//   REDIS_MOVE_TEST_PORT=6399 yarn test RedisKeyMove
const port = Number(process.env["REDIS_MOVE_TEST_PORT"] ?? "0");

(port === 0 ? describe.skip : describe)("moveOldKeys with a real Redis", () => {
  const { createClient: connect } = jest.requireActual<{ createClient: typeof createClient }>(
    "redis"
  );
  const client = connect({ socket: { host: "localhost", port } });

  beforeAll(async () => {
    await client.connect();
    Object.assign(redis, {
      del: client.del.bind(client),
      eval: client.eval.bind(client),
      scanIterator: client.scanIterator.bind(client),
    });
  });

  beforeEach(() => client.flushDb());
  afterAll(() => client.close());

  it("moves a value with its lifetime", async () => {
    await client.set("CHAT_TOUCH_TIMESTAMP_U1", "5", { expiration: { type: "EX", value: 100 } });

    await moveOldKeys("bot");

    expect(await client.keys("*")).toEqual(["chat:last-message:U1"]);
    expect(await client.get("chat:last-message:U1")).toBe("5");
    expect(await client.ttl("chat:last-message:U1")).toBeGreaterThan(90);
  });

  it("keeps the newer string", async () => {
    await client.set("CHAT_USER_LAST_GROUP_U1", "old");
    await client.set("chat:last-group:U1", "new");

    await moveOldKeys("bot");

    expect(await client.keys("*")).toEqual(["chat:last-group:U1"]);
    expect(await client.get("chat:last-group:U1")).toBe("new");
  });

  it("adds the old entries of a queue where it is filled, in their order", async () => {
    await client.lPush("ChatBotEvent", ["old1", "old2", "old3"]);
    await client.lPush("event:queue", ["new1", "new2"]);

    await moveOldKeys("bot");

    expect(await client.keys("*")).toEqual(["event:queue"]);
    const taken = [];
    for (let i = 0; i < 5; i++) taken.push(await client.rPop("event:queue"));
    expect(taken).toEqual(["new1", "new2", "old1", "old2", "old3"]);
  });

  it("joins the outstanding stakes, whichever name they are under", async () => {
    await client.zAdd("jankenDecide:escrow:pending", [
      { score: 1, value: "m1|U1|10" },
      { score: 2, value: "m2|U2|20" },
    ]);
    await client.zAdd("janken:escrow-pending", [{ score: 3, value: "m2|U2|20" }]);

    await moveOldKeys("bot");

    expect(await client.keys("*")).toEqual(["janken:escrow-pending"]);
    expect(await client.zRangeWithScores("janken:escrow-pending", 0, -1)).toEqual([
      { score: 1, value: "m1|U1|10" },
      { score: 3, value: "m2|U2|20" },
    ]);
  });

  it("deletes a cache instead of moving it", async () => {
    await client.set("playerEquipment:U1", "outdated");

    await moveOldKeys("bot");

    expect(await client.keys("*")).toEqual([]);
  });

  it("leaves the matches to the bot", async () => {
    await client.set("jankenDecide:escrow:m1:U1", "1");
    await client.set("jankenDecide:escrow:m1:U2", "1");

    await moveOldKeys("worker");
    expect(await client.keys("jankenDecide:escrow:*")).toHaveLength(2);

    await moveOldKeys("bot");
    expect(await client.keys("janken:escrow-lock:*")).toHaveLength(2);
  });

  it("moves every page, and nothing the second time", async () => {
    await Promise.all(
      Array.from({ length: 3000 }, (_, i) => client.set(`CHAT_USER_LAST_GROUP_U${String(i)}`, "C1"))
    );

    await Promise.all([moveOldKeys("bot"), moveOldKeys("worker")]);

    expect(await client.keys("CHAT_USER_LAST_GROUP_*")).toEqual([]);
    expect(await client.keys("chat:last-group:*")).toHaveLength(3000);
  });
});
