import { redisKeys } from "../../src/util/redisKeys";

type KeyName = keyof typeof redisKeys;

// Every key as it is built (U1 is a player, C1 a group), next to the name production holds data
// under. The type asks for a new key here too.
const KEYS: Record<KeyName, readonly [built: string, name: string]> = {
  achievementRanking: [redisKeys.achievementRanking, "AchievementRanking_v2"],
  achievementTracked: [redisKeys.achievementTracked("U1", 7), "achievement:tracked:U1:7"],
  adminList: [redisKeys.adminList, "adminList"],
  alias: [redisKeys.alias("a"), "alias:a"],
  aliasPrefix: [redisKeys.aliasPrefix, "alias:"],
  authSession: [redisKeys.authSession("0f"), "auth:session:0f"],
  botState: [redisKeys.botState("user", "U1"), "bot:native:v1:line:user:U1"],
  broadcastDrainLock: [redisKeys.broadcastDrainLock("C1"), "BROADCAST_DRAIN_LOCK_C1"],
  broadcastQueue: [redisKeys.broadcastQueue("C1"), "BROADCAST_QUEUE_C1"],
  broadcastQueuePrefix: [redisKeys.broadcastQueuePrefix, "BROADCAST_QUEUE_"],
  chatExpPaused: [redisKeys.chatExpPaused, "CHAT_XP_PAUSED"],
  chatExpQueue: [redisKeys.chatExpQueue, "CHAT_EXP_RECORD"],
  chatExpRate: [redisKeys.chatExpRate, "CHAT_GLOBAL_RATE"],
  chatLastGroup: [redisKeys.chatLastGroup("U1"), "CHAT_USER_LAST_GROUP_U1"],
  chatLastMessage: [redisKeys.chatLastMessage("U1"), "CHAT_TOUCH_TIMESTAMP_U1"],
  chatUserState: [redisKeys.chatUserState("U1"), "CHAT_USER_STATE_U1"],
  conversation: [redisKeys.conversation("C1"), "group:session:C1"],
  customCommands: [redisKeys.customCommands("C1", 1), "CustomerOrder_C1_1"],
  eventQueue: [redisKeys.eventQueue, "ChatBotEvent"],
  eventUser: [redisKeys.eventUser("U1"), "JOB_USERDATA_U1"],
  gachaCooldown: [redisKeys.gachaCooldown("U1", "C1"), "GachaCoolDown_U1_C1"],
  gachaPrincessCount: [redisKeys.gachaPrincessCount, "PrincessCharacterCount"],
  gachaQuotaUsed: [redisKeys.gachaQuotaUsed("U1", "1226"), "daily_gacha_U1_1226"],
  gachaRank: [redisKeys.gachaRank(0, 10, "named"), "GachaRank_0_10_named"],
  globalCommands: [redisKeys.globalCommands, "GlobalOrders"],
  groupConfig: [redisKeys.groupConfig("C1"), "GuildConfig_C1"],
  groupDiscordWebhook: [redisKeys.groupDiscordWebhook("C1"), "DiscordWebhook_C1"],
  groupMemberCount: [redisKeys.groupMemberCount("C1"), "LINE_GROUP_MEMBER_COUNT_C1"],
  groupSender: [redisKeys.groupSender("C1"), "Sender_C1"],
  groupSpeakers: [redisKeys.groupSpeakers("C1"), "latestGroupUser:C1"],
  guildBattleConfig: [redisKeys.guildBattleConfig("C1"), "BattleConfig_C1"],
  guildBattleListCooldown: [redisKeys.guildBattleListCooldown("C1"), "FinishList_C1"],
  jankenChallenge: [redisKeys.jankenChallenge("C1", "U1"), "jankenChallenge:C1:U1"],
  jankenChoice: [redisKeys.jankenChoice("m1", "U1"), "jankenDecide:m1:U1"],
  jankenEscrowLock: [redisKeys.jankenEscrowLock("m1", "U1"), "jankenDecide:escrow:m1:U1"],
  jankenEscrowPending: [redisKeys.jankenEscrowPending, "jankenDecide:escrow:pending"],
  jankenResolveLock: [redisKeys.jankenResolveLock("m1"), "jankenDecide:resolve:m1"],
  lineGroupCount: [redisKeys.lineGroupCount("C1"), "C1_count"],
  lineGroupSummary: [redisKeys.lineGroupSummary("C1"), "C1_summary"],
  lineMemberProfile: [redisKeys.lineMemberProfile("C1", "U1"), "GroupMemberProfile_C1_U1"],
  lineProfile: [redisKeys.lineProfile("U1"), "profile:U1"],
  memberAuditQueue: [redisKeys.memberAuditQueue, "CleanUpMembers"],
  playerEquipment: [redisKeys.playerEquipment("U1"), "playerEquipment:U1"],
  postbackCooldown: [redisKeys.postbackCooldown("U1", "a"), "Postback_U1_a"],
  rateLimit: [redisKeys.rateLimit("U1"), "rate-limit:U1"],
  replyTokens: [redisKeys.replyTokens("C1"), "REPLY_TOKEN_QUEUE_C1"],
  stoneTransfer: [redisKeys.stoneTransfer("t1"), "atm:t1"],
  topicPaused: [redisKeys.topicPaused, "TOPIC_ANALYSIS_PAUSED"],
  topicQueue: [redisKeys.topicQueue, "TOPIC_ANALYSIS_RECORD"],
  userRowId: [redisKeys.userRowId("U1"), "user:U1"],
  worldBossCooldown: [redisKeys.worldBossCooldown("U1"), "worldboss-v2:U1"],
};

// `<domain>:<use>[:<id>...]`: lower case, "-" inside a part, ids last. A prefix ends in ":".
const RULE = /^[a-z][a-z0-9-]*(:([a-z0-9-]+|[UC]1))*:?$/;

// Named before the rule. Take a key off when it is renamed (docs/plans/redis-keys.md); never add one.
const BEFORE_THE_RULE: KeyName[] = [
  "achievementRanking",
  "adminList",
  "broadcastDrainLock",
  "broadcastQueue",
  "broadcastQueuePrefix",
  "chatExpPaused",
  "chatExpQueue",
  "chatExpRate",
  "chatLastGroup",
  "chatLastMessage",
  "chatUserState",
  "customCommands",
  "eventQueue",
  "eventUser",
  "gachaCooldown",
  "gachaPrincessCount",
  "gachaQuotaUsed",
  "gachaRank",
  "globalCommands",
  "groupConfig",
  "groupDiscordWebhook",
  "groupMemberCount",
  "groupSender",
  "groupSpeakers",
  "guildBattleConfig",
  "guildBattleListCooldown",
  "jankenChallenge",
  "jankenChoice",
  "jankenEscrowLock",
  "jankenEscrowPending",
  "jankenResolveLock",
  "lineGroupCount",
  "lineGroupSummary",
  "lineMemberProfile",
  "memberAuditQueue",
  "playerEquipment",
  "postbackCooldown",
  "replyTokens",
  "topicPaused",
  "topicQueue",
];

describe("redisKeys", () => {
  it.each(Object.entries(KEYS))("%s keeps the name its data is under", (_key, [built, name]) => {
    expect(built).toBe(name);
  });

  it("follows the naming rule, but for the keys that are older than it", () => {
    const breaking = Object.entries(KEYS).filter(([, [built]]) => !RULE.test(built));

    expect(breaking.map(([key]) => key)).toEqual(BEFORE_THE_RULE);
  });

  it("gives no two keys the same name", () => {
    const names = Object.values(KEYS).map(([built]) => built);

    expect(new Set(names).size).toBe(names.length);
  });
});
