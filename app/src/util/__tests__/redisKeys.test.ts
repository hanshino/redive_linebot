import { redisKeys } from "../redisKeys";

// Every key as it is built (U1 is a player, C1 a group), next to the name production holds data
// under. The type asks for a new key here too.
const KEYS: Record<keyof typeof redisKeys, readonly [built: string, name: string]> = {
  achievementRanking: [redisKeys.achievementRanking, "achievement:ranking:v2"],
  achievementTracked: [redisKeys.achievementTracked("U1", 7), "achievement:tracked:U1:7"],
  adminList: [redisKeys.adminList, "admin:list"],
  aiPrivacyNotice: [redisKeys.aiPrivacyNotice("U1"), "ai:privacy-notice:U1"],
  aiReplyCount: [redisKeys.aiReplyCount("U1"), "ai:reply-count:U1"],
  alias: [redisKeys.alias("a"), "alias:a"],
  aliasPrefix: [redisKeys.aliasPrefix, "alias:"],
  authSession: [redisKeys.authSession("0f"), "auth:session:0f"],
  botState: [redisKeys.botState("user", "U1"), "bot:native:v1:line:user:U1"],
  broadcastDrainLock: [redisKeys.broadcastDrainLock("C1"), "broadcast:drain-lock:C1"],
  broadcastQueue: [redisKeys.broadcastQueue("C1"), "broadcast:queue:C1"],
  broadcastQueuePrefix: [redisKeys.broadcastQueuePrefix, "broadcast:queue:"],
  chatExpPaused: [redisKeys.chatExpPaused, "chat:exp-paused"],
  chatExpQueue: [redisKeys.chatExpQueue, "chat:exp-queue"],
  chatExpRate: [redisKeys.chatExpRate, "chat:exp-rate"],
  chatLastGroup: [redisKeys.chatLastGroup("U1"), "chat:last-group:U1"],
  chatLastMessage: [redisKeys.chatLastMessage("U1"), "chat:last-message:U1"],
  chatUserState: [redisKeys.chatUserState("U1"), "chat:user-state:U1"],
  conversation: [redisKeys.conversation("C1"), "group:session:C1"],
  customCommands: [redisKeys.customCommands("C1", 1), "custom-command:list:C1:1"],
  eventQueue: [redisKeys.eventQueue, "event:queue"],
  eventUser: [redisKeys.eventUser("U1"), "event:user:U1"],
  gachaCooldown: [redisKeys.gachaCooldown("U1", "C1"), "gacha:cooldown:U1:C1"],
  gachaPrincessCount: [redisKeys.gachaPrincessCount, "gacha:princess-count"],
  gachaQuotaUsed: [redisKeys.gachaQuotaUsed("U1", "1226"), "gacha:quota-used:U1:1226"],
  gachaRank: [redisKeys.gachaRank(0), "gacha:rank:0"],
  globalCommands: [redisKeys.globalCommands, "global-command:list"],
  groupConfig: [redisKeys.groupConfig("C1"), "group:config:C1"],
  groupDiscordWebhook: [redisKeys.groupDiscordWebhook("C1"), "group:discord-webhook:C1"],
  groupMemberCount: [redisKeys.groupMemberCount("C1"), "group:member-count:C1"],
  groupSender: [redisKeys.groupSender("C1"), "group:sender:C1"],
  groupSpeakers: [redisKeys.groupSpeakers("C1"), "group:speakers:C1"],
  guildBattleConfig: [redisKeys.guildBattleConfig("C1"), "guild-battle:config:C1"],
  guildBattleListCooldown: [
    redisKeys.guildBattleListCooldown("C1"),
    "guild-battle:list-cooldown:C1",
  ],
  jankenChallenge: [redisKeys.jankenChallenge("C1", "U1"), "janken:challenge:C1:U1"],
  jankenChoice: [redisKeys.jankenChoice("m1", "U1"), "janken:choice:m1:U1"],
  jankenEscrowLock: [redisKeys.jankenEscrowLock("m1", "U1"), "janken:escrow-lock:m1:U1"],
  jankenEscrowPending: [redisKeys.jankenEscrowPending, "janken:escrow-pending"],
  jankenResolveLock: [redisKeys.jankenResolveLock("m1"), "janken:resolve-lock:m1"],
  lineGroupCount: [redisKeys.lineGroupCount("C1"), "line:group-count:C1"],
  lineGroupSummary: [redisKeys.lineGroupSummary("C1"), "line:group-summary:C1"],
  lineMemberProfile: [redisKeys.lineMemberProfile("C1", "U1"), "line:member-profile:C1:U1"],
  lineProfile: [redisKeys.lineProfile("U1"), "profile:U1"],
  memberAuditQueue: [redisKeys.memberAuditQueue, "group:member-audit-queue"],
  playerEquipment: [redisKeys.playerEquipment("U1"), "equipment:player:U1"],
  postbackCooldown: [redisKeys.postbackCooldown("U1", "a"), "postback:cooldown:U1:a"],
  rateLimit: [redisKeys.rateLimit("U1"), "rate-limit:U1"],
  replyTokens: [redisKeys.replyTokens("C1"), "reply-token:queue:C1"],
  stoneTransfer: [redisKeys.stoneTransfer("t1"), "stone:transfer:t1"],
  topicPaused: [redisKeys.topicPaused, "topic:paused"],
  topicQueue: [redisKeys.topicQueue, "topic:message-queue"],
  userRowId: [redisKeys.userRowId("U1"), "user:U1"],
  worldBossCooldown: [redisKeys.worldBossCooldown("U1"), "world-boss:cooldown:U1"],
};

// `<domain>:<use>[:<id>...]`: lower case, "-" inside a part, ids last. A prefix ends in ":".
const RULE = /^[a-z][a-z0-9-]*(:([a-z0-9-]+|[UC]1))+:?$|^[a-z][a-z0-9-]*:$/;

describe("redisKeys", () => {
  it.each(Object.entries(KEYS))("%s keeps the name its data is under", (_key, [built, name]) => {
    expect(built).toBe(name);
  });

  it.each(Object.entries(KEYS))("%s follows the naming rule", (_key, [built]) => {
    expect(built).toMatch(RULE);
  });

  it("gives no two keys the same name", () => {
    const names = Object.values(KEYS).map(([built]) => built);

    expect(new Set(names).size).toBe(names.length);
  });
});
